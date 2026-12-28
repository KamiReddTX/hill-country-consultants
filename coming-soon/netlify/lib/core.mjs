// Shared server pieces: storage, staff accounts, sessions and permissions.
// Only an explicit production context may use the original live stores.
import { getStore } from "@netlify/blobs";
import { scryptSync, randomBytes, createHmac, timingSafeEqual } from "node:crypto";

export function deployContext(context) {
  return context?.deploy?.context || "unknown";
}
export function storeName(name, context) {
  if (!["history", "magazine", "newsroom", "volunteer", "site"].includes(name)) throw Error("Unknown DBW store");
  if (deployContext(context) === "production") return name;
  const id = context?.deploy?.id;
  if (!id || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw Error("Missing deployment identity");
  return name + "-sandbox-" + id;
}
export function store(name, context) {
  return getStore({ name: storeName(name, context), consistency: "strong" });
}
export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

export function clean(s, max = 1000) {
  return String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}
export function slugify(s, max = 80) {
  return String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/['\u2019]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, max).replace(/-+$/, "");
}
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isSlug = (s) => typeof s === "string" && s.length > 0 && s.length <= 100 && SLUG.test(s);
export const newId = () => randomBytes(9).toString("base64url");
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Read-modify-write one JSON blob without losing a concurrent change. */
export async function updateJSON(st, key, fn, fallback) {
  for (let i = 0; i < 8; i++) {
    const got = await st.getWithMetadata(key, { type: "json" });
    const next = await fn(got ? got.data : structuredClone(fallback));
    if (next === undefined) return got ? got.data : fallback;
    const res = got
      ? await st.setJSON(key, next, { onlyIfMatch: got.etag })
      : await st.setJSON(key, next, { onlyIfNew: true });
    if (res?.modified !== false) return next;
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 120));
  }
  throw new Error("Busy. Try again.");
}

/* ---------------- staff roles ---------------- */

export const ROLES = {
  admin: { name: "Administrator", rank: 5 },
  editor: { name: "Editor", rank: 4 },
  journalist: { name: "Journalist", rank: 3 },
  contributor: { name: "Contributing Writer", rank: 2 },
  research: { name: "Research Assistant", rank: 1 },
  // Website pages only: drafts on the pages an administrator assigns, and graphic assets.
  // No stories, no publishing, no menus, footer, colors or fonts, no accounts.
  designer: { name: "Graphic Designer", rank: 0 },
};
// What each role may do. Checked on the server for every request.
export const CAN = {
  manageUsers: (u) => u.role === "admin",
  editAnyArticle: (u) => ["admin", "editor"].includes(u.role),
  // Approval and publication are separate: editors approve; only administrators and editors
  // marked as designated publishers schedule, publish or change a live story.
  publish: (u) => u.role === "admin" || (u.role === "editor" && !!u.publisher),
  manageSite: (u) => ["admin", "editor"].includes(u.role), // series, topics, homepage, volunteers
  publishDocuments: (u) => ["admin", "editor"].includes(u.role),
  newsroom: (u) => u.role !== "designer", // stories, history, issues, volunteers
  // The Website Editor. Drafts: administrators on every page, graphic designers on the pages
  // assigned to them. Editors have no access: they ask an administrator or a designer (Slack). Publishing, rollback, new pages, menus, footer and theme: administrators.
  editSitePage: (u, key) => u.role === "admin" || (u.role === "designer" && (u.sitePages || []).includes(key)),
  siteGlobals: (u) => u.role === "admin",
  publishSite: (u) => u.role === "admin",
  siteAssets: (u) => ["admin", "designer"].includes(u.role),
};
// The statuses each role may set on an article it may edit.
// Writers may change a story only while it is in one of these stages. Sending it to the
// editor locks it; an editor unlocks it by returning it for edits.
export const WRITER_OPEN = ["planned", "in-research", "in-progress", "draft"];
export const STATUS_BY_ROLE = {
  research: ["planned", "in-research", "in-progress", "draft"],
  contributor: ["planned", "in-research", "in-progress", "draft", "pending-review"],
  journalist: ["planned", "in-research", "in-progress", "draft", "pending-review"],
  designer: [],
  editor: null, // every status
  admin: null,
};

/* ---------------- passwords and sessions ---------------- */

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export function hashPassword(pw) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(pw, salt, 32, SCRYPT).toString("hex");
}
export function checkPassword(pw, stored) {
  if (!stored || typeof pw !== "string") return false;
  const [salt, hash] = stored.split(":");
  const got = scryptSync(pw, salt, 32, SCRYPT);
  const want = Buffer.from(hash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

async function secret(st) {
  const got = await st.get("config/secret", { type: "text" });
  if (got) return got;
  const s = randomBytes(32).toString("hex");
  await st.set("config/secret", s, { onlyIfNew: true });
  return (await st.get("config/secret", { type: "text" })) || s;
}
export async function sign(st, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", await secret(st)).update(body).digest("base64url");
  return body + "." + mac;
}
export async function verify(st, token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const want = createHmac("sha256", await secret(st)).update(body).digest("base64url");
  const a = Buffer.from(mac || ""), b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp && p.exp > Date.now() ? p : null;
  } catch { return null; }
}

export const COOKIE = "dbw_staff";
function cookieOf(req, name) {
  const m = (req.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}
export function sessionCookie(token, maxAgeSec) {
  return COOKIE + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + maxAgeSec;
}

/** The signed-in staff member, or null. Write requests must also carry the
 *  X-DBW header, which another site cannot send (cross-site request forgery). */
export async function staff(req, st) {
  if (req.method !== "GET" && req.method !== "HEAD" && req.headers.get("x-dbw") !== "1") return null;
  const p = await verify(st, cookieOf(req, COOKIE));
  if (!p || p.t !== "s") return null;
  const u = await st.get("users/" + p.uid, { type: "json" });
  if (!u || !Object.hasOwn(ROLES,u.role) || u.disabled || (u.sessionsAfter && p.iat < u.sessionsAfter)) return null;
  return u;
}
export const publicUser = (u) => u && ({ id: u.id, name: u.name, email: u.email, role: u.role, roleName: ROLES[u.role]?.name, bio: u.bio || "", disabled: !!u.disabled,
  sitePages: u.role === "designer" ? u.sitePages || [] : undefined,
  publisher: u.role === "admin" || (u.role === "editor" && !!u.publisher) });

/** Old single desk passcode (history desk), used once to create the first administrator. */
export { passcodeOk } from "./history.mjs";
