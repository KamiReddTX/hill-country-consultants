// Applies the Website Editor's published changes (newsroom > Website) to every page as it is
// served. The pages themselves stay as build.py and the functions make them; only what an
// administrator published in the editor is laid over them. Each branch or preview deploy reads
// a store of its own, so staging never shows or changes the live site's edits.
import { getStore } from "@netlify/blobs";
import { serveSite } from "../lib/site-serve.mjs";

const cache = new Map(); // a few seconds per server, so publishing shows up almost at once
const TTL = 10000;

export default async (request, context) => {
  // Same rule as netlify/lib/core.mjs: only production reads the live store; every other
  // deploy gets a store of its own, so staging never shows or changes the live site's edits.
  const live = context.deploy?.context === "production";
  const id = context.deploy?.id;
  if (!live && !(id && /^[A-Za-z0-9_-]{1,80}$/.test(id))) return context.next();
  let st;
  try { st = getStore({ name: live ? "site" : "site-sandbox-" + id, consistency: "strong" }); } catch { return context.next(); }
  const load = async (name) => {
    const hit = cache.get(name);
    if (hit && Date.now() - hit.at < TTL) return hit.v;
    let v = null;
    try { v = await st.get("live/" + name, { type: "json" }); } catch { return hit ? hit.v : null; }
    cache.set(name, { v, at: Date.now() });
    return v;
  };
  return serveSite(request, () => context.next(), load, () => fetch(new URL("/page-template.html", request.url)));
};

export const config = {
  path: "/*",
  excludedPath: ["/api/*", "/newsroom.html", "/newsroom", "/staff", "/page-template.html", "/history-desk.html", "/history-desk",
    "/*.css", "/*.js", "/*.mjs", "/*.json", "/*.xml", "/*.txt", "/*.jpg", "/*.jpeg", "/*.png", "/*.webp", "/*.gif", "/*.svg", "/*.ico", "/*.pdf",
    "/covers/*", "/vendor/*", "/history/*", "/_site/*"],
};
