/* The volunteer directory: cards only, searchable and filterable. Full descriptions live on each position's page. */
(function () {
  var list = document.querySelector("[data-vlist]");
  if (!list) return;
  var form = document.querySelector("[data-vfilters]"), count = document.querySelector("[data-vcount]");
  var items = [];
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function draw() {
    var q = form.q.value.trim().toLowerCase(), d = form.dept.value, s = form.status.value;
    var shown = items.filter(function (p) {
      return (!d || p.department === d) && (!s || p.status === s) &&
        (!q || (p.title + " " + p.department + " " + p.summary).toLowerCase().indexOf(q) >= 0);
    });
    list.textContent = "";
    shown.forEach(function (p) {
      var li = el("li"), a = el("a", "vcard" + (p.featured ? " vcard--featured" : "")); a.href = p.url;
      if (p.image) { var f = el("span", "vcard__img"), img = el("img"); img.src = p.image.url; img.alt = p.image.alt; img.loading = "lazy"; f.appendChild(img); a.appendChild(f); }
      a.appendChild(el("span", "vcard__dept", p.department));
      a.appendChild(el("span", "vcard__title", p.title));
      a.appendChild(el("span", "vcard__summary", p.summary));
      a.appendChild(el("span", "vcard__meta", [p.openings + (p.openings === 1 ? " opening" : " openings"), p.remote ? "Remote" : "", p.timeCommitment].filter(Boolean).join(" \u00b7 ")));
      a.appendChild(el("span", "vcard__status vcard__status--" + p.status, p.statusName));
      a.appendChild(el("span", "vcard__go", "View opportunity"));
      li.appendChild(a); list.appendChild(li);
    });
    count.textContent = shown.length ? shown.length + (shown.length === 1 ? " position" : " positions") : "No positions match that. Try clearing the filters.";
  }
  fetch("/api/volunteer", { headers: { accept: "application/json" } }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (data) {
    items = data.items || [];
    if (!items.length) { list.textContent = ""; count.textContent = "New volunteer positions are being prepared. Check back soon."; return; }
    var depts = [], statuses = {};
    items.forEach(function (p) { if (p.department && depts.indexOf(p.department) < 0) depts.push(p.department); statuses[p.status] = p.statusName; });
    depts.sort().forEach(function (x) { var o = el("option", null, x); o.value = x; form.dept.appendChild(o); });
    Object.keys(statuses).forEach(function (k) { var o = el("option", null, statuses[k]); o.value = k; form.status.appendChild(o); });
    ["input", "change"].forEach(function (ev) { form.addEventListener(ev, draw); });
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    draw();
  }).catch(function () { list.textContent = ""; count.textContent = "Positions could not load just now. Please try again in a moment."; });
})();
