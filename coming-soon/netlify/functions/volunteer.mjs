// /api/volunteer
//  GET                  the public directory (cards only)
//  POST {action:"track", event, position?, platform?}   anonymous counts (no personal data)
//  POST staff (X-DBW: 1): list | save | duplicate | seed | stats
import { store, json, staff, clean, CAN, sign } from "../lib/core.mjs";
import { STATUSES, allPositions, publicPositions, publicView, savePosition, seed, track, stats } from "../lib/volunteer.mjs";
import { moveFromPreview } from "../lib/move.mjs";

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const st = store("volunteer", context);
  if (req.method === "GET") {
    const items = (await publicPositions(st)).map((p) => {
      const v = publicView(p);
      return { id: v.id, slug: v.slug, url: v.url, title: v.title, department: v.department, summary: v.summary, openings: v.openings,
        remote: v.remote, timeCommitment: v.timeCommitment, status: v.status, statusName: v.statusName, featured: v.featured, image: v.image };
    });
    return json({ items }, 200, { "cache-control": "public, max-age=60" });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  let b = {};
  try { b = await req.json(); } catch { return json({ error: "That did not arrive." }, 400); }
  if (b.action === "track") {
    try { await track(st, { event: clean(b.event, 20), position: clean(b.position, 40), platform: clean(b.platform, 60) }); } catch {}
    return json({ ok: true });
  }
  const me = await staff(req, store("newsroom", context));
  if (!me) return json({ error: "Please sign in again." }, 401);
  if (!CAN.manageSite(me)) return json({ error: "Only editors and administrators manage volunteer positions." }, 403);
  switch (b.action) {
    case "list": return json({ items: await allPositions(st), statuses: STATUSES });
    case "save": { const r = await savePosition(st, b.position || {}); return json(r, r.error ? 400 : 200); }
    case "duplicate": {
      const src = (await allPositions(st)).find((p) => p.id === clean(b.id, 40));
      if (!src) return json({ error: "That position could not be found." }, 404);
      const r = await savePosition(st, { ...src, id: "", slug: "", title: src.title + " (copy)", status: "draft", links: src.links.map((l) => ({ ...l, id: "" })) });
      return json(r, r.error ? 400 : 200);
    }
    case "seed": return json(await seed(st));
    case "stats": return json({ stats: await stats(st) });
    case "previewLink": {
      const p = (await allPositions(st)).find((x) => x.id === clean(b.id, 40));
      if (!p) return json({ error: "That position could not be found." }, 404);
      const token = await sign(store("newsroom", context), { t: "v", id: p.id, exp: Date.now() + 2 * 3600 * 1000 });
      return json({ url: "/volunteer/" + p.slug + "?preview=" + encodeURIComponent(token) });
    }
  }
  return json({ error: "Unknown action." }, 400);
};
export const config = { path: "/api/volunteer" };
