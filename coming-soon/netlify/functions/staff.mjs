// /api/staff  — staff sign-in and accounts. Every action is a POST with X-DBW: 1.
//   me | login {email,password} | logout | setup {passcode,name,email,password} (first administrator only)
//   users | saveUser {id?,name,email,role,bio,password?,disabled} | signOutEverywhere {id}   (administrators)
import { store, json, clean, newId, ROLES, CAN, hashPassword, checkPassword, sign, staff, sessionCookie, publicUser, passcodeOk } from "../lib/core.mjs";
import { moveFromPreview } from "../lib/move.mjs";

const DAY = 86400;
const tooMany = new Map(); // email -> [count, since]: slows password guessing on one instance

async function listUsers(st) {
  const { blobs } = await st.list({ prefix: "users/" });
  return (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean);
}

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (req.headers.get("x-dbw") !== "1") return json({ error: "Not allowed." }, 403);
  const st = store("newsroom", context);
  let body = {};
  try { body = await req.json(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  const action = body.action;

  if (action === "status") {
    const users = await listUsers(st);
    return json({ setupNeeded: users.length === 0 });
  }

  if (action === "setup") {
    if ((await listUsers(st)).length) return json({ error: "The first administrator already exists. Sign in instead." }, 409);
    if (!passcodeOk(body.passcode, Netlify.env.get("HISTORY_DESK_PASSCODE"))) return json({ error: "That desk passcode is not right." }, 401);
    const name = clean(body.name, 120), email = clean(body.email, 200).toLowerCase(), pw = String(body.password || "");
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Add your name and email address." }, 400);
    if (pw.length < 12) return json({ error: "Choose a password of at least 12 characters." }, 400);
    const u = { id: newId(), name, email, role: "admin", password: hashPassword(pw), createdAt: new Date().toISOString() };
    await st.setJSON("users/" + u.id, u);
    await st.setJSON("emails/" + email, { id: u.id });
    return login(st, u);
  }

  if (action === "login") {
    const email = clean(body.email, 200).toLowerCase();
    const t = tooMany.get(email);
    if (t && t[0] >= 6 && Date.now() - t[1] < 15 * 60 * 1000) return json({ error: "Too many tries. Wait 15 minutes and try again." }, 429);
    const ref = await st.get("emails/" + email, { type: "json" });
    const u = ref && (await st.get("users/" + ref.id, { type: "json" }));
    if (!u || u.disabled || !checkPassword(String(body.password || ""), u.password)) {
      tooMany.set(email, [(t && Date.now() - t[1] < 15 * 60 * 1000 ? t[0] : 0) + 1, t && Date.now() - t[1] < 15 * 60 * 1000 ? t[1] : Date.now()]);
      return json({ error: "That email and password don't match." }, 401);
    }
    tooMany.delete(email);
    return login(st, u);
  }

  if (action === "logout") {
    return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  }

  const me = await staff(req, st);
  if (!me) return json({ error: "Please sign in again." }, 401);
  if (action === "me") return json({ user: publicUser(me), roles: ROLES });

  if (action === "changePassword") {
    if (!checkPassword(String(body.current || ""), me.password)) return json({ error: "Your current password is not right." }, 400);
    if (String(body.password || "").length < 12) return json({ error: "Choose a password of at least 12 characters." }, 400);
    await st.setJSON("users/" + me.id, { ...me, password: hashPassword(String(body.password)) });
    return json({ ok: true });
  }

  if (!CAN.manageUsers(me)) return json({ error: "Only an administrator can manage staff accounts." }, 403);
  if (action === "users") return json({ users: (await listUsers(st)).map(publicUser), roles: ROLES });

  if (action === "saveUser") {
    const id = clean(body.id, 40);
    const existing = id ? await st.get("users/" + id, { type: "json" }) : null;
    if (id && !existing) return json({ error: "That account could not be found." }, 404);
    const name = clean(body.name, 120), email = clean(body.email, 200).toLowerCase(), role = clean(body.role, 20);
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Add a name and email address." }, 400);
    if (!ROLES[role]) return json({ error: "Choose a role." }, 400);
    const taken = await st.get("emails/" + email, { type: "json" });
    if (taken && taken.id !== id) return json({ error: "Another account already uses that email." }, 409);
    const pw = String(body.password || "");
    if (!existing && pw.length < 12) return json({ error: "Set a starting password of at least 12 characters. They can change it after signing in." }, 400);
    if (pw && pw.length < 12) return json({ error: "A password needs at least 12 characters." }, 400);
    if (existing && existing.id === me.id && (role !== "admin" || body.disabled)) return json({ error: "You can't remove your own administrator access." }, 400);
    const u = {
      ...(existing || { id: newId(), createdAt: new Date().toISOString() }),
      name, email, role, bio: clean(body.bio, 1500), disabled: !!body.disabled,
      publisher: role === "editor" && body.publisher === true, // administrators always publish
      // Graphic designers: the website pages they may draft (page keys from the editor's list).
      sitePages: role === "designer" && Array.isArray(body.sitePages)
        ? [...new Set(body.sitePages.map((k) => clean(k, 80)).filter((k) => /^[a-z0-9_-]+$/.test(k)))].slice(0, 100) : [],
      ...(pw ? { password: hashPassword(pw), sessionsAfter: Date.now() } : {}),
      ...(body.disabled && !existing?.disabled ? { sessionsAfter: Date.now() } : {}),
    };
    if (existing && existing.email !== email) await st.delete("emails/" + existing.email);
    await st.setJSON("users/" + u.id, u);
    await st.setJSON("emails/" + email, { id: u.id });
    return json({ user: publicUser(u) });
  }

  if (action === "signOutEverywhere") {
    const u = await st.get("users/" + clean(body.id, 40), { type: "json" });
    if (!u) return json({ error: "That account could not be found." }, 404);
    await st.setJSON("users/" + u.id, { ...u, sessionsAfter: Date.now() });
    return json({ ok: true });
  }
  return json({ error: "Unknown action." }, 400);
};

async function login(st, u) {
  const token = await sign(st, { t: "s", uid: u.id, iat: Date.now(), exp: Date.now() + 12 * 3600 * 1000 });
  return json({ user: publicUser(u) }, 200, { "set-cookie": sessionCookie(token, 12 * 3600) });
}

export const config = { path: "/api/staff" };
