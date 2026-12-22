// One time, on the live site: copy the newsroom's data from the preview copy it ran on
// until Dec. 22 (stores "newsroom-preview" and "volunteer-preview") into the live stores.
// Accounts and settings go first. Anything already on the live site is kept. A run that
// nears the function time limit stops and the next request carries on; when everything
// is across, a marker is written and this never runs again.
import { getStore } from "@netlify/blobs";
import { deployContext } from "./core.mjs";

const STORES = ["newsroom", "volunteer"];
const MARK = "meta/moved-from-preview";
let done = false;

export async function moveFromPreview(context) {
  if (done || deployContext(context) !== "production") return;
  const marker = getStore({ name: "newsroom", consistency: "strong" });
  if (await marker.get(MARK, { type: "json" })) { done = true; return; }
  const deadline = Date.now() + 6000;
  const rank = (k) => (/^(config|users|emails)\//.test(k) ? 0 : /^(articles|slugs|series)\//.test(k) ? 1 : 2);
  let moved = 0;
  for (const name of STORES) {
    const from = getStore({ name: name + "-preview", consistency: "strong" });
    const to = getStore({ name, consistency: "strong" });
    const keys = (await from.list()).blobs.map((b) => b.key).filter((k) => k !== MARK).sort((a, b) => rank(a) - rank(b));
    for (let i = 0; i < keys.length; i += 25) {
      if (Date.now() > deadline) return { moved, more: true }; // the next request continues
      await Promise.all(keys.slice(i, i + 25).map(async (k) => {
        if (await to.getMetadata(k)) return; // already on the live site
        const v = await from.getWithMetadata(k, { type: "arrayBuffer" });
        if (!v) return;
        await to.set(k, v.data, { metadata: v.metadata || {} });
        moved++;
      }));
    }
  }
  await marker.setJSON(MARK, { at: new Date().toISOString() });
  done = true;
  return { moved, more: false };
}
