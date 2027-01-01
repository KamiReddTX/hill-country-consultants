import {articleLink,button as resourceButton} from "./resources.mjs";
import { checkStory } from "./review.mjs";
// The newsroom: articles, sections, topics, series, revisions and search.
// Store "newsroom" (see core.mjs for the preview/live split):
//   articles/<id>            the article record
//   slugs/<slug>             { id } — every slug an article has ever had, so old links redirect
//   revisions/<id>/<time>    a full copy of the record before each save (last 40 kept)
//   autosave/<id>/<userId>   unsaved work in the editor
//   series/<id>              a series of articles
//   media/<id>, media-meta/<id>   uploaded photos and documents
//   config/taxonomy          editable topics and places
//   config/homepage          the editors' choices for the home page
import sanitizeHtml from "sanitize-html";
import { clean, slugify, isSlug, newId, esc, CAN, STATUS_BY_ROLE, WRITER_OPEN, updateJSON } from "./core.mjs";
import { today } from "./history.mjs";

// The website menu, in order. To rename a section change `name`; never change a key.
export const SECTIONS = [
  { key: "news", name: "News", page: "news", blurb: "Reporting from Georgia and across the United States on the decisions affecting Black American women, girls and our families." },
  { key: "the-long-look", name: "The Long Look", page: "the-long-look", blurb: "DBW Investigates. Our investigations and accountability reporting, built on public records, and followed until there is an answer." },
  { key: "leadership", name: "Leadership & Influence", page: "leadership", blurb: "Black women in leadership: elected office, government, business, education and the decisions that shape our communities." },
  { key: "money-business", name: "Money & Business", page: "money-business", blurb: "Founders, ownership, personal finance, investing and the economics of our households." },
  { key: "health-wellness", name: "Health & Wellness", page: "health-wellness", blurb: "Physical and mental health, prevention and care, and the research behind it." },
  { key: "education-career", name: "Education & Career", page: "education-career", blurb: "Schools, degrees, trades and the work of building a career." },
  { key: "culture", name: "Culture", page: "culture", blurb: "Arts, books, film, food, style, home, travel and sports." },
  { key: "history-heritage", name: "History & Heritage", page: "history-heritage", blurb: "Biography, archives and the women who came before us. Home of Today in Black Women\u2019s History." },
  { key: "my-two-cents", name: "My Two Cents", page: "my-two-cents", blurb: "From the editor. Editorials, commentary and perspective from Kami Redd and the editors of DBW News. Opinion, clearly marked as opinion." },
];
export const SECTION = Object.fromEntries(SECTIONS.map((s) => [s.key, s]));

export const CONTENT_TYPES = [
  "Investigative Report", "Investigative Editorial", "News Report", "Special Report", "Informative Article",
  "Educational Article", "Historical Report", "Feature", "Interview", "Analysis", "Editorial", "Commentary",
  "Opinion", "Political Commentary", "Continuing Coverage", "Follow-Up Report", "Sponsored Content",
];
// Opinion types are labelled so readers can tell them from straight news.
export const OPINION_TYPES = ["Investigative Editorial", "Editorial", "Commentary", "Opinion", "Political Commentary"];

export const STATUSES = [
  ["planned", "Planned"], ["in-research", "In Research"], ["in-progress", "In Progress"], ["draft", "Draft"],
  ["pending-review", "Pending Editorial Review"], ["fact-checking", "Fact-Checking"], ["approved", "Approved"],
  ["scheduled", "Scheduled"], ["published", "Published"], ["archived", "Archived"],
];
export const STATUS_NAME = Object.fromEntries(STATUSES);

/* Photos: every article carries 3 to 5. Photo 1 leads the story; photos 2-5 sit inside it.
   A story can be drafted with fewer, but it needs 3 (each with alt text and a credit)
   before it goes to the editors or is published. */
export const PHOTOS_MIN = 3, PHOTOS_MAX = 5;
const PHOTO_GATE = ["pending-review", "fact-checking", "approved", "scheduled", "published"];
function cleanPhoto(p) {
  if (!p || !(p.mediaId || /^https:\/\//.test(p.url || "") || /^\/api\/media\//.test(p.url || ""))) return null;
  return {
    mediaId: clean(p.mediaId, 40), url: clean(p.url, 500), alt: clean(p.alt, 400),
    caption: clean(p.caption, 600), credit: clean(p.credit, 200), source: clean(p.source, 200),
    copyright: clean(p.copyright, 200), license: clean(p.license, 400),
  };
}
/** Every photo on an article, lead photo first. */
export function photosOf(a) { return [a.image, ...(a.photos || [])].filter((p) => p && p.url); }

export const COMPONENTS = [
  "Key Findings", "Investigation Summary", "Timeline of Events", "Supporting Evidence", "Public Records",
  "Official Statements", "Agency Responses", "Requests for Comment", "Interview Excerpts", "Research Methodology",
  "Data Sources", "Related Legislation", "Court Documents", "Subsequent Developments", "Notes",
];

const DEFAULT_TAXONOMY = {
  topics: [
    "Leadership & Influence", "Business & Entrepreneurship", "Money & Wealth", "Education & Career", "Health & Wellness",
    "Beauty & Fashion", "Relationships & Family", "Food & Culinary Culture", "Home & Living", "Travel & Leisure",
    "Arts & Entertainment", "Science & Technology", "Spirituality & Personal Growth", "History & Heritage", "Sports",
    "Justice & Society", "Black Women\u2019s Health", "Politics", "Government and Public Policy", "Civil Rights",
    "Criminal Justice", "Black American History", "Religion and Society", "Housing and Homelessness",
    "Family and Community", "Media and Representation", "Women\u2019s Rights", "Public Accountability", "Voting and Elections",
  ].map((name) => ({ key: slugify(name), name })),
  places: ["National", "Georgia", "Atlanta, Georgia"].map((name) => ({ key: slugify(name), name })),
};

/* ---------------- safe article HTML ---------------- */

const SANITIZE = {
  allowedTags: ["p", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "a", "blockquote", "ul", "ol", "li", "br", "hr",
    "table", "thead", "tbody", "tr", "th", "td", "caption", "figure", "figcaption", "img", "sup", "sub", "div", "span", "cite"],
  allowedAttributes: {
    a: ["href", "title", "id"], img: ["src", "alt", "width", "height", "data-media"], blockquote: ["class"],
    div: ["class"], figure: ["class"], span: ["class"], sup: ["id", "class"], li: ["id"], th: ["colspan", "rowspan", "scope"],
    td: ["colspan", "rowspan"], ol: ["start"], p: ["class"], h2: ["id"], h3: ["id"],
  },
  allowedClasses: {
    blockquote: ["pull"], div: ["gallery", "doc-link", "divider"], figure: ["inline", "wide", "chart"], span: ["smallcaps"], p: ["note"],
    sup: ["fn"],
  },
  allowedSchemes: ["https", "http", "mailto"],
  allowedSchemesByTag: { img: ["https"] },
  allowProtocolRelative: false,
  transformTags: {
    b: "strong", i: "em",
    a: (tag, attribs) => {
      const href = attribs.href || "";
      const external = /^https?:\/\//i.test(href) && !/^https?:\/\/(www\.)?dbw-news\.com/i.test(href);
      return { tagName: "a", attribs: { ...attribs, ...(external ? { target: "_blank", rel: "noopener" } : {}) } };
    },
  },
  exclusiveFilter: (frame) => frame.tag === "img" && !/^(\/api\/media\/|https:\/\/)/.test(frame.attribs.src || ""),
  nonTextTags: ["style", "script", "textarea", "option", "noscript"],
};
// a target/rel added by the transform must survive the attribute filter
SANITIZE.allowedAttributes.a.push("target", "rel");
// Pasted Word/Google formatting comes through as relative /api/media links; keep those.
export function cleanHTML(html) {
  return sanitizeHtml(String(html || ""), {
    ...SANITIZE,
    allowedSchemesAppliedToAttributes: ["href", "cite"],
  }).replace(/<p>\s*(<br\s*\/?>)?\s*<\/p>/g, "").trim();
}
export function textOf(html) {
  return sanitizeHtml(String(html || "").replace(/<\/(p|h\d|li|blockquote|figcaption|td|th|div)>|<br\s*\/?>/g, " $&"), { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ").trim();
}
export function wordCount(html) { const t = textOf(html); return t ? t.split(" ").length : 0; }
export const readingMinutes = (words) => Math.max(1, Math.round(words / 230));

/** A preview of about `words` words, ending on a full sentence where possible. Never the whole body. */
export function excerpt(text, words = 40) {
  const w = String(text || "").split(/\s+/).filter(Boolean);
  if (w.length <= words) return w.join(" ");
  const cut = w.slice(0, words).join(" ");
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > cut.length * 0.5 ? cut.slice(0, end + 1) : cut.replace(/[,;:]$/, "") + "\u2026";
}

/* ---------------- articles ---------------- */

const ARR = (v, max = 30) => (Array.isArray(v) ? v : []).map((x) => clean(x, 120)).filter(Boolean).slice(0, max);
const nowISO = () => new Date().toISOString();

/** Is it on the public site right now? */
export function isLive(a, now = Date.now()) {
  if (!a) return false;
  if (a.status === "published") return true;
  return a.status === "scheduled" && a.publishAt && Date.parse(a.publishAt) <= now;
}

export async function allArticles(st) {
  const { blobs } = await st.list({ prefix: "articles/" });
  const all = (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean);
  return all.sort((a, b) => (b.publishAt || b.updatedAt || "").localeCompare(a.publishAt || a.updatedAt || ""));
}
export const getArticle = (st, id) => (id ? st.get("articles/" + id, { type: "json" }) : null);
export async function articleBySlug(st, slug) {
  if (!isSlug(slug)) return null;
  const ref = await st.get("slugs/" + slug, { type: "json" });
  return ref ? getArticle(st, ref.id) : null;
}

/** What a reader's list needs: never the body. */
export function card(a, words = 35) {
  return {
    id: a.id, slug: a.slug, url: "/articles/" + a.slug, title: a.title, subtitle: a.subtitle || "",
    preview: a.preview || excerpt(a.text || "", words), section: a.section, sectionName: SECTION[a.section]?.name || "",
    secondary: a.secondary || [], contentType: a.contentType || "", opinion: OPINION_TYPES.includes(a.contentType),
    author: a.author || "", publishAt: a.publishAt, updatedAt: a.updatedAt, minutes: a.minutes || 1,
    image: a.image?.url ? { url: a.image.url, alt: a.image.alt || "" } : null, feature: a.feature || "", planMonth: a.planMonth || "",
    topics: a.topics || [], places: a.places || [], series: a.seriesId || "", seriesPart: a.seriesId ? a.seriesPart || "" : "", featured: !!a.featured, breaking: !!a.breaking,
  };
}

export function canEdit(user, a) {
  if (!user) return false;
  if (CAN.editAnyArticle(user)) return true;
  return a.createdBy === user.id || (a.authorIds || []).includes(user.id);
}

/** Save an article from the editor. Returns { article } or { error }. */
export async function saveArticle(st, user, input) {
  const existing = input.id ? await getArticle(st, input.id) : null;
  if (input.id && !existing) return { error: "That article could not be found. Reload the dashboard." };
  if (existing && !canEdit(user, existing)) return { error: "You do not have permission to change this article." };
  if (existing && input.baseUpdatedAt && existing.updatedAt !== input.baseUpdatedAt)
    return { error: "Someone else saved this article since you opened it. Reload it before saving, so their changes are not lost.", conflict: true };

  const title = clean(input.title, 300);
  if (!title) return { error: "Add the article title." };
  const section = clean(input.section, 40);
  let status = clean(input.status, 30) || "draft";
  if (!STATUS_NAME[status]) return { error: "Choose a status." };
  // A story still being planned may not have a section yet; it needs one before it moves on.
  if (section && !SECTION[section]) return { error: "Choose the primary section." };
  if (!section && !["planned", "in-research"].includes(status)) return { error: "Choose the primary section before moving this story past planning." };
  const allowed = STATUS_BY_ROLE[user.role];
  if (allowed && existing && !WRITER_OPEN.includes(existing.status))
    return { error: "This story is locked while it is with the editors (" + STATUS_NAME[existing.status] + "). An editor can return it to you for edits.", locked: true };
  if (allowed && !allowed.includes(status) && status !== existing?.status)
    return { error: "Your role can't set a story to \u201c" + STATUS_NAME[status] + "\u201d. An editor approves it, and a publisher releases it." };
  const LIVE = ["scheduled", "published"];
  if (!CAN.publish(user) && (LIVE.includes(status) || LIVE.includes(existing?.status)))
    return { error: existing && LIVE.includes(existing.status)
      ? "This story is " + STATUS_NAME[existing.status].toLowerCase() + ". Only a designated publisher can change it or take it down."
      : "Approved is not published: only a designated publisher can schedule or publish. Set it to Approved and a publisher will release it." };

  const body = cleanHTML(input.body);
  if (["scheduled", "published"].includes(status) && !textOf(body)) return { error: "A published article needs its full text." };

  const lead = cleanPhoto(input.image);
  const extra = (Array.isArray(input.photos) ? input.photos : []).map(cleanPhoto).filter(Boolean).slice(0, PHOTOS_MAX - (lead ? 1 : 0));
  const pics = [lead, ...extra].filter(Boolean);
  // Stories published before this rule keep working: the check runs when a story moves forward, or once it already met it.
  const hadPhotos = existing ? photosOf(existing).length : 0;
  // An editor may approve a photo exception for a records-only or sensitive story, so no one
  // adds filler images. Only editors and administrators can set or clear it.
  const photoException = CAN.editAnyArticle(user) ? clean(input.photoException, 300) : existing?.photoException || "";
  if (PHOTO_GATE.includes(status) && (status !== existing?.status || hadPhotos >= PHOTOS_MIN)) {
    if (pics.length < PHOTOS_MIN && !photoException)
      return { error: "This story needs at least " + PHOTOS_MIN + " photos before it goes to the editors or is published. It has " + pics.length + ". Add them under Photos." };
    const k = pics.findIndex((p) => !p.alt || !p.credit);
    if (k >= 0) return { error: "Photo " + (k + 1) + " needs its alt text (a description for blind readers) and a photo credit." };
  }

  if (input.mondayUrl && !/^https:\/\/([a-z0-9-]+\.)*monday\.com\/[^\s"<>]*$/i.test(input.mondayUrl))
    return { error: "The Monday item link must be a monday.com address (copy it from the item in Monday)." };

  let publishAt = clean(input.publishAt, 40);
  if (publishAt && isNaN(Date.parse(publishAt))) return { error: "That publication date and time is not valid." };
  if (status === "scheduled" && !publishAt) return { error: "Choose when the scheduled article goes up." };
  if (status === "published" && !publishAt) publishAt = existing?.publishAt || nowISO();
  if (publishAt) publishAt = new Date(publishAt).toISOString();

  const decision = checkStory(input, user, existing, status, publishAt);
  if (decision.error) return decision;

  // The permanent link. Set once; a change keeps the old link working.
  let slug = existing?.slug || "";
  const wanted = clean(input.slug, 100) ? slugify(input.slug, 90) : "";
  const oldSlugs = existing?.oldSlugs ? [...existing.oldSlugs] : [];
  const id = existing?.id || newId();
  const free = async (s) => { const r = await st.get("slugs/" + s, { type: "json" }); return !r || r.id === id; };
  if (wanted && wanted !== slug) {
    if (!(await free(wanted))) return { error: "Another article already uses the link /articles/" + wanted + ". Choose a different one." };
    if (slug) oldSlugs.push(slug);
    slug = wanted;
  } else if (!slug) {
    const base = slugify(title, 90) || "article";
    slug = base;
    for (let n = 2; !(await free(slug)); n++) slug = base + "-" + n;
  }

  const sources = (Array.isArray(input.documents) ? input.documents : []).slice(0, 60).map((d) => ({
    mediaId: clean(d.mediaId, 40), url: clean(d.url, 500), title: clean(d.title, 200), description: clean(d.description, 600),
    date: clean(d.date, 40), org: clean(d.org, 200), credit: clean(d.credit, 200),
    public: CAN.publishDocuments(user) ? d.public === true : !!existing?.documents?.find((x) => x.mediaId === d.mediaId && x.public),
  })).filter((d) => d.title && (d.mediaId || /^https:\/\//.test(d.url)));

  // Who the story is assigned to. Editors and administrators choose; the assigned writers can then open and write it.
  let authorIds = existing?.authorIds || [user.id];
  if (CAN.editAnyArticle(user) && Array.isArray(input.assignees)) {
    const ids = [...new Set(input.assignees.map((x) => clean(x, 40)).filter(Boolean))].slice(0, 10);
    authorIds = [];
    for (const uid of ids) if (await st.get("users/" + uid, { type: "json" })) authorIds.push(uid);
  }

  const words = wordCount(body);
  const a = {
    ...(existing || {}),
    id, slug, oldSlugs, title,
    subtitle: clean(input.subtitle, 400), summary: clean(input.summary, 1200), preview: clean(input.preview, 900),
    body, text: textOf(body), words, minutes: readingMinutes(words),
    author: clean(input.author, 200), contributors: clean(input.contributors, 400), authorBio: clean(input.authorBio, 1500),
    authorIds,
    section, secondary: ARR(input.secondary, 8).filter((k) => SECTION[k] && k !== section),
    contentType: CONTENT_TYPES.includes(input.contentType) ? input.contentType : "",
    topics: ARR(input.topics), places: ARR(input.places), tags: ARR(input.tags, 40),
    seriesId: clean(input.seriesId, 40), seriesPart: clean(input.seriesPart, 40),
    parentId: clean(input.parentId, 40), related: ARR(input.related, 12),
    featured: CAN.publish(user) ? !!input.featured : !!existing?.featured,
    breaking: CAN.publish(user) ? !!input.breaking : !!existing?.breaking,
    status, publishAt: publishAt || "",
    image: lead, photos: extra,
    components: (Array.isArray(input.components) ? input.components : []).slice(0, 20)
      .map((c) => ({ type: COMPONENTS.includes(c.type) ? c.type : "Notes", title: clean(c.title, 200), html: cleanHTML(c.html) }))
      .filter((c) => textOf(c.html)),
    resourceKeys: CAN.editAnyArticle(user) && Array.isArray(input.resourceKeys) ? input.resourceKeys : existing?.resourceKeys || [],
    documents: sources, review: decision.review,
    corrections: (Array.isArray(input.corrections) ? input.corrections : []).slice(0, 40)
      .map((c) => ({ date: clean(c.date, 40), kind: c.kind === "update" ? "update" : "correction", text: clean(c.text, 2000) })).filter((c) => c.text),
    seoTitle: clean(input.seoTitle, 200), metaDescription: clean(input.metaDescription, 400), socialDescription: clean(input.socialDescription, 400),
    notes: clean(input.notes, 5000), // private newsroom notes: never shown on the site
    feature: clean(input.feature, 120), // the magazine feature or column, e.g. "Her Body"
    planMonth: /^\d{4}-(0[1-9]|1[0-2])$/.test(input.planMonth || "") ? input.planMonth : "",
    // Private workflow fields: shown in the dashboard only, never on the public site.
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate || "") ? input.dueDate : "",
    blocker: clean(input.blocker, 200),
    photoException,
    // The editor's note when a story is returned for edits; cleared when the writer sends it back.
    returnNote: !CAN.editAnyArticle(user) ? (status === "pending-review" ? "" : existing?.returnNote || "")
      : (status === "draft" && existing && !WRITER_OPEN.includes(existing.status) ? clean(input.returnNote, 600) : (WRITER_OPEN.includes(status) ? existing?.returnNote || "" : "")),
    mondayUrl: /^https:\/\/([a-z0-9-]+\.)*monday\.com\/[^\s"<>]*$/i.test(input.mondayUrl || "") ? clean(input.mondayUrl, 500) : "",
    updatedAt: nowISO(), updatedBy: user.id, updatedByName: user.name,
    createdAt: existing?.createdAt || nowISO(), createdBy: existing?.createdBy || user.id,
  };
  // "Updated" shows on the article only when a published story's text changes.
  a.publicUpdatedAt = existing && isLive(existing) && existing.body !== a.body ? nowISO() : existing?.publicUpdatedAt || "";

  if (existing) {
    await st.setJSON("revisions/" + id + "/" + existing.updatedAt, existing);
    const { blobs } = await st.list({ prefix: "revisions/" + id + "/" });
    const old = blobs.map((b) => b.key).sort().slice(0, -40);
    await Promise.all(old.map((k) => st.delete(k)));
  }
  await st.setJSON("articles/" + id, a);
  await st.setJSON("slugs/" + slug, { id });
  await st.delete("autosave/" + id + "/" + user.id);
  return { article: a };
}

export async function revisions(st, id) {
  const { blobs } = await st.list({ prefix: "revisions/" + id + "/" });
  return blobs.map((b) => b.key.split("/").pop()).sort().reverse();
}

/* ---------------- topics, places, series, home page ---------------- */

export async function taxonomy(st) {
  return (await st.get("config/taxonomy", { type: "json" })) || DEFAULT_TAXONOMY;
}
export async function saveTaxonomy(st, input) {
  const list = (v) => (Array.isArray(v) ? v : []).map((x) => clean(x.name ?? x, 120)).filter(Boolean)
    .map((name) => ({ key: slugify(name), name })).filter((x, i, all) => all.findIndex((y) => y.key === x.key) === i).slice(0, 300);
  const t = { topics: list(input.topics), places: list(input.places) };
  await st.setJSON("config/taxonomy", t);
  return t;
}

export async function allSeries(st) {
  const { blobs } = await st.list({ prefix: "series/" });
  return (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean).sort((a, b) => a.title.localeCompare(b.title));
}
export async function saveSeries(st, user, input) {
  const title = clean(input.title, 200);
  if (!title) return { error: "Add the series title." };
  const id = clean(input.id, 40) || newId();
  const existing = await st.get("series/" + id, { type: "json" });
  const all = await allSeries(st);
  let slug = clean(input.slug, 100) ? slugify(input.slug) : existing?.slug || slugify(title);
  if (all.some((s) => s.slug === slug && s.id !== id)) return { error: "Another series already uses that link." };
  const s = {
    id, slug, title, description: clean(input.description, 1000), intro: cleanHTML(input.intro), team: clean(input.team, 300),
    status: ["active", "continuing", "concluded"].includes(input.status) ? input.status : "active",
    cover: input.cover?.url ? { url: clean(input.cover.url, 500), alt: clean(input.cover.alt, 400), mediaId: clean(input.cover.mediaId, 40) } : null,
    order: ARR(input.order, 200), updatedAt: nowISO(), createdAt: existing?.createdAt || nowISO(),
  };
  await st.setJSON("series/" + id, s);
  return { series: s };
}

export const HOME_BLOCKS = [
  { key: "lead", name: "Lead story" }, { key: "featured", name: "Featured stories" }, { key: "latest", name: "Latest news" },
  ...SECTIONS.map((s) => ({ key: "section:" + s.key, name: s.name })), { key: "history", name: "Today in Black Women\u2019s History" },
];
const DEFAULT_HOME = {
  lead: "", featured: [],
  blocks: ["lead", "featured", "section:the-long-look", "latest", "section:news", "section:leadership", "history", "section:my-two-cents"]
    .map((key) => ({ key, show: true, pinned: [] })),
};
export async function homeConfig(st) { return (await st.get("config/homepage", { type: "json" })) || DEFAULT_HOME; }
export async function saveHome(st, input) {
  const keys = HOME_BLOCKS.map((b) => b.key);
  const h = {
    lead: clean(input.lead, 40), featured: ARR(input.featured, 6),
    blocks: (Array.isArray(input.blocks) ? input.blocks : []).filter((b) => keys.includes(b.key))
      .map((b) => ({ key: b.key, show: b.show !== false, pinned: ARR(b.pinned, 6) })),
  };
  await st.setJSON("config/homepage", h);
  return h;
}

/** The home page: previews only, each article shown at most once. */
export async function homeData(st, now = Date.now()) {
  const live = (await allArticles(st)).filter((a) => isLive(a, now));
  const byId = Object.fromEntries(live.map((a) => [a.id, a]));
  const cfg = await homeConfig(st);
  const used = new Set();
  const take = (a, words) => { used.add(a.id); return card(a, words); };
  const pick = (ids, pool, n, words) => {
    const out = [];
    for (const id of ids) if (byId[id] && !used.has(id) && out.length < n) out.push(take(byId[id], words));
    for (const a of pool) if (!used.has(a.id) && out.length < n) out.push(take(a, words));
    return out;
  };
  const blocks = [];
  for (const b of cfg.blocks) {
    if (!b.show) continue;
    if (b.key === "lead") {
      const lead = pick([cfg.lead, ...b.pinned], live.filter((a) => a.featured), 1, 70);
      if (!lead.length && live.length) lead.push(take(live.find((a) => !used.has(a.id)), 70));
      if (lead[0]) blocks.push({ key: "lead", name: "Lead story", items: lead });
    } else if (b.key === "featured") {
      const items = pick([...cfg.featured, ...b.pinned], live.filter((a) => a.featured), 3, 45);
      if (items.length) blocks.push({ key: "featured", name: "Featured", items });
    } else if (b.key === "latest") {
      const items = pick(b.pinned, live, 6, 25);
      if (items.length) blocks.push({ key: "latest", name: "Latest news", items });
    } else if (b.key.startsWith("section:")) {
      const s = SECTION[b.key.slice(8)];
      if (!s) continue;
      const pool = live.filter((a) => a.section === s.key || (a.secondary || []).includes(s.key));
      const items = pick(b.pinned, pool, 3, 30);
      if (items.length) blocks.push({ key: b.key, name: s.name, url: "/" + s.page, items });
    } else if (b.key === "history") {
      blocks.push({ key: "history", name: "Today in Black Women\u2019s History", url: "/today-in-history" });
    }
  }
  return { blocks };
}

/* ---------------- search ---------------- */

export function search(articles, q, f = {}, now = Date.now(), seriesTitles = {}) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 12);
  let list = articles.filter((a) => isLive(a, now));
  if (f.section) list = list.filter((a) => a.section === f.section || (a.secondary || []).includes(f.section));
  if (f.topic) list = list.filter((a) => (a.topics || []).includes(f.topic));
  if (f.place) list = list.filter((a) => (a.places || []).includes(f.place));
  if (f.series) list = list.filter((a) => a.seriesId === f.series);
  if (f.author) list = list.filter((a) => (a.author || "").toLowerCase().includes(String(f.author).toLowerCase()));
  if (f.type) list = list.filter((a) => a.contentType === f.type);
  if (f.year) list = list.filter((a) => (a.publishAt || "").startsWith(f.year));
  if (f.month && f.year) list = list.filter((a) => (a.publishAt || "").startsWith(f.year + "-" + f.month));
  if (!words.length) return list;
  const scored = list.map((a) => {
    const head = (a.title + " " + (a.subtitle || "")).toLowerCase();
    const meta = [a.author, a.contributors, (a.topics || []).join(" "), (a.places || []).join(" "), (a.tags || []).join(" "), SECTION[a.section]?.name,
      seriesTitles[a.seriesId] || "", a.seriesId ? a.seriesPart || "" : ""].join(" ").toLowerCase();
    const body = ((a.text || "") + " " + (a.components || []).map((c) => (c.title || "") + " " + textOf(c.html)).join(" ")).toLowerCase();
    let score = 0;
    for (const w of words) {
      if (head.includes(w)) score += 10; else if (meta.includes(w)) score += 5; else if (body.includes(w)) score += 1; else return null;
    }
    return [score, a];
  }).filter(Boolean);
  return scored.sort((x, y) => y[0] - x[0]).map((x) => x[1]);
}

/* ---------------- the article page ---------------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(d).split("-");
  return MONTHS[+p[1] - 1] + " " + +p[2] + ", " + p[0];
}

function figure(p, cls) {
  const cap = [p.caption ? esc(p.caption) : "", p.credit ? '<span class="story__credit">' + esc(p.credit) + "</span>" : ""].filter(Boolean).join(" ");
  return '<figure class="' + cls + '"><img src="' + esc(p.url) + '" alt="' + esc(p.alt || "") + '" loading="lazy" decoding="async">' +
    (cap ? "<figcaption>" + cap + "</figcaption>" : "") + "</figure>";
}
/** Splits cleaned article HTML into its top-level blocks (paragraphs, headings, lists, quotes). */
export function blocksOf(html) {
  const out = []; let depth = 0, start = 0; const re = /<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi; let m;
  const VOID = /^(br|hr|img)$/i;
  while ((m = re.exec(html))) {
    if (VOID.test(m[2]) || m[3]) { if (depth === 0 && /^(hr|img)$/i.test(m[2])) { out.push(html.slice(start, re.lastIndex)); start = re.lastIndex; } continue; }
    if (m[1]) { depth--; if (depth <= 0) { depth = 0; out.push(html.slice(start, re.lastIndex)); start = re.lastIndex; } }
    else depth++;
  }
  if (html.slice(start).trim()) out.push(html.slice(start));
  return out.map((b) => b.trim()).filter(Boolean);
}
/** The body with photos 2-5 spaced evenly through it: never before the second paragraph,
    never right after a heading, never two in a row. Photos that do not fit close the story. */
export function bodyWithPhotos(html, photos) {
  const blocks = blocksOf(html), n = photos.length;
  if (!n) return { body: html, rest: [] };
  const spots = [];
  for (let k = 1; k <= n; k++) {
    let at = Math.max(2, Math.round((k * blocks.length) / (n + 1)));
    while (at < blocks.length && /^<h[2-4]/i.test(blocks[at - 1])) at++;
    if (spots.length && at <= spots[spots.length - 1] + 1) at = spots[spots.length - 1] + 2;
    if (at >= blocks.length) break;
    spots.push(at);
  }
  const out = [];
  blocks.forEach((b, i) => { out.push(b); const k = spots.indexOf(i + 1); if (k >= 0) out.push(figure(photos[k], "story__fig story__fig--inline")); });
  return { body: out.join("\n"), rest: photos.slice(spots.length) };
}

export function articleHTML(a, extras = {}) {
  const s = SECTION[a.section] || { name: "", page: "" };
  const opinion = OPINION_TYPES.includes(a.contentType);
  const url = "https://dbw-news.com/articles/" + a.slug;
  const out = [];
  out.push('<article class="story' + (opinion ? " story--opinion" : "") + '">');
  out.push('<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">/</span> <a href="/' + s.page + '">' + esc(s.name) + "</a></nav>");
  out.push('<header class="story__head">');
  out.push('<div class="story__labels"><a class="label story__section" href="/' + s.page + '">' + esc(s.name) + "</a>" +
    (a.feature ? '<span class="story__type">' + esc(a.feature) + "</span>" : "") +
    (a.contentType ? '<span class="story__type' + (opinion ? " story__type--opinion" : "") + '">' + esc(a.contentType) + "</span>" : "") +
    (a.breaking ? '<span class="story__breaking">Breaking</span>' : "") + "</div>");
  out.push("<h1>" + esc(a.title) + "</h1>");
  if (a.subtitle) out.push('<p class="story__dek">' + esc(a.subtitle) + "</p>");
  const by = [a.author ? "By " + esc(a.author) : "", a.contributors ? "with " + esc(a.contributors) : ""].filter(Boolean).join(" ");
  out.push('<div class="story__meta">' + (by ? '<span class="story__by">' + by + "</span>" : "") +
    '<span><time datetime="' + esc(a.publishAt) + '">' + longDate(a.publishAt) + "</time></span>" +
    (a.publicUpdatedAt && a.publicUpdatedAt > a.publishAt ? '<span>Updated <time datetime="' + esc(a.publicUpdatedAt) + '">' + longDate(a.publicUpdatedAt) + "</time></span>" : "") +
    "<span>" + (a.minutes || 1) + " min read</span></div>");
  out.push('<div class="share" data-share data-url="' + esc(url) + '" data-title="' + esc(a.title) + '"></div>');
  out.push("</header>");
  if (extras.issue && extras.issue.title) {
    const [y, m] = extras.issue.month.split("-");
    out.push('<p class="story__series">From the ' + MONTHS[+m - 1] + " " + y + " issue: <strong>" + esc(extras.issue.title) + "</strong>" + (extras.issue.subtitle ? " &middot; " + esc(extras.issue.subtitle) : "") + "</p>");
  }
  if (a.seriesId && extras.series) {
    const sr = extras.series;
    out.push('<p class="story__series">Part of <a href="/series/' + esc(sr.slug) + '">' + esc(sr.title) + "</a>" + (a.seriesPart ? " &middot; " + esc(a.seriesPart) : "") + "</p>");
  }
  const pics = photosOf(a);
  if (pics[0]) out.push(figure(pics[0], "story__fig story__fig--lead").replace(' loading="lazy"', ' fetchpriority="high"'));
  if (a.contentType === "Sponsored Content") out.push('<p class="story__paid"><strong>Paid placement.</strong> This is sponsored content, paid for by an advertiser and labeled so it is not mistaken for our reporting. Our newsroom did not write or edit it.</p>');
  if (opinion) out.push('<p class="story__opinion-note">This is ' + (a.contentType === "Investigative Editorial" ? "an investigative editorial" : "opinion") + ": the view of its author, labelled so it is not mistaken for straight news.</p>");
  if (a.summary) out.push('<p class="story__intro">' + esc(a.summary) + "</p>");
  const placed = bodyWithPhotos(a.body, pics.slice(1));
  out.push('<div class="story__body">' + placed.body + "</div>");
  if (placed.rest.length) out.push('<section class="story__gallery" aria-label="More photos">' + placed.rest.map((p) => figure(p, "story__fig")).join("") + "</section>");
  for (const c of a.components || []) {
    out.push('<section class="story__part"><h2>' + esc(c.title || c.type) + "</h2>" + c.html + "</section>");
  }
  if(extras.resources?.length){
    out.push('<section class="story__part story__docs" data-reader-resources><h2>Related resources</h2><ul>');
    for(const resource of extras.resources){
      const action=resource.category==="Free Downloads"?"View download":resourceButton(resource);
      out.push('<li><a href="'+esc(articleLink(resource))+'">'+esc(resource.title)+'</a> · '+action+'</li>');
    }
    out.push("</ul></section>");
  }
  const docs = (a.documents || []).filter((d) => d.public);
  if (docs.length) {
    out.push('<section class="story__part story__docs"><h2>Sources and documents</h2><ul>');
    for (const d of docs) {
      const href = d.mediaId ? "/api/media/" + d.mediaId : d.url;
      out.push('<li><a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(d.title) + "</a>" +
        [d.org, d.date].filter(Boolean).map((x) => " &middot; " + esc(x)).join("") +
        (d.description ? "<br>" + esc(d.description) : "") + (d.credit ? ' <span class="story__credit">' + esc(d.credit) + "</span>" : "") + "</li>");
    }
    out.push("</ul></section>");
  }
  if ((a.corrections || []).length) {
    out.push('<section class="story__part story__corrections"><h2>Corrections and updates</h2><ul>');
    for (const c of a.corrections) out.push("<li><strong>" + (c.kind === "update" ? "Update" : "Correction") + (c.date ? ", " + esc(c.date) : "") + ":</strong> " + esc(c.text) + "</li>");
    out.push("</ul></section>");
  }
  if (a.authorBio) out.push('<section class="story__author"><h2>About the author</h2><p>' + esc(a.authorBio) + "</p></section>");
  if (extras.seriesNav) out.push(extras.seriesNav);
  if (extras.related?.length) {
    out.push('<section class="story__related"><h2>Related reporting</h2><ul class="scards">');
    for (const r of extras.related) {
      out.push('<li><a class="scard" href="' + r.url + '"><div class="scard__body"><div class="scard__section">' + esc(r.sectionName) + '</div><h3 class="scard__title">' + esc(r.title) + '</h3><p class="scard__dek">' + esc(r.preview) + "</p></div></a></li>");
    }
    out.push("</ul></section>");
  }
  out.push('<p class="story__standards">DBW News is independent: funders and advertisers do not choose what we report. <a href="/standards">Our standards</a> &middot; <a href="/talk-back">Talk Back: reply or request a correction</a></p>');
  out.push('<aside class="story__join"><h2>Keep DBW News reader-funded</h2><p>Reporting like this is paid for by readers. <a href="/donate">Support the newsroom</a>, or <a href="/#first-title">join the list</a> for the January relaunch.</p></aside>');
  out.push("</article>");
  return out.join("\n");
}

/** Structured data search engines read for a news article. */
export function articleLD(a) {
  const url = "https://dbw-news.com/articles/" + a.slug;
  const s = SECTION[a.section];
  return JSON.stringify([
    {
      "@context": "https://schema.org", "@type": OPINION_TYPES.includes(a.contentType) ? "OpinionNewsArticle" : "NewsArticle",
      headline: a.seoTitle || a.title, description: a.metaDescription || a.subtitle || excerpt(a.text, 30),
      url, mainEntityOfPage: url, datePublished: a.publishAt, dateModified: a.publicUpdatedAt || a.publishAt,
      articleSection: s?.name, wordCount: a.words,
      image: photosOf(a).length ? photosOf(a).map((p) => p.url.startsWith("/") ? "https://dbw-news.com" + p.url : p.url) : undefined,
      author: a.author ? [{ "@type": "Person", name: a.author }] : [{ "@type": "Organization", name: "DBW News" }],
      publisher: { "@type": "NewsMediaOrganization", name: "DBW News", logo: { "@type": "ImageObject", url: "https://dbw-news.com/dbw-news-seal-512.png" } },
    },
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: "https://dbw-news.com/" },
        { "@type": "ListItem", position: 2, name: s?.name, item: "https://dbw-news.com/" + s?.page },
        { "@type": "ListItem", position: 3, name: a.title, item: url },
      ],
    },
  ]).replace(/</g, "\\u003c");
}
