// /api/history
//   GET                    the entries readers may see, newest first
//   POST (form, passcode)  action=save | remove | list (the desk's view, scheduled days included)
import { getStore } from "@netlify/blobs";
import { publicEntries, allEntries, saveEntry, removeEntry, passcodeOk } from "../lib/history.mjs";

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...extra } });

export default async (req) => {
  const store = getStore({ name: "history", consistency: "strong" });

  if (req.method === "GET") {
    return json({ entries: await publicEntries(store) }, 200, { "cache-control": "public, max-age=60" });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  let form;
  try { form = await req.formData(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  if (!passcodeOk(form.get("passcode"), Netlify.env.get("HISTORY_DESK_PASSCODE"))) {
    return json({ error: "That passcode is not right." }, 401);
  }
  const action = form.get("action");
  if (action === "list") return json({ entries: await allEntries(store) }, 200, { "cache-control": "no-store" });
  if (action === "remove") {
    const r = await removeEntry(store, String(form.get("date") || ""));
    return json(r, r.error ? 400 : 200);
  }
  if (action === "save") {
    const image = form.get("image");
    const r = await saveEntry(store, {
      date: form.get("date"), name: form.get("name"), text: form.get("text"), alt: form.get("alt"),
    }, image && typeof image === "object" ? image : null);
    return json(r, r.error ? 400 : 200);
  }
  return json({ error: "Unknown action." }, 400);
};

export const config = { path: "/api/history" };
