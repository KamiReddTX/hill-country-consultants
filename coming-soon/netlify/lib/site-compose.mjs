// The Website Editor's page assembly. One file, used in three places so they always agree:
//   netlify/edge-functions/site.js  applies published edits as each page is served
//   public/site-compose.mjs          (a copy made by build.py) the editor's desktop and phone previews
//   the tests
// Plain JavaScript: no Node or browser APIs.
//
// Every page the site serves marks three regions (build.py writes the markers):
//   <!--site:nav--> ... <!--/site:nav-->      the header and menu
//   <!--site:body--> ... <!--/site:body-->    the page itself: blocks above <main>, then <main>'s sections
//   <!--site:footer--> ... <!--/site:footer-->
// A page's sections are the top-level elements of the body region ("top" zone) and of <main>
// ("main" zone). A saved page document lists sections in order; each is either "live" (taken from
// the page as the site serves it, so forms and automatic newsroom lists stay current) or "custom"
// (edited HTML). Forms are never stored: a custom section holds <div data-site-form="name"></div>
// and the live form is put back when the page is assembled.

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea"]);
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/g;

/** The top-level elements of an HTML fragment: [{ start, end, tag, open }]. Text between them is ignored. */
export function topLevel(html) {
  const out = []; let depth = 0, cur = null, m;
  const re = new RegExp(TAG.source, "g");
  while ((m = re.exec(html))) {
    if (m[0].startsWith("<!--")) continue;
    const closing = m[1] === "/", tag = m[2].toLowerCase(), self = m[4] === "/" || VOID.has(tag);
    if (!closing) {
      if (depth === 0) cur = { start: m.index, tag, open: m[0] };
      if (RAW.has(tag)) {
        const close = html.toLowerCase().indexOf("</" + tag, re.lastIndex);
        re.lastIndex = close < 0 ? html.length : html.indexOf(">", close) + 1;
        if (depth === 0) { cur.end = re.lastIndex; out.push(cur); cur = null; }
        continue;
      }
      if (self) { if (depth === 0) { cur.end = re.lastIndex; out.push(cur); cur = null; } continue; }
      depth++;
    } else {
      depth = Math.max(0, depth - 1);
      if (depth === 0 && cur) { cur.end = re.lastIndex; out.push(cur); cur = null; }
    }
  }
  return out;
}

const attr = (open, name) => { const m = new RegExp("\\s" + name + '="([^"]*)"', "i").exec(open); return m ? m[1] : ""; };
const slug = (s) => String(s).toLowerCase().replace(/&[a-z#0-9]+;/g, "").replace(/<[^>]*>/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** Plain text of a fragment (for labels and checks). */
export function textOf(html) {
  return String(html || "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&rsquo;|&#8217;/g, "\u2019").replace(/&ldquo;|&rdquo;/g, "\"")
    .replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
}

function sectionId(open, html, zone, index, seen) {
  let id = attr(open, "data-s") || attr(open, "id");
  if (!id) { const h = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html); id = h ? slug(h[1]) : ""; }
  if (!id) id = zone + "-" + index;
  id = id.toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 60) || zone + "-" + index;
  let n = 2, base = id;
  while (seen.has(id)) id = base + "-" + n++;
  seen.add(id);
  return id;
}

/** Split a served page into its parts. Returns null if the page has no editable region. */
export function parsePage(html) {
  const A = "<!--site:body-->", Z = "<!--/site:body-->";
  const a = html.indexOf(A), b = html.indexOf(Z, a);
  if (a < 0 || b < 0) return null;
  const body = html.slice(a + A.length, b);
  const seen = new Set(), sections = [];
  let mainOpen = '<main id="main">';
  topLevel(body).forEach((t, i) => {
    const h = body.slice(t.start, t.end);
    if (t.tag === "main") {
      mainOpen = t.open;
      const inner = h.slice(t.open.length, h.toLowerCase().lastIndexOf("</main>"));
      topLevel(inner).forEach((c, j) => {
        const ch = inner.slice(c.start, c.end);
        sections.push({ id: sectionId(c.open, ch, "main", j, seen), zone: "main", html: ch });
      });
    } else {
      sections.push({ id: sectionId(t.open, h, "top", i, seen), zone: "top", html: h });
    }
  });
  return { before: html.slice(0, a + A.length), after: html.slice(b), mainOpen, sections };
}

/** Sections filled in by the newsroom or a script: they can move or hide, but not be edited here. */
export function isAutomatic(html) {
  return /\sdata-(history|newshome|future|list|vdirectory|filters)\b|class="(issues|strip)[\s"]/.test(html);
}
/** The names of the forms in a fragment, in order (unnamed forms get "form-1", "form-2"...). */
export function formNames(html) {
  const out = []; let n = 0;
  String(html).replace(/<form\b([^>]*)>/gi, (m, a) => { out.push(attr(" " + a, "name") || "form-" + ++n); return m; });
  return out;
}
/** Forms out, placeholders in: what a custom section stores. */
export function stripForms(html) {
  let n = 0;
  return String(html).replace(/<form\b([^>]*)>[\s\S]*?<\/form>/gi, (m, a) => {
    const name = attr(" " + a, "name") || "form-" + ++n;
    return '<div data-site-form="' + name + '"></div>';
  });
}
function liveForms(sections) {
  const map = new Map();
  for (const s of sections) {
    let n = 0;
    String(s.html).replace(/<form\b([^>]*)>[\s\S]*?<\/form>/gi, (m, a) => { const name = attr(" " + a, "name") || "form-" + ++n; if (!map.has(name)) map.set(name, m); return m; });
  }
  return map;
}
function restoreForms(html, forms) {
  return String(html).replace(/<div data-site-form="([^"]*)"><\/div>/g, (m, name) => forms.get(name) || "");
}

export const LAYOUT = {
  width: { normal: "", narrow: "lay-narrow", wide: "lay-wide" },
  bg: { none: "", cream: "lay-bg-cream", dark: "lay-bg-dark", gold: "lay-bg-gold" },
  align: { left: "", center: "lay-center" },
  space: { normal: "", compact: "lay-compact", roomy: "lay-roomy" },
};
function applyLayout(html, layout) {
  if (!layout) return html;
  const cls = ["width", "bg", "align", "space"].map((k) => LAYOUT[k][layout[k]] || "").filter(Boolean).join(" ");
  if (!cls) return html;
  return html.replace(/^<([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*?)(\/?)>/, (m, tag, attrs, slash) => {
    if (/\sclass="/i.test(attrs)) return "<" + tag + attrs.replace(/\sclass="([^"]*)"/i, (x, c) => ' class="' + (c + " " + cls).trim() + '"') + slash + ">";
    return "<" + tag + attrs + ' class="' + cls + '"' + slash + ">";
  });
}

/** The page's sections in document order, as they would be served (hidden ones included, marked). */
export function resolveSections(parsed, doc) {
  const live = new Map(parsed.sections.map((s) => [s.id, s]));
  const forms = liveForms(parsed.sections);
  const used = new Set(), out = [];
  for (const s of (doc && doc.sections) || []) {
    if (used.has(s.id)) continue;
    let h;
    if (s.source === "custom") h = restoreForms(s.html || "", forms);
    else { const l = live.get(s.id); if (!l) continue; h = l.html; }
    used.add(s.id);
    out.push({ ...s, zone: s.zone === "top" ? "top" : "main", html: h });
  }
  // Sections the site has that the document doesn't mention (added in code later) keep their place at the end.
  for (const l of parsed.sections) if (!used.has(l.id)) out.push({ id: l.id, zone: l.zone, source: "live", html: l.html, added: true });
  return out;
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderBody(parsed, doc) {
  const top = [], main = [];
  for (const s of resolveSections(parsed, doc)) {
    if (s.hidden) continue;
    (s.zone === "top" ? top : main).push(applyLayout(s.html, s.layout));
  }
  return "\n" + top.join("\n") + "\n" + parsed.mainOpen + "\n" + main.join("\n") + "\n</main>\n";
}

/** The header and menu, in the same markup build.py writes. */
const abs = (h) => String(h || "").replace(/^(?![a-z][a-z0-9+.-]*:|\/|#)/i, "/");
export function renderNav(nav, path) {
  const here = normPath(path);
  const current = (l) => normPath(abs(l.href)) === here || (l.also || []).some((a) => normPath(a) === here);
  const links = (nav.links || []).map((l) => '<a href="' + esc(abs(l.href)) + '"' + (current(l) ? ' aria-current="page"' : "") + ">" + esc(l.label) + "</a>").join("");
  return '<header class="bar dark">\n  <div class="bar__in bar__in--three">\n    <a class="bar__give" href="' + esc(abs(nav.support?.href || "/donate")) + '">' + esc(nav.support?.label || "Support DBW") + "</a>\n" +
    '    <a class="bar__brand" href="/"><img src="/dbw-news-seal-64.png" alt="" width="36" height="36">DBW News</a>\n' +
    '    <details class="menu">\n      <summary class="menu__btn"><span class="menu__icon" aria-hidden="true"></span>Menu</summary>\n' +
    '      <nav class="menu__list" aria-label="Site menu">' + links + "</nav>\n    </details>\n  </div>\n" +
    '  <nav class="tabs" aria-label="Site">' + links + "</nav>\n</header>\n";
}
/** The footer, in the same markup build.py writes. */
export function renderFooter(f) {
  // Older customized footers predate the library. Preserve their links and order.
  const path = "/surveys-downloadables";
  const current = (f.groups || []).slice();
  if (!current.some(g => (g.links || []).some(l => normPath(abs(l.href)) === path))) {
    const i = Math.min(1,Math.max(0,current.length-1));
    const group = current[i] || {label:"Reader resources"};
    current[i] = {...group,links:[{label:"Surveys & Downloadables",href:path},...(group.links || [])]};
  }
  const groups = current.map((g, i) => '    <nav class="foot__links' + (i === (current.length - 1) ? " foot__links--social" : "") + '" aria-label="' + esc(g.label) + '">\n' +
    (g.links || []).map((l) => '      <a href="' + esc(abs(l.href)) + '"' + (l.newTab ? ' target="_blank"' : "") + (/^https?:/.test(l.href) ? ' rel="noopener"' : "") + ">" + esc(l.label) + "</a>").join("\n") + "\n    </nav>\n").join("");
  const email = f.email || "info@dbw-news.com", phone = f.phone || "";
  return '<footer class="dark">\n  <div class="foot">\n    <strong>' + esc(f.name || "DBW News") + "</strong>\n" + groups +
    "    " + esc(f.legal || "") + "\n" +
    '    <div class="foot__row">\n      <span><a href="mailto:' + esc(email) + '">' + esc(email) + "</a>" +
    (phone ? ' &middot; <a href="tel:' + esc(phone.replace(/[^\d+]/g, "").replace(/^(?!\+)/, "+1")) + '">' + esc(phone) + "</a>" : "") + "</span>\n" +
    '      <a class="foot__staff" href="/employee-portal.html" rel="nofollow">Employee Portal</a>\n    </div>\n  </div>\n</footer>\n';
}

export const FONTS = {
  serif: ["Newsreader", "Playfair Display", "Libre Baskerville", "Lora", "DM Serif Display", "Merriweather"],
  sans: ["Archivo", "Poppins", "Inter", "Work Sans", "Montserrat", "Source Sans 3"],
};
export const COLORS = ["red", "ink", "gold", "paper", "cream"];
/** Colors and fonts, as CSS that overrides the site's defaults. */
export function themeCSS(t) {
  const v = [];
  for (const k of COLORS) if (/^#[0-9a-fA-F]{6}$/.test(t?.colors?.[k] || "")) v.push("--" + k + ":" + t.colors[k]);
  if (FONTS.serif.includes(t?.fonts?.serif)) v.push('--serif:"' + t.fonts.serif + '",Georgia,serif');
  if (FONTS.sans.includes(t?.fonts?.sans)) v.push('--sans:"' + t.fonts.sans + '",Helvetica,Arial,sans-serif');
  // Newsreader and Archivo already load with every page; any other choice loads from Google Fonts.
  const fams = [t?.fonts?.serif, t?.fonts?.sans].filter((f) => f && f !== "Newsreader" && f !== "Archivo" && (FONTS.serif.includes(f) || FONTS.sans.includes(f)));
  const link = fams.length ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?' + fams.map((f) => "family=" + f.replace(/ /g, "+") + ":wght@400;600;700").join("&") + '&display=swap">' : "";
  return v.length ? link + '<style id="site-theme">:root{' + v.join(";") + "}</style>" : link;
}

export function normPath(p) {
  let s = String(p || "/").split(/[?#]/)[0];
  if (!s.startsWith("/")) s = "/" + s;
  s = s.replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/\/+$/, "");
  return s || "/";
}
/** The page key for an address: "/" -> "home", "/about.html" -> "about". */
export function pageKey(path) {
  const p = normPath(path);
  return p === "/" ? "home" : p.slice(1).replace(/\//g, "__");
}

function replaceRegion(html, name, content) {
  const A = "<!--site:" + name + "-->", Z = "<!--/site:" + name + "-->";
  const a = html.indexOf(A), b = html.indexOf(Z, a);
  return a < 0 || b < 0 ? html : html.slice(0, a + A.length) + "\n" + content + html.slice(b);
}
function setMeta(html, doc, path) {
  let out = html;
  if (doc.title) {
    out = out.replace(/<title>[\s\S]*?<\/title>/i, "<title>" + esc(doc.title) + "</title>")
      .replace(/(<meta property="og:title" content=")[^"]*(")/i, "$1" + esc(doc.title) + "$2");
  }
  if (doc.description) {
    out = out.replace(/(<meta name="description" content=")[^"]*(")/i, "$1" + esc(doc.description) + "$2")
      .replace(/(<meta property="og:description" content=")[^"]*(")/i, "$1" + esc(doc.description) + "$2");
  }
  if (doc.image) out = out.replace(/(<meta property="og:image" content=")[^"]*(")/i, "$1" + esc(/^\//.test(doc.image) ? "https://dbw-news.com" + doc.image : doc.image) + "$2");
  return out;
}

/**
 * Apply edits to a page as the site serves it.
 * docs: { page?, nav?, footer?, theme? } (any may be missing).
 */
export function compose(html, docs, path) {
  let out = html;
  if (docs.page) {
    const parsed = parsePage(out);
    if (parsed) out = parsed.before + renderBody(parsed, docs.page) + parsed.after;
    out = setMeta(out, docs.page, path);
  }
  if (docs.nav) out = replaceRegion(out, "nav", renderNav(docs.nav, path));
  if (docs.footer) out = replaceRegion(out, "footer", renderFooter(docs.footer));
  if (docs.theme) { const css = themeCSS(docs.theme); if (css) out = out.replace("</head>", css + "\n</head>"); }
  return out;
}

/** A page made in the editor: the site's page shell filled with the document. */
export function newPageShell(template, doc, path) {
  const url = "https://dbw-news.com" + normPath(path);
  return template.replaceAll("%%TITLE%%", esc(doc.title || "DBW News")).replaceAll("%%DESCRIPTION%%", esc(doc.description || ""))
    .replaceAll("%%CANONICAL%%", url).replaceAll("%%IMAGE%%", "https://dbw-news.com/dbw-news-seal-512.png").replaceAll("%%ROBOTS%%", "index, follow")
    .replace("<!--MAIN-->", '<main id="main"></main>')
    .replace(/(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#|%%)/gi, '$1="/');
}
