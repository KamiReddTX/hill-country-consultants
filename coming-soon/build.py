"""DBW News holding site: assemble public/*.html from pages/*.html.

Each file in pages/ starts with three lines:
    title: <browser tab title>
    description: <search-engine description>
    nav: <home|involved|advertise|none>
then a blank line, then the page's own HTML. This script wraps it in the
shared <head>, top bar and footer, and writes public/<same name>.

Run after editing a page:   python3 build.py
Netlify does not run this; the built pages in public/ are what it serves.
"""
import html
import pathlib
import re

ROOT = pathlib.Path(__file__).parent
# The site's one address. www.dbw-news.com redirects here, so canonical tags,
# social previews and the sitemap all use the bare domain.
SITE = "https://dbw-news.com"

# Shown next to every Give button (and to be copied into the Givebutter campaign): who is
# asking, where, and what we send on request. Georgia Charitable Solicitations Act wording,
# pending owner and counsel review.
SOLICITATION_NOTICE = ('<p class="notice-ga">Dynamic Black Women Media, Inc., Atlanta, Georgia. On request, we will send you '
    'a full description of this campaign&rsquo;s charitable program and our organization&rsquo;s activities, along with a '
    'financial statement or summary. Email <a href="mailto:info@dbw-news.com?subject=Program%20and%20financial%20information">info@dbw-news.com</a>.</p>')

# The Founding Donor campaign on Givebutter: the Give Online buttons go here.
GIVE_ONLINE = "https://givebutter.com/c/dbw-media-founding-donors"

# Pages that are drafts awaiting approval: built with a review banner, kept out of
# search engines and the sitemap. Remove a page from this set once its copy is approved.
# Pages held back from the live site until approved. volunteer.html: the public volunteer
# directory (the positions are managed in the newsroom dashboard; not approved for readers yet).
DRAFTS = {"volunteer.html"}
# Drafts are built only for review copies (run: DBW_DRAFTS=1 python3 build.py). A normal
# build, the one published, leaves them out and drops every link that points to them.
import os
INCLUDE_DRAFTS = os.environ.get("DBW_DRAFTS") == "1"

# Stripe Payment Links for donations (Stripe dashboard > Payment Links,
# "Customers choose what to pay"). Paste each link between the quotes and run
# this script. While a link is empty, the Donate page explains how to give by
# check instead of showing a button that goes nowhere.
# Heyzine flipbook links for past issues. Paste each issue's share link
# (https://heyzine.com/flip-book/...) and run this script; the issue's
# "Read the issue" button switches on.
FLIPBOOKS = {
    "2025-01": "",
    "2025-02": "https://heyzine.com/flip-book/e92d3ae509.html",
    "2025-03": "https://heyzine.com/flip-book/5ec4510182.html",
    "2025-04": "https://heyzine.com/flip-book/621f1be39a.html",
    "2025-05": "",
    "2025-06": "",
}

PAST_ISSUES = [
    ("2025-01", 1, "January 2025", "Turning Purpose to Profit", "June Marie Outlaw", "Premier Edition"),
    ("2025-02", 2, "February 2025", "I See My Baby Inc.", "Alicia Hurtt", ""),
    ("2025-03", 3, "March 2025", "WorxK Solutions", "Dr. Kristy Taylor", "Women's History Month Edition"),
    ("2025-04", 4, "April 2025", "Publishing Conscious Dreams", "Daniella Blechner", ""),
    ("2025-05", 5, "May 2025", "A Mother's Legacy of Leadership and Love", "Dr. Nikki & Briana Harris", "Mother's Day Edition"),
    ("2025-06", 6, "June 2025", "The Architect of Fortitude: The Unbreakable Spirit", "Kami Redd", "Premier Edition (6 Month Birthday)"),
]


# Issues still to come, shown on the home page under the current issue. To add one,
# save its cover as public/covers/YYYY-MM.jpg and add a line here; to move an issue
# into Past issues once it is out, take its line out of this list.
FUTURE_ISSUES = [
    ("2027-02", 9, "February 2027", "The Heart of Her",
     "The Heart of Her examines the state of Black women\u2019s health in America. Featuring cardiologist Dr. Keionna D. Grant, we explore healthcare disparities, medical history and women\u2019s wellness. This issue puts our health at the center of the conversation."),
    ("2027-03", 10, "March 2027", "The Power of Her: Then. Now. Next.",
     "The Power of Her: Then. Now. Next. celebrates 88 Black women shaping Georgia\u2019s future. Featuring Governor-elect Keisha Lance Bottoms, we explore Black women\u2019s political leadership from Clayton County to statewide office. We also honor trailblazers in business, culture, education, and sports."),
]


def future_issues() -> str:
    cards = []
    for ym, no, month, title, about in FUTURE_ISSUES:
        cards.append(
            '<li class="issue"><div class="issue__cover"><img src="covers/{ym}.jpg" alt="Cover of DBW News, {month}, Issue #{no}: {t}" width="900" height="1174" loading="lazy"></div>'
            '<div class="issue__when">{month} &middot; Issue #{no}</div>'
            '<h3 class="issue__title">{t}</h3>'
            '<p class="issue__about">{about}</p></li>'.format(ym=ym, month=month, no=no, t=html.escape(title), about=html.escape(about)))
    return '<ul class="issues issues--future" data-future>' + "".join(cards) + "</ul>"


def past_issues() -> str:
    cards = []
    for ym, no, month, title, featured, edition in reversed(PAST_ISSUES):
        link = FLIPBOOKS.get(ym, "")
        ok = link.startswith("https://heyzine.com/")
        credit = " &middot; ".join(x for x in [("Featuring " + html.escape(featured)) if featured else "", html.escape(edition)] if x)
        cover = '<img src="covers/{}.jpg" alt="{} cover, Issue #{}" width="600" height="783" loading="lazy">'.format(ym, month, no)
        if ok:
            cover = '<a href="{}" target="_blank" rel="noopener" aria-label="Read the {} issue">{}</a>'.format(html.escape(link, quote=True), month, cover)
            action = '<a class="btn btn--ink btn--block" href="{}" target="_blank" rel="noopener">Read the issue</a>'.format(html.escape(link, quote=True))
        else:
            action = '<span class="issue__soon">Cover only</span>'  # until its flipbook link is added
        cards.append(
            '<li class="issue"><div class="issue__cover">{cover}</div>'
            '<div class="issue__when">{month} &middot; Issue #{no}</div>'
            '<h3 class="issue__title">{title}</h3>'
            '{credit}{action}</li>'.format(
                cover=cover, month=month, no=no, title=html.escape(title),
                credit=('<div class="issue__credit">' + credit + '</div>') if credit else "", action=action))
    return '<ul class="issues">' + "".join(cards) + "</ul>"


def past_issues_strip() -> str:
    """The home page row: every past issue's cover, newest first."""
    items = []
    for ym, no, month, title, featured, edition in reversed(PAST_ISSUES):
        link = FLIPBOOKS.get(ym, "")
        ok = link.startswith("https://heyzine.com/")
        img = '<img src="covers/{}.jpg" alt="{} cover, Issue #{}: {}" width="600" height="783" loading="lazy">'.format(ym, month, no, html.escape(title))
        cover = '<a href="{}" target="_blank" rel="noopener">{}</a>'.format(html.escape(link, quote=True), img) if ok else img
        read = '<a class="strip__read" href="{}" target="_blank" rel="noopener">Read</a>'.format(html.escape(link, quote=True)) if ok else '<span class="strip__only">Cover only</span>'
        items.append('<li class="strip__item"><div class="strip__cover">{}</div><div class="strip__meta">{} &middot; #{}</div>{}</li>'.format(
            cover, month.replace(" 2025", ""), no, read))
    return '<ul class="strip">' + "".join(items) + "</ul>"


DONATE_ONCE = ""
DONATE_MONTHLY = ""

# Other ways to give. Paste each handle between the quotes (for example
# CASHAPP = "$DBWNews") and run this script; each one shows on the Donate page.
# Never put a street or mailing address here.
CASHAPP = ""
PAYPAL = ""
VENMO = ""
ZELLE = ""


def other_ways() -> str:
    """Cash App, PayPal, Venmo and Zelle, as far as their handles are set."""
    rows = [(n, h) for n, h in [("Cash App", CASHAPP), ("PayPal", PAYPAL), ("Venmo", VENMO), ("Zelle", ZELLE)] if h.strip()]
    if not rows:
        return ('<p style="margin:0">Give by Cash App, PayPal, Venmo or Zelle. Write to '
                '<a href="mailto:info@dbw-news.com?subject=I%20would%20like%20to%20give">info@dbw-news.com</a> '
                'and we will send you the details for the one you use.</p>')
    items = "".join('<li><strong>{}:</strong> {}</li>'.format(n, html.escape(h)) for n, h in rows)
    return '<ul class="ticks">' + items + '</ul><p class="fine">Add your email in the note so we can send your receipt.</p>'


def give_buttons() -> str:
    def ok(u):
        return u.startswith("https://buy.stripe.com/") or u.startswith("https://donate.stripe.com/")
    links = []
    if ok(DONATE_ONCE):
        links.append('<a class="btn btn--block" href="{}" rel="noopener">Give once</a>'.format(html.escape(DONATE_ONCE, quote=True)))
    if ok(DONATE_MONTHLY):
        links.append('<a class="btn btn--ink btn--block" href="{}" rel="noopener">Give monthly</a>'.format(html.escape(DONATE_MONTHLY, quote=True)))
    if links:
        return '<div class="give">' + "".join(links) + '</div><p class="fine">You choose the amount on the next screen, a secure Stripe checkout.</p>'
    if GIVE_ONLINE.startswith("https://givebutter.com/"):
        return ('<div class="give"><a class="btn btn--block" href="{}" rel="noopener">Give Online</a></div>'
                '<p class="fine">You choose the amount on the next screen, the secure checkout for our Founding Donor campaign.</p>'
                '<p class="fine">Prefer another way to give? Email <a href="mailto:info@dbw-news.com?subject=I%20would%20like%20to%20give">info@dbw-news.com</a>.</p>'
                + SOLICITATION_NOTICE).format(html.escape(GIVE_ONLINE, quote=True))
    return '<div class="give-soon">' + other_ways() + '</div>'

# The one-time January issue alert (Netlify form "launch-list"; each sign-up is also
# copied to the launch-list Google Sheet). Shown on the home page and the Magazine page.
ISSUE_ALERT = """    <div class="formbox" style="margin-top:0">
      <h2>Get the January Issue Alert</h2>
      <p>Leave your email and we&rsquo;ll let you know when the January print and digital editions are available. This is a one-time alert, not a newsletter subscription.</p>
      <form name="launch-list" method="POST" data-netlify="true" netlify-honeypot="company" data-dbw-form data-done="launch-done" novalidate>
        <input type="hidden" name="form-name" value="launch-list">
        <input type="hidden" name="subject" value="New DBW News sign-up">
        <label class="hp" aria-hidden="true">Leave this empty <input name="company" tabindex="-1" autocomplete="off"></label>
        <label class="field"><span>Your first name (optional)</span><input type="text" name="name" autocomplete="given-name" maxlength="80"></label>
        <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" required maxlength="200"></label>
        <p class="err" data-err role="alert" tabindex="-1" hidden></p>
        <button type="submit" class="btn btn--block">Email Me at Launch</button>
        <p class="fine">We use your name and email only for this alert, never share or sell them, and you can ask us to delete them at any time: <a href="mailto:info@dbw-news.com">info@dbw-news.com</a>. <a href="privacy.html">Privacy notice</a>.</p>
      </form>
      <div class="done" id="launch-done" role="status" hidden tabindex="-1"><strong>Thank you.</strong> You&rsquo;re on the list. We&rsquo;ll email you once, when the January issue is available.</div>
    </div>
"""

# The menu: four choices, plus the Support DBW button. "Latest Stories" goes first
# once approved full articles are published on the site.
NAV = [
    ("magazine", "magazine.html", "Magazine"),
    ("today-in-history", "today-in-history.html", "Black Women&rsquo;s History"),
    ("involved", "get-involved.html", "Get Involved"),
    ("about", "about.html", "About"),
]
# Which menu item is highlighted on each page.
if not INCLUDE_DRAFTS:
    NAV = [n for n in NAV if n[1] not in DRAFTS]
NAV_GROUP = {
    "past-issues": "magazine", "her-flowers": "involved", "she-showed-up": "involved", "be-featured": "involved",
    "letters": "involved", "write-for-us": "involved", "advertise": "involved", "standards": "about", "privacy": "about",
}

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#14110F">
<title>{title}</title>
<meta name="description" content="{description}">{robots}
<link rel="canonical" href="{canonical}">
<meta property="og:site_name" content="DBW News">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:url" content="{canonical}">
<meta property="og:image" content="{image}">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/png" href="dbw-news-seal-64.png">
<link rel="apple-touch-icon" href="dbw-news-seal-512.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,600;1,6..72,400&family=Archivo:wght@400;600;700&display=swap">
<link rel="stylesheet" href="site.css">
</head>
<body>
<a class="skip" href="#main">Skip to the page</a>
"""

BAR = """<header class="bar dark">
  <div class="bar__in bar__in--three">
    <a class="bar__give" href="donate.html">Support DBW</a>
    <a class="bar__brand" href="index.html"><img src="dbw-news-seal-64.png" alt="" width="36" height="36">DBW News</a>
    <details class="menu">
      <summary class="menu__btn"><span class="menu__icon" aria-hidden="true"></span>Menu</summary>
      <nav class="menu__list" aria-label="Site menu">{links}</nav>
    </details>
  </div>
  <nav class="tabs" aria-label="Site">{links}</nav>
</header>
"""

FOOT = """<footer class="dark">
  <div class="foot">
    <strong>DBW News</strong>
    <nav class="foot__links" aria-label="About DBW News">
      <a href="about.html">About</a>
      <a href="standards.html">Our Standards</a>
      <a href="standards.html#corrections">Corrections</a>
      <a href="about.html#funding">How We&rsquo;re Funded</a>
      <a href="about.html#public-documents">Public Documents</a>
      <a href="privacy.html">Privacy</a>
      <a href="about.html#contact">Contact</a>
      <a href="donate.html">Support DBW</a>
    </nav>
    <nav class="foot__links" aria-label="Get involved">
      <a href="her-flowers.html">Her Flowers</a>
      <a href="she-showed-up.html">She Showed Up</a>
      <a href="be-featured.html">Be featured</a>
      <a href="letters.html">DBW Letters</a>
      <a href="write-for-us.html">Write for us</a>
      <a href="get-involved.html#host">Host free copies</a>
      <a href="advertise.html">Advertise</a>
    </nav>
    <nav class="foot__links foot__links--social" aria-label="Read, listen and follow">
      <a href="today-in-history.html">Today in Black Women&rsquo;s History</a>
      <a href="magazine.html">Magazine</a>
      <a href="past-issues.html">Past issues</a>
      <a href="https://chefkami.wixsite.com/dear-black-woman" target="_blank" rel="noopener">Legacy article archive</a>
      <a href="https://dbwmedia.substack.com/" rel="noopener">Substack</a>
      <a href="https://open.spotify.com/show/3oVotvLqIbKtIohgXUTTph" rel="noopener">Podcast on Spotify</a>
      <a href="https://www.youtube.com/@documentingblackwomanhood" rel="noopener">YouTube</a>
      <a href="https://www.instagram.com/dbwnews" rel="noopener">Instagram @dbwnews</a>
    </nav>
    Dynamic Black Women Media, Inc. (formerly Dear Black Woman Media, Inc.) is a 501(c)(3) public charity (509(a)(2)). Contributions are tax-deductible to the extent allowed by law. EIN: 33-3726585. Published by Redd Ladys Chronicles Publishing &amp; Production.
    <div class="foot__row">
      <span><a href="mailto:info@dbw-news.com">info@dbw-news.com</a> &middot; <a href="tel:+14702361755">(470) 236-1755</a></span>
      <a class="foot__staff" href="/employee-portal.html" rel="nofollow">Employee Portal</a>
    </div>
  </div>
</footer>
"""


def build(src: pathlib.Path) -> None:
    text = src.read_text(encoding="utf-8")
    head, body = text.split("\n\n", 1)
    meta = dict(line.split(": ", 1) for line in head.splitlines())
    name = src.name
    canonical = meta.get("canonical") or SITE + "/" + ("" if name == "index.html" else name.replace(".html", ""))
    if name in DRAFTS:
        meta["robots"] = "noindex"
    out = HEAD.format(
        title=html.escape(meta["title"], quote=True),
        description=html.escape(meta["description"], quote=True),
        canonical=canonical,
        image=(meta["image"] if meta.get("image", "").startswith(("http", "%%")) else SITE + "/" + meta.get("image", "dbw-news-seal-512.png")),
        robots=('\n<meta name="robots" content="{}">'.format(html.escape(meta["robots"], quote=True)) if meta.get("robots") else ""),
    )
    nav = meta.get("nav", name.replace(".html", ""))
    nav = NAV_GROUP.get(nav, nav)
    app = meta.get("shell") == "app"  # the newsroom back office: no public menu or footer
    if nav != "hero" and not app:
        links = "".join(
            '<a href="{}"{}>{}</a>'.format(href, ' aria-current="page"' if key == nav else "", label)
            for key, href, label in NAV
        )
        out += BAR.format(links=links)
    body = body.replace("<!--GIVE-BUTTONS-->", give_buttons())
    # The apps show in the gift box until Stripe is connected, then move down here.
    body = body.replace("<!--OTHER-WAYS-->", other_ways() if "give-soon" not in give_buttons() else "")
    body = body.replace("<!--GIVE-ONLINE-->", html.escape(GIVE_ONLINE, quote=True))
    body = body.replace("<!--SOLICITATION-NOTICE-->", SOLICITATION_NOTICE)
    body = body.replace("<!--ISSUE-ALERT-->", ISSUE_ALERT.rstrip("\n"))
    body = body.replace("<!--FUTURE-ISSUES-->", future_issues())
    body = body.replace("<!--PAST-ISSUES-->", past_issues())
    body = body.replace("<!--PAST-ISSUES-STRIP-->", past_issues_strip())
    if name in DRAFTS:
        body = ('<div class="draft" role="note"><strong>Draft for review.</strong> This page is not approved for publication. '
                'Items marked &ldquo;Decision needed&rdquo; are open questions for DBW.</div>\n') + body
    out += body.rstrip() + "\n\n" + ("" if app else FOOT)
    uses_form = "data-dbw-form" in body
    if uses_form:
        out += '<script src="form.js"></script>\n'
    if "data-future" in body:
        out += '<script src="future.js"></script>\n'
    if "data-newshome" in body:
        out += '<script src="newslist.js"></script>\n'
    if 'id="newsroom"' in body:
        out += '<script src="vendor/mammoth-1.13.0.min.js"></script>\n<script src="newsroom.js"></script>\n'
    if "data-vdirectory" in body:
        out += '<script src="vtrack.js"></script>\n<script src="vdirectory.js"></script>\n'
    if "data-history=" in body:
        out += '<script src="history.js"></script>\n'
    if 'id="desk"' in body:
        out += '<script src="desk.js"></script>\n'
    out += "</body>\n</html>\n"
    if not INCLUDE_DRAFTS:
        # Review notes for the owner ("Decision needed") show only in review builds.
        out = re.sub(r'\s*<(p|div) class="decision">.*?</\1>', "", out, flags=re.S)
    if DRAFTS and not INCLUDE_DRAFTS:
        drafts = "|".join(re.escape(d) for d in DRAFTS)
        out = re.sub(r'\s*<a href="(?:' + drafts + r')[^"]*">[^<]*</a>\.?', "", out)
    if name == "404.html":
        # Served at any missing address, however deep: every link and file must be site-absolute.
        out = re.sub(r'(href|src)="(?![a-z]+:|#|/)', r'\1="/', out)
    (ROOT / "public" / name).write_text(out, encoding="utf-8")
    print("built", name)


def robots() -> None:
    """robots.txt. The sitemap itself (/sitemap.xml) is made by netlify/functions/sitemap.mjs,
    so it can list published stories; the build no longer writes one."""
    (ROOT / "public" / "sitemap.xml").unlink(missing_ok=True)
    (ROOT / "public" / "robots.txt").write_text("User-agent: *\nAllow: /\n\nSitemap: {}/sitemap.xml\n".format(SITE), encoding="utf-8")
    print("built robots.txt")


if __name__ == "__main__":
    pages = sorted((ROOT / "pages").glob("*.html"))
    if not INCLUDE_DRAFTS:
        for d in DRAFTS:
            (ROOT / "public" / d).unlink(missing_ok=True)
        pages = [p for p in pages if p.name not in DRAFTS]
    for page in pages:
        build(page)
    robots()
