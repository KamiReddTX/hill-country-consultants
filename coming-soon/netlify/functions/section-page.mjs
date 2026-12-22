// The nine section pages (/news, /the-long-look, ...), the series pages and search.
// The lists themselves load from /api/articles, previews only.
import { store } from "../lib/core.mjs";
import { renderPage, SITE } from "../lib/page.mjs";
import { SECTIONS, allSeries } from "../lib/newsroom.mjs";
import { moveFromPreview } from "../lib/move.mjs";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  if (path.startsWith("/series/")) {
    const slug = path.slice(8);
    const s = (await allSeries(store("newsroom", context))).find((x) => x.slug === slug);
    if (!s) return renderPage(req, { title: "Not found \u00b7 DBW News", robots: "noindex", status: 404, main: '<main id="main"><div class="story"><h1>We could not find that series.</h1></div></main>' });
    return renderPage(req, {
      title: s.title + " \u00b7 DBW News", description: s.description, canonical: SITE + "/series/" + s.slug, image: s.cover?.url,
      main: '<main id="main"><div class="head"><div class="label">An investigation' + (s.status === "concluded" ? " &middot; Concluded" : s.status === "continuing" ? " &middot; Continuing coverage" : "") + "</div><h1>" + esc(s.title) + "</h1>" +
        (s.description ? "<p>" + esc(s.description) + "</p>" : "") + (s.team ? '<p class="note">' + esc(s.team) + "</p>" : "") + "</div>" +
        (s.intro ? '<div class="story"><div class="story__body">' + s.intro + "</div></div>" : "") +
        '<section class="sec" data-list="series" data-series="' + esc(s.slug) + '"><h2>Every part, in order</h2><div data-list-items><p class="note">Loading&hellip;</p></div></section></main>',
      scripts: ["/newslist.js"],
    });
  }
  if (path === "/search") {
    return renderPage(req, {
      title: "Search every story \u00b7 DBW News", description: "Search everything DBW News has published, by words, section, topic, place, series, author and date.",
      canonical: SITE + "/search", nav: "search",
      main: '<main id="main"><div class="head"><div class="label">Search and archives</div><h1>Find a story</h1><p>Everything DBW News has published, searched all the way through: the writing itself, not only the headline.</p></div>' +
        '<section class="sec" data-list="search"><form class="filters" data-filters role="search"></form><div data-list-items></div></section></main>',
      scripts: ["/newslist.js"],
    });
  }
  const sec = SECTIONS.find((x) => "/" + x.page === path);
  if (!sec) return new Response("Not found", { status: 404 });
  return renderPage(req, {
    title: sec.name + " \u00b7 DBW News", description: sec.blurb, canonical: SITE + "/" + sec.page, nav: sec.page,
    main: '<main id="main"><div class="head"><div class="label">DBW News</div><h1>' + esc(sec.name) + "</h1><p>" + esc(sec.blurb) + "</p></div>" +
      '<section class="sec" data-list="section" data-section="' + sec.key + '"><form class="filters" data-filters role="search"></form><div data-list-items><p class="note">Loading&hellip;</p></div></section></main>',
    scripts: ["/newslist.js"],
  });
};

export const config = {
  path: ["/news", "/the-long-look", "/leadership", "/money-business", "/health-wellness", "/education-career", "/culture",
    "/history-heritage", "/my-two-cents", "/search", "/series/:slug"],
};
