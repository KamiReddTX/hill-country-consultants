// The Website Editor's records (store "site"; a separate sandbox store on every other deploy).
//   page/<key>        { key, path, name, group, created, draft, draftAt, draftBy, published, publishedAt, publishedBy }
//   global/<name>     nav | footer | theme: { draft, draftAt, draftBy, published, publishedAt, publishedBy }
//   rev/<key>/<at>    one saved version: { doc, at, by, byName, kind: draft|publish|rollback|reset, note }
//   live/<key>        what the edge function applies to a page: the published document
//   live/_globals     { nav, footer, theme } as published
//   live/_created     [{ key, path }]: pages made in the editor, served by the edge function
//   assets            [{ id, url, name, alt, by, at }]: the graphic asset library (files live in /api/media)
// Nothing here touches the newsroom's articles, issues, history or forms.
import sanitizeHtml from "sanitize-html";
import { store, clean } from "./core.mjs";
import { LAYOUT, FONTS, COLORS, pageKey, normPath } from "./site-compose.mjs";

export const siteStore = (context) => store("site", context);
const REV_KEEP = 60;
const now = () => new Date().toISOString();

/* ---------------- cleaning what the editor sends ---------------- */

export function safeHref(h) {
  const s = clean(h, 600);
  if (!s) return "";
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return ""; // javascript:, data:, ...
  return s.startsWith("//") ? "" : s;
}

const TAGS = ["section", "div", "header", "footer", "article", "aside", "nav", "main", "h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "img", "picture", "source",
  "figure", "figcaption", "ul", "ol", "li", "dl", "dt", "dd", "strong", "em", "b", "i", "u", "s", "small", "sup", "sub", "br", "hr", "span", "blockquote", "cite", "q",
  "details", "summary", "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "abbr", "time", "mark", "address"];
const STYLE_OK = {
  "text-align": [/^(left|right|center|justify)$/], color: [/^#[0-9a-f]{3,8}$/i, /^var\(--[a-z0-9-]+\)$/], "background-color": [/^#[0-9a-f]{3,8}$/i, /^var\(--[a-z0-9-]+\)$/],
  "margin-top": [/^\d{1,3}(px|em|rem)$/], "margin-bottom": [/^\d{1,3}(px|em|rem)$/], "max-width": [/^\d{1,4}(px|ch|%)$/], "font-size": [/^\d{1,2}(px|rem|em)$/],
};

/** A section's HTML as the editor may store it: no scripts, styles, frames or form fields. */
export function cleanSectionHtml(html) {
  return sanitizeHtml(String(html || "").slice(0, 150000), {
    allowedTags: TAGS,
    allowedAttributes: {
      "*": ["class", "id", "title", "role", "hidden", "lang", "dir", "style", "aria-*", "data-*"],
      a: ["href", "target", "rel", "download"],
      img: ["src", "srcset", "sizes", "alt", "width", "height", "loading", "decoding"],
      source: ["srcset", "type", "media"], time: ["datetime"], td: ["colspan", "rowspan"], th: ["colspan", "rowspan", "scope"], details: ["open"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"], source: ["http", "https"] },
    allowProtocolRelative: false,
    allowedStyles: { "*": STYLE_OK },
    transformTags: {
      a: (tag, attribs) => (attribs.target === "_blank" ? { tagName: "a", attribs: { ...attribs, rel: "noopener" } } : { tagName: tag, attribs }),
    },
    exclusiveFilter: (frame) => frame.tag === "div" && frame.attribs["data-site-form"] !== undefined && !/^[\w-]{1,60}$/.test(frame.attribs["data-site-form"]),
  }).trim();
}

const ID = /^[a-z0-9_-]{1,60}$/;
/** A page document from the editor, cleaned. Returns { doc } or { error }. */
export function cleanDoc(input) {
  const d = input && typeof input === "object" ? input : {};
  const sections = Array.isArray(d.sections) ? d.sections : [];
  if (sections.length > 120) return { error: "A page can hold up to 120 sections." };
  const seen = new Set(), out = [];
  for (const s of sections) {
    const id = clean(s?.id, 60).toLowerCase();
    if (!ID.test(id) || seen.has(id)) return { error: "Two sections share a name, or one has none. Reload the page editor." };
    seen.add(id);
    const sec = { id, zone: s.zone === "top" ? "top" : "main", source: s.source === "custom" ? "custom" : "live", hidden: !!s.hidden };
    if (sec.source === "custom") {
      sec.html = cleanSectionHtml(s.html);
      if (!sec.html) return { error: "One section is empty. Remove it or add something to it." };
    }
    const lay = {};
    for (const k of Object.keys(LAYOUT)) if (s.layout && LAYOUT[k][s.layout[k]] && s.layout[k] !== "normal" && s.layout[k] !== "none" && s.layout[k] !== "left") lay[k] = s.layout[k];
    if (Object.keys(lay).length) sec.layout = lay;
    const label = clean(s.label, 80);
    if (label) sec.label = label;
    out.push(sec);
  }
  const image = safeHref(d.image);
  return { doc: { title: clean(d.title, 200), description: clean(d.description, 400), ...(image ? { image } : {}), sections: out } };
}

function cleanLinks(list, max) {
  return (Array.isArray(list) ? list : []).slice(0, max).map((l) => ({ label: clean(l?.label, 80), href: safeHref(l?.href), ...(l?.newTab ? { newTab: true } : {}),
    ...(Array.isArray(l?.also) ? { also: l.also.map((x) => clean(x, 120)).filter(Boolean).slice(0, 20) } : {}) })).filter((l) => l.label && l.href);
}
export function cleanGlobal(name, d) {
  d = d && typeof d === "object" ? d : {};
  if (name === "nav") {
    const links = cleanLinks(d.links, 10);
    if (!links.length) return { error: "The menu needs at least one link." };
    return { doc: { links, support: { label: clean(d.support?.label, 40) || "Support DBW", href: safeHref(d.support?.href) || "/donate" } } };
  }
  if (name === "footer") {
    const groups = (Array.isArray(d.groups) ? d.groups : []).slice(0, 6).map((g) => ({ label: clean(g?.label, 80) || "Links", links: cleanLinks(g?.links, 20) })).filter((g) => g.links.length);
    const email = clean(d.email, 200);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Check the footer email address." };
    return { doc: { name: clean(d.name, 80) || "DBW News", groups, legal: clean(d.legal, 1500), email: email || "info@dbw-news.com", phone: clean(d.phone, 40) } };
  }
  if (name === "theme") {
    const colors = {};
    for (const k of COLORS) { const v = clean(d.colors?.[k], 7); if (/^#[0-9a-fA-F]{6}$/.test(v)) colors[k] = v; }
    const fonts = {};
    if (FONTS.serif.includes(d.fonts?.serif)) fonts.serif = d.fonts.serif;
    if (FONTS.sans.includes(d.fonts?.sans)) fonts.sans = d.fonts.sans;
    return { doc: { colors, fonts } };
  }
  return { error: "Unknown setting." };
}

/* ---------------- pages ---------------- */

// Addresses a new page may not take: everything the site, the newsroom and the functions already use.
const RESERVED = /^\/(surveys-downloadables|api|articles|series|volunteer|staff|newsroom|page-template|history|history-desk|covers|vendor|_site|search|sitemap|robots|404|index)(\/|$|\.)/;
export function checkNewPath(path, existing) {
  const p = normPath(path);
  if (!/^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(p)) return { error: "Use lowercase letters, numbers and dashes for the address, like /our-team." };
  if (RESERVED.test(p) || existing.some((x) => normPath(x.path) === p)) return { error: "That address is already used by the site. Choose another." };
  return { path: p, key: pageKey(p) };
}

export async function getPage(st, key) {
  return st.get("page/" + key, { type: "json" });
}

export async function addRevision(st, key, rev) {
  const at = now();
  await st.setJSON("rev/" + key + "/" + at, { ...rev, at });
  const { blobs } = await st.list({ prefix: "rev/" + key + "/" });
  const keys = blobs.map((b) => b.key).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - REV_KEEP))) await st.delete(k);
  return at;
}
export async function listRevisions(st, key) {
  const { blobs } = await st.list({ prefix: "rev/" + key + "/" });
  const out = await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })));
  return out.filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : -1)).map((r) => ({ at: r.at, by: r.byName || "", kind: r.kind, note: r.note || "", sections: r.doc?.sections?.length ?? null }));
}

export async function createdPages(st) {
  return (await st.get("live/_created", { type: "json" })) || [];
}
export async function setCreatedLive(st, key, path, on) {
  const list = (await createdPages(st)).filter((x) => x.key !== key);
  if (on) list.push({ key, path });
  await st.setJSON("live/_created", list);
}
export async function refreshGlobals(st) {
  const g = {};
  for (const n of ["nav", "footer", "theme"]) {
    const r = await st.get("global/" + n, { type: "json" });
    if (r?.published) g[n] = r.published;
  }
  await st.setJSON("live/_globals", g);
}
