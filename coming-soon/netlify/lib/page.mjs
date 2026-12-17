// Pour content into the site's own header and footer (public/page-template.html,
// built by build.py) so server-made pages match every other page.
import { esc } from "./core.mjs";
export const SITE = "https://www.dbw-news.com";

export async function renderPage(req, o) {
  const shell = await fetch(new URL("/page-template.html", req.url));
  if (!shell.ok) return new Response("This page could not load. Please try again shortly.", { status: 503 });
  let page = await shell.text();
  const image = o.image ? (o.image.startsWith("/") ? SITE + o.image : o.image) : SITE + "/dbw-news-seal-512.png";
  page = page.replaceAll("%%TITLE%%", esc(o.title)).replaceAll("%%DESCRIPTION%%", esc(o.description || ""))
    .replaceAll("%%CANONICAL%%", esc(o.canonical || SITE + "/")).replaceAll("%%IMAGE%%", esc(image))
    .replaceAll("%%ROBOTS%%", o.robots || "index, follow");
  // The shell's links are written for the top folder; these pages can sit deeper.
  page = page.replace(/(href|src)="(?![a-z][a-z0-9+.-]*:|\/|#)/gi, '$1="/')
    .replace("</head>", (o.head || "") + "</head>")
    .replace("<!--MAIN-->", o.main)
    .replace("</body>", (o.scripts || []).map((s) => '<script src="' + s + '"></script>').join("") + "</body>");
  if (o.nav) page = page.replace('href="/' + o.nav + '"', 'href="/' + o.nav + '" aria-current="page"');
  return new Response(page, {
    status: o.status || 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": o.private ? "private, no-store" : "public, max-age=60", ...(o.private ? { "x-robots-tag": "noindex" } : {}) },
  });
}
