// /articles/<slug>: one article, in full. Drafts open only with a staff preview link.
import {options,selectedResources} from "../lib/resources.mjs";
import {siteStore} from "../lib/site.mjs";
import { store, verify } from "../lib/core.mjs";
import { renderPage, SITE } from "../lib/page.mjs";
import { allIssues, publicIssue } from "../lib/issues.mjs";
import { articleBySlug, getArticle, isLive, articleHTML, articleLD, allArticles, allSeries, card, SECTION, excerpt } from "../lib/newsroom.mjs";

export default async (req, context) => {
  const st = store("newsroom", context);
  const url = new URL(req.url);
  const slug = context.params.slug;
  let a = await articleBySlug(st, slug);
  let preview = false;
  const token = url.searchParams.get("preview");
  if (token) {
    const p = await verify(st, token);
    if (p && p.t === "p") { a = await getArticle(st, p.id); preview = !!a; }
  }
  if (!a || (!preview && !isLive(a))) {
    return renderPage(req, { title: "Story not found \u00b7 DBW News", robots: "noindex", status: 404,
      main: '<main id="main"><div class="story"><h1>We could not find that story.</h1><p>It may have moved. Try <a href="/search">searching every story</a> or <a href="/">the home page</a>.</p></div></main>' });
  }
  if (!preview && a.slug !== slug) return Response.redirect(SITE + "/articles/" + a.slug, 301);

  const all = (await allArticles(st)).filter((x) => isLive(x));
  let series = null, seriesNav = "";
  if (a.seriesId) {
    series = (await allSeries(st)).find((s) => s.id === a.seriesId) || null;
    if (series) {
      const parts = [...series.order.map((id) => all.find((x) => x.id === id)).filter(Boolean), ...all.filter((x) => x.seriesId === series.id && !series.order.includes(x.id))];
      const i = parts.findIndex((x) => x.id === a.id);
      const link = (x, label) => x ? '<a class="snav__link" href="/articles/' + x.slug + '"><span>' + label + "</span>" + x.title.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])) + "</a>" : "";
      seriesNav = '<nav class="snav" aria-label="' + series.title.replace(/"/g, "&quot;") + '">' + link(parts[i - 1], "Previous") + link(parts[i + 1], "Next") +
        '<a class="go" href="/series/' + series.slug + '">View the entire investigation</a></nav>';
    }
  }
  const related = [...(a.related || []).map((id) => all.find((x) => x.id === id)), ...(a.parentId ? [all.find((x) => x.id === a.parentId)] : [])]
    .filter((x) => x && x.id !== a.id);
  for (const x of all) {
    if (related.length >= 3) break;
    if (x.id !== a.id && !related.includes(x) && (x.section === a.section || (x.topics || []).some((t) => (a.topics || []).includes(t)))) related.push(x);
  }
  let resources=[];
  if(a.resourceKeys?.length){
    try{resources=selectedResources(await options(siteStore(context)),a.resourceKeys)}
    catch{console.warn("DBW resource library temporarily unavailable")}
  }
  const main = '<main id="main">' + (preview ? '<p class="preview-bar">Staff preview. This is not public' + (isLive(a) ? " (the published version may differ until you save)" : " yet") + ".</p>" : "") +
    articleHTML(a, { resources, issue: a.planMonth ? publicIssue((await allIssues(st)).find((i) => i.month === a.planMonth)) : null, series, seriesNav, related: related.slice(0, 3).map((x) => card(x, 25)) }) + "</main>";
  const desc = a.metaDescription || a.socialDescription || a.subtitle || excerpt(a.text, 30);
  const head = '<script type="application/ld+json">' + articleLD(a) + "</script>" +
    '<meta property="og:type" content="article"><meta property="article:published_time" content="' + a.publishAt + '">' +
    (a.author ? '<meta name="author" content="' + a.author.replace(/"/g, "&quot;") + '">' : "") +
    (a.image?.alt ? '<meta property="og:image:alt" content="' + a.image.alt.replace(/"/g, "&quot;") + '">' : "");
  const result=await renderPage(req, {
    title: (a.seoTitle || a.title) + " \u00b7 DBW News", description: desc, canonical: SITE + "/articles/" + a.slug,
    image: a.image?.url, head, main, nav: SECTION[a.section]?.page, robots: preview ? "noindex" : "index, follow", private: preview,
    scripts: ["/share.js"],
  });
  if(a.resourceKeys?.length&&!preview)result.headers.set("cache-control","no-store");
  return result;
};

export const config = { path: "/articles/:slug" };
