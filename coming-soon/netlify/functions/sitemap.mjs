// /sitemap.xml: the site's public pages, every published story, and the section and
// series pages that have published stories (never drafts or empty pages).
import { store } from "../lib/core.mjs";
import { SITE } from "../lib/page.mjs";
import { SECTIONS, allArticles, allSeries, isLive } from "../lib/newsroom.mjs";
import { moveFromPreview } from "../lib/move.mjs";
import { siteStore, createdPages } from "../lib/site.mjs";

// The site's own pages (built by build.py). Keep in step with the pages that are public.
const STATIC = ["", "today-in-history", "magazine", "past-issues", "get-involved", "her-flowers", "she-showed-up", "be-featured",
  "letters", "write-for-us", "advertise", "donate", "about", "standards", "privacy"];

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const st = store("newsroom", context);
  const live = (await allArticles(st)).filter((a) => isLive(a));
  const urls = STATIC.map((p) => [SITE + "/" + p]);
  for (const s of SECTIONS) if (live.some((a) => a.section === s.key)) urls.push([SITE + "/" + s.page]);
  for (const a of live) urls.push([SITE + "/articles/" + a.slug, (a.publicUpdatedAt || a.publishAt || "").slice(0, 10)]);
  for (const s of await allSeries(st)) if (live.some((a) => a.seriesId === s.id)) urls.push([SITE + "/series/" + s.slug]);
  // Pages made and published in the Website Editor.
  for (const p of await createdPages(siteStore(context))) urls.push([SITE + p.path]);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(([u, d]) => "  <url><loc>" + u + "</loc>" + (d ? "<lastmod>" + d + "</lastmod>" : "") + "</url>").join("\n") + "\n</urlset>\n";
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" } });
};
export const config = { path: "/sitemap.xml" };
