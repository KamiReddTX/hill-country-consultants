// What the edge function does with each page request, kept free of Netlify APIs so the
// tests can run it: published Website Editor changes are applied to the page the site
// serves; pages made in the editor are built from the site's page shell.
// Anything unexpected leaves the page exactly as the site built it.
import { compose, newPageShell, pageKey, normPath } from "./site-compose.mjs";

/**
 * req: the Request. next(): the site's own response. load(name): a published record
 * ("_globals", "_created" or a page key) or null. fetchShell(): the page shell's Response.
 */
export async function serveSite(req, next, load, fetchShell) {
  const url = new URL(req.url);
  if (req.method !== "GET" || url.searchParams.has("__base")) return next();
  const res = await next();
  try {
    const type = res.headers.get("content-type") || "";
    const key = pageKey(url.pathname);
    if (res.status === 404) {
      const made = ((await load("_created")) || []).find((p) => normPath(p.path) === normPath(url.pathname));
      if (!made) return res;
      const doc = await load(made.key);
      const shell = doc && (await fetchShell());
      if (!shell || !shell.ok) return res;
      const g = (await load("_globals")) || {};
      const html = compose(newPageShell(await shell.text(), doc, made.path), { page: doc, ...g }, made.path);
      return new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" } });
    }
    if (res.status !== 200 || !type.includes("text/html")) return res;
    const [g, doc] = await Promise.all([load("_globals"), url.pathname.startsWith("/articles/") ? null : load(key)]);
    if (!doc && !(g && (g.nav || g.footer || g.theme))) return res;
    const html = await res.text();
    if (!html.includes("<!--site:")) return new Response(html, res);
    const headers = new Headers(res.headers);
    headers.delete("content-length"); headers.delete("etag");
    return new Response(compose(html, { page: doc, ...(g || {}) }, url.pathname), { status: 200, headers });
  } catch {
    return res;
  }
}
