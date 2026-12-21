/* Future issues: replace the list built into the page with the one saved in the
   newsroom dashboard, if one has been saved. Without JavaScript, or if the request
   fails, the built-in list stays. */
(function () {
  var lists = document.querySelectorAll("[data-future]");
  if (!lists.length || !window.fetch) return;
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  fetch("/api/future-issues").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d || !d.saved || !Array.isArray(d.issues)) return;
    lists.forEach(function (ul) {
      var section = ul.closest("section");
      if (!d.issues.length) { if (section) section.hidden = true; return; }
      ul.textContent = "";
      d.issues.forEach(function (x) {
        var month = MONTHS[+x.month.slice(5) - 1] + " " + x.month.slice(0, 4);
        var when = month + (x.issue ? " \u00b7 Issue #" + x.issue : "");
        var li = el("li", "issue"), cover = el("div", "issue__cover"), img = document.createElement("img");
        img.src = x.cover; img.width = 900; img.height = 1174; img.loading = "lazy";
        img.alt = x.alt || ("Cover of DBW News, " + month + (x.issue ? ", Issue #" + x.issue : "") + ": " + x.title);
        cover.appendChild(img); li.appendChild(cover);
        li.appendChild(el("div", "issue__when", when));
        li.appendChild(el("h3", "issue__title", x.title));
        li.appendChild(el("p", "issue__about", x.about));
        ul.appendChild(li);
      });
      if (section) section.hidden = false;
    });
  }).catch(function () {});
})();
