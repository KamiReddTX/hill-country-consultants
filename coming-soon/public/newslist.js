/* Article previews: the home page blocks, section pages, series pages and search.
   Lists come from /api/articles, which never sends an article's body. */
(function () {
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function date(iso) {
    if (!iso) return "";
    var p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso)).split("-");
    return MONTHS[+p[1] - 1] + " " + (+p[2]) + ", " + p[0];
  }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function get(url) { return fetch(url, { headers: { accept: "application/json" } }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

  /* One preview. Image, headline and "Read the full article" all go to the same article page. */
  function preview(a, size) {
    var art = el("article", "pv pv--" + size);
    if (a.image && size !== "compact") {
      var ia = el("a", "pv__img"); ia.href = a.url; ia.tabIndex = -1; ia.setAttribute("aria-hidden", "true");
      var img = el("img"); img.src = a.image.url; img.alt = ""; img.loading = "lazy"; ia.appendChild(img); art.appendChild(ia);
    }
    var b = el("div", "pv__body");
    var lab = el("div", "pv__labels");
    lab.appendChild(el("span", "pv__section", a.sectionName));
    if (a.contentType) lab.appendChild(el("span", "pv__type" + (a.opinion ? " pv__type--opinion" : ""), a.contentType));
    if (a.breaking) lab.appendChild(el("span", "pv__breaking", "Breaking"));
    b.appendChild(lab);
    var h = el(size === "lead" ? "h2" : "h3", "pv__title"), ha = el("a", null, a.title); ha.href = a.url; h.appendChild(ha); b.appendChild(h);
    if (a.subtitle && (size === "lead" || size === "featured")) b.appendChild(el("p", "pv__dek", a.subtitle));
    if (a.preview && size !== "compact") b.appendChild(el("p", "pv__text", a.preview));
    b.appendChild(el("div", "pv__meta", [a.author ? "By " + a.author : "", date(a.publishAt), a.minutes + " min read"].filter(Boolean).join(" \u00b7 ")));
    if (size !== "compact") {
      var more = el("a", "pv__more", "Read the full article"); more.href = a.url;
      more.appendChild(el("span", "sr-only", ": " + a.title)); b.appendChild(more);
    }
    art.appendChild(b);
    return art;
  }

  /* ---------- home page ---------- */
  var home = document.querySelector("[data-newshome]");
  if (home) {
    get("/api/articles?home=1").then(function (data) {
      (data.blocks || []).forEach(function (blk) {
        if (blk.key === "history") return; // the history feature keeps its own section further down
        var sec = el("section", "sec newsblock newsblock--" + blk.key.replace(":", "-"));
        var head = el("div", "sec__head");
        head.appendChild(el("h2", null, blk.key === "lead" ? "Top story" : blk.name));
        if (blk.url) { var all = el("a", "go", "See all of " + blk.name); all.href = blk.url; head.appendChild(all); }
        sec.appendChild(head);
        var grid = el("div", "pvgrid pvgrid--" + (blk.key === "lead" ? "lead" : blk.key === "latest" ? "latest" : "three"));
        blk.items.forEach(function (a) { grid.appendChild(preview(a, blk.key === "lead" ? "lead" : blk.key === "featured" ? "featured" : blk.key === "latest" ? "compact" : "standard")); });
        sec.appendChild(grid);
        home.appendChild(sec);
      });
    }).catch(function () {});
  }

  /* ---------- section pages, search, series ---------- */
  var list = document.querySelector("[data-list]");
  if (!list) return;
  var mode = list.getAttribute("data-list"), box = list.querySelector("[data-list-items]"), form = list.querySelector("[data-filters]");
  var params = new URLSearchParams(location.search);
  if (mode === "section") params.set("section", list.getAttribute("data-section"));

  if (form && mode !== "series") {
    form.innerHTML =
      '<label class="field"><span>Search</span><input type="search" name="q" placeholder="Words, names, places"></label>' +
      (mode === "search" ? '<label class="field"><span>Section</span><select name="section"><option value="">All sections</option></select></label>' : "") +
      '<label class="field"><span>Year</span><select name="year"><option value="">Any year</option></select></label>' +
      '<label class="field"><span>Month</span><select name="month"><option value="">Any month</option></select></label>' +
      '<button class="btn btn--ink" type="submit">Search</button>';
    MONTHS.forEach(function (m, i) { var o = el("option", null, m); o.value = String(i + 1).padStart(2, "0"); form.month.appendChild(o); });
    if (form.section) document.querySelectorAll(".tabs a").forEach(function (a) { var o = el("option", null, a.textContent); o.value = a.getAttribute("href").replace(/^\//, "").replace("leadership", "leadership"); form.section.appendChild(o); });
    ["q", "section", "year", "month"].forEach(function (k) { if (form[k] && params.get(k)) form[k].value = params.get(k); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      ["q", "section", "year", "month"].forEach(function (k) { if (form[k]) { if (form[k].value) params.set(k, form[k].value); else params.delete(k); } });
      params.delete("page");
      if (mode === "section") params.set("section", list.getAttribute("data-section"));
      var shown = new URLSearchParams(params); if (mode === "section") shown.delete("section");
      history.replaceState(null, "", location.pathname + (shown.toString() ? "?" + shown : ""));
      load();
    });
  }

  function load() {
    box.textContent = ""; box.appendChild(el("p", "note", "Loading\u2026"));
    var url = mode === "series" ? "/api/articles?series=" + encodeURIComponent(list.getAttribute("data-series")) : "/api/articles?" + params.toString();
    get(url).then(function (data) {
      box.textContent = "";
      if (form && form.year && data.years && form.year.options.length === 1) {
        data.years.forEach(function (y) { var o = el("option", null, y); o.value = y; form.year.appendChild(o); });
        if (params.get("year")) form.year.value = params.get("year");
      }
      var items = data.items || [];
      if (!items.length) {
        box.appendChild(el("p", "note", params.get("q") || params.get("year") ? "Nothing matched that. Try fewer words, or clear the filters." : mode === "series" ? "The first part of this investigation is on its way." : "The first stories in this section are on their way."));
        return;
      }
      if (mode === "search") box.appendChild(el("p", "note", data.total + (data.total === 1 ? " story" : " stories")));
      var grid = el("div", "pvgrid pvgrid--list");
      items.forEach(function (a, i) { grid.appendChild(preview(a, mode === "section" && i === 0 && data.page === 1 ? "featured" : "standard")); });
      box.appendChild(grid);
      if (data.pages > 1) {
        var nav = el("nav", "pager"); nav.setAttribute("aria-label", "Pages");
        for (var p = 1; p <= data.pages; p++) {
          var a = el("a", null, String(p));
          var q = new URLSearchParams(params); q.set("page", p); if (mode === "section") q.delete("section");
          a.href = location.pathname + "?" + q;
          if (p === data.page) a.setAttribute("aria-current", "page");
          nav.appendChild(a);
        }
        box.appendChild(nav);
      }
    }).catch(function () { box.textContent = "Stories could not load just now. Please try again in a moment."; });
  }
  load();
})();
