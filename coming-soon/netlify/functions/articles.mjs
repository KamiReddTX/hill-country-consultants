// /api/articles
//  GET (readers, previews only — never an article body):
//    ?home=1                         the home page blocks
//    ?section=&q=&topic=&place=&series=&author=&type=&year=&month=&page=   section pages, search, archives
//    ?series=<slug>&full=1           a series page
//  POST (staff, JSON, X-DBW: 1): see the actions below.
import { store, json, clean, CAN, staff, sign, isSlug } from "../lib/core.mjs";
import {
  SECTIONS, SECTION, CONTENT_TYPES, STATUSES, PHOTOS_MIN, PHOTOS_MAX, COMPONENTS, HOME_BLOCKS, allArticles, getArticle, saveArticle, card, isLive, canEdit,
  revisions, taxonomy, saveTaxonomy, allSeries, saveSeries, homeConfig, saveHome, homeData, search,
} from "../lib/newsroom.mjs";
import { PLANNING } from "../lib/planning.mjs";
import { allIssues, saveIssues } from "../lib/issues.mjs";

import { options } from "../lib/resources.mjs";
import { siteStore } from "../lib/site.mjs";

const PER_PAGE = 12;

export default async (req, context) => {
  const st = store("newsroom", context);
  if (req.method === "GET") {
    const p = new URL(req.url).searchParams;
    const cache = { "cache-control": "public, max-age=60" };
    if (p.get("home")) return json(await homeData(st), 200, cache);
    const all = await allArticles(st);
    if (p.get("series")) {
      const s = (await allSeries(st)).find((x) => x.slug === p.get("series"));
      if (!s) return json({ error: "Not found." }, 404);
      const live = all.filter((a) => isLive(a) && a.seriesId === s.id);
      const ordered = [...s.order.map((id) => live.find((a) => a.id === id)).filter(Boolean), ...live.filter((a) => !s.order.includes(a.id))];
      return json({ series: { title: s.title, slug: s.slug, description: s.description, intro: s.intro, team: s.team, status: s.status, cover: s.cover, updatedAt: s.updatedAt }, items: ordered.map((a) => card(a, 40)) }, 200, cache);
    }
    const f = Object.fromEntries(["section", "topic", "place", "series", "author", "type", "year", "month"].map((k) => [k, clean(p.get(k), 80)]));
    const titles = Object.fromEntries((await allSeries(st)).map((x) => [x.id, x.title]));
    const found = search(all, clean(p.get("q"), 200), f, Date.now(), titles);
    const page = Math.max(1, parseInt(p.get("page") || "1", 10) || 1);
    const items = found.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((a) => card(a, 40));
    const years = [...new Set(all.filter((a) => isLive(a)).map((a) => (a.publishAt || "").slice(0, 4)).filter(Boolean))].sort().reverse();
    return json({ items, total: found.length, page, pages: Math.ceil(found.length / PER_PAGE), years }, 200, cache);
  }

  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const me = await staff(req, st);
  if (!me) return json({ error: "Please sign in again." }, 401);
  let b = {};
  try { b = await req.json(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  const deny = (what) => json({ error: "Your role can't " + what + "." }, 403);
  if (!CAN.newsroom(me)) return deny("open the newsroom's stories"); // graphic designers: website pages only

  switch (b.action) {
    case "resourceChoices": {
      if(!CAN.editAnyArticle(me))return deny("link public resources");
      return json({choices:await options(siteStore(context))});
    }
    case "setup": {
      const series = await allSeries(st);
      const staffList = CAN.editAnyArticle(me) ? (await staffUsers(st)).filter((u) => !u.disabled).map((u) => ({ id: u.id, name: u.name, role: u.role })) : [];
      return json({ sections: SECTIONS, contentTypes: CONTENT_TYPES, statuses: STATUSES, photos: { min: PHOTOS_MIN, max: PHOTOS_MAX }, components: COMPONENTS, homeBlocks: HOME_BLOCKS,
        taxonomy: await taxonomy(st), series: series.map((s) => ({ id: s.id, title: s.title, slug: s.slug })), staff: staffList, issues: await allIssues(st) });
    }
    case "list": {
      // The private dashboard: every article this person may see, filtered. No bodies.
      const all = await allArticles(st);
      const mine = all.filter((a) => CAN.editAnyArticle(me) || canEdit(me, a));
      const names = Object.fromEntries((await staffUsers(st)).map((u) => [u.id, u.name]));
      return json({ items: mine.map((a) => ({ ...card(a, 20), status: a.status, words: a.words || 0, updatedByName: a.updatedByName || "", mine: a.createdBy === me.id,
        assigned: (a.authorIds || []).map((id) => names[id]).filter(Boolean), assignedToMe: (a.authorIds || []).includes(me.id),
        dueDate: a.dueDate || "", blocker: a.blocker || "", mondayUrl: a.mondayUrl || "", returnNote: a.returnNote || "" })) });
    }
    case "get": {
      const a = await getArticle(st, clean(b.id, 40));
      if (!a || !canEdit(me, a)) return json({ error: "That article could not be found." }, 404);
      const auto = await st.get("autosave/" + a.id + "/" + me.id, { type: "json" });
      return json({ article: a, autosave: auto && auto.savedAt > a.updatedAt ? auto : null });
    }
    case "save": {
      const input=b.article || {};
      const keys=input.resourceKeys;
      if(keys!==undefined){
        if(!CAN.editAnyArticle(me))return deny("link public resources");
        if(!Array.isArray(keys)||keys.some(k=>typeof k!=="string"))return json({error:"Choose resources from the list."},400);
        input.resourceKeys=[...new Set(keys)];
        if(input.resourceKeys.length){
          const library=await options(siteStore(context));
          const found=input.resourceKeys.map(k=>library.find(row=>row.slug===k));
          if(found.some(r=>!r))return json({error:"A resource is unavailable. Refresh Related resources and check the selection."},400);
          if(found.filter(r=>r.category==="Surveys").length>1)return json({error:"Choose one survey per story."},400);
        }
      }
      const r = await saveArticle(st, me, input);
      if (r.error) return json(r, r.conflict ? 409 : 400);
      // A document becomes downloadable only when an editor ticks "Public" and the article is live.
      for (const d of r.article.documents || []) {
        if (!d.mediaId) continue;
        const meta = await st.get("media-meta/" + d.mediaId, { type: "json" });
        if (meta && meta.public !== (d.public && isLive(r.article))) await st.setJSON("media-meta/" + d.mediaId, { ...meta, public: !!(d.public && isLive(r.article)) });
      }
      return json({ article: r.article });
    }
    case "autosave": {
      const a = b.article || {};
      if (a.id) {
        const ex = await getArticle(st, clean(a.id, 40));
        if (!ex || !canEdit(me, ex)) return json({ error: "That article could not be found." }, 404);
        await st.setJSON("autosave/" + ex.id + "/" + me.id, { ...a, savedAt: new Date().toISOString() });
      }
      return json({ ok: true, savedAt: new Date().toISOString() });
    }
    case "revisions": {
      const a = await getArticle(st, clean(b.id, 40));
      if (!a || !canEdit(me, a)) return json({ error: "That article could not be found." }, 404);
      return json({ revisions: await revisions(st, a.id) });
    }
    case "revision": {
      const a = await getArticle(st, clean(b.id, 40));
      if (!a || !canEdit(me, a)) return json({ error: "That article could not be found." }, 404);
      const r = await st.get("revisions/" + a.id + "/" + clean(b.at, 40), { type: "json" });
      return r ? json({ revision: r }) : json({ error: "That version could not be found." }, 404);
    }
    case "previewLink": {
      const a = await getArticle(st, clean(b.id, 40));
      if (!a || !canEdit(me, a)) return json({ error: "That article could not be found." }, 404);
      const token = await sign(st, { t: "p", id: a.id, exp: Date.now() + 2 * 3600 * 1000 });
      return json({ url: "/articles/" + a.slug + "?preview=" + encodeURIComponent(token) });
    }
    case "taxonomy":
      if (!CAN.manageSite(me)) return deny("change topics and places");
      return json({ taxonomy: await saveTaxonomy(st, b.taxonomy || {}) });
    case "series":
      return json({ series: await allSeries(st) });
    case "saveSeries": {
      if (!CAN.manageSite(me)) return deny("manage series");
      const r = await saveSeries(st, me, b.series || {});
      return json(r, r.error ? 400 : 200);
    }
    case "home":
      return json({ home: await homeConfig(st), blocks: HOME_BLOCKS });
    case "saveHome":
      if (!CAN.manageSite(me)) return deny("arrange the home page");
      return json({ home: await saveHome(st, b.home || {}) });
    case "bulkPlan": {
      // A pasted list of upcoming articles, saved as private "Planned" records. Titles already here are skipped.
      if (!["admin", "editor", "journalist"].includes(me.role)) return deny("add planned articles in bulk");
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 200);
      const all = await allArticles(st);
      const have = new Set(all.map((a) => a.title.trim().toLowerCase()));
      // An author who has a staff account (matched by name) is assigned the story.
      const byName = Object.fromEntries((await staffUsers(st)).filter((u) => !u.disabled).map((u) => [u.name.trim().toLowerCase(), u.id]));
      const added = [], skipped = [];
      // A Series column files the story under that series (matched by name). Editors' new names start a new series.
      const seriesList = await allSeries(st);
      const seriesFor = async (name) => {
        name = clean(name, 200);
        if (!name) return "";
        const hit = seriesList.find((x) => x.title.trim().toLowerCase() === name.toLowerCase());
        if (hit) return hit.id;
        if (!CAN.manageSite(me)) return "";
        const r = await saveSeries(st, me, { title: name, status: "active" });
        if (r.series) { seriesList.push(r.series); return r.series.id; }
        return "";
      };
      for (const row of rows) {
        const title = clean(row.title, 300);
        if (!title) continue;
        if (have.has(title.toLowerCase())) { skipped.push(title + " (already in the newsroom)"); continue; }
        const r = await saveArticle(st, me, { title, section: row.section || "", contentType: row.contentType, publishAt: row.publishAt || "",
          planMonth: row.planMonth || "", feature: clean(row.feature, 120), topics: Array.isArray(row.topics) ? row.topics : [],
          author: clean(row.author, 200), notes: clean(row.notes, 2000), status: "planned", body: "",
          seriesId: await seriesFor(row.series), seriesPart: clean(row.seriesPart, 40),
          ...(byName[clean(row.author, 200).toLowerCase()] && CAN.editAnyArticle(me) ? { assignees: [byName[clean(row.author, 200).toLowerCase()]] } : {}) });
        if (r.error) skipped.push(title + " (" + r.error + ")"); else { added.push(title); have.add(title.toLowerCase()); }
      }
      return json({ added, skipped });
    }
    case "issues":
      return json({ issues: await allIssues(st) });
    case "saveIssues": {
      if (!CAN.manageSite(me)) return deny("change the issues and themes");
      const r = await saveIssues(st, b.issues);
      return json(r, r.error ? 400 : 200);
    }
    case "loadPlanning": {
      // The 14-title catalog, as private "Planned" records. Skips any title or link already in use.
      if (!CAN.publish(me)) return deny("load the planning catalog");
      const all = await allArticles(st);
      const added = [], skipped = [];
      for (const p of PLANNING) {
        const slugTaken = await st.get("slugs/" + p.slug, { type: "json" });
        if (slugTaken || all.some((a) => a.title.trim().toLowerCase() === p.title.toLowerCase())) { skipped.push(p.title); continue; }
        let seriesId = "";
        if (p.seriesTitle) {
          const found = (await allSeries(st)).find((s) => s.title === p.seriesTitle);
          seriesId = found ? found.id : (await saveSeries(st, me, { title: p.seriesTitle, status: "active" })).series.id;
        }
        const r = await saveArticle(st, me, { ...p, seriesId, status: "planned", body: "" });
        if (r.error) skipped.push(p.title + " (" + r.error + ")"); else added.push(p.title);
      }
      return json({ added, skipped });
    }
  }
  return json({ error: "Unknown action." }, 400);
};

async function staffUsers(st) {
  const { blobs } = await st.list({ prefix: "users/" });
  return (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean);
}

export const config = { path: "/api/articles" };
