// /sitemap.xml: every public page and every published article (never drafts).
import { store } from "../lib/core.mjs";
import { SECTIONS, allArticles, allSeries, isLive } from "../lib/newsroom.mjs";
import { publicPositions } from "../lib/volunteer.mjs";
const SITE = "https://www.dbw-news.com";
const STATIC = ["", "today-in-history", "past-issues", "her-flowers", "she-showed-up", "be-featured", "letters", "write-for-us", "advertise", "donate", "volunteer", "search"];

export default async (req, context) => {
  const st = store("newsroom", context);
  const urls = [...STATIC.map((p) => [SITE + "/" + p]), ...SECTIONS.map((s) => [SITE + "/" + s.page])];
  for (const a of (await allArticles(st)).filter((x) => isLive(x))) urls.push([SITE + "/articles/" + a.slug, (a.publicUpdatedAt || a.publishAt || "").slice(0, 10)]);
  for (const s of await allSeries(st)) urls.push([SITE + "/series/" + s.slug]);
  for (const p of await publicPositions(store("volunteer", context))) urls.push([SITE + "/volunteer/" + p.slug]);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(([u, d]) => "  <url><loc>" + u + "</loc>" + (d ? "<lastmod>" + d + "</lastmod>" : "") + "</url>").join("\n") + "\n</urlset>\n";
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" } });
};
export const config = { path: "/sitemap.xml" };
