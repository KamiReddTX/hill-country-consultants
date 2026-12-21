// Today in Black Women's History: the entries, where they are kept, and who
// may change them. The two functions in netlify/functions call into this file.
//
// Entries are kept in Netlify Blobs (store "history"), one per date:
//   entries/2026-12-06  ->  JSON { date, name, text, alt, image }
//   images/2026-12-06   ->  the graphic itself
// An entry dated in the future stays hidden until its day (Eastern time), so
// days can be loaded ahead of time.
//
// The desk passcode is checked against a salted scrypt hash, never stored in
// plain text. To change it, set HISTORY_DESK_PASSCODE in Netlify (Site
// configuration > Environment variables); that then replaces this hash.
import { scryptSync, timingSafeEqual } from "node:crypto";

const DESK = {
  salt: "3644ce6ad89e8558b25141d4e86aad64",
  hash: "0889c22d43119e1da85844fd27709d3a72212ce9667e574aa8c1d668cb34be6a",
};

// Entries that ship with the site itself. One added at the desk for the same
// date takes its place; one removed at the desk is hidden.
export const SEED = [
  {
    date: "2026-12-06",
    name: "Marie Van Brittan Brown",
    alt: "This Day in Black Women's History, December 6: Marie Van Brittan Brown, inventor of the home security system, U.S. Patent 3,482,037, with her modern-day counterpart Dr. Christine Izuakor, founder of Cyber Pop-up.",
    image: "/history/2026-12-06.jpg",
    text: "On December 6, 1969, The New York Times reported on a home security system invented by Marie Van Brittan Brown, a nurse from Jamaica, Queens, and her husband, Albert Brown. Their design let Marie see and speak to visitors from inside her home, unlock the door remotely, and sound an alarm. The Times named Albert first, while U.S. Patent 3,482,037 lists Marie first. Her invention helped lay the groundwork for today’s video doorbells. Her modern-day counterpart, Dr. Christine Izuakor, took on a different security problem. After seeing how hard it was for small organizations to afford cybersecurity help, she founded Cyber Pop-up to connect them with vetted specialists. Brown’s story also reminds us that documenting what we build helps protect our place in the record.",
  },
];

export const LIMITS = { name: 120, alt: 400, text: 3000, imageBytes: 4 * 1024 * 1024 };
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function isDate(s) {
  if (typeof s !== "string" || !DATE.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

/** Today's date in Atlanta, as YYYY-MM-DD. */
export function today(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function passcodeOk(given, envPasscode) {
  if (typeof given !== "string" || !given.trim()) return false;
  given = given.trim();
  if (envPasscode) {
    const a = Buffer.from(given), b = Buffer.from(envPasscode.trim());
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const got = scryptSync(given, DESK.salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(got, Buffer.from(DESK.hash, "hex"));
}

function clean(s, max) {
  return String(s ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
}

/** Every entry: the desk's, plus the seed entries it has not replaced or removed. */
export async function allEntries(store) {
  const byDate = new Map(SEED.map((e) => [e.date, { ...e, seed: true }]));
  const { blobs } = await store.list({ prefix: "entries/" });
  const loaded = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
  for (const e of loaded) {
    if (!e || !isDate(e.date)) continue;
    if (e.removed) byDate.delete(e.date);
    else byDate.set(e.date, e);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** What readers see: nothing dated after today. */
export async function publicEntries(store, now = new Date()) {
  const t = today(now);
  return (await allEntries(store)).filter((e) => e.date <= t).map(({ seed, removed, ...e }) => e);
}

/** Save the entry for one date. `image` is a File/Blob or null (keep the old one). */
export async function saveEntry(store, fields, image) {
  const date = clean(fields.date, 10);
  if (!isDate(date)) return { error: "Choose the date this entry belongs to." };
  const name = clean(fields.name, LIMITS.name);
  const text = clean(fields.text, LIMITS.text);
  const alt = clean(fields.alt, LIMITS.alt);
  if (!name) return { error: "Add her name." };
  if (!text) return { error: "Add the paragraph that goes under the graphic." };

  const existing = (await allEntries(store)).find((e) => e.date === date);
  let imageUrl = existing?.image || "";
  if (image && image.size) {
    if (!IMAGE_TYPES.includes(image.type)) return { error: "The graphic must be a JPG, PNG or WebP image." };
    if (image.size > LIMITS.imageBytes) return { error: "The graphic is too large. Keep it under 4 MB." };
    await store.set("images/" + date, await image.arrayBuffer(), { metadata: { type: image.type } });
    imageUrl = "/api/history-image/" + date + "?v=" + Date.now().toString(36);
  }
  if (!imageUrl) return { error: "Add the graphic for this day." };

  const entry = { date, name, text, alt: alt || name, image: imageUrl, updated: new Date().toISOString() };
  await store.setJSON("entries/" + date, entry);
  return { entry };
}

/** Take a date off the site. Seed entries are hidden rather than deleted. */
export async function removeEntry(store, date) {
  if (!isDate(date)) return { error: "That date is not valid." };
  await store.setJSON("entries/" + date, { date, removed: true, updated: new Date().toISOString() });
  await store.delete("images/" + date);
  return { ok: true };
}

/**
 * One time: entries posted from a preview copy of the newsroom (before Today in History
 * was wired to the live list) are moved into the live list. A date already on the live
 * site keeps whichever version was saved last. Runs once, then never again.
 */
export async function adoptPreviewEntries(live, preview) {
  if (await live.get("meta/adopted-preview", { type: "json" })) return { skipped: true };
  const { blobs } = await preview.list({ prefix: "entries/" });
  const moved = [];
  for (const b of blobs) {
    const e = await preview.get(b.key, { type: "json" });
    if (!e || !isDate(e.date)) continue;
    const mine = await live.get(b.key, { type: "json" });
    if (mine && (mine.updated || "") >= (e.updated || "")) continue;
    if (!e.removed) {
      const img = await preview.getWithMetadata("images/" + e.date, { type: "arrayBuffer" });
      if (img) await live.set("images/" + e.date, img.data, { metadata: img.metadata || {} });
    }
    await live.setJSON(b.key, e);
    moved.push(e.date);
  }
  await live.setJSON("meta/adopted-preview", { at: new Date().toISOString(), moved });
  return { moved };
}
