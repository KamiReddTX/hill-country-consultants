// /api/site — the Website Editor (newsroom > Website). Every action is a POST with X-DBW: 1.
// Permissions are checked here, whatever the dashboard shows:
//   administrators   everything: drafts, publishing, rollback, new pages, menu, footer, colors and fonts, assets
//   editors          no access: they send website requests to an administrator or a designer
//   graphic designer drafts on the pages assigned to them, and assets; nothing else
//   everyone else    no access
import { store, json, clean, staff, CAN } from "../lib/core.mjs";
import { siteStore, cleanDoc, cleanGlobal, getPage, addRevision, listRevisions, createdPages, setCreatedLive, refreshGlobals, checkNewPath } from "../lib/site.mjs";


const GLOBALS = ["nav", "footer", "theme"];

async function siteList(req) {
  const r = await fetch(new URL("/_site/site.json", req.url));
  if (!r.ok) throw new Error("site.json missing");
  return r.json();
}

export default async (req, context) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const me = await staff(req, store("newsroom", context));
  if (!me) return json({ error: "Please sign in again." }, 401);
  if (!CAN.siteAssets(me)) return json({ error: "Your role doesn't include the Website Editor." }, 403);
  let b = {};
  try { b = await req.json(); } catch { return json({ error: "That did not arrive. Try again." }, 400); }
  const st = siteStore(context);
  const deny = (what) => json({ error: "Your role can't " + what + ". An administrator can." }, 403);
  const who = { by: me.id, byName: me.name };
  const site = await siteList(req);

  // Every page this person may see: the site's own pages plus pages made in the editor.
  async function allPages() {
    const base = site.pages.map((p) => ({ ...p, created: false }));
    const { blobs } = await st.list({ prefix: "page/" });
    const recs = (await Promise.all(blobs.map((x) => st.get(x.key, { type: "json" })))).filter(Boolean);
    const byKey = Object.fromEntries(recs.map((r) => [r.key, r]));
    const made = recs.filter((r) => r.created && !base.find((p) => p.key === r.key)).map((r) => ({ key: r.key, path: r.path, name: r.name, group: "Pages made in the editor", created: true }));
    return [...base, ...made].map((p) => {
      const r = byKey[p.key];
      return { ...p, hasDraft: !!r?.draft, draftAt: r?.draftAt || "", draftByName: r?.draftByName || "", published: !!r?.published,
        publishedAt: r?.publishedAt || "", canEdit: CAN.editSitePage(me, p.key) };
    }).filter((p) => p.canEdit || CAN.publishSite(me));
  }
  async function pageFor(key) {
    const k = clean(key, 80);
    const base = site.pages.find((p) => p.key === k);
    const rec = await getPage(st, k);
    if (!base && !rec?.created) return null;
    return { info: base || { key: k, path: rec.path, name: rec.name, group: "Pages made in the editor" }, rec: rec || { key: k, path: base.path, name: base.name } };
  }

  switch (b.action) {
    case "overview": {
      const g = {};
      if (CAN.siteGlobals(me)) for (const n of GLOBALS) g[n] = await st.get("global/" + n, { type: "json" });
      return json({ pages: await allPages(), defaults: { nav: site.nav, footer: site.footer }, globals: g,
        can: { publish: CAN.publishSite(me), globals: CAN.siteGlobals(me), createPages: CAN.publishSite(me) } });
    }

    case "get": {
      const p = await pageFor(b.key);
      if (!p || !CAN.editSitePage(me, p.info.key)) return json({ error: "That page isn't one you can edit." }, 404);
      return json({ page: { ...p.info, created: !!p.rec.created, draft: p.rec.draft || null, draftAt: p.rec.draftAt || "", draftByName: p.rec.draftByName || "",
        published: p.rec.published || null, publishedAt: p.rec.publishedAt || "", publishedByName: p.rec.publishedByName || "" } });
    }

    case "saveDraft": {
      const p = await pageFor(b.key);
      if (!p || !CAN.editSitePage(me, p.info.key)) return deny("change that page");
      if ((b.baseDraftAt || "") !== (p.rec.draftAt || "")) return json({ error: "Someone saved this page since you opened it. Reload it before saving so their changes aren't lost.", conflict: true }, 409);
      const r = cleanDoc(b.doc);
      if (r.error) return json(r, 400);
      const at = new Date().toISOString();
      await st.setJSON("page/" + p.info.key, { ...p.rec, key: p.info.key, path: p.info.path, name: p.info.name, draft: r.doc, draftAt: at, draftBy: me.id, draftByName: me.name });
      await addRevision(st, p.info.key, { doc: r.doc, kind: "draft", note: clean(b.note, 200), ...who });
      return json({ ok: true, draftAt: at, doc: r.doc });
    }

    case "discardDraft": {
      const p = await pageFor(b.key);
      if (!p || !CAN.editSitePage(me, p.info.key)) return deny("change that page");
      await st.setJSON("page/" + p.info.key, { ...p.rec, draft: null, draftAt: "", draftBy: "", draftByName: "" });
      return json({ ok: true });
    }

    case "publish": {
      if (!CAN.publishSite(me)) return deny("publish website changes");
      const p = await pageFor(b.key);
      if (!p) return json({ error: "That page could not be found." }, 404);
      if (!p.rec.draft) return json({ error: "There is no draft to publish. Save your changes as a draft first." }, 400);
      if ((b.baseDraftAt || "") !== (p.rec.draftAt || "")) return json({ error: "The draft changed since you previewed it. Reload and check it again before publishing.", conflict: true }, 409);
      const at = new Date().toISOString();
      await st.setJSON("page/" + p.info.key, { ...p.rec, published: p.rec.draft, publishedAt: at, publishedBy: me.id, publishedByName: me.name, draft: null, draftAt: "", draftBy: "", draftByName: "" });
      await st.setJSON("live/" + p.info.key, p.rec.draft);
      if (p.rec.created) await setCreatedLive(st, p.info.key, p.rec.path, true);
      await addRevision(st, p.info.key, { doc: p.rec.draft, kind: "publish", note: clean(b.note, 200), ...who });
      return json({ ok: true, publishedAt: at });
    }

    case "revisions": {
      const key = clean(b.key, 80);
      if (GLOBALS.includes(key.replace(/^_/, "")) && key.startsWith("_")) { if (!CAN.siteGlobals(me)) return deny("see those versions"); }
      else { const p = await pageFor(key); if (!p || !CAN.editSitePage(me, p.info.key)) return deny("see that page's versions"); }
      return json({ revisions: await listRevisions(st, key) });
    }

    case "revision": {
      const key = clean(b.key, 80);
      if (key.startsWith("_")) { if (!CAN.siteGlobals(me)) return deny("see those versions"); }
      else { const p = await pageFor(key); if (!p || !CAN.editSitePage(me, p.info.key)) return deny("see that page's versions"); }
      const r = await st.get("rev/" + key + "/" + clean(b.at, 40), { type: "json" });
      return r ? json({ revision: r }) : json({ error: "That version could not be found." }, 404);
    }

    case "rollback": {
      // Put an earlier version back on the live site, at once. The current draft is left alone.
      if (!CAN.publishSite(me)) return deny("roll back the live site");
      const key = clean(b.key, 80);
      const r = await st.get("rev/" + key + "/" + clean(b.at, 40), { type: "json" });
      if (!r) return json({ error: "That version could not be found." }, 404);
      const at = new Date().toISOString();
      if (key.startsWith("_")) {
        const n = key.slice(1);
        if (!GLOBALS.includes(n)) return json({ error: "Unknown setting." }, 400);
        const g = (await st.get("global/" + n, { type: "json" })) || {};
        await st.setJSON("global/" + n, { ...g, published: r.doc, publishedAt: at, publishedByName: me.name });
        await refreshGlobals(st);
      } else {
        const p = await pageFor(key);
        if (!p) return json({ error: "That page could not be found." }, 404);
        await st.setJSON("page/" + key, { ...p.rec, published: r.doc, publishedAt: at, publishedBy: me.id, publishedByName: me.name });
        await st.setJSON("live/" + key, r.doc);
        if (p.rec.created) await setCreatedLive(st, key, p.rec.path, true);
      }
      await addRevision(st, key, { doc: r.doc, kind: "rollback", note: "Back to the version of " + r.at, ...who });
      return json({ ok: true });
    }

    case "resetPage": {
      // Take every published edit off a site page: it shows exactly as the code builds it again.
      if (!CAN.publishSite(me)) return deny("change the live site");
      const p = await pageFor(b.key);
      if (!p || p.rec.created) return json({ error: "Only the site's own pages can be reset. Unpublish a page made in the editor instead." }, 400);
      await st.setJSON("page/" + p.info.key, { ...p.rec, published: null, publishedAt: "", publishedByName: "" });
      await st.delete("live/" + p.info.key);
      await addRevision(st, p.info.key, { doc: { sections: [] }, kind: "reset", note: "Back to the site's original page", ...who });
      return json({ ok: true });
    }

    case "createPage": {
      if (!CAN.publishSite(me)) return deny("add pages");
      const existing = [...site.pages, ...(await allPages()).filter((x) => x.created)];
      const c = checkNewPath(b.path, existing);
      if (c.error) return json(c, 400);
      if (await getPage(st, c.key)) return json({ error: "That address is already used by the site. Choose another." }, 400);
      const name = clean(b.name, 80);
      if (!name) return json({ error: "Name the page." }, 400);
      const r = cleanDoc({ ...(b.doc || {}), title: b.doc?.title || name + " \u00b7 DBW News" });
      if (r.error) return json(r, 400);
      if (r.doc.sections.some((s) => s.source !== "custom")) return json({ error: "A new page's sections must be copies." }, 400);
      const at = new Date().toISOString();
      await st.setJSON("page/" + c.key, { key: c.key, path: c.path, name, created: true, template: clean(b.template, 80), draft: r.doc, draftAt: at, draftBy: me.id, draftByName: me.name, published: null });
      await addRevision(st, c.key, { doc: r.doc, kind: "draft", note: "Page created", ...who });
      return json({ ok: true, key: c.key, path: c.path });
    }

    case "unpublishPage": {
      if (!CAN.publishSite(me)) return deny("take pages down");
      const p = await pageFor(b.key);
      if (!p?.rec.created) return json({ error: "Only pages made in the editor can be taken down. A site page can be reset instead." }, 400);
      await st.setJSON("page/" + p.info.key, { ...p.rec, published: null, publishedAt: "" });
      await st.delete("live/" + p.info.key);
      await setCreatedLive(st, p.info.key, p.rec.path, false);
      return json({ ok: true });
    }

    case "deletePage": {
      if (!CAN.publishSite(me)) return deny("delete pages");
      const p = await pageFor(b.key);
      if (!p?.rec.created) return json({ error: "Only pages made in the editor can be deleted." }, 400);
      if (p.rec.published) return json({ error: "Take the page down first, then delete it." }, 400);
      await st.delete("page/" + p.info.key);
      return json({ ok: true });
    }

    case "saveGlobal": case "publishGlobal": case "discardGlobal": {
      if (!CAN.siteGlobals(me)) return deny("change the menu, footer, colors or fonts");
      const n = clean(b.name, 20);
      if (!GLOBALS.includes(n)) return json({ error: "Unknown setting." }, 400);
      const g = (await st.get("global/" + n, { type: "json" })) || {};
      const at = new Date().toISOString();
      if (b.action === "discardGlobal") { await st.setJSON("global/" + n, { ...g, draft: null, draftAt: "" }); return json({ ok: true }); }
      if (b.action === "saveGlobal") {
        const r = cleanGlobal(n, b.doc);
        if (r.error) return json(r, 400);
        await st.setJSON("global/" + n, { ...g, draft: r.doc, draftAt: at, draftByName: me.name });
        await addRevision(st, "_" + n, { doc: r.doc, kind: "draft", ...who });
        return json({ ok: true, draftAt: at, doc: r.doc });
      }
      if (!g.draft) return json({ error: "There is no draft to publish. Save it as a draft first." }, 400);
      await st.setJSON("global/" + n, { ...g, published: g.draft, publishedAt: at, publishedByName: me.name, draft: null, draftAt: "" });
      await refreshGlobals(st);
      await addRevision(st, "_" + n, { doc: g.draft, kind: "publish", ...who });
      return json({ ok: true, publishedAt: at });
    }

    case "resetGlobal": {
      if (!CAN.siteGlobals(me)) return deny("change the menu, footer, colors or fonts");
      const n = clean(b.name, 20);
      if (!GLOBALS.includes(n)) return json({ error: "Unknown setting." }, 400);
      const g = (await st.get("global/" + n, { type: "json" })) || {};
      await st.setJSON("global/" + n, { ...g, published: null, publishedAt: "" });
      await refreshGlobals(st);
      await addRevision(st, "_" + n, { doc: null, kind: "reset", note: "Back to the site's original", ...who });
      return json({ ok: true });
    }

    case "assets":
      return json({ assets: (await st.get("assets", { type: "json" })) || [] });

    case "addAsset": {
      // The file itself is uploaded through /api/media first; this files it in the library.
      const id = clean(b.id, 40);
      const meta = await store("newsroom", context).get("media-meta/" + id, { type: "json" });
      if (!meta || meta.kind !== "image") return json({ error: "Upload the image first." }, 400);
      const list = (await st.get("assets", { type: "json" })) || [];
      if (!list.find((a) => a.id === id)) list.unshift({ id, url: "/api/media/" + id, name: clean(b.name, 120) || meta.name, alt: clean(b.alt, 300), by: me.name, at: new Date().toISOString() });
      await st.setJSON("assets", list.slice(0, 2000));
      return json({ assets: list });
    }

    case "updateAsset": {
      const list = (await st.get("assets", { type: "json" })) || [];
      const a = list.find((x) => x.id === clean(b.id, 40));
      if (!a) return json({ error: "That image isn't in the library." }, 404);
      a.alt = clean(b.alt, 300); a.name = clean(b.name, 120) || a.name;
      await st.setJSON("assets", list);
      return json({ assets: list });
    }

    case "removeAsset": {
      if (!CAN.publishSite(me)) return deny("remove images from the library");
      const list = ((await st.get("assets", { type: "json" })) || []).filter((x) => x.id !== clean(b.id, 40));
      await st.setJSON("assets", list);
      return json({ assets: list });
    }
  }
  return json({ error: "Unknown action." }, 400);
};

export const config = { path: "/api/site" };

