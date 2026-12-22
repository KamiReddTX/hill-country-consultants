// /api/future-issues
//   GET                       the future issues readers see (home page and Magazine page)
//   POST JSON {action:"list"} the same, for the dashboard          (editor or administrator)
//   POST JSON {action:"save", issues:[...]}   replace the list      (editor or administrator)
//   POST form {file}          upload a cover; returns its address  (editor or administrator)
// Writes go to the live site's list from any copy of the newsroom, as with Today in History.
import { store as storeFor, staff, CAN } from "../lib/core.mjs";
import { magazineStore, futureIssues, saveFutureIssues, saveCover } from "../lib/future.mjs";
import { moveFromPreview } from "../lib/move.mjs";

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const store = magazineStore();
  if (req.method === "GET") {
    const { issues, saved } = await futureIssues(store);
    return json({ issues, saved }, 200, { "cache-control": "public, max-age=60" });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (req.headers.get("x-dbw") !== "1") return json({ error: "Please sign in again." }, 401);
  const me = await staff(req, storeFor("newsroom", context));
  if (!me) return json({ error: "Please sign in again." }, 401);
  if (!CAN.manageSite(me)) return json({ error: "Only editors and administrators change the future issues." }, 403);

  if ((req.headers.get("content-type") || "").startsWith("multipart/form-data")) {
    let form;
    try { form = await req.formData(); } catch { return json({ error: "That upload did not arrive. Try again." }, 400); }
    const r = await saveCover(store, form.get("file"));
    return json(r, r.error ? 400 : 200);
  }
  let b;
  try { b = await req.json(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  if (b.action === "list") return json(await futureIssues(store));
  if (b.action === "save") {
    const r = await saveFutureIssues(store, b.issues);
    return json(r, r.error ? 400 : 200);
  }
  return json({ error: "Unknown action." }, 400);
};

export const config = { path: "/api/future-issues" };
