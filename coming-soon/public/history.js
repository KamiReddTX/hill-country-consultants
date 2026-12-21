/* Today in Black Women's History: fills the home-page section and the
   page that keeps every day. Entries come from /api/history. */
(function () {
  var spots = document.querySelectorAll("[data-history]");
  if (!spots.length) return;

  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function longDate(d) {
    var p = d.split("-");
    return MONTHS[+p[1] - 1] + " " + (+p[2]) + ", " + p[0];
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function entry(e, headTag) {
    var art = el("article", "hday");
    art.id = "d-" + e.date;
    var fig = el("a", "hday__art");
    fig.href = e.image;
    fig.target = "_blank";
    fig.rel = "noopener";
    var img = el("img");
    img.src = e.image;
    img.alt = e.alt || e.name;
    img.loading = "lazy";
    img.width = 1440;
    img.height = 1800;
    fig.appendChild(img);
    var body = el("div", "hday__body");
    body.appendChild(el("div", "hday__date", longDate(e.date)));
    body.appendChild(el(headTag || "h3", "hday__name", e.name));
    String(e.text || "").split(/\n\s*\n/).forEach(function (para) {
      if (para.trim()) body.appendChild(el("p", null, para.trim()));
    });
    var link = el("a", "hday__link", "Link to this day");
    link.href = "/today-in-history#d-" + e.date; // the clean address; the old .html address still works
    link.setAttribute("aria-label", "Link to this day: " + e.name);
    body.appendChild(link);
    art.appendChild(fig);
    art.appendChild(body);
    return art;
  }

  fetch("/api/history", { headers: { accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      var list = (data && data.entries) || [];
      spots.forEach(function (spot) {
        var mode = spot.getAttribute("data-history");
        var box = spot.querySelector("[data-history-list]") || spot;
        box.textContent = "";
        if (!list.length) {
          if (mode === "latest") spot.hidden = true;
          else box.appendChild(el("p", "note", "The first day is on its way."));
          return;
        }
        if (mode === "latest") {
          box.appendChild(entry(list[0], "h3"));
        } else {
          list.forEach(function (e) { box.appendChild(entry(e, "h2")); });
          if (location.hash) {
            var t = document.getElementById(location.hash.slice(1));
            if (t) t.scrollIntoView();
          }
        }
        spot.hidden = false;
      });
    })
    .catch(function () {
      spots.forEach(function (spot) {
        if (spot.getAttribute("data-history") === "latest") spot.hidden = true;
        else (spot.querySelector("[data-history-list]") || spot).textContent = "This page could not load just now. Please try again in a moment.";
      });
    });
})();
