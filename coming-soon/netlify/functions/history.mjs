// /api/history
//   GET                    the entries readers may see, newest first
//   POST (form)            action=save | remove | list (the desk's view, scheduled days included)
//                          Allowed with the desk passcode, or a newsroom login (editor or administrator).
import { getStore } from "@netlify/blobs";
import { store as storeFor, staff, CAN, deployContext } from "../lib/core.mjs";
import { publicEntries, allEntries, saveEntry, removeEntry, passcodeOk, adoptPreviewEntries } from "../lib/history.mjs";
import { moveFromPreview } from "../lib/move.mjs";

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", ...extra } });

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  // Today in History always uses the live site's list, from every copy of the newsroom:
  // what the desk schedules is meant for readers on its day.
  const store = getStore({ name: "history", consistency: "strong" });
  if (deployContext(context) !== "production") await adoptPreviewEntries(store, getStore({ name: "history-preview", consistency: "strong" }));

  if (req.method === "GET") {
    return json({ entries: await publicEntries(store) }, 200, { "cache-control": "public, max-age=60" });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  let form;
  try { form = await req.formData(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  const me = await staff(req, storeFor("newsroom", context));
  if (me && !CAN.manageSite(me)) return json({ error: "Only editors and administrators post Today in Black Women\u2019s History." }, 403);
  if (!me && !passcodeOk(form.get("passcode"), Netlify.env.get("HISTORY_DESK_PASSCODE"))) {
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
