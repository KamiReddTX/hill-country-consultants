/* The Website Editor (newsroom > Website): pages, sections, menu, footer, colors, fonts and images.
   Previews are put together here with the same code the live site uses (site-compose.mjs), so what
   you see in Desktop and Phone preview is what publishing puts on dbw-news.com.
   Every permission is checked again on the server (/api/site); this screen only hides what a role can't do. */
import { parsePage, compose, resolveSections, isAutomatic, stripForms, formNames, textOf, newPageShell, LAYOUT, FONTS, COLORS, normPath } from "./site-compose.mjs";

let X; // helpers from newsroom.js: h, api, upload, shrink, toast, field, select, ME, setDirty
const SITE = { json: null };
const siteJson = () => SITE.json ? Promise.resolve(SITE.json) : fetch("/_site/site.json", { cache: "no-store" }).then((r) => r.json()).then((d) => (SITE.json = d));
const uid = () => "s-" + Math.random().toString(36).slice(2, 9);
const fmt = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");
const DEFAULT_THEME = { ink: "#14110F", red: "#A5152A", gold: "#C9A24A", paper: "#FBFAF8", cream: "#F4F1EA" };
const COLOR_NAMES = { ink: "Ink (text and dark bands)", red: "Red (links and buttons)", gold: "Gold (accents)", paper: "Paper (page background)", cream: "Cream (light bands and the menu text)" };
const LAYOUT_NAMES = {
  width: [["normal", "Normal width"], ["narrow", "Narrow (easier reading)"], ["wide", "Full width"]],
  bg: [["none", "No background"], ["cream", "Cream band"], ["dark", "Dark band"], ["gold", "Gold-edged box"]],
  align: [["left", "Aligned left"], ["center", "Centered"]],
  space: [["normal", "Normal spacing"], ["compact", "Less space above"], ["roomy", "More space above"]],
};

/* ---------- section templates ---------- */
const PH = (cap) => '<figure class="ph" data-placeholder><div class="ph__box">Photo to come</div><figcaption>' + (cap || "Caption for the photo") + "</figcaption></figure>";
export const TEMPLATES = [
  ["Text", "A heading and paragraphs.", '<section class="sec"><h2>New heading</h2><p>Write the text here.</p></section>'],
  ["Text with a button", "A heading, a paragraph and one button.", '<section class="sec"><h2>New heading</h2><p>Write the text here.</p><p><a class="btn" href="/donate">Button text</a></p></section>'],
  ["Photo with a caption", "One photo across the column. Starts as a placeholder until you upload the photo.", '<section class="sec"><h2>New heading</h2>' + PH() + "</section>"],
  ["Photo beside text", "A photo on one side, text on the other (stacked on phones).", '<section class="sec"><div class="ed-media">' + PH() + '<div><h2>New heading</h2><p>Write the text here.</p><p><a class="btn btn--ink" href="/about">Button text</a></p></div></div></section>'],
  ["Two columns", "Two blocks of text side by side (stacked on phones).", '<section class="sec"><h2>New heading</h2><div class="ed-cols"><div><h3>First column</h3><p>Text.</p></div><div><h3>Second column</h3><p>Text.</p></div></div></section>'],
  ["Link tiles", "The site's tile buttons, like the home page's Get Involved row.", '<section class="sec"><h2>New heading</h2><ul class="tiles"><li><a class="tile" href="/magazine"><span class="tile__label">Small label</span><span class="tile__name">Tile name</span></a></li><li><a class="tile" href="/about"><span class="tile__label">Small label</span><span class="tile__name">Tile name</span></a></li><li><a class="tile tile--gold" href="/donate"><span class="tile__label">Small label</span><span class="tile__name">Tile name</span></a></li></ul></section>'],
  ["Call to action box", "A boxed message with a button.", '<section class="sec"><div class="formbox ed-cta"><h2>New heading</h2><p>Write the message here.</p><p><a class="btn" href="/donate">Button text</a></p></div></section>'],
  ["Quote", "A pull quote with the speaker's name.", '<section class="sec"><blockquote class="ed-quote"><p>&ldquo;The quote goes here.&rdquo;</p><cite>Name, title</cite></blockquote></section>'],
  ["Questions and answers", "Questions that open to show the answer.", '<section class="sec"><h2>Questions</h2><details class="ed-qa"><summary>The question</summary><p>The answer.</p></details><details class="ed-qa"><summary>Another question</summary><p>The answer.</p></details></section>'],
  ["Photo placeholder", "A space for a photo you will upload later. Hidden on the live site until a photo is in it.", '<section class="sec">' + PH() + "</section>"],
  ["Divider", "A thin line between sections.", '<hr class="ed-rule">'],
];

/* ---------- small DOM helpers ---------- */
function btn(text, on, cls, extra) { return X.h("button", Object.assign({ type: "button", class: cls || "linkbtn", text, onclick: on }, extra || {})); }
function pill(text, cls) { return X.h("span", { class: "nr__pill " + (cls || ""), text }); }
function modal(title, body, onClose) {
  const box = X.h("div", { class: "se__modal", role: "dialog", "aria-modal": "true", "aria-label": title });
  const close = () => { box.remove(); document.removeEventListener("keydown", esc); onClose && onClose(); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", esc);
  box.appendChild(X.h("div", { class: "se__modalin" }, [X.h("div", { class: "se__modalhead" }, [X.h("h2", { text: title }), btn("Close", close, "linkbtn")]), body]));
  document.body.appendChild(box);
  return { close, box };
}
async function baseHtml(path, created) {
  if (created) return (await fetch("/page-template.html", { cache: "no-store" })).text();
  const r = await fetch(path + (path.includes("?") ? "&" : "?") + "__base=1", { cache: "no-store" });
  if (!r.ok) throw new Error("The page could not load (" + r.status + ").");
  return r.text();
}
// The preview frame: the page as it would be served, links and forms switched off.
const PREVIEW_GUARD = '<script>document.addEventListener("submit",function(e){e.preventDefault();alert("Preview: forms don\u2019t send from the preview.")},true);' +
  'document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest("a");if(a){e.preventDefault();}},true);</script>' +
  '<style>.ph[data-placeholder]{display:block!important;outline:2px dashed #C9A24A;outline-offset:4px}.ph__box{display:flex;align-items:center;justify-content:center;min-height:180px;background:#F3F0EA;color:#6B6559;font:600 13px Archivo,sans-serif;letter-spacing:.08em;text-transform:uppercase}</style>';
function framed(html) {
  return html.replace(/<head>/i, '<head><base href="' + location.origin + '/">').replace("</head>", PREVIEW_GUARD + "</head>");
}
function previewPane() {
  const frame = X.h("iframe", { class: "se__frame", title: "Preview", sandbox: "allow-scripts allow-same-origin" });
  const wrap = X.h("div", { class: "se__framewrap" }, [frame]);
  let mode = "desktop";
  const size = () => {
    const w = mode === "desktop" ? 1280 : 390, avail = Math.max(280, wrap.clientWidth - 2), s = Math.min(1, avail / w);
    frame.style.width = w + "px"; frame.style.height = Math.round((mode === "desktop" ? 900 : 780)) + "px"; frame.style.transform = "scale(" + s + ")";
    wrap.style.height = Math.round((mode === "desktop" ? 900 : 780) * s) + "px";
  };
  const bD = btn("Desktop", () => set("desktop"), "se__seg", { "aria-pressed": "true" }), bP = btn("Phone", () => set("phone"), "se__seg", { "aria-pressed": "false" });
  function set(m) { mode = m; bD.setAttribute("aria-pressed", String(m === "desktop")); bP.setAttribute("aria-pressed", String(m === "phone")); wrap.classList.toggle("is-phone", m === "phone"); size(); }
  window.addEventListener("resize", size);
  const el = X.h("div", { class: "se__preview" }, [X.h("div", { class: "se__segs", role: "group", "aria-label": "Preview size" }, [bD, bP, X.h("span", { class: "fine", text: " Links and forms are switched off in the preview." })]), wrap]);
  return { el, show(html) { frame.srcdoc = framed(html); requestAnimationFrame(size); }, size };
}

/* ======================================================================
   Website > Pages: the list
   ====================================================================== */
export async function viewPages(view, key, ctx) {
  X = ctx;
  if (key) return editPage(view, decodeURIComponent(key));
  view.appendChild(X.h("h1", { text: "Website pages" }));
  view.appendChild(X.h("p", { class: "note", text: "Every public page. Edit opens the page with a desktop and phone preview. Changes are saved as a draft first; nothing reaches dbw-news.com until an administrator publishes it. Story pages are edited in Stories." }));
  const box = X.h("div", { text: "Loading\u2026" }); view.appendChild(box);
  let ov;
  try { ov = await X.api("/api/site", { action: "overview" }); } catch (e) { box.textContent = e.message; return; }
  box.textContent = "";
  if (ov.can.createPages) box.appendChild(X.h("p", {}, [btn("Add a page", () => newPage(ov), "btn"), " ", X.h("a", { class: "btn btn--line", href: "#sitewide", text: "Menu, footer, colors & fonts" }), " ", X.h("a", { class: "btn btn--line", href: "#assets", text: "Images & graphics" })]));
  else box.appendChild(X.h("p", {}, [X.h("a", { class: "btn btn--line", href: "#assets", text: "Images & graphics" })]));
  if (!ov.pages.length) box.appendChild(X.h("p", { class: "nr__notice", text: "No pages are assigned to you yet. An administrator assigns pages in Newsroom accounts." }));
  const groups = {};
  ov.pages.forEach((p) => (groups[p.group] = groups[p.group] || []).push(p));
  Object.keys(groups).forEach((g) => {
    box.appendChild(X.h("section", { class: "nr__pageinv" }, [X.h("h2", { text: g }),
      X.h("ul", { class: "nr__invlist" }, groups[g].map((p) => X.h("li", {}, [
        X.h("div", {}, [X.h("strong", { text: p.name }), X.h("span", { class: "fine", text: p.path + " \u00b7 " + (p.published ? "Edited live " + fmt(p.publishedAt) : p.created ? "Not published yet" : "As built") + (p.hasDraft ? " \u00b7 Draft saved " + fmt(p.draftAt) + (p.draftByName ? " by " + p.draftByName : "") : "") })]),
        X.h("span", { class: "se__rowbtns" }, [p.hasDraft ? pill("Draft", "nr__status--approved") : null, p.published ? pill("Edited", "nr__status--published") : null,
          p.created && !p.published ? null : X.h("a", { class: "linkbtn", href: p.path, target: "_blank", rel: "noopener", text: "View live" }),
          p.canEdit ? X.h("a", { class: "btn btn--ink nr__editbtn", href: "#pages/" + encodeURIComponent(p.key), text: "Edit" }) : X.h("span", { class: "fine", text: "Not assigned to you" })]),
      ]))),
    ]));
  });
  if (X.ME.role !== "designer") {
    box.appendChild(X.h("section", { class: "nr__pageinv" }, [X.h("h2", { text: "Filled in from the newsroom" }),
      X.h("p", { class: "fine", text: "These parts of the pages update themselves from the newsroom. In the page editor they show as Automatic: you can move or hide them there, and change what they show here." }),
      X.h("ul", { class: "nr__invlist" }, [
        ["Home page story blocks", "#home"], ["Today in Black Women\u2019s History (graphics and text)", "#history"], ["Future issues (the magazine calendar)", "#future"],
        ["Sections, topics and places", "#topics"], ["Series pages", "#series"], ["Story pages", "#articles"]].map((x) => X.h("li", {}, [X.h("strong", { text: x[0] }), X.h("a", { class: "linkbtn", href: x[1], text: "Open" })])))]));
  }
}

/* ---------- a new page from a template ---------- */
async function newPage(ov) {
  const site = await siteJson();
  const name = X.h("input", { name: "name", required: true, placeholder: "Our team" });
  const path = X.h("input", { name: "path", required: true, placeholder: "/our-team" });
  name.addEventListener("input", () => { if (!path.dataset.touched) path.value = "/" + name.value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['\u2019]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); });
  path.addEventListener("input", () => (path.dataset.touched = "1"));
  const tpl = X.select("template", [["blank", "Blank page: a heading and text"], ["photo", "Page with a photo beside text"]].concat(
    ov.pages.filter((p) => !p.created).map((p) => ["copy:" + p.path, "Copy of " + p.name + " (" + p.path + ")"])), "blank");
  const err = X.h("p", { class: "err", hidden: true });
  const form = X.h("form", { class: "se__form" }, [
    X.field("Page name (shown in the dashboard and as the page heading)", name),
    X.field("Address on dbw-news.com", path, "Lowercase letters, numbers and dashes. Existing addresses can't be reused."),
    X.field("Start from", tpl, "Copies leave out forms and the newsroom's automatic lists (they stay on their own page); a button to the original form is put in their place."),
    err, X.h("button", { class: "btn", type: "submit", text: "Create the draft" })]);
  const m = modal("Add a page", form);
  form.addEventListener("submit", async (e) => {
    e.preventDefault(); err.hidden = true;
    const head = '<div class="head"><div class="label">DBW News</div><h1>' + X.esc(name.value) + "</h1><p>A short introduction to this page.</p></div>";
    let sections;
    if (tpl.value === "blank") sections = [head, TEMPLATES[0][2]];
    else if (tpl.value === "photo") sections = [head, TEMPLATES[3][2]];
    else {
      const src = tpl.value.slice(5);
      try {
        const p = parsePage(await baseHtml(src));
        sections = p.sections.filter((s) => !isAutomatic(s.html)).map((s) => copySection(s.html, src));
      } catch (x) { err.textContent = x.message; err.hidden = false; return; }
    }
    const doc = { title: name.value + " \u00b7 DBW News", description: "", sections: sections.map((html) => ({ id: uid(), zone: "main", source: "custom", html })) };
    try {
      const r = await X.api("/api/site", { action: "createPage", name: name.value, path: path.value, template: tpl.value, doc });
      m.close(); X.toast("Draft page created. Nothing is public until you publish it.");
      location.hash = "#pages/" + encodeURIComponent(r.key);
    } catch (x) { err.textContent = x.message; err.hidden = false; }
  });
  void site;
}
// A section copied from another page: its forms become a button to the original.
function copySection(html, fromPath) {
  return html.replace(/<form\b[\s\S]*?<\/form>/gi, '<p><a class="btn btn--ink" href="' + fromPath + '">Open the form</a></p>')
    .replace(/\sid="[^"]*"/g, "").replace(/\saria-labelledby="[^"]*"/g, "");
}

/* ======================================================================
   One page: sections, settings, preview, draft, publish, history
   ====================================================================== */
async function editPage(view, key) {
  view.appendChild(X.h("p", {}, [X.h("a", { href: "#pages", text: "\u2190 All pages" })]));
  const status = X.h("div", { text: "Loading\u2026" }); view.appendChild(status);
  let page, ov, base, parsed;
  try {
    [page, ov] = await Promise.all([X.api("/api/site", { action: "get", key }).then((d) => d.page), X.api("/api/site", { action: "overview" })]);
    base = await baseHtml(page.path, page.created);
    if (page.created) base = newPageShell(base, page.draft || page.published || {}, page.path);
    parsed = parsePage(base);
    if (!parsed) throw new Error("This page has no editable area.");
  } catch (e) { status.textContent = e.message; return; }
  status.remove();
  const can = ov.can;
  const liveById = Object.fromEntries(parsed.sections.map((s) => [s.id, s]));
  const startDoc = page.draft || page.published || { sections: parsed.sections.map((s) => ({ id: s.id, zone: s.zone, source: "live" })) };
  // Working copy: every section, in order, with what it shows.
  let doc = { title: startDoc.title || "", description: startDoc.description || "", image: startDoc.image || "",
    sections: resolveSections(parsed, startDoc).map((s) => ({ ...s, html: s.source === "custom" ? s.html : liveById[s.id]?.html || "" })) };
  let baseDraftAt = page.draftAt || "", dirty = false, selected = null;
  const titleNow = (base.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "";
  const descNow = (base.match(/<meta name="description" content="([^"]*)"/i) || [])[1] || "";
  const setDirty = (v) => { dirty = v; X.setDirty(v); state.textContent = v ? "Unsaved changes" : baseDraftAt ? "Draft saved " + fmt(baseDraftAt) : page.published ? "No draft: showing the live version" : "No changes yet"; };

  const state = X.h("span", { class: "nr__savestate" });
  const head = X.h("div", { class: "se__head" }, [
    X.h("div", {}, [X.h("h1", { text: page.name }), X.h("p", { class: "fine" }, [page.path + " \u00b7 ", page.published ? "Edited version live since " + fmt(page.publishedAt) + (page.publishedByName ? " (" + page.publishedByName + ")" : "") : page.created ? "Not published yet" : "Live as built", " \u00b7 ", state])]),
    X.h("div", { class: "se__actions" }, [
      btn("Save draft", () => save(), "btn"),
      can.publish ? btn("Publish", () => publish(), "btn btn--ink") : X.h("span", { class: "fine se__nopub", text: "An administrator publishes." }),
      btn("History", () => historyBox(), "btn btn--line"),
      X.h("details", { class: "se__more" }, [X.h("summary", { class: "btn btn--line", text: "More" }), X.h("div", { class: "se__moremenu" }, [
        btn("Discard the draft", () => discard()),
        !page.created || page.published ? X.h("a", { class: "linkbtn", href: page.path, target: "_blank", rel: "noopener", text: "View the live page" }) : null,
        can.publish && !page.created ? btn("Reset to the site\u2019s original page", () => reset()) : null,
        can.publish && page.created && page.published ? btn("Take this page down", () => takeDown()) : null,
        can.publish && page.created && !page.published ? btn("Delete this page", () => del()) : null])]),
    ])]);
  view.appendChild(head);

  // Page settings
  const fTitle = X.h("input", { value: doc.title, placeholder: X.unesc(titleNow), maxlength: 200 });
  const fDesc = X.h("textarea", { rows: 2, maxlength: 400, placeholder: X.unesc(descNow), text: doc.description });
  const fImg = X.h("input", { value: doc.image, placeholder: "Leave empty to keep the page's own" });
  [fTitle, fDesc, fImg].forEach((i) => i.addEventListener("input", () => { doc.title = fTitle.value; doc.description = fDesc.value; doc.image = fImg.value; setDirty(true); refresh(); }));
  view.appendChild(X.h("details", { class: "se__settings" }, [X.h("summary", { text: "Page title, search description and sharing image" }),
    X.field("Browser tab and search title", fTitle, "Empty keeps the current title."), X.field("Search and social description", fDesc, "Empty keeps the current description."),
    X.field("Sharing image (link from Images & graphics)", fImg, null), btn("Choose from Images & graphics", () => pickAsset((a) => { fImg.value = a.url; fImg.dispatchEvent(new Event("input")); }))]));

  const list = X.h("ol", { class: "se__sections" });
  const pv = previewPane();
  view.appendChild(X.h("div", { class: "se__split" }, [X.h("div", { class: "se__left" }, [X.h("h2", { class: "se__h2", text: "Sections" }),
    X.h("p", { class: "fine", text: "Top to bottom, as on the page. Automatic sections fill themselves from the newsroom (stories, history, the magazine calendar): move or hide them, and change what they show in the newsroom." }),
    list, X.h("div", { class: "se__add" }, [btn("+ Add a section", () => addSection(), "btn btn--line"), " ", btn("+ Copy a section from another page", () => copyFrom(), "btn btn--line")])]),
    X.h("div", { class: "se__right" }, [X.h("h2", { class: "se__h2", text: "Preview" }), pv.el])]));

  function sectionName(s) {
    if (s.label) return s.label;
    const m = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(s.html);
    const t = textOf(m ? m[1] : s.html).slice(0, 60);
    if (/data-newshome/.test(s.html)) return "Latest stories (from the newsroom)";
    if (/data-list=/.test(s.html)) return "Story list (from the newsroom)";
    return t || (/<hr/.test(s.html) ? "Divider" : /data-placeholder/.test(s.html) ? "Photo placeholder" : "Section");
  }
  function renderList() {
    list.textContent = "";
    doc.sections.forEach((s, i) => {
      const auto = isAutomatic(s.html), edited = s.source === "custom", hasForm = /<form|data-site-form/.test(s.html);
      list.appendChild(X.h("li", { class: "se__sec" + (s.hidden ? " is-hidden" : "") + (selected === s.id ? " is-selected" : "") }, [
        X.h("div", { class: "se__secname" }, [X.h("strong", { text: sectionName(s) }), " ",
          s.zone === "top" ? pill("Top of page") : null, auto ? pill("Automatic") : null, edited && liveById[s.id] ? pill("Edited", "nr__status--approved") : null,
          edited && !liveById[s.id] ? pill("Added", "nr__status--approved") : null, s.hidden ? pill("Hidden") : null, hasForm ? pill("Form") : null, s.added ? pill("New on the site") : null]),
        X.h("div", { class: "se__secbtns" }, [
          auto ? null : btn("Edit", () => editSection(s)),
          btn("\u2191", () => move(i, -1), "linkbtn", { "aria-label": "Move up", title: "Move up", disabled: i === 0 }),
          btn("\u2193", () => move(i, 1), "linkbtn", { "aria-label": "Move down", title: "Move down", disabled: i === doc.sections.length - 1 }),
          btn(s.hidden ? "Show" : "Hide", () => { s.hidden = !s.hidden; changed(); }),
          auto || hasForm ? null : btn("Duplicate", () => { doc.sections.splice(i + 1, 0, { id: uid(), zone: s.zone, source: "custom", html: s.html, layout: s.layout ? { ...s.layout } : undefined }); changed(); }),
          edited && liveById[s.id] ? btn("Undo edits", () => { if (confirm("Put back the site\u2019s own version of this section?")) { s.source = "live"; s.html = liveById[s.id].html; changed(); } }) : null,
          btn("Remove", () => { if (confirm(liveById[s.id] ? "Remove this section from the page? (Hide keeps it for later; Remove can be undone from History.)" : "Remove this section?")) { doc.sections.splice(i, 1); changed(); } }),
        ])]));
    });
  }
  function move(i, d) { const s = doc.sections.splice(i, 1)[0]; doc.sections.splice(i + d, 0, s); changed(); }
  function changed() { setDirty(true); renderList(); refresh(); }
  const globalsNow = () => ({ nav: ov.globals?.nav?.draft || ov.globals?.nav?.published || undefined, footer: ov.globals?.footer?.draft || ov.globals?.footer?.published || undefined, theme: ov.globals?.theme?.draft || ov.globals?.theme?.published || undefined });
  function docOut() {
    return { title: doc.title.trim(), description: doc.description.trim(), image: doc.image.trim(),
      sections: doc.sections.map((s) => ({ id: s.id, zone: s.zone, source: s.source, hidden: !!s.hidden, layout: s.layout, label: s.label, ...(s.source === "custom" ? { html: stripForms(s.html) } : {}) })) };
  }
  function refresh() { pv.show(compose(base, { page: docOut(), ...globalsNow() }, page.path)); }

  function addSection(after) {
    const grid = X.h("ul", { class: "se__tpls" }, TEMPLATES.map((t) => X.h("li", {}, [X.h("button", { type: "button", class: "se__tpl", onclick: () => {
      const s = { id: uid(), zone: "main", source: "custom", html: t[2] };
      const at = selected ? doc.sections.findIndex((x) => x.id === selected) + 1 : doc.sections.length;
      doc.sections.splice(at > 0 ? at : doc.sections.length, 0, s); m.close(); changed(); editSection(s);
    } }, [X.h("strong", { text: t[0] }), X.h("span", { class: "fine", text: t[1] })])])));
    const m = modal("Add a section", X.h("div", {}, [X.h("p", { class: "fine", text: "It goes after the section you last edited, or at the end. You can move it afterwards." }), grid]));
    void after;
  }
  async function copyFrom() {
    const pick = X.select("from", ov.pages.filter((p) => !p.created && p.path !== page.path).map((p) => [p.path, p.name]), "");
    const out = X.h("ul", { class: "se__tpls" });
    const body = X.h("div", {}, [X.field("Page", pick), out]);
    const m = modal("Copy a section from another page", body);
    async function load() {
      out.textContent = "Loading\u2026";
      try {
        const p = parsePage(await baseHtml(pick.value));
        out.textContent = "";
        p.sections.filter((s) => !isAutomatic(s.html)).forEach((s) => out.appendChild(X.h("li", {}, [X.h("button", { type: "button", class: "se__tpl", onclick: () => {
          const c = { id: uid(), zone: "main", source: "custom", html: copySection(s.html, pick.value) };
          doc.sections.push(c); m.close(); changed();
        } }, [X.h("strong", { text: sectionName(s) }), X.h("span", { class: "fine", text: textOf(s.html).slice(0, 140) })])])));
      } catch (e) { out.textContent = e.message; }
    }
    pick.addEventListener("change", load); load();
  }

  async function save() {
    try {
      const r = await X.api("/api/site", { action: "saveDraft", key, doc: docOut(), baseDraftAt });
      baseDraftAt = r.draftAt; setDirty(false); X.toast("Draft saved. The live site has not changed.");
      return true;
    } catch (e) { X.toast(e.message, true); return false; }
  }
  async function publish() {
    if (dirty && !(await save())) return;
    if (!baseDraftAt) return X.toast("There is no draft to publish yet. Make a change and save it.", true);
    if (!confirm("Publish this page to dbw-news.com now? The preview shows exactly what readers will see. You can roll it back from History.")) return;
    try { await X.api("/api/site", { action: "publish", key, baseDraftAt }); X.toast("Published. It shows on dbw-news.com within a few seconds."); X.reload(); }
    catch (e) { X.toast(e.message, true); }
  }
  async function discard() {
    if (!confirm("Throw away the saved draft and any unsaved changes? The live page stays as it is.")) return;
    try { await X.api("/api/site", { action: "discardDraft", key }); setDirty(false); X.reload(); } catch (e) { X.toast(e.message, true); }
  }
  async function reset() {
    if (!confirm("Take every published edit off this page, so it shows exactly as the site builds it? Your draft is kept. You can undo this from History.")) return;
    try { await X.api("/api/site", { action: "resetPage", key }); X.toast("The page is back to the site\u2019s original."); X.reload(); } catch (e) { X.toast(e.message, true); }
  }
  async function takeDown() {
    if (!confirm("Take this page off dbw-news.com? Its address will show Not found. The page stays here as a draft.")) return;
    try { await X.api("/api/site", { action: "unpublishPage", key }); X.reload(); } catch (e) { X.toast(e.message, true); }
  }
  async function del() {
    if (!confirm("Delete this page and its drafts? This can't be undone.")) return;
    try { await X.api("/api/site", { action: "deletePage", key }); setDirty(false); location.hash = "#pages"; } catch (e) { X.toast(e.message, true); }
  }
  async function historyBox() {
    const body = X.h("div", { text: "Loading\u2026" });
    modal("History: " + page.name, body);
    try {
      const { revisions } = await X.api("/api/site", { action: "revisions", key });
      body.textContent = "";
      if (!revisions.length) return body.appendChild(X.h("p", { text: "No saved versions yet." }));
      body.appendChild(X.h("p", { class: "fine", text: "Every saved draft and every publish. Open puts that version in the editor as your working copy (save it to keep it). Roll back puts it on the live site at once." }));
      body.appendChild(X.h("table", { class: "nr__table" }, [X.h("tbody", {}, revisions.map((r) => X.h("tr", {}, [
        X.h("td", { text: fmt(r.at) }), X.h("td", { text: { draft: "Draft saved", publish: "Published", rollback: "Rolled back", reset: "Reset to original" }[r.kind] || r.kind }),
        X.h("td", { text: r.by + (r.note ? " \u00b7 " + r.note : "") }),
        X.h("td", {}, r.kind === "reset" ? [] : [btn("Open", async () => {
          const v = (await X.api("/api/site", { action: "revision", key, at: r.at })).revision;
          doc = { title: v.doc.title || "", description: v.doc.description || "", image: v.doc.image || "", sections: resolveSections(parsed, v.doc).map((s) => ({ ...s, html: s.source === "custom" ? s.html : liveById[s.id]?.html || "" })) };
          fTitle.value = doc.title; fDesc.value = doc.description; fImg.value = doc.image;
          document.querySelector(".se__modal")?.remove(); changed(); X.toast("That version is in the editor. Save draft to keep it.");
        }), can.publish && r.kind !== "draft" ? btn("Roll back the live page to this", async () => {
          if (!confirm("Put this version on dbw-news.com now?")) return;
          try { await X.api("/api/site", { action: "rollback", key, at: r.at }); X.toast("Rolled back."); document.querySelector(".se__modal")?.remove(); X.reload(); } catch (e) { X.toast(e.message, true); }
        }) : null]),
      ])))]));
    } catch (e) { body.textContent = e.message; }
  }

  /* ---------- editing one section ---------- */
  function editSection(s) {
    selected = s.id; renderList();
    const ed = sectionEditor(s, base, (html, layout, label) => { s.html = html; s.source = "custom"; s.layout = layout; s.label = label; changed(); });
    void ed;
  }

  renderList(); setDirty(false); refresh();
}

/* ======================================================================
   The section editor: text in place, links and buttons, images, layout, HTML
   ====================================================================== */
const FORM_PH = (name) => '<div data-site-form="' + name + '" contenteditable="false" class="se__formph">Form: ' + name + " (stays exactly as it is; edit the text around it)</div>";
function sectionEditor(s, base, apply) {
  const headPart = (base.match(/<head>([\s\S]*?)<\/head>/i) || [])[1] || "";
  let html = stripForms(s.html).replace(/<div data-site-form="([^"]*)"><\/div>/g, (m, n) => FORM_PH(n));
  const layout = { ...(s.layout || {}) };
  const frame = X.h("iframe", { class: "se__edframe", title: "Section being edited" });
  const tabs = ["Text", "Links & buttons", "Images", "Layout", "HTML"];
  const panel = X.h("div", { class: "se__panel" });
  const tabBar = X.h("div", { class: "se__tabs", role: "tablist" }, tabs.map((t, i) => X.h("button", { type: "button", role: "tab", "aria-selected": String(i === 0), class: "se__tab", text: t, onclick: () => show(i) })));
  const label = X.h("input", { value: s.label || "", placeholder: "Name in the sections list (optional)", maxlength: 80 });
  const body = X.h("div", { class: "se__ed" }, [tabBar, panel, X.h("div", { class: "se__edfoot" }, [X.field("Section name in the list", label),
    X.h("div", {}, [btn("Apply to the page", () => done(), "btn"), " ", btn("Cancel", () => m.close(), "btn btn--line")])])]);
  const m = modal("Edit section", body);
  let doc = null, current = 0;
  panel.appendChild(frame); // the frame must be on the page to load
  const zoneWrap = s.zone === "top" ? (b) => b : (b) => '<main id="main">' + b + "</main>";
  frame.srcdoc = '<!DOCTYPE html><html><head><base href="' + location.origin + '/">' + headPart.replace(/<title>[\s\S]*?<\/title>/i, "") + PREVIEW_GUARD.replace(/<script>[\s\S]*?<\/script>/, "") +
    '<style>body{padding:10px 0}[contenteditable]:focus{outline:2px solid #C9A24A;outline-offset:6px}.se__formph{border:2px dashed #8B857B;padding:18px;font:600 13px Archivo,sans-serif;color:#3A352E;background:#F3F0EA;margin:14px 0;user-select:none}</style></head><body>' +
    zoneWrap('<div data-se-root contenteditable="true">' + html + "</div>") + "</body></html>";
  frame.addEventListener("load", () => {
    doc = frame.contentDocument;
    doc.addEventListener("click", (e) => { if (e.target.closest("a")) e.preventDefault(); });
    show(current);
  });
  const rootEl = () => doc.querySelector("[data-se-root]");
  const htmlNow = () => {
    const c = rootEl().cloneNode(true);
    c.querySelectorAll("[data-site-form]").forEach((f) => { const d = doc.createElement("div"); d.setAttribute("data-site-form", f.getAttribute("data-site-form")); f.replaceWith(d); });
    c.querySelectorAll("[contenteditable]").forEach((x) => x.removeAttribute("contenteditable"));
    return c.innerHTML.trim();
  };
  let htmlArea = null;
  function show(i) {
    if (current === 4 && htmlArea && doc) rootEl().innerHTML = htmlArea.value.replace(/<div data-site-form="([^"]*)"><\/div>/g, (mm, n) => FORM_PH(n));
    current = i;
    [...tabBar.children].forEach((b, j) => b.setAttribute("aria-selected", String(j === i)));
    [...panel.childNodes].forEach((n) => { if (n !== frame) n.remove(); });
    frame.hidden = i !== 0;
    if (!doc) return;
    if (i === 0) {
      const cmd = (c, v) => () => { frame.contentWindow.focus(); doc.execCommand(c, false, v); };
      panel.insertBefore(X.h("div", { class: "se__toolbar" }, [btn("Bold", cmd("bold"), "se__tool"), btn("Italic", cmd("italic"), "se__tool"),
        btn("Heading", cmd("formatBlock", "h2"), "se__tool"), btn("Subheading", cmd("formatBlock", "h3"), "se__tool"), btn("Paragraph", cmd("formatBlock", "p"), "se__tool"),
        btn("List", cmd("insertUnorderedList"), "se__tool"), btn("Numbered", cmd("insertOrderedList"), "se__tool"),
        btn("Link", () => { const u = prompt("Link address (a page like /about, or https://\u2026)"); if (u) cmd("createLink", u)(); }, "se__tool"), btn("Remove link", cmd("unlink"), "se__tool"),
        btn("Undo", cmd("undo"), "se__tool"), btn("Redo", cmd("redo"), "se__tool")]), frame);
      panel.insertBefore(X.h("p", { class: "fine", text: "Click into the text and type. Headings, captions and button words are edited here too; button addresses and styles are under Links & buttons, photos under Images." }), frame);
    } else if (i === 1) linksTab(); else if (i === 2) imagesTab(); else if (i === 3) layoutTab(); else htmlTab();
  }
  function linksTab() {
    const links = [...rootEl().querySelectorAll("a")];
    panel.appendChild(X.h("p", { class: "fine", text: "Every link and button in this section. Addresses can be a page on the site (/about, /donate#monthly) or a full https:// link." }));
    const STY = [["", "Text link"], ["btn", "Button (red)"], ["btn btn--ink", "Button (dark)"], ["btn btn--line", "Button (outline)"], ["tile", "Tile"], ["tile tile--gold", "Tile (gold)"], ["tile tile--dark", "Tile (dark)"], ["go", "Small arrow link"]];
    links.forEach((a, n) => {
      const cls = (a.getAttribute("class") || "").replace(/\bbtn--block\b/, "").trim();
      const txt = X.h("input", { value: a.textContent.trim() }), href = X.h("input", { value: a.getAttribute("href") || "", list: "se-paths" });
      const sty = X.select("s" + n, STY.some((x) => x[0] === cls) ? STY : STY.concat([[cls, "Current style (" + cls + ")"]]), cls);
      const nt = X.h("input", { type: "checkbox", checked: a.getAttribute("target") === "_blank" });
      const simple = !a.querySelector("*");
      txt.disabled = !simple;
      txt.addEventListener("input", () => { a.textContent = txt.value; });
      href.addEventListener("input", () => a.setAttribute("href", href.value));
      sty.addEventListener("change", () => { const keep = /\bbtn--block\b/.test(a.className) && /btn/.test(sty.value) ? " btn--block" : ""; sty.value ? a.setAttribute("class", sty.value + keep) : a.removeAttribute("class"); });
      nt.addEventListener("change", () => { if (nt.checked) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); } else a.removeAttribute("target"); });
      panel.appendChild(X.h("div", { class: "se__item" }, [X.h("div", { class: "se__grid" }, [X.field(simple ? "Words" : "Words (edit in Text: this link holds more than words)", txt), X.field("Goes to", href), X.field("Style", sty)]),
        X.h("label", { class: "nr__chk" }, [nt, " Opens in a new tab"]), " ",
        btn("Remove the link (keep the words)", () => { a.replaceWith(...a.childNodes); show(1); })]));
    });
    if (!links.length) panel.appendChild(X.h("p", { text: "No links in this section yet." }));
    panel.appendChild(btn("+ Add a button", () => { const p = doc.createElement("p"); p.innerHTML = '<a class="btn" href="/donate">Button text</a>'; rootEl().querySelector("section,div")?.appendChild(p) || rootEl().appendChild(p); show(1); }, "btn btn--line"));
    siteJson().then((sj) => panel.appendChild(X.h("datalist", { id: "se-paths" }, sj.pages.map((p) => X.h("option", { value: p.path, text: p.name })))));
  }
  function imagesTab() {
    const items = [...rootEl().querySelectorAll("img, .ph[data-placeholder]")];
    panel.appendChild(X.h("p", { class: "fine", text: "Photos and graphics in this section. A photo placeholder is hidden on the live site until a photo is uploaded into it. Upload JPG, PNG or WebP; large photos are made smaller automatically." }));
    items.forEach((el) => {
      const isPh = !el.matches("img");
      const fig = el.closest("figure"), capEl = fig && fig.querySelector("figcaption");
      const alt = X.h("input", { value: isPh ? fig?.getAttribute("data-alt") || "" : el.getAttribute("alt") || "", placeholder: "Describe the photo for people who can't see it" });
      const cap = X.h("input", { value: capEl ? capEl.textContent.trim() : "", placeholder: "Caption (optional)" });
      alt.addEventListener("input", () => (isPh ? (fig || el).setAttribute("data-alt", alt.value) : el.setAttribute("alt", alt.value)));
      cap.addEventListener("input", () => {
        let f = el.closest("figure");
        if (!f && cap.value) { f = doc.createElement("figure"); f.className = "ed-fig"; el.replaceWith(f); f.appendChild(el); }
        if (!f) return;
        let c = f.querySelector("figcaption");
        if (!c) { c = doc.createElement("figcaption"); f.appendChild(c); }
        c.textContent = cap.value; if (!cap.value) c.remove();
      });
      const put = (url, a) => {
        if (isPh) {
          const f = el.closest("figure") || el;
          const img = doc.createElement("img"); img.src = url; img.alt = alt.value || a || ""; img.loading = "lazy";
          f.querySelector(".ph__box")?.replaceWith(img); f.classList.remove("ph"); f.classList.add("ed-fig"); f.removeAttribute("data-placeholder"); f.removeAttribute("data-alt");
        } else { el.src = url; el.removeAttribute("srcset"); el.removeAttribute("width"); el.removeAttribute("height"); if (!el.alt && a) el.alt = a; }
        show(2);
      };
      const file = X.h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif", class: "se__file" });
      file.addEventListener("change", async () => {
        const f = file.files[0]; if (!f) return;
        try { const up = await X.upload(await X.shrink(f, 2400)); await X.api("/api/site", { action: "addAsset", id: up.id, name: f.name, alt: alt.value }); put(up.url, alt.value); X.toast("Uploaded and added to Images & graphics."); }
        catch (e) { X.toast(e.message, true); }
      });
      panel.appendChild(X.h("div", { class: "se__item se__imgitem" }, [
        isPh ? X.h("div", { class: "se__thumb se__thumb--ph", text: "Photo to come" }) : X.h("img", { class: "se__thumb", src: el.getAttribute("src"), alt: "" }),
        X.h("div", {}, [X.field("Alt text", alt), X.field("Caption", cap),
          X.h("div", { class: "se__rowbtns" }, [X.h("label", { class: "btn btn--line se__upl" }, [isPh ? "Upload the photo" : "Replace with a new upload", file]),
            btn("Choose from Images & graphics", () => pickAsset((a) => put(a.url, a.alt))),
            isPh ? null : btn("Turn into a placeholder", () => { const f = doc.createElement("figure"); f.className = "ph"; f.setAttribute("data-placeholder", ""); f.innerHTML = '<div class="ph__box">Photo to come</div>'; (el.closest("figure") || el).replaceWith(f); if (capEl) f.appendChild(capEl); show(2); }),
            btn("Remove", () => { (el.closest("figure") || el).remove(); show(2); })])])]));
    });
    if (!items.length) panel.appendChild(X.h("p", { text: "No photos in this section." }));
    panel.appendChild(btn("+ Add a photo placeholder", () => { const t = doc.createElement("div"); t.innerHTML = PH(); (rootEl().querySelector("section") || rootEl()).appendChild(t.firstChild); show(2); }, "btn btn--line"));
  }
  function layoutTab() {
    panel.appendChild(X.h("p", { class: "fine", text: "How this section sits on the page. These use the site\u2019s own styles, so the design stays consistent." }));
    Object.keys(LAYOUT).forEach((k) => {
      const sel = X.select(k, LAYOUT_NAMES[k], layout[k] || LAYOUT_NAMES[k][0][0]);
      sel.addEventListener("change", () => { layout[k] = sel.value; });
      panel.appendChild(X.field({ width: "Width", bg: "Background", align: "Alignment", space: "Spacing" }[k], sel));
    });
  }
  function htmlTab() {
    htmlArea = X.h("textarea", { class: "se__html", rows: 18, spellcheck: "false" });
    htmlArea.value = htmlNow();
    panel.appendChild(X.h("p", { class: "fine", text: "For fine changes. Scripts, styles, frames and form fields are removed when you save; a form shows as <div data-site-form=\u2026> and stays as it is." }));
    panel.appendChild(htmlArea);
  }
  function done() {
    if (current === 4 && htmlArea) rootEl().innerHTML = htmlArea.value.replace(/<div data-site-form="([^"]*)"><\/div>/g, (mm, n) => FORM_PH(n));
    const out = htmlNow();
    const lost = formNames(s.html).filter((n) => !out.includes('data-site-form="' + n + '"'));
    if (lost.length && !confirm("This removes the form \u201c" + lost.join(", ") + "\u201d from the page. Readers won\u2019t be able to send it from here. Continue?")) return;
    const lay = {}; Object.keys(layout).forEach((k) => { if (layout[k] && layout[k] !== LAYOUT_NAMES[k][0][0]) lay[k] = layout[k]; });
    apply(out, Object.keys(lay).length ? lay : undefined, label.value.trim() || undefined);
    m.close();
  }
  return { m };
}

/* ---------- choose an image from the library ---------- */
async function pickAsset(onPick) {
  const body = X.h("div", { text: "Loading\u2026" });
  const m = modal("Images & graphics", body);
  try {
    const { assets } = await X.api("/api/site", { action: "assets" });
    body.textContent = "";
    if (!assets.length) body.appendChild(X.h("p", { text: "No images yet. Upload them in Images & graphics, or with Upload in the Images tab." }));
    body.appendChild(X.h("ul", { class: "se__assets" }, assets.map((a) => X.h("li", {}, [X.h("button", { type: "button", class: "se__asset", onclick: () => { onPick(a); m.close(); } }, [X.h("img", { src: a.url, alt: "" }), X.h("span", { text: a.name })])]))));
  } catch (e) { body.textContent = e.message; }
}

/* ======================================================================
   Images & graphics
   ====================================================================== */
export async function viewAssets(view, _arg, ctx) {
  X = ctx;
  view.appendChild(X.h("h1", { text: "Images & graphics" }));
  view.appendChild(X.h("p", { class: "note", text: "Photos, logos and graphics for the website pages. Upload here, then use them from any page\u2019s Images tab. Story photos stay with their stories." }));
  const file = X.h("input", { type: "file", multiple: true, accept: "image/jpeg,image/png,image/webp,image/gif" });
  const alt = X.h("input", { placeholder: "Describe the image (used as alt text)" });
  const grid = X.h("ul", { class: "se__assets se__assets--big" });
  view.appendChild(X.h("form", { class: "formbox se__form" }, [X.field("Choose images", file), X.field("Description", alt),
    X.h("button", { type: "submit", class: "btn", text: "Upload" })]));
  view.querySelector("form").addEventListener("submit", async (e) => {
    e.preventDefault();
    for (const f of file.files) {
      try { const up = await X.upload(await X.shrink(f, 2400)); await X.api("/api/site", { action: "addAsset", id: up.id, name: f.name, alt: alt.value }); }
      catch (x) { X.toast(f.name + ": " + x.message, true); }
    }
    file.value = ""; alt.value = ""; load();
  });
  view.appendChild(grid);
  async function load() {
    const { assets } = await X.api("/api/site", { action: "assets" });
    grid.textContent = "";
    if (!assets.length) grid.appendChild(X.h("li", { class: "fine", text: "No images yet." }));
    assets.forEach((a) => {
      const an = X.h("input", { value: a.alt || "", placeholder: "Alt text" });
      grid.appendChild(X.h("li", { class: "se__assetcard" }, [X.h("img", { src: a.url, alt: a.alt || "" }), X.h("strong", { text: a.name }),
        X.h("span", { class: "fine", text: "Added " + fmt(a.at) + (a.by ? " by " + a.by : "") }), an,
        X.h("div", { class: "se__rowbtns" }, [btn("Save alt text", async () => { await X.api("/api/site", { action: "updateAsset", id: a.id, alt: an.value, name: a.name }); X.toast("Saved."); }),
          btn("Copy link", () => { navigator.clipboard?.writeText(location.origin + a.url); X.toast("Link copied."); }),
          X.ME.role === "admin" ? btn("Remove from library", async () => { if (confirm("Remove this image from the library? Pages already using it keep it.")) { await X.api("/api/site", { action: "removeAsset", id: a.id }); load(); } }) : null])]));
    });
  }
  load().catch((e) => X.toast(e.message, true));
}

/* ======================================================================
   Menu, footer, colors and fonts (administrators)
   ====================================================================== */
export async function viewSitewide(view, _arg, ctx) {
  X = ctx;
  view.appendChild(X.h("h1", { text: "Menu, footer, colors & fonts" }));
  view.appendChild(X.h("p", { class: "note", text: "These show on every page, story pages included. Save a draft, check the preview, then publish. History keeps up to 60 revisions for each setting." }));
  let ov, site, homeBase;
  try { [ov, site, homeBase] = await Promise.all([X.api("/api/site", { action: "overview" }), siteJson(), baseHtml("/")]); } catch (e) { view.appendChild(X.h("p", { text: e.message })); return; }
  const work = {
    nav: structuredClone(ov.globals.nav?.draft || ov.globals.nav?.published || site.nav),
    footer: structuredClone(ov.globals.footer?.draft || ov.globals.footer?.published || site.footer),
    theme: structuredClone(ov.globals.theme?.draft || ov.globals.theme?.published || { colors: {}, fonts: {} }),
  };
  const pv = previewPane();
  const refresh = () => pv.show(compose(homeBase, { nav: work.nav, footer: work.footer, theme: work.theme }, "/"));
  const tabsEl = X.h("div", { class: "se__tabs", role: "tablist" });
  const panel = X.h("div", { class: "se__panel" });
  view.appendChild(X.h("div", { class: "se__split" }, [X.h("div", { class: "se__left" }, [tabsEl, panel]), X.h("div", { class: "se__right" }, [X.h("h2", { class: "se__h2", text: "Preview (home page)" }), pv.el])]));
  const NAMES = { nav: "Menu", footer: "Footer", theme: "Colors & fonts" };
  let cur = "nav";
  Object.keys(NAMES).forEach((n) => tabsEl.appendChild(X.h("button", { type: "button", class: "se__tab", role: "tab", "aria-selected": String(n === cur), text: NAMES[n], onclick: () => { cur = n; draw(); } })));
  function linkRows(list, max, opts) {
    const box = X.h("div");
    const redraw = () => {
      box.textContent = "";
      list.forEach((l, i) => {
        const lab = X.h("input", { value: l.label, "aria-label": "Words" }), href = X.h("input", { value: l.href, list: "se-paths2", "aria-label": "Goes to" });
        lab.addEventListener("input", () => { l.label = lab.value; refresh(); }); href.addEventListener("input", () => { l.href = href.value; refresh(); });
        const nt = opts?.newTab ? X.h("label", { class: "nr__chk" }, [X.h("input", { type: "checkbox", checked: !!l.newTab, onchange: (e) => { l.newTab = e.target.checked; refresh(); } }), " New tab"]) : null;
        box.appendChild(X.h("div", { class: "se__linkrow" }, [lab, href, nt,
          btn("\u2191", () => { if (i) { list.splice(i - 1, 0, list.splice(i, 1)[0]); redraw(); refresh(); } }, "linkbtn", { "aria-label": "Move up" }),
          btn("\u2193", () => { if (i < list.length - 1) { list.splice(i + 1, 0, list.splice(i, 1)[0]); redraw(); refresh(); } }, "linkbtn", { "aria-label": "Move down" }),
          btn("Remove", () => { list.splice(i, 1); redraw(); refresh(); })]));
      });
      if (list.length < max) box.appendChild(btn("+ Add a link", () => { list.push({ label: "New link", href: "/" }); redraw(); refresh(); }, "btn btn--line"));
    };
    redraw();
    return box;
  }
  function draw() {
    [...tabsEl.children].forEach((b, i) => b.setAttribute("aria-selected", String(Object.keys(NAMES)[i] === cur)));
    panel.textContent = "";
    const rec = ov.globals[cur] || {};
    panel.appendChild(X.h("p", { class: "fine", text: (rec.published ? "Edited version live since " + fmt(rec.publishedAt) + ". " : "Live as built. ") + (rec.draft ? "Draft saved " + fmt(rec.draftAt) + "." : "") }));
    if (cur === "nav") {
      panel.appendChild(X.h("h3", { text: "Menu links (up to 10)" }));
      panel.appendChild(linkRows(work.nav.links, 10));
      const sl = X.h("input", { value: work.nav.support.label }), sh = X.h("input", { value: work.nav.support.href, list: "se-paths2" });
      sl.addEventListener("input", () => { work.nav.support.label = sl.value; refresh(); }); sh.addEventListener("input", () => { work.nav.support.href = sh.value; refresh(); });
      panel.appendChild(X.h("h3", { text: "The button at the top left" }));
      panel.appendChild(X.h("div", { class: "se__grid" }, [X.field("Words", sl), X.field("Goes to", sh)]));
    } else if (cur === "footer") {
      const f = work.footer;
      const nm = X.h("input", { value: f.name }); nm.addEventListener("input", () => { f.name = nm.value; refresh(); });
      panel.appendChild(X.field("Name at the top of the footer", nm));
      f.groups.forEach((g, gi) => {
        const gl = X.h("input", { value: g.label }); gl.addEventListener("input", () => { g.label = gl.value; });
        panel.appendChild(X.h("fieldset", { class: "se__group" }, [X.h("legend", { text: "Link group " + (gi + 1) }), X.field("Group name (read by screen readers)", gl), linkRows(g.links, 20, { newTab: true }),
          btn("Remove this group", () => { if (confirm("Remove this group of links?")) { f.groups.splice(gi, 1); draw(); refresh(); } })]));
      });
      if (f.groups.length < 6) panel.appendChild(btn("+ Add a link group", () => { f.groups.push({ label: "Links", links: [{ label: "New link", href: "/" }] }); draw(); refresh(); }, "btn btn--line"));
      const legal = X.h("textarea", { rows: 4, text: f.legal }); legal.addEventListener("input", () => { f.legal = legal.value; refresh(); });
      const em = X.h("input", { value: f.email, type: "email" }); em.addEventListener("input", () => { f.email = em.value; refresh(); });
      const ph = X.h("input", { value: f.phone }); ph.addEventListener("input", () => { f.phone = ph.value; refresh(); });
      panel.appendChild(X.field("Organization and legal line", legal, "Check legal wording with counsel before you change it."));
      panel.appendChild(X.h("div", { class: "se__grid" }, [X.field("Email", em), X.field("Phone", ph)]));
    } else {
      const t = work.theme; t.colors = t.colors || {}; t.fonts = t.fonts || {};
      panel.appendChild(X.h("h3", { text: "Colors" }));
      COLORS.forEach((c) => {
        const inp = X.h("input", { type: "color", value: t.colors[c] || DEFAULT_THEME[c] });
        inp.addEventListener("input", () => { t.colors[c] = inp.value; refresh(); });
        panel.appendChild(X.h("div", { class: "se__colorrow" }, [inp, X.h("span", { text: COLOR_NAMES[c] }), btn("Default", () => { delete t.colors[c]; inp.value = DEFAULT_THEME[c]; refresh(); })]));
      });
      panel.appendChild(X.h("p", { class: "fine", text: "Keep text dark on light colors and light on dark ones so everyone can read it." }));
      panel.appendChild(X.h("h3", { text: "Fonts" }));
      const sf = X.select("serif", FONTS.serif.map((f) => [f, f + (f === "Newsreader" ? " (current)" : "")]), t.fonts.serif || "Newsreader");
      const af = X.select("sans", FONTS.sans.map((f) => [f, f + (f === "Archivo" ? " (current)" : "")]), t.fonts.sans || "Archivo");
      sf.addEventListener("change", () => { t.fonts.serif = sf.value; refresh(); }); af.addEventListener("change", () => { t.fonts.sans = af.value; refresh(); });
      panel.appendChild(X.h("div", { class: "se__grid" }, [X.field("Headings and story text", sf), X.field("Menus, labels and buttons", af)]));
    }
    panel.appendChild(X.h("datalist", { id: "se-paths2" }, site.pages.map((p) => X.h("option", { value: p.path, text: p.name }))));
    panel.appendChild(X.h("div", { class: "se__actions" }, [
      btn("Save draft", async () => { try { const r = await X.api("/api/site", { action: "saveGlobal", name: cur, doc: work[cur] }); ov.globals[cur] = { ...(ov.globals[cur] || {}), draft: r.doc, draftAt: r.draftAt }; X.toast("Draft saved. The live site has not changed."); draw(); } catch (e) { X.toast(e.message, true); } }, "btn"),
      btn("Publish", async () => {
        try {
          await X.api("/api/site", { action: "saveGlobal", name: cur, doc: work[cur] });
          if (!confirm("Publish the " + NAMES[cur].toLowerCase() + " to every page of dbw-news.com now?")) return;
          await X.api("/api/site", { action: "publishGlobal", name: cur }); X.toast("Published."); X.reload();
        } catch (e) { X.toast(e.message, true); }
      }, "btn btn--ink"),
      btn("History", () => globalHistory(cur), "btn btn--line"),
      btn("Discard draft", async () => { if (!confirm("Throw away the draft?")) return; await X.api("/api/site", { action: "discardGlobal", name: cur }); X.reload(); }, "btn btn--line"),
      btn("Back to the site\u2019s original", async () => { if (!confirm("Take the published " + NAMES[cur].toLowerCase() + " edits off the site? You can undo this from History.")) return; await X.api("/api/site", { action: "resetGlobal", name: cur }); X.reload(); }, "btn btn--line"),
    ]));
  }
  async function globalHistory(n) {
    const body = X.h("div", { text: "Loading\u2026" });
    const m = modal("History: " + NAMES[n], body);
    const { revisions } = await X.api("/api/site", { action: "revisions", key: "_" + n });
    body.textContent = "";
    if (!revisions.length) body.appendChild(X.h("p", { text: "No saved versions yet." }));
    body.appendChild(X.h("table", { class: "nr__table" }, [X.h("tbody", {}, revisions.map((r) => X.h("tr", {}, [X.h("td", { text: fmt(r.at) }),
      X.h("td", { text: { draft: "Draft saved", publish: "Published", rollback: "Rolled back", reset: "Reset to original" }[r.kind] || r.kind }), X.h("td", { text: r.by }),
      X.h("td", {}, r.kind === "reset" ? [] : [btn("Open", async () => { const v = (await X.api("/api/site", { action: "revision", key: "_" + n, at: r.at })).revision; work[n] = structuredClone(v.doc); m.close(); draw(); refresh(); X.toast("That version is in the editor. Save draft to keep it."); }),
        r.kind !== "draft" ? btn("Roll back the live site to this", async () => { if (!confirm("Put this version on every page now?")) return; await X.api("/api/site", { action: "rollback", key: "_" + n, at: r.at }); X.toast("Rolled back."); m.close(); X.reload(); }) : null])])))]));
  }
  draw(); refresh();
}
