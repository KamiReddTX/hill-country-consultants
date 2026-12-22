// Volunteer opportunities (Phase 1): a public directory, one page per position,
// and outside application links. No applications are collected here.
// Store "volunteer":
//   positions/<id>   the position
//   slugs/<slug>     { id }
//   stats/<yyyy-mm>  counts: landing visits, position views, application-button clicks by platform
import { clean, slugify, isSlug, newId, updateJSON } from "./core.mjs";
import { SEED } from "./volunteer-seed.mjs";

export const STATUSES = [
  ["draft", "Draft"], ["coming-soon", "Coming Soon"], ["accepting", "Accepting Applications"], ["paused", "Applications Paused"],
  ["filled", "Position Filled"], ["closed", "Closed"], ["archived", "Archived"],
];
export const STATUS_NAME = Object.fromEntries(STATUSES);
const HIDDEN = ["draft", "archived"];

const ARR = (v) => (Array.isArray(v) ? v : []);
const nowISO = () => new Date().toISOString();

export async function allPositions(st) {
  const { blobs } = await st.list({ prefix: "positions/" });
  return (await Promise.all(blobs.map((b) => st.get(b.key, { type: "json" })))).filter(Boolean)
    .sort((a, b) => (a.order - b.order) || a.title.localeCompare(b.title));
}

/** Application links a visitor may use right now. Never an empty or expired link. */
export function activeLinks(p, now = Date.now()) {
  if (p.status !== "accepting") return [];
  return ARR(p.links).filter((l) => l.active && /^https:\/\/[^\s]+\.[^\s]+/.test(l.url) &&
    (!l.opensAt || Date.parse(l.opensAt) <= now) && (!l.closesAt || Date.parse(l.closesAt) + 86400000 > now))
    .sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0));
}

/** The status a visitor sees. "Accepting" with no usable link shows as Coming Soon. */
export function shownStatus(p, now = Date.now()) {
  if (p.status === "accepting" && !activeLinks(p, now).length) return "coming-soon";
  return p.status;
}
export function isPublic(p, now = Date.now()) {
  if (!p || HIDDEN.includes(p.status)) return false;
  if (p.publishAt && Date.parse(p.publishAt) > now) return false;
  if (p.expireAt && Date.parse(p.expireAt) + 86400000 <= now) return false;
  return true;
}

/** What a visitor gets: no internal notes, no inactive links. */
export function publicView(p, now = Date.now()) {
  const status = shownStatus(p, now);
  return {
    id: p.id, slug: p.slug, url: "/volunteer/" + p.slug, title: p.title, department: p.department, summary: p.summary,
    openings: p.openings, remote: p.remote, timeCommitment: p.timeCommitment, status, statusName: STATUS_NAME[status],
    featured: !!p.featured, image: p.image?.url ? { url: p.image.url, alt: p.image.alt || "" } : null,
    about: p.about, responsibilities: p.responsibilities, qualifications: p.qualifications, training: p.training,
    benefits: p.benefits, location: p.location, age: p.age, requirements: p.requirements, instructions: p.instructions,
    links: activeLinks(p, now).map((l) => ({ id: l.id, platform: l.platform, url: l.url, label: l.label || "Apply through " + l.platform, primary: !!l.primary })),
  };
}
export async function publicPositions(st, now = Date.now()) {
  return (await allPositions(st)).filter((p) => isPublic(p, now));
}

/** Load the 15 positions as drafts. Skips any whose title or link already exists. */
export async function seed(st) {
  const have = await allPositions(st);
  const added = [], skipped = [];
  for (const s of SEED) {
    const slug = slugify(s.title);
    if (have.some((p) => p.title === s.title || p.slug === slug) || (await st.get("slugs/" + slug, { type: "json" }))) { skipped.push(s.title); continue; }
    const r = await savePosition(st, {
      title: s.title, slug, department: s.department, openings: s.openings, remote: true, summary: s.summary, about: s.about,
      responsibilities: s.responsibilities, qualifications: s.qualifications, training: s.training,
      benefits: "Unpaid and remote, with flexible scheduling. Orientation, feedback and verification of completed volunteer hours.",
      timeCommitment: s.timeCommitment, location: s.location, age: "", requirements: "",
      instructions: "Applications are taken through the recruitment platforms listed on this page. Choose one to apply. Questions? Write to info@dbw-news.com.",
      internalNotes: "Listing title: " + s.listingTitle + "\nSuggested application questions:\n- " + s.questions.join("\n- "),
      status: "draft", order: s.n * 10, links: [],
    });
    (r.error ? skipped : added).push(s.title);
  }
  return { added, skipped };
}

export async function savePosition(st, input) {
  const existing = input.id ? await st.get("positions/" + clean(input.id, 40), { type: "json" }) : null;
  if (input.id && !existing) return { error: "That position could not be found. Reload the dashboard." };
  const title = clean(input.title, 200);
  if (!title) return { error: "Add the position title." };
  const status = STATUS_NAME[input.status] ? input.status : "draft";
  const id = existing?.id || newId();
  let slug = existing?.slug || "";
  const wanted = clean(input.slug, 100) ? slugify(input.slug) : "";
  const free = async (s) => { const r = await st.get("slugs/" + s, { type: "json" }); return !r || r.id === id; };
  const oldSlugs = [...(existing?.oldSlugs || [])];
  if (wanted && wanted !== slug) {
    if (!(await free(wanted))) return { error: "Another position already uses the link /volunteer/" + wanted + "." };
    if (slug) oldSlugs.push(slug);
    slug = wanted;
  } else if (!slug) {
    const base = slugify(title) || "position";
    slug = base;
    for (let n = 2; !(await free(slug)); n++) slug = base + "-" + n;
  }
  const date = (v) => { const s = clean(v, 40); return s && !isNaN(Date.parse(s)) ? s.slice(0, 10) : ""; };
  const links = ARR(input.links).slice(0, 12).map((l) => ({
    id: clean(l.id, 40) || newId(), platform: clean(l.platform, 80), url: clean(l.url, 800), label: clean(l.label, 80),
    primary: !!l.primary, opensAt: date(l.opensAt), closesAt: date(l.closesAt), active: l.active !== false,
  })).filter((l) => l.platform);
  const bad = links.find((l) => l.url && !/^https:\/\/[^\s]+\.[^\s]+/.test(l.url));
  if (bad) return { error: "The " + bad.platform + " link must be a full https:// address to the position's own application page." };
  const n = parseInt(input.openings, 10);
  const p = {
    ...(existing || {}), id, slug, oldSlugs, title, status,
    department: clean(input.department, 120), summary: clean(input.summary, 800), about: clean(input.about, 1500),
    responsibilities: clean(input.responsibilities, 4000), qualifications: clean(input.qualifications, 3000), training: clean(input.training, 2000),
    benefits: clean(input.benefits, 2000), timeCommitment: clean(input.timeCommitment, 500), location: clean(input.location, 1000),
    age: clean(input.age, 300), requirements: clean(input.requirements, 2000), instructions: clean(input.instructions, 1500),
    internalNotes: clean(input.internalNotes, 4000), remote: input.remote !== false,
    openings: Number.isFinite(n) ? Math.max(0, Math.min(99, n)) : 1, featured: !!input.featured,
    order: Number.isFinite(parseInt(input.order, 10)) ? parseInt(input.order, 10) : 999,
    publishAt: date(input.publishAt), expireAt: date(input.expireAt), links,
    image: input.image?.url ? { url: clean(input.image.url, 500), alt: clean(input.image.alt, 400), mediaId: clean(input.image.mediaId, 40) } : null,
    updatedAt: nowISO(), createdAt: existing?.createdAt || nowISO(),
  };
  await st.setJSON("positions/" + id, p);
  await st.setJSON("slugs/" + slug, { id });
  return { position: p };
}

export async function positionBySlug(st, slug) {
  if (!isSlug(slug)) return null;
  const ref = await st.get("slugs/" + slug, { type: "json" });
  return ref ? st.get("positions/" + ref.id, { type: "json" }) : null;
}

/* Counts only: no names, emails or addresses. A click is not an application. */
const EVENTS = ["landing", "view", "click", "partnership"];
export async function track(st, ev) {
  if (!EVENTS.includes(ev.event)) return;
  const month = new Date().toISOString().slice(0, 7);
  const key = ev.event + (ev.position ? ":" + clean(ev.position, 40) : "") + (ev.platform ? ":" + clean(ev.platform, 60) : "");
  await updateJSON(st, "stats/" + month, (s) => { s[key] = (s[key] || 0) + 1; return s; }, {});
}
export async function stats(st) {
  const { blobs } = await st.list({ prefix: "stats/" });
  const months = {};
  for (const b of blobs) months[b.key.slice(6)] = await st.get(b.key, { type: "json" });
  return months;
}
