// This record is private. Never include it in public cards, HTML or structured data.
import { clean, CAN } from "./core.mjs";
import { today } from "./history.mjs";

const categories = ["Name","Date","Number","Charge","Quote","Claim"];
function validLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
  } catch { return false; }
}

export function checkStory(input, user, existing, status, publishAt) {
  const reviewer = CAN.editAnyArticle(user);
  const previous = existing?.review || {};
  const data = input.review || previous;
  const rows = Array.isArray(data.evidence) ? data.evidence : [];
  const ready = reviewer && data.verdict === "READY" && !!input.review;
  const check = {
    verdict: ready ? "READY" : "HOLD",
    mustFix: clean(reviewer ? data.mustFix : previous.mustFix,4000),
    unconfirmed: clean(reviewer ? data.unconfirmed : previous.unconfirmed,4000),
    checked: clean(reviewer ? data.checked : previous.checked,4000),
    evidence: rows.map(r => ({ kind: categories.includes(r?.kind) ? r.kind : "Claim",
      fact: clean(r?.fact,1500), url: clean(r?.url,2000), verified: r?.verified === true })),
    coverage: data.coverage === "US", privacy: data.privacy === true, rights: data.rights === true,
    allFacts: data.allFacts === true, original: data.original === true,
    agencyCase: typeof data.agencyCase === "boolean" ? data.agencyCase : null, agency: clean(data.agency,200),
    agencyLink: clean(data.agencyLink,2000), wording: clean(data.wording,1400),
    agencyDate: clean(data.agencyDate,10), exact: data.exact === true,
    interview: clean(data.interview,20), release: clean(data.release,2000),
    reviewer: reviewer ? user.id : "", reviewedAt: reviewer ? new Date().toISOString() : ""
  };
  const stop = reason => ({ error: "HOLD. " + reason });
  if (["approved","scheduled","published"].includes(status) && !ready)
    return stop("An editor must record READY before approval, scheduling or publication.");
  if (!ready) return {review: check};
  if (!["approved","scheduled","published","fact-checking","pending-review"].includes(status))
    return stop("Use HOLD for a draft or returned story.");
  if (!check.coverage || (Array.isArray(input.places) && input.places.some(p=>String(p).trim().toLowerCase()==="international")))
    return stop("Confirm U.S. coverage and remove any international news tag.");
  if (!check.privacy || !check.rights) return stop("Verify child privacy, redactions and image rights.");
  if (check.mustFix || check.unconfirmed || !check.checked) return stop("Resolve findings and record what you checked.");
  if (!check.evidence.length || !check.allFacts || !check.original ||
      check.evidence.some(r => !r.fact || !validLink(r.url) || !r.verified))
    return stop("Verify each fact and provide its original HTTPS source. Remove unresolved material from the story.");
  if (check.interview !== "none" && !(check.interview === "verified" && validLink(check.release)))
    return stop("Confirm whether a recording was used and verify the signed releases for all adult participants.");
  if (check.agencyCase === null) return stop("Choose a case type before marking READY.");
  if (check.agencyCase) {
    if (!check.agency || !check.wording || !validLink(check.agencyLink) || !check.exact || check.agencyDate !== today())
      return stop("Check the originating agency today and record its exact status and source.");
    if (status === "scheduled" && today(new Date(publishAt)) !== today())
      return stop("Recheck the agency on the publication day in Atlanta before scheduling.");
  }
  return {review:check};
}
