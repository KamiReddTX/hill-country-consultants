// Future issues: the magazine issues still to come, shown on the home page and the
// Magazine page under the current issue. Kept in the live site's "magazine" store, so
// the newsroom dashboard (on any copy of the site) edits what readers see:
//   config/future-issues  ->  JSON [{ id, month, issue, title, about, cover, alt }]
//   covers/<id>           ->  a cover image uploaded from the dashboard
// Until the dashboard saves a list, the two issues below (the covers that ship with
// the site) are shown.
import { getStore } from "@netlify/blobs";

export const magazineStore = () => getStore({ name: "magazine", consistency: "strong" });

export const SEED = [
  { id: "2027-02", month: "2027-02", issue: 9, title: "The Heart of Her", cover: "/covers/2027-02.jpg", alt: "",
    about: "The Heart of Her examines the state of Black women\u2019s health in America. Featuring cardiologist Dr. Keionna D. Grant, we explore healthcare disparities, medical history and women\u2019s wellness. This issue puts our health at the center of the conversation." },
  { id: "2027-03", month: "2027-03", issue: 10, title: "The Power of Her: Then. Now. Next.", cover: "/covers/2027-03.jpg", alt: "",
    about: "The Power of Her: Then. Now. Next. celebrates 88 Black women shaping Georgia\u2019s future. Featuring Governor-elect Keisha Lance Bottoms, we explore Black women\u2019s political leadership from Clayton County to statewide office. We also honor trailblazers in business, culture, education, and sports." },
];

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE = 5 * 1024 * 1024;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[a-z0-9-]{1,40}$/;

function clean(s, max) {
  return String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

/** The saved list, or the shipped one if nothing has been saved. */
export async function futureIssues(store) {
  const saved = await store.get("config/future-issues", { type: "json" });
  return saved ? { issues: saved, saved: true } : { issues: SEED, saved: false };
}

/** Check and save the whole list, in the order given. */
export async function saveFutureIssues(store, list) {
  if (!Array.isArray(list)) return { error: "That list did not arrive. Try again." };
  if (list.length > 12) return { error: "Show at most 12 future issues." };
  const out = [], seen = new Set();
  for (const [i, x] of list.entries()) {
    const n = i + 1;
    const month = clean(x.month, 7), title = clean(x.title, 160), about = clean(x.about, 900);
    if (!MONTH.test(month)) return { error: "Issue " + n + ": choose its month." };
    if (!title) return { error: "Issue " + n + ": add its title." };
    if (!about) return { error: "Issue " + n + ": add its description." };
    const cover = clean(x.cover, 300);
    if (!/^\/(covers\/[\w.-]+\.jpg|api\/future-cover\/[a-z0-9-]+(\?v=[a-z0-9]+)?)$/.test(cover)) return { error: "Issue " + n + ": upload its cover." };
    let id = ID.test(x.id || "") ? x.id : month + "-" + Math.random().toString(36).slice(2, 6);
    if (seen.has(id)) return { error: "Two issues are the same entry. Reload and try again." };
    seen.add(id);
    const issue = parseInt(x.issue, 10);
    out.push({ id, month, issue: issue > 0 && issue < 1000 ? issue : null, title, about, cover, alt: clean(x.alt, 300) });
  }
  await store.setJSON("config/future-issues", out);
  return { issues: out };
}

/** Store an uploaded cover; returns its public address. */
export async function saveCover(store, file) {
  if (!file || !file.size) return { error: "Choose the cover image." };
  if (!IMAGE_TYPES.includes(file.type)) return { error: "The cover must be a JPG, PNG or WebP image." };
  if (file.size > MAX_IMAGE) return { error: "That image is too large. Keep it under 5 MB." };
  const id = "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await store.set("covers/" + id, await file.arrayBuffer(), { metadata: { type: file.type } });
  return { cover: "/api/future-cover/" + id };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function monthName(m) { const [y, mm] = m.split("-"); return MONTHS[+mm - 1] + " " + y; }
