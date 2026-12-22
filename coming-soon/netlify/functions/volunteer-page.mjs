// /volunteer/<slug>: one volunteer position, with its outside application links.
import { store, esc, verify } from "../lib/core.mjs";
import { renderPage, SITE } from "../lib/page.mjs";
import { positionBySlug, publicPositions, publicView, isPublic, STATUS_NAME } from "../lib/volunteer.mjs";
import { moveFromPreview } from "../lib/move.mjs";

const para = (t) => String(t || "").split(/\n\s*\n|\n/).map((x) => x.trim()).filter(Boolean).map((x) => "<p>" + esc(x) + "</p>").join("");
const part = (h, t) => (t ? '<section class="vpos__part"><h2>' + h + "</h2>" + para(t) + "</section>" : "");

export default async (req, context) => {
  await moveFromPreview(context); // one time: bring the newsroom over from its preview copy
  const st = store("volunteer", context);
  const slug = context.params.slug;
  const p = await positionBySlug(st, slug);
  const token = new URL(req.url).searchParams.get("preview");
  const preview = !!(token && p && (await verify(store("newsroom", context), token))?.t === "v");
  if (!p || (!preview && !isPublic(p))) {
    return renderPage(req, { title: "Position not found \u00b7 DBW News", robots: "noindex", status: 404,
      main: '<main id="main"><div class="story"><h1>We could not find that position.</h1><p><a href="/volunteer#opportunities">See every open volunteer position</a></p></div></main>' });
  }
  if (!preview && p.slug !== slug) return Response.redirect(SITE + "/volunteer/" + p.slug, 301);
  const v = publicView(p);
  const closed = ["paused", "filled", "closed"].includes(v.status);
  let apply;
  if (v.links.length) {
    apply = '<div class="vpos__apply">' + v.links.map((l) => '<a class="btn' + (l.primary ? "" : " btn--ink") + '" href="' + esc(l.url) +
      '" target="_blank" rel="noopener noreferrer" data-track-click data-position="' + v.id + '" data-platform="' + esc(l.platform) + '">' + esc(l.label) +
      '<span class="sr-only"> (opens in a new tab)</span></a>').join("") +
      '<p class="fine">Each button opens the position on that platform in a new tab. Choosing one does not submit anything; you apply on that platform.</p></div>';
  } else if (closed) {
    apply = '<p class="vpos__closed"><strong>' + esc(STATUS_NAME[v.status]) + ".</strong> " +
      (v.status === "paused" ? "We are not taking applications for this position right now. Check back soon." : v.status === "filled" ? "Every opening in this position is filled. Thank you to everyone who applied." : "This position is closed.") + "</p>";
  } else {
    apply = '<p class="vpos__closed"><strong>Coming soon.</strong> Applications for this position open shortly. Check back, or write to <a href="mailto:info@dbw-news.com">info@dbw-news.com</a> with questions.</p>';
  }
  const others = (await publicPositions(st)).filter((x) => x.id !== p.id).map((x) => publicView(x))
    .sort((a, b) => (b.department === v.department) - (a.department === v.department)).slice(0, 3);
  const main = '<main id="main">' + (preview ? '<p class="preview-bar">Staff preview. ' + esc(STATUS_NAME[p.status]) + ": this position is not public" + (isPublic(p) ? " in this exact form" : "") + ".</p>" : "") +
    '<article class="vpos"' + (preview ? "" : ' data-track-view="view" data-position="' + v.id + '"') + ">" +
    '<nav class="crumbs" aria-label="Breadcrumb"><a href="/volunteer">Volunteer</a> <span aria-hidden="true">/</span> <a href="/volunteer#opportunities">Opportunities</a></nav>' +
    '<header class="vpos__head"><div class="label">' + esc(v.department || "Volunteer") + "</div><h1>" + esc(v.title) + "</h1>" +
    '<ul class="vpos__facts"><li><strong>' + v.openings + "</strong> " + (v.openings === 1 ? "opening" : "openings") + "</li>" +
    (v.remote ? "<li>Remote</li>" : "") + "<li>Unpaid volunteer position</li>" + '<li class="vpos__status vpos__status--' + v.status + '">' + esc(v.statusName) + "</li></ul>" +
    (v.timeCommitment ? '<p class="vpos__time">' + esc(v.timeCommitment) + "</p>" : "") + "</header>" +
    (v.image ? '<figure class="vpos__img"><img src="' + esc(v.image.url) + '" alt="' + esc(v.image.alt) + '"></figure>' : "") +
    '<div class="vpos__lede">' + para(v.summary) + para(v.about) + "</div>" +
    apply +
    part("What you\u2019ll do", v.responsibilities) + part("Who we\u2019re looking for", v.qualifications) +
    part("Training", v.training) + part("What you get", v.benefits) +
    part("Time and location", [v.timeCommitment, v.location].filter(Boolean).join("\n")) +
    part("Age requirement", v.age) + part("Other requirements", v.requirements) +
    part("How to apply", v.instructions) +
    '<p class="vpos__unpaid">This is an unpaid volunteer position with Dear Black Woman Media, Inc. Students seeking academic credit should arrange approval with their school before starting; DBW Media cannot guarantee credit or institutional approval.</p>' +
    (v.links.length ? apply : "") +
    (others.length ? '<section class="vpos__related"><h2>Related volunteer opportunities</h2><ul class="vcards">' + others.map((o) =>
      '<li><a class="vcard" href="' + o.url + '"><span class="vcard__dept">' + esc(o.department) + '</span><span class="vcard__title">' + esc(o.title) + '</span><span class="vcard__meta">' + esc(o.statusName) + "</span></a></li>").join("") + "</ul></section>" : "") +
    '<p><a class="btn btn--ink" href="/volunteer#opportunities">Back to the volunteer directory</a></p></article></main>';
  return renderPage(req, {
    title: v.title + " \u00b7 Volunteer with DBW News", description: v.summary, canonical: SITE + "/volunteer/" + p.slug, image: v.image?.url,
    nav: "volunteer.html", main, private: preview, robots: preview ? "noindex" : "index, follow",
    scripts: ["/vtrack.js"],
  });
};
export const config = { path: "/volunteer/:slug" };
