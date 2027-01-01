/* The DBW News newsroom: write, edit, review, schedule and publish articles;
   series, the home page, topics, volunteer positions and staff accounts.
   Every permission is checked again on the server; the screen only hides what a role can't do. */
(function () {
  var root = document.getElementById("newsroom");
  if (!root) return;
  var $ = function (s, r) { return (r || root).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || root).querySelectorAll(s)); };
  var ME = null, SETUP = null, dirty = false;
  var EDITORS = ["admin", "editor"];

  /* ---------- helpers ---------- */
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else if (k === "value") n.value = v;
      else if (k === "checked") n.checked = !!v;
      else n.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c != null) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function api(path, body) {
    return fetch(path, { method: "POST", headers: { "content-type": "application/json", "x-dbw": "1" }, body: JSON.stringify(body), credentials: "same-origin" })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.status === 401 && body.action !== "login" && body.action !== "setup") { showGate(); }
          if (!r.ok) { var e = new Error(d.error || "That did not go through. Try again."); e.data = d; throw e; }
          return d;
        });
      });
  }
  function upload(file) {
    var fd = new FormData(); fd.append("file", file);
    return fetch("/api/media", { method: "POST", headers: { "x-dbw": "1" }, body: fd, credentials: "same-origin" })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Upload failed."); return d; }); });
  }
  function shrink(file, max) {
    return new Promise(function (resolve) {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return resolve(file);
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, (max || 2400) / Math.max(img.naturalWidth, img.naturalHeight));
        if (s === 1 && file.size < 4000000) { URL.revokeObjectURL(url); return resolve(file); }
        var c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b ? new File([b], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file); }, "image/jpeg", 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  function toast(msg, bad) {
    var t = h("div", { class: "nr__toast" + (bad ? " nr__toast--bad" : ""), role: bad ? "alert" : "status", text: msg });
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, bad ? 7000 : 3500);
  }
  function field(label, input, hint) {
    return h("label", { class: "field" }, [h("span", { text: label }), input, hint ? h("small", { class: "fine", text: hint }) : null]);
  }
  function select(name, options, value) {
    var s = h("select", { name: name });
    options.forEach(function (o) { var opt = h("option", { value: o[0], text: o[1] }); if (String(o[0]) === String(value || "")) opt.selected = true; s.appendChild(opt); });
    return s;
  }
  function checks(name, options, values) {
    values = values || [];
    return h("div", { class: "nr__checks", "data-checks": name }, options.map(function (o) {
      return h("label", { class: "nr__chk" }, [h("input", { type: "checkbox", value: o[0], checked: values.indexOf(o[0]) >= 0 }), " " + o[1]]);
    }));
  }
  function checked(box) { return $$("input:checked", box).map(function (i) { return i.value; }); }
  function localDT(iso) { if (!iso) return ""; var d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function fmt(iso) { return iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""; }
  var isEditor = function () { return ME && EDITORS.indexOf(ME.role) >= 0; };
  window.addEventListener("beforeunload", function (e) { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------- sign in ---------- */
  function showGate() {
    $("[data-app]").hidden = true; $("[data-gate]").hidden = false;
    api("/api/staff", { action: "status" }).then(function (d) { $("[data-setup]").hidden = !d.setupNeeded; $("[data-login]").hidden = d.setupNeeded; });
  }
  function gateForm(form, action) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var err = $("[data-err]", form); err.hidden = true;
      var body = { action: action };
      $$("input", form).forEach(function (i) { body[i.name] = i.value; });
      api("/api/staff", body).then(start).catch(function (x) { err.textContent = x.message; err.hidden = false; });
    });
  }
  gateForm($("[data-login]"), "login"); gateForm($("[data-setup]"), "setup");
  $("[data-logout]").addEventListener("click", function () {
    if (dirty && !confirm("You have unsaved changes. Sign out anyway?")) return;
    dirty = false; api("/api/staff", { action: "logout" }).then(showGate);
  });

  // The back-office menu, grouped by the kind of work. Routes (#articles, #history...) are unchanged,
  // so old links keep working. true = editors and administrators; "admin" = administrators only.
  // New story (#edit) and My account (#account) are reached from Today, Stories and the user menu.
  var MENU = [
    [null, [["today", "Today"]]],
    ["Stories", [["articles", "Stories"], ["series", "Series"], ["history", "Today in History", true]]],
    ["Magazine", [["issues", "Issue plan", true], ["future", "Future issues (public)", true]]],
    ["Website", [["pages", "Pages", "site"], ["sitewide", "Menu, footer & style", "admin"], ["assets", "Images & graphics", "site"], ["home", "Home page story blocks", true], ["topics", "Sections & topics", true], ["volunteer", "Volunteer listings", true], ["resources", "Surveys & Downloadables", "admin"]]],
    ["System admin", [["staff", "Newsroom accounts", "admin"]]],
  ];
  // Graphic designers see only the Website Editor ("site"); "site" is also open to editors and administrators.
  var allowed = function (t) {
    if (ME.role === "designer") return t[2] === "site";
    if (t[2] === "site") return ME.role === "admin";
    return !(t[2] === true && !isEditor()) && !(t[2] === "admin" && ME.role !== "admin");
  };
  function start(d) {
    ME = d.user;
    $("[data-gate]").hidden = true; $("[data-app]").hidden = false;
    $("[data-who]").textContent = ME.name + " \u00b7 " + ME.roleName;
    document.addEventListener("click", function (e) { var m = $(".nr__user"); if (m && m.open && !m.contains(e.target)) m.open = false; });
    var mb = $("[data-menubtn]");
    if (mb) mb.addEventListener("click", function () { var open = mb.getAttribute("aria-expanded") !== "true"; mb.setAttribute("aria-expanded", String(open)); $("[data-tabs]").classList.toggle("is-open", open); });
    (ME.role === "designer" ? Promise.resolve({ series: [], issues: [], sections: [], statuses: [], taxonomy: { topics: [], places: [] } }) : api("/api/articles", { action: "setup" })).then(function (s) {
      SETUP = s;
      var tabs = $("[data-tabs]"); tabs.textContent = "";
      MENU.forEach(function (g) {
        var items = g[1].filter(allowed);
        if (!items.length) return;
        tabs.appendChild(h("div", { class: "nr__group" }, [g[0] ? h("span", { class: "nr__glabel", text: g[0] }) : null].concat(
          items.map(function (t) { return h("a", { href: "#" + t[0], "data-tab": t[0], text: t[1] }); }))));
      });
      route();
    }).catch(function (e) {
      var view = $("[data-view]"); view.textContent = "";
      view.appendChild(h("div", { class: "nr__notice" }, [h("p", { text: "The newsroom could not load: " + e.message + " Refresh the page to try again. If it keeps happening, tell Claude." })]));
    });
  }
  window.addEventListener("hashchange", function () { route(); });
  function route() {
    if (!SETUP) return;
    var parts = (location.hash.slice(1) || (ME.role === "designer" ? "pages" : "today")).split("/");
    if (ME.role === "designer" && ["pages", "assets", "account"].indexOf(parts[0]) < 0) parts = ["pages"];
    var um = $(".nr__user"); if (um) um.open = false;
    var mbtn = $("[data-menubtn]"); if (mbtn) { mbtn.setAttribute("aria-expanded", "false"); $("[data-tabs]").classList.remove("is-open"); }
    if (dirty && route.last && route.last !== location.hash && (route.last.indexOf("#edit") === 0 || route.last.indexOf("#pages/") === 0 || route.last.indexOf("#sitewide") === 0 || route.last === "#resources")) {
      if (!confirm("Leave without saving your changes?")) { history.replaceState(null, "", route.last); return; }
      dirty = false;
    }
    route.last = location.hash || "#articles";
    var here = { edit: "articles", account: "" }[parts[0]];
    $$("[data-tab]").forEach(function (a) { a.toggleAttribute("aria-current", a.getAttribute("data-tab") === (here === undefined ? parts[0] : here)); });
    var view = $("[data-view]"); view.textContent = "";
    var item = null; MENU.forEach(function (g) { g[1].forEach(function (t) { if (t[0] === parts[0]) item = t; }); });
    if (!item && parts[0] !== "account" && ME.role === "designer") item = ["pages", "Pages", "site"];
    if (item && !allowed(item)) {
      view.appendChild(h("h1", { text: item[1] }));
      view.appendChild(h("p", { class: "nr__notice", text: "This part of the newsroom is not part of your role. " + (item[2] === "admin" ? "An administrator" : "An editor or administrator") + " can make these changes." }));
      if (ME.role === "designer") view.lastChild.textContent = "Your account works on the website pages assigned to you and the image library.";
      view.appendChild(h("p", {}, [h("a", { href: "#today", text: "Back to Today" })]));
      return;
    }
    var fn = { today: viewToday, pages: siteView("viewPages"), sitewide: siteView("viewSitewide"), assets: siteView("viewAssets"), articles: viewArticles, edit: viewEditor, series: viewSeries, history: viewHistory, issues: viewIssues, future: viewFuture, home: viewHome, topics: viewTopics, volunteer: viewVolunteer, resources: viewResources, staff: viewStaff, account: viewAccount }[parts[0]] || viewToday;
    fn(view, parts[1]);
  }

  var MONTHNAMES_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var monthName = function (m) { return m ? MONTHNAMES_FULL[+m.slice(5) - 1] + " " + m.slice(0, 4) : ""; };
  var seriesName = function (id) { var x = id && SETUP.series.filter(function (s) { return s.id === id; })[0]; return x ? x.title : ""; };
  var issueLabel = function (m) {
    if (!m) return "";
    var i = (SETUP.issues || []).filter(function (x) { return x.month === m; })[0];
    return monthName(m) + (i && i.title ? " \u00b7 " + i.title : "");
  };
  var issueOptions = function (current) {
    var list = (SETUP.issues || []).slice();
    if (current && !list.some(function (x) { return x.month === current; })) list.push({ month: current, title: "" });
    list.sort(function (a, b) { return a.month.localeCompare(b.month); });
    return [["", "Not placed in an issue"]].concat(list.map(function (x) { return [x.month, issueLabel(x.month)]; }));
  };
  var SEC = function (k) { var s = SETUP.sections.filter(function (x) { return x.key === k; })[0]; return s ? s.name : k; };
  var STAT = function (k) { var s = SETUP.statuses.filter(function (x) { return x[0] === k; })[0]; return s ? s[1] : k; };

  /* ---------- the next step on a story, in plain words ---------- */
  var NEXT = {
    "planned": "Start the research", "in-research": "Finish the research", "in-progress": "Finish the draft",
    "draft": "Finish the draft and send it to the editor", "pending-review": "Ready for editor", "fact-checking": "Fact-check, then back to the editor",
    "approved": "Approved: waiting for a publisher to schedule or publish", "published": "Live", "archived": "Archived",
  };
  function nextAction(a) {
    if (a.blocker) return "Waiting: " + a.blocker;
    if (a.returnNote && ["planned", "in-research", "in-progress", "draft"].indexOf(a.status) >= 0) return "Edits requested: " + a.returnNote;
    if (a.status === "scheduled") return "Goes live " + (a.publishAt ? fmt(a.publishAt) : "on its date");
    return NEXT[a.status] || STAT(a.status);
  }
  function dueOf(a) { return a.dueDate || (a.status === "scheduled" && a.publishAt ? a.publishAt.slice(0, 10) : ""); }
  function dueText(a) {
    var d = dueOf(a);
    if (d) { var late = d < todayET() && ["published", "archived", "scheduled"].indexOf(a.status) < 0; return (late ? "Overdue: " : "") + new Date(d + "T12:00:00Z").toLocaleDateString([], { dateStyle: "medium" }); }
    return a.planMonth ? issueLabel(a.planMonth) : "";
  }
  var OPEN = function (a) { return ["published", "archived"].indexOf(a.status) < 0; };

  /* ---------- Today: the signed-in person's work ---------- */
  function viewToday(view) {
    view.appendChild(h("div", { class: "sec__head" }, [h("h1", { text: "Today" }), h("span", { class: "nr__actions" }, [h("a", { class: "btn", href: "#edit", text: "New story" })])]));
    view.appendChild(h("p", { class: "note", text: "Your work first. Open a card to continue it." }));
    var box = h("div", {}, [h("p", { class: "note", text: "Loading\u2026" })]);
    view.appendChild(box);
    api("/api/articles", { action: "list" }).then(function (d) {
      box.textContent = "";
      var items = d.items, today = todayET();
      var soon = new Date(Date.now() + 45 * 864e5).toISOString().slice(0, 10), soonMonth = soon.slice(0, 7);
      var groups = [
        ["My assignments", "Stories assigned to you that are not live yet.", items.filter(function (a) { return a.assignedToMe && OPEN(a) && a.status !== "scheduled"; })],
        isEditor() ? ["Needs my review", "Sent to the editors, being fact-checked, or approved and waiting for a publisher to release it.", items.filter(function (a) { return ["pending-review", "fact-checking", "approved"].indexOf(a.status) >= 0; })] : null,
        ["Coming up", "Scheduled to go live, due, or planned for the next six weeks.", items.filter(function (a) {
          if (!OPEN(a)) return false;
          if (!isEditor() && !a.assignedToMe) return false;
          if (a.status === "scheduled") return true;
          var d = dueOf(a); if (d) return d <= soon;
          return a.planMonth && a.planMonth <= soonMonth && a.planMonth >= today.slice(0, 7);
        })],
        ["Blocked", "Waiting on something before work can go on.", items.filter(function (a) { return a.blocker && OPEN(a) && (isEditor() || a.assignedToMe); })],
      ].filter(Boolean);
      groups.forEach(function (g) {
        var list = g[2].slice().sort(function (x, y) { return (dueOf(x) || x.planMonth || "9") < (dueOf(y) || y.planMonth || "9") ? -1 : 1; });
        var sec = h("section", { class: "nr__today", "aria-label": g[0] }, [h("h2", { text: g[0] + " (" + list.length + ")" }), h("p", { class: "fine", text: g[1] })]);
        if (!list.length) sec.appendChild(h("p", { class: "note", text: "Nothing here." }));
        else sec.appendChild(h("ul", { class: "nr__cards" }, list.slice(0, 12).map(function (a) {
          return h("li", {}, [h("a", { class: "nr__card" + (a.blocker ? " nr__card--blocked" : ""), href: "#edit/" + a.id }, [
            h("span", { class: "nr__status nr__status--" + a.status, text: STAT(a.status) }),
            h("strong", { class: "nr__cardtitle", text: a.title }),
            h("span", { class: "nr__next", text: nextAction(a) }),
            h("span", { class: "fine", text: [(a.assigned || []).length ? "Owner: " + a.assigned.join(", ") : "No owner yet", dueText(a) ? "Due: " + dueText(a) : ""].filter(Boolean).join(" \u00b7 ") }),
          ])]);
        })));
        if (list.length > 12) sec.appendChild(h("p", { class: "fine" }, [h("a", { href: "#articles", text: "See all " + list.length + " in Stories" })]));
        box.appendChild(sec);
      });
    }).catch(function (e) { box.textContent = ""; box.appendChild(h("p", { class: "nr__bad", text: e.message })); });
  }

  /* ---------- Website: the Website Editor (public/site-editor.mjs) ---------- */
  var siteMod = null;
  function siteCtx() {
    return { h: h, api: api, upload: upload, shrink: shrink, toast: toast, field: field, select: select, ME: ME,
      setDirty: function (v) { dirty = v; }, reload: function () { dirty = false; route.last = null; route(); },
      esc: function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); },
      unesc: function (t) { var d = document.createElement("textarea"); d.innerHTML = t; return d.value; } };
  }
  function siteView(name) {
    return function (view, arg) {
      view.appendChild(h("p", { class: "fine", text: "Loading the Website Editor\u2026" }));
      (siteMod ? Promise.resolve(siteMod) : import("/site-editor.mjs?v=1").then(function (m) { siteMod = m; return m; })).then(function (m) {
        view.textContent = ""; return m[name](view, arg, siteCtx());
      }).catch(function (e) { view.textContent = ""; view.appendChild(h("p", { class: "nr__notice", text: "The Website Editor could not load: " + e.message })); });
    };
  }

  /* ---------- the article list ---------- */
  function viewArticles(view) {
    var filters = h("form", { class: "filters nr__filters" }, [
      field("Search", h("input", { type: "search", name: "q", placeholder: "Title, author or series" })),
      field("Status", select("status", [["", "Any status"]].concat(SETUP.statuses))),
      field("Section", select("section", [["", "Any section"]].concat(SETUP.sections.map(function (s) { return [s.key, s.name]; })))),
      field("Topic", select("topic", [["", "Any topic"]].concat(SETUP.taxonomy.topics.map(function (t) { return [t.key, t.name]; })))),
      field("Author", h("input", { type: "search", name: "author" })),
      field("Issue", select("issue", [["", "Any issue"]].concat(issueOptions("").slice(1)))),
      SETUP.series.length ? field("Series", select("series", [["", "Any series"]].concat(SETUP.series.map(function (x) { return [x.id, x.title]; })))) : null,
      field("Published from", h("input", { type: "date", name: "from" })),
      h("label", { class: "check" }, [h("input", { type: "checkbox", name: "mineOnly" }), h("span", { text: " Assigned to me" })]),
    ]);
    var table = h("div", { class: "nr__list" }, [h("p", { class: "note", text: "Loading\u2026" })]);
    view.appendChild(h("div", { class: "sec__head" }, [h("h1", { text: "Stories" }), h("span", { class: "nr__actions" }, [
      h("a", { class: "btn", href: "#edit", text: "New story" }),
      ["admin", "editor", "journalist"].indexOf(ME.role) >= 0 ? h("button", { class: "btn btn--ink", type: "button", text: "Add planned articles in bulk", onclick: function () { bulkPlan(view); } }) : null,
    ])]));
    view.appendChild(filters); view.appendChild(table);
    var items = [];
    function draw() {
      var f = {}; $$("input,select", filters).forEach(function (i) { f[i.name] = i.type === "checkbox" ? i.checked : i.value.toLowerCase(); });
      var rows = items.filter(function (a) {
        return (!f.q || (a.title + " " + a.author + " " + seriesName(a.series) + " " + (a.series ? a.seriesPart || "" : "")).toLowerCase().indexOf(f.q) >= 0) && (!f.status || a.status === f.status) &&
          (!f.section || a.section === f.section || a.secondary.indexOf(f.section) >= 0) && (!f.topic || a.topics.indexOf(f.topic) >= 0) &&
          (!f.author || ((a.author || "") + " " + (a.assigned || []).join(" ")).toLowerCase().indexOf(f.author) >= 0) && (!f.from || (a.publishAt || "") >= f.from) &&
          (!f.mineOnly || a.assignedToMe) && (!f.issue || a.planMonth === f.issue) && (!f.series || String(a.series).toLowerCase() === f.series);
      });
      rows.sort(function (x, y) { return (y.assignedToMe ? 1 : 0) - (x.assignedToMe ? 1 : 0); }); // your work first
      table.textContent = "";
      if (!rows.length) { table.appendChild(h("p", { class: "note", text: items.length ? "Nothing matches those filters." : "No stories yet. Choose New story to write the first one." })); return; }
      table.appendChild(h("table", { class: "nr__table" }, [
        h("thead", {}, [h("tr", {}, ["Title", "Stage", "Next step", "Owner", "Due", "Section", "Words", ""].map(function (t) { return h("th", { scope: "col", text: t }); }))]),
        h("tbody", {}, rows.map(function (a) {
          return h("tr", {}, [
            h("td", {}, [h("a", { href: "#edit/" + a.id, text: a.title }), a.featured ? h("span", { class: "nr__pill", text: "Featured" }) : null]),
            h("td", {}, [h("span", { class: "nr__status nr__status--" + a.status, text: STAT(a.status) })]),
            h("td", { class: a.blocker ? "nr__blocked" : "", text: nextAction(a) }),
            h("td", { text: (a.assigned || []).join(", ") || a.author || "" }),
            h("td", { text: a.status === "published" && a.publishAt ? fmt(a.publishAt) : dueText(a) }),
            h("td", { text: (a.sectionName || "To choose") + (a.feature ? " \u00b7 " + a.feature : "") }), h("td", { text: String(a.words || 0) }),
            h("td", {}, [a.status === "published" || a.status === "scheduled" ? h("button", { type: "button", class: "linkbtn", text: "Copy link", onclick: function () { copyLink(a.url); } }) : null]),
          ]);
        })),
      ]));
    }
    viewArticles.load = function () { api("/api/articles", { action: "list" }).then(function (d) { items = d.items; draw(); }).catch(function (e) { table.textContent = e.message; }); };
    filters.addEventListener("input", draw); filters.addEventListener("submit", function (e) { e.preventDefault(); });
    viewArticles.load();
  }
  /* Read an Excel .xlsx file in the browser. An .xlsx is a zip of XML files; nothing leaves the
     device and no outside library is used. Works with files saved by Excel (desktop, phone, web),
     Google Sheets, Numbers and others: tags may carry prefixes (x:row), sheets may have any name,
     and the first sheet with anything on it is used. Resolves to { rows, sheet, sheets }. */
  function readXlsx(file) {
    return file.arrayBuffer().then(function (buf) {
      var dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
      if (buf.byteLength < 22 || dv.getUint32(0, true) !== 0x04034b50) throw new Error("This file is not an .xlsx workbook. If it opens in Excel, use Save As \u2192 Excel Workbook (.xlsx).");
      var eocd = -1;
      for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      if (eocd < 0) throw new Error("The file looks damaged. Save it again as .xlsx and retry.");
      var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), files = {};
      for (var n = 0; n < count; n++) {
        if (dv.getUint32(p, true) !== 0x02014b50) break;
        var method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nameLen = dv.getUint16(p + 28, true),
          extraLen = dv.getUint16(p + 30, true), commentLen = dv.getUint16(p + 32, true), local = dv.getUint32(p + 42, true);
        var name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen)).replace(/^\/+/, "");
        files[name.toLowerCase()] = { method: method, size: size, local: local };
        p += 46 + nameLen + extraLen + commentLen;
      }
      if (dv.getUint16(eocd + 8, true) === 0xffff || (files["encryptioninfo"] || files["encryptedpackage"])) throw new Error("This workbook is password-protected or too large to read here. Remove the password, or save the sheet as CSV.");
      function read(name) {
        var e = files[String(name).replace(/^\/+/, "").toLowerCase()]; if (!e) return Promise.resolve("");
        var start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
        var data = u8.subarray(start, start + e.size);
        if (e.method === 0) return Promise.resolve(dec.decode(data));
        if (e.method !== 8 || !window.DecompressionStream) return Promise.reject(new Error("This browser can't open Excel files. Update it, or save the sheet as CSV."));
        return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
      }
      var xml = function (t) { return new DOMParser().parseFromString(t || "<x/>", "application/xml"); };
      var tags = function (node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS("*", name)); };
      var textOf = function (node) { return tags(node, "t").map(function (t) { return t.textContent; }).join(""); };
      // The sheets in the order Excel shows their tabs.
      return Promise.all([read("xl/workbook.xml"), read("xl/_rels/workbook.xml.rels"), read("xl/sharedStrings.xml")]).then(function (base) {
        var rels = {};
        tags(xml(base[1]), "Relationship").forEach(function (r) {
          var t = r.getAttribute("Target") || "";
          rels[r.getAttribute("Id")] = t.charAt(0) === "/" ? t.slice(1) : "xl/" + t.replace(/^\.\//, "");
        });
        var sheets = tags(xml(base[0]), "sheet").map(function (sh) {
          var id = sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || sh.getAttribute("r:id");
          return { name: sh.getAttribute("name") || "Sheet", path: rels[id] };
        }).filter(function (sh) { return sh.path; });
        if (!sheets.length) sheets = Object.keys(files).filter(function (k) { return /^xl\/worksheets\/[^/]+\.xml$/.test(k); }).sort().map(function (k, i) { return { name: "Sheet " + (i + 1), path: k }; });
        var shared = tags(xml(base[2]), "si").map(textOf);
        var col = function (ref) { var m = /^([A-Z]+)/i.exec(ref || ""), c = 0; if (!m) return -1; var L = m[1].toUpperCase(); for (var k = 0; k < L.length; k++) c = c * 26 + L.charCodeAt(k) - 64; return c - 1; };
        function parseSheet(text) {
          var rows = [];
          tags(xml(text), "row").forEach(function (row) {
            var out = [];
            tags(row, "c").forEach(function (c, idx) {
              var at = col(c.getAttribute("r")); if (at < 0) at = idx;
              var type = c.getAttribute("t"), v = tags(c, "v")[0], val = "";
              if (type === "s") val = shared[+(v ? v.textContent : -1)] || "";
              else if (type === "inlineStr") val = textOf(c);
              else val = v ? v.textContent : "";
              // Excel stores dates as day numbers; turn the Date column (third) into YYYY-MM-DD.
              if (/^\d{5}(\.\d+)?$/.test(val) && +val > 40000 && +val < 60000 && c.getAttribute("s")) val = new Date(Date.UTC(1899, 11, 30) + Math.floor(+val) * 86400000).toISOString().slice(0, 10);
              out[at] = val;
            });
            for (var k = 0; k < out.length; k++) if (out[k] == null) out[k] = "";
            if (out.some(function (x) { return String(x).trim(); })) rows.push(out);
          });
          return rows;
        }
        // Every tab, in the order Excel shows them.
        return Promise.all(sheets.map(function (sh) { return read(sh.path).then(function (t) { return { name: sh.name, rows: parseSheet(t) }; }); }))
          .then(function (tabs) { return { tabs: tabs }; });
      });
    });
  }

  /* Paste or upload a list of upcoming articles; each line becomes a private Planned record. */
  function bulkPlan(view) {
    var findSection = function (v) {
      v = String(v || "").trim().toLowerCase();
      var hit = SETUP.sections.filter(function (x) { return x.key === v || x.name.toLowerCase() === v || x.name.toLowerCase().replace(/&/g, "and") === v.replace(/&/g, "and"); })[0];
      return hit ? hit.key : "";
    };
    // The 2027 Editorial Blueprint's departments, magazine features and page groups, matched to the
    // website's sections. The blueprint name is kept on the story as its magazine feature or column.
    // "" means there is no single matching section: the story is saved with its section still to choose.
    var BLUEPRINT = {
      "leadership & influence": "leadership", "business & entrepreneurship": "money-business", "money & wealth": "money-business",
      "education & career": "education-career", "health & wellness": "health-wellness", "beauty & fashion": "culture",
      "relationships & family": "culture", "food & culinary culture": "culture", "home & living": "culture", "travel & leisure": "culture",
      "arts & entertainment": "culture", "science & technology": "news", "spirituality & personal growth": "culture",
      "history & heritage": "history-heritage", "sports": "culture", "justice & society": "the-long-look",
      "my two cents": "my-two-cents", "the last word": "my-two-cents", "letter from the editor": "my-two-cents",
      "she was here": "history-heritage", "come eat": "culture", "wear it well": "culture", "pack a bag": "culture",
      "she owns it": "money-business", "the reading room": "culture", "the art of living": "culture",
      "kitchen table money": "money-business", "her body": "health-wellness", "she plays": "culture", "across the water": "news",
      "the cover": "", "a woman in full": "", "her flowers": "", "talk back": "", "masthead & contributors": "",
      "opening pages": "", "closing pages": "", "cover & feature well": "", "living well": "health-wellness",
      "style & home": "culture", "work & wealth": "money-business", "culture & community": "culture",
      // The original eight-department magazine's columns (Claude Design site map, 2026)
      "who we are": "", "dear black woman": "my-two-cents", "dbw letters": "", "her flowers, her letters": "", "she showed up": "news",
      "front and center": "news", "word traveled": "news", "the record": "news", "we are still asking": "the-long-look",
      "somebody has to answer": "the-long-look", "say her name": "the-long-look", "look at us": "culture",
      "love & everything after": "culture", "both ends": "culture", "where the money went": "money-business", "check the math": "money-business",
      "the lemonade stand": "money-business", "the verdict": "culture", "a quick word": "culture", "how she works": "culture",
      "who got paid": "money-business", "stories & poems": "culture", "the ground we stand on": "culture", "the schoolhouse": "education-career",
      "something to hold on to": "culture", "wear it well / home training": "culture", "home training": "culture",
      "what to do monday": "news", "at length": "my-two-cents", "tuned in": "culture", "side eye": "my-two-cents",
      "written in the stars": "culture", "put it in writing": "education-career",
    };
    // The old department names, used when a column has no single section: a note that begins
    // "The Long Look." puts a story from "The Cover" or "A Woman in Full" into The Long Look.
    var DEPARTMENTS = {
      "first words": "my-two-cents", "what's going on": "news", "the long look": "the-long-look", "the living": "culture",
      "the money": "money-business", "the culture": "culture", "the regulars": "", "last pages": "", "what you can do": "",
    };
    var norm = function (v) { return String(v || "").trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+and\s+/g, " & ").replace(/\s+/g, " ").trim(); };
    // Content types from free-text descriptions, by the strongest word.
    var TYPE_WORDS = [
      [/investigative editorial/, "Investigative Editorial"], [/investigat/, "Investigative Report"], [/special report/, "Special Report"],
      [/follow.?up/, "Follow-Up Report"], [/continuing/, "Continuing Coverage"], [/political commentary/, "Political Commentary"],
      [/editorial/, "Editorial"], [/commentary/, "Commentary"], [/opinion/, "Opinion"], [/analysis/, "Analysis"],
      [/interview/, "Interview"], [/histor/, "Historical Report"], [/educational|explainer|how.?to|guide/, "Educational Article"],
      [/informational|informative|research|resource/, "Informative Article"], [/profile|feature|column|recognition/, "Feature"],
      [/news/, "News Report"],
    ];
    var findType = function (v) {
      var t = norm(v); if (!t) return "";
      var exact = SETUP.contentTypes.filter(function (x) { return x.toLowerCase() === t; })[0];
      if (exact) return exact;
      for (var i = 0; i < TYPE_WORDS.length; i++) if (TYPE_WORDS[i][0].test(t)) return TYPE_WORDS[i][1];
      return "";
    };
    var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    // Dates: 2027-02-14, 2/14/2027, February 14, 2027 (a day) or Feb 2027, February 2027, 2027-02 (a month).
    function readDate(v) {
      var t = String(v || "").replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim(), m;
      if (!t || /^(tbd|tba|n\/?a|-)$/i.test(t)) return {};
      // a window such as "Jan. 28\u201331, 2027" is planned for that month
      if ((m = /^([a-z]{3})[a-z]*\.?\s+\d{1,2}\s*[\u2013\u2014-]\s*(?:[a-z]{3}[a-z]*\.?\s+)?\d{1,2},?\s+(\d{4})$/i.exec(t)) && MONTHS.indexOf(m[1].toLowerCase()) >= 0)
        return { month: m[2] + "-" + ("0" + (MONTHS.indexOf(m[1].toLowerCase()) + 1)).slice(-2) };
      if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) return { day: m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2) };
      if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) return { day: m[3] + "-" + ("0" + m[1]).slice(-2) + "-" + ("0" + m[2]).slice(-2) };
      if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})$/i.exec(t)) && MONTHS.indexOf(m[1].toLowerCase()) >= 0)
        return { day: m[3] + "-" + ("0" + (MONTHS.indexOf(m[1].toLowerCase()) + 1)).slice(-2) + "-" + ("0" + m[2]).slice(-2) };
      if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{4})$/i.exec(t)) && MONTHS.indexOf(m[1].toLowerCase()) >= 0)
        return { month: m[2] + "-" + ("0" + (MONTHS.indexOf(m[1].toLowerCase()) + 1)).slice(-2) };
      if ((m = /^(\d{4})-(\d{1,2})$/.exec(t)) || (m = /^(\d{1,2})\/(\d{4})$/.exec(t))) {
        var y = m[1].length === 4 ? m[1] : m[2], mo = m[1].length === 4 ? m[2] : m[1];
        if (+mo >= 1 && +mo <= 12) return { month: y + "-" + ("0" + mo).slice(-2) };
      }
      return { bad: true };
    }
    var topicKey = function (name) { var n = norm(name); var t = SETUP.taxonomy.topics.filter(function (x) { return norm(x.name) === n; })[0]; return t ? t.key : ""; };
    function parse(text) {
      return text.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean)
        .filter(function (line) { return !/^title\s*[|,;\t]/i.test(line); })
        .map(function (line) {
          var p = line.split(/\s*[|\t]\s*/);
          var sec = String(p[1] || "").trim(), notes = (p[5] || "").trim();
          var key = findSection(sec.replace(/\s*\([^)]*\)\s*/g, " ").trim()), feature = "";
          var inMap = Object.prototype.hasOwnProperty.call(BLUEPRINT, norm(sec)), isDept = Object.prototype.hasOwnProperty.call(DEPARTMENTS, norm(sec));
          if (!key && inMap) key = BLUEPRINT[norm(sec)];
          if (!key && isDept) key = DEPARTMENTS[norm(sec)];
          if (sec && !findSection(sec) && !isDept) feature = sec.replace(/\s*\([^)]*\)\s*/g, " ").trim();
          if (!key) { var dm = /^([^.]+)\./.exec(notes); if (dm && DEPARTMENTS[norm(dm[1])]) key = DEPARTMENTS[norm(dm[1])]; }
          var d = readDate(p[2]), author = String(p[4] || "").trim(), dateText = String(p[2] || "").trim();
          if (d.bad || (d.month && /\d\s*[\u2013\u2014-]\s*\d|\(/.test(dateText))) notes = (notes ? notes + " " : "") + "[Date in the planning sheet: " + dateText + "]";
          return {
            title: (p[0] || "").trim(), sectionText: sec, section: key, feature: feature, newName: !!(sec && !key && !inMap && !isDept),
            publishAt: d.day ? d.day + "T14:00:00Z" : "", planMonth: d.month || "", dateText: dateText, dateKept: !!d.bad,
            contentType: findType(p[3]), typeText: String(p[3] || "").trim(),
            author: /^(tbd|tba|n\/?a|-)$/i.test(author) ? "" : author, notes: notes,
            topics: [topicKey(sec)].filter(Boolean),
            series: String(p[6] || "").trim(), seriesPart: String(p[7] || "").trim(),
          };
        });
    }
    var MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var area = h("textarea", { rows: 12, placeholder: "One article per line:\nTitle | Section | Date | Content type | Author | Notes | Series | Part\n\nBlack Women and the Georgia Budget | News | 2027-01-12 | News Report | Kami Redd\nThe Price of Child Care | Money & Business | 2027-01-19" });
    var fileIn = h("input", { type: "file", accept: ".xlsx,.xls,.csv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    // A spreadsheet's CSV: quoted cells may contain commas ("American Genocide, Part One").
    function csvRows(t) {
      var rows = [], row = [], cell = "", q = false;
      for (var i = 0; i < t.length; i++) {
        var c = t[i];
        if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
        else if (c === '"') q = true;
        else if (c === ",") { row.push(cell); cell = ""; }
        else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
        else cell += c;
      }
      if (cell || row.length) { row.push(cell); rows.push(row); }
      return rows.filter(function (r) { return r.some(function (x) { return x.trim(); }); });
    }
    // Turn a sheet's rows into upload lines (Title | Section | Date | Type | Author | Notes).
    // Finds the heading row and reads columns by name, so any column order works; rows without a
    // story are skipped, a cell holding several stories (one per line) becomes several, and a month
    // in the title rows above the headings ("JANUARY 2027") is used when a story has no date.
    var MONTHNAMES = /(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})/i;
    function toLines(rows) {
      var hn = function (v) { return String(v || "").trim().toLowerCase().replace(/\s+/g, " "); };
      var isTitle = function (v) { return /^(title|headline|article|working title|stor(y|ies)( ?\/ ?assignments?)?)$/.test(hn(v)); };
      var hi = -1;
      for (var i = 0; i < Math.min(rows.length, 20); i++) if (rows[i].some(isTitle)) { hi = i; break; }
      if (hi < 0) return { lines: rows.map(function (r) { return r.map(function (x) { return String(x).trim().replace(/\|/g, "/"); }).join(" | "); }), count: rows.length };
      var head = rows[hi].map(hn), find = function (re) { for (var k = 0; k < head.length; k++) if (re.test(head[k])) return k; return -1; };
      var C = {
        title: head.findIndex ? head.findIndex(function (x) { return isTitle(x); }) : find(/^(title|stor)/),
        slot: find(/^(recurring slot|column|slot|feature|magazine feature)$/), section: find(/^section$/), source: find(/^source section$/),
        dept: find(/^department$/), date: find(/^(date|date on source|publish date|publication date|run date|target date|planned for)$/),
        type: find(/^(content type|story type|type)$/), author: find(/^(author|writer|byline)$/),
        notes: head.map(function (x, k) { return /notes/.test(x) ? k : -1; }).filter(function (k) { return k >= 0; }),
        status: find(/status/), series: find(/^(series|investigative series|investigation|series name)$/),
        part: find(/^(part|series part|installment|instalment)$/),
      };
      var month = ""; rows.slice(0, hi).forEach(function (r) { r.forEach(function (c) { var m = MONTHNAMES.exec(String(c)); if (m && !month) month = m[1] + " " + m[2]; }); });
      var cell = function (r, k) { return k >= 0 && r[k] != null ? String(r[k]).trim() : ""; };
      var lines = [];
      rows.slice(hi + 1).forEach(function (r) {
        var titles = cell(r, C.title).split(/\n+/).map(function (t) { return t.trim(); }).filter(Boolean);
        if (!titles.length) return;
        var dept = cell(r, C.dept), notes = C.notes.map(function (k) { return cell(r, k); }).filter(Boolean).join(" ");
        var status = cell(r, C.status);
        if (status && !/^on lineup$/i.test(status)) notes = (notes ? notes + " " : "") + "[Lineup status: " + status + "]";
        if (dept && notes.toLowerCase().indexOf(dept.toLowerCase() + ".") !== 0) notes = dept + ". " + notes;
        var section = cell(r, C.slot) || cell(r, C.section) || cell(r, C.source);
        titles.forEach(function (t) {
          lines.push([t, section, cell(r, C.date) || month, cell(r, C.type), cell(r, C.author), notes.trim(), cell(r, C.series), cell(r, C.part)]
            .map(function (x) { return String(x).replace(/\|/g, "/").replace(/\s*\n\s*/g, " "); }).join(" | "));
        });
      });
      return { lines: lines, count: lines.length };
    }
    var tabPick = h("select", { "aria-label": "Which tab to read" });
    var tabField = field("Which tab", tabPick); tabField.hidden = true;
    var tabsRead = [], fileName = "";
    function useTab(i) {
      var t = tabsRead[i]; if (!t) return;
      area.value = t.conv.lines.join("\n");
      check();
      out.insertBefore(h("p", { class: "fine", text: "Read " + t.conv.count + (t.conv.count === 1 ? " story" : " stories") + " from the \u201c" + t.name + "\u201d tab of " + fileName + ". Review them below, then tap the Add them as Planned button." }), out.firstChild);
    }
    tabPick.addEventListener("change", function () { useTab(+tabPick.value); });
    fileIn.addEventListener("change", function () {
      var f = fileIn.files[0]; if (!f) return;
      tabField.hidden = true;
      if (/\.xls$/i.test(f.name)) return toast("That is an older Excel file (.xls). In Excel, choose Save As and pick Excel Workbook (.xlsx), then upload that.", true);
      if (/\.xlsx$/i.test(f.name)) {
        out.textContent = ""; out.appendChild(h("p", { class: "fine", text: "Reading " + f.name + "\u2026" }));
        return readXlsx(f).then(function (res) {
          out.textContent = ""; fileName = f.name;
          tabsRead = res.tabs.map(function (t) { return { name: t.name, conv: toLines(t.rows) }; });
          var best = -1;
          tabsRead.forEach(function (t, i) {
            if (!t.conv.count) return;
            if (best < 0 || t.conv.count > tabsRead[best].conv.count || (t.conv.count === tabsRead[best].conv.count && /detail/i.test(t.name))) best = i;
          });
          if (best < 0) {
            out.appendChild(h("p", { class: "nr__bad", text: "No stories were found in " + f.name + " (tabs: " + res.tabs.map(function (t) { return t.name; }).join(", ") + "). Check that each story's title is typed in, under a heading such as Title or Story." }));
            return;
          }
          tabPick.textContent = "";
          tabsRead.forEach(function (t, i) { tabPick.appendChild(h("option", { value: String(i), text: t.name + " (" + (t.conv.count ? t.conv.count + (t.conv.count === 1 ? " story" : " stories") : "no stories") + ")", disabled: !t.conv.count })); });
          tabPick.value = String(best);
          tabField.hidden = tabsRead.filter(function (t) { return t.conv.count; }).length < 2;
          useTab(best);
        }).catch(function (e) {
          out.textContent = "";
          out.appendChild(h("p", { class: "nr__bad", text: "That Excel file could not be read: " + e.message }));
        });
      }
      f.text().then(function (t) {
        area.value = /\.csv$/i.test(f.name) || f.type === "text/csv" ? toLines(csvRows(t)).lines.join("\n") : t;
        check();
      });
    });
    var out = h("div", { class: "nr__bulkcheck", "aria-live": "polite" });
    function check() {
      var rows = parse(area.value); out.textContent = "";
      if (!rows.length) return rows;
      var bad = rows.filter(function (r) { return !r.title; });
      var later = rows.filter(function (r) { return !r.section; }).length;
      out.appendChild(h("p", { class: "fine", text: rows.length + (rows.length === 1 ? " article found." : " articles found.") +
        (bad.length ? " Add a title to the lines marked in red." : " Ready to add.") +
        (later ? " " + later + " will be saved with the website section still to choose; pick one in each story before it moves past planning." : "") }));
      out.appendChild(h("ol", {}, rows.map(function (r) {
        var where = r.section ? SEC(r.section) : "section to choose";
        var when = r.publishAt ? r.dateText : r.planMonth ? issueLabel(r.planMonth) : "";
        var notes = [];
        if (r.newName) notes.push("\u201c" + r.sectionText + "\u201d kept as its column");
        if (r.dateKept) notes.push("date kept in the notes");
        return h("li", { class: r.title ? "" : "nr__bad" }, [
          (r.title || "(no title)") + " \u2192 " + where + (r.feature ? " (" + r.feature + ")" : "") + (when ? " \u00b7 " + when : "") + (r.contentType ? " \u00b7 " + r.contentType : "") +
            (r.series ? " \u00b7 Series: " + r.series + (r.seriesPart ? ", " + r.seriesPart : "") : ""),
          notes.length ? h("span", { class: "fine", text: " \u2014 " + notes.join("; ") }) : null]);
      })));
      return bad.length ? null : rows;
    }
    area.addEventListener("input", check);
    var dlg = h("div", { class: "formbox nr__bulk" }, [
      h("h2", { text: "Add planned articles in bulk" }),
      h("p", { class: "note", text: "For a month's slate. Each line becomes a private Planned article you fill in later; nothing is published. Separate the parts with | (or upload an Excel or CSV file with the columns in this order). Only the title is required. Section names from the 2027 Editorial Blueprint (Her Body, She Was Here, Kitchen Table Money…) are matched to the website's sections, and a month like “Feb 2027” works as the date. Titles already in the newsroom are skipped." }),
      h("p", { class: "fine", text: "Sections: " + SETUP.sections.map(function (x) { return x.name; }).join(", ") + ". Dates as YYYY-MM-DD." }),
      field("Paste the list", area), field("Or upload an Excel (.xlsx) or CSV file", fileIn, "Columns are read by their headings (Title or Story, Section or Recurring slot, Date, Type, Author, Notes, Series, Part), in any order. A series not yet in the newsroom is started for you when an editor uploads. With several tabs, you choose which to read."), tabField, out,
      h("div", { class: "nr__actions" }, [
        h("button", { type: "button", class: "btn", text: "Add them as Planned", onclick: function () {
          var rows = check();
          if (!rows || !rows.length) return toast(rows === null ? "Fix the marked lines first." : "Paste at least one article.", true);
          api("/api/articles", { action: "bulkPlan", rows: rows }).then(function (d) {
            toast("Added " + d.added.length + (d.skipped.length ? "; skipped " + d.skipped.length : "") + ".");
            out.textContent = ""; if (d.skipped.length) out.appendChild(h("p", { class: "fine", text: "Skipped: " + d.skipped.join("; ") }));
            area.value = ""; if (viewArticles.load) viewArticles.load();
          }).catch(function (x) { toast(x.message, true); });
        } }),
        h("button", { type: "button", class: "btn btn--ink", text: "Close", onclick: function () { dlg.remove(); } }),
      ]),
    ]);
    var head = view.querySelector(".sec__head");
    head.parentNode.insertBefore(dlg, head.nextSibling);
    area.focus();
  }
  function copyLink(path) {
    var url = "https://dbw-news.com" + path;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("Copied " + url); }).catch(function () { prompt("Copy this link:", url); });
  }

  /* ---------- the rich text editor ---------- */
  var ALLOWED = { P: 1, H2: 1, H3: 1, H4: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, S: 1, A: 1, BLOCKQUOTE: 1, UL: 1, OL: 1, LI: 1, BR: 1, HR: 1,
    TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TH: 1, TD: 1, CAPTION: 1, FIGURE: 1, FIGCAPTION: 1, IMG: 1, SUP: 1, SUB: 1, DIV: 1, CITE: 1 };
  var KEEP = { A: ["href"], IMG: ["src", "alt"], BLOCKQUOTE: ["class"], DIV: ["class"], FIGURE: ["class"], SUP: ["id", "class"], LI: ["id"], TD: ["colspan", "rowspan"], TH: ["colspan", "rowspan"] };
  // Pasted Word and Google Docs text: keep the structure, drop the styling and anything unsafe.
  function cleanPaste(html) {
    var doc = new DOMParser().parseFromString(html, "text/html");
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 8) { c.remove(); return; }
        if (c.nodeType !== 1) return;
        walk(c);
        var tag = c.tagName;
        if (tag === "H1") { var h2 = document.createElement("h2"); h2.innerHTML = c.innerHTML; c.replaceWith(h2); return; }
        if (tag === "SPAN" && /font-weight:\s*(bold|[6-9]00)/.test(c.getAttribute("style") || "")) { var st = document.createElement("strong"); st.innerHTML = c.innerHTML; c.replaceWith(st); return; }
        if (tag === "SPAN" && /font-style:\s*italic/.test(c.getAttribute("style") || "")) { var em = document.createElement("em"); em.innerHTML = c.innerHTML; c.replaceWith(em); return; }
        if (!ALLOWED[tag]) {
          if (/^(SCRIPT|STYLE|META|LINK|IFRAME|OBJECT|EMBED|SVG|MATH|TITLE|XML)$/.test(tag)) c.remove();
          else c.replaceWith.apply(c, Array.prototype.slice.call(c.childNodes));
          return;
        }
        Array.prototype.slice.call(c.attributes).forEach(function (a) { if ((KEEP[tag] || []).indexOf(a.name) < 0) c.removeAttribute(a.name); });
        if (tag === "A" && !/^(https?:|mailto:|\/|#)/i.test(c.getAttribute("href") || "")) c.removeAttribute("href");
        if (tag === "IMG" && !/^(https:|\/api\/media\/)/.test(c.getAttribute("src") || "")) c.remove();
      });
    })(doc.body);
    return doc.body.innerHTML;
  }
  function richText(initial, opts) {
    opts = opts || {};
    var area = h("div", { class: "rte__area story__body", contenteditable: "true", role: "textbox", "aria-multiline": "true", "aria-label": opts.label || "Article text", html: initial || "" });
    var status = h("div", { class: "rte__count", "aria-live": "polite" });
    function cmd(c, v) { area.focus(); document.execCommand(c, false, v); changed(); }
    function block(tag) { cmd("formatBlock", tag); }
    function changed(quiet) { var w = (area.innerText || "").trim().split(/\s+/).filter(Boolean).length; status.textContent = w + " words \u00b7 about " + Math.max(1, Math.round(w / 230)) + " min read"; if (opts.onchange && quiet !== true) opts.onchange(); }
    function insertHTML(html) { area.focus(); document.execCommand("insertHTML", false, html); changed(); }
    function pickFile(accept, cb) { var i = h("input", { type: "file", accept: accept }); i.addEventListener("change", function () { if (i.files[0]) cb(i.files[0]); }); i.click(); }
    var esc = function (s) { return String(s || "").replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    function imageFigure(cb) {
      pickFile("image/jpeg,image/png,image/webp,image/gif", function (f) {
        toast("Uploading\u2026");
        shrink(f).then(upload).then(function (m) {
          var alt = prompt("Describe the photo for blind readers (alt text):", "") || "";
          var cap = prompt("Caption (optional):", "") || "";
          var credit = prompt("Photographer or source credit (optional):", "") || "";
          cb('<img src="' + m.url + '" alt="' + esc(alt) + '">' + (cap || credit ? "<figcaption>" + esc(cap) + (credit ? " <cite>" + esc(credit) + "</cite>" : "") + "</figcaption>" : ""));
        }).catch(function (e) { toast(e.message, true); });
      });
    }
    var tools = [
      ["Paragraph", function () { block("p"); }], ["Heading", function () { block("h2"); }], ["Subheading", function () { block("h3"); }],
      ["B", function () { cmd("bold"); }, "Bold"], ["I", function () { cmd("italic"); }, "Italic"], ["U", function () { cmd("underline"); }, "Underline"],
      ["Link", function () {
        var url = prompt("Link address (https://\u2026), or /articles/\u2026 for another DBW story:", "https://");
        if (url && /^(https?:\/\/|\/|mailto:)/.test(url)) cmd("createLink", url);
      }],
      ["Quote", function () { block("blockquote"); }],
      ["Pull quote", function () { var t = (getSelection().toString() || prompt("Pull quote text:") || "").trim(); if (t) insertHTML('<blockquote class="pull">' + esc(t) + "</blockquote><p></p>"); }],
      ["\u2022 List", function () { cmd("insertUnorderedList"); }, "Bulleted list"], ["1. List", function () { cmd("insertOrderedList"); }, "Numbered list"],
      ["Table", function () {
        var r = Math.min(30, parseInt(prompt("How many rows (not counting the header)?", "3"), 10) || 0), c = Math.min(8, parseInt(prompt("How many columns?", "3"), 10) || 0);
        if (!r || !c) return;
        var row = function (tag) { return "<tr>" + new Array(c + 1).join("<" + tag + ">&nbsp;</" + tag + ">") + "</tr>"; };
        insertHTML("<table><thead>" + row("th") + "</thead><tbody>" + new Array(r + 1).join(row("td")) + "</tbody></table><p></p>");
      }],
      ["Photo", function () { imageFigure(function (inner) { insertHTML('<figure class="inline">' + inner + "</figure><p></p>"); }); }],
      ["Chart or graphic", function () { imageFigure(function (inner) { insertHTML('<figure class="chart">' + inner + "</figure><p></p>"); }); }],
      ["Gallery", function () {
        var figs = [], more = function () {
          imageFigure(function (inner) { figs.push("<figure>" + inner + "</figure>"); if (confirm("Add another photo to this gallery?")) more(); else insertHTML('<div class="gallery">' + figs.join("") + "</div><p></p>"); });
        }; more();
      }],
      ["Footnote", function () {
        var n = $$("sup.fn", area).length + 1, note = prompt("Footnote " + n + " text (it is added to a Notes list at the end):");
        if (!note) return;
        insertHTML('<sup class="fn" id="ref-' + n + '"><a href="#note-' + n + '">' + n + "</a></sup>");
        var notes = area.querySelector("ol[data-notes]") || (function () { area.appendChild(h("h3", { text: "Notes" })); var ol = h("ol", { "data-notes": "" }); area.appendChild(ol); return ol; })();
        notes.appendChild(h("li", { id: "note-" + n, text: note }));
        changed();
      }],
      ["Document link", function () {
        pickFile(".pdf,.docx,.xlsx,.csv,.txt,application/pdf", function (f) {
          upload(f).then(function (m) {
            var title = prompt("What is this document called?", f.name) || f.name;
            insertHTML('<div class="doc-link"><a href="' + m.url + '">' + esc(title) + "</a></div><p></p>");
            toast("Linked. Readers can open it only after an editor publishes it under Sources and public documents.");
            if (opts.onDocument) opts.onDocument(m, title);
          }).catch(function (e) { toast(e.message, true); });
        });
      }],
      ["Divider", function () { insertHTML("<hr><p></p>"); }],
      ["Undo", function () { cmd("undo"); }], ["Redo", function () { cmd("redo"); }],
      ["Clear formatting", function () { cmd("removeFormat"); }],
    ];
    var bar = h("div", { class: "rte__bar", role: "toolbar", "aria-label": "Formatting" }, tools.map(function (t) {
      return h("button", { type: "button", class: "rte__btn", title: t[2] || t[0], "aria-label": t[2] || t[0], text: t[0], onmousedown: function (e) { e.preventDefault(); }, onclick: t[1] });
    }));
    area.addEventListener("paste", function (e) {
      var html = e.clipboardData && e.clipboardData.getData("text/html");
      if (!html) return;
      e.preventDefault(); insertHTML(cleanPaste(html));
    });
    area.addEventListener("input", function () { changed(); });
    // Typing makes loose lines and <div>s; every top-level line becomes a proper paragraph.
    area.addEventListener("focus", function () { try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch (e) {} if (!area.innerHTML.trim()) area.innerHTML = "<p><br></p>"; });
    function normalize() {
      var out = [], para = null;
      Array.prototype.slice.call(area.childNodes).forEach(function (n) {
        var inline = n.nodeType === 3 || (n.nodeType === 1 && /^(STRONG|B|EM|I|U|S|A|SUP|SUB|SPAN|BR|CITE)$/.test(n.tagName));
        if (inline) { if (n.nodeType === 3 && !n.textContent.trim() && !para) return; para = para || document.createElement("p"); para.appendChild(n); return; }
        if (para) { out.push(para); para = null; }
        if (n.nodeType === 1 && n.tagName === "DIV" && !n.className) { var pp = document.createElement("p"); pp.innerHTML = n.innerHTML; out.push(pp); return; }
        out.push(n);
      });
      if (para) out.push(para);
      area.textContent = ""; out.forEach(function (n) { area.appendChild(n); });
      return area.innerHTML.replace(/<p>(\s|<br>)*<\/p>/g, "");
    }
    var wrap = h("div", { class: "rte" }, [bar, area, status]);
    changed(true);
    return { el: wrap, area: area, get: function () { return normalize(); }, set: function (v) { area.innerHTML = v || ""; changed(); }, insert: insertHTML };
  }

  /* ---------- writing and editing an article ---------- */
  function viewEditor(view, id) {
    view.appendChild(h("p", { class: "note", text: "Loading\u2026" }));
    (id ? api("/api/articles", { action: "get", id: id }) : Promise.resolve({ article: null })).then(function (d) {
      view.textContent = "";
      buildEditor(view, d.article, d.autosave);
    }).catch(function (e) { view.textContent = e.message; });
  }

  function buildEditor(view, a, autosave) {
    a = a || { status: "draft", section: "", topics: [], places: [], secondary: [], components: [], documents: [], corrections: [] };
    var base = a.updatedAt || "";
    var form = h("form", { class: "nr__editor", novalidate: true });
    var saveState = h("span", { class: "nr__savestate", "aria-live": "polite", text: a.id ? "Saved " + fmt(a.updatedAt) : "Save once to start autosave" });
    var mark = function (ev) { if (verdict && (!ev || !ev.target || (ev.target !== verdict && ev.target.name !== "status"))) resetReady(); dirty = true; saveState.textContent = "Unsaved changes"; };
    form.addEventListener("input", mark); form.addEventListener("change", mark);

    var limits = { research: ["planned", "in-research", "in-progress", "draft"], contributor: ["planned", "in-research", "in-progress", "draft", "pending-review"],
      journalist: ["planned", "in-research", "in-progress", "draft", "pending-review"] }[ME.role];
    var LIVE = ["scheduled", "published"];
    var statuses = SETUP.statuses.filter(function (s) {
      if (s[0] === a.status) return true;
      if (limits && limits.indexOf(s[0]) < 0) return false;
      return ME.publisher || LIVE.indexOf(s[0]) < 0; // approved is not published: only publishers release
    });
    var WRITER_OPEN = ["planned", "in-research", "in-progress", "draft"];
    var locked = !isEditor() && a.id && WRITER_OPEN.indexOf(a.status) < 0;
    var liveLocked = isEditor() && !ME.publisher && a.id && LIVE.indexOf(a.status) >= 0;
    var returnNote = "";
    var I = function (name, v, attrs) { return h("input", Object.assign({ type: "text", name: name, value: v || "" }, attrs || {})); };
    var T = function (name, v, rows) { return h("textarea", { name: name, rows: rows || 3, text: v || "" }); };

    var readerKeys = Array.from(new Set(a.resourceKeys || []));
    var resourceBox = h("div", {class:"nr__resourceBox"});
    var editedResources = false;
    function loadChoices() {
      resourceBox.textContent="Loading approved resources…";
      api("/api/articles",{action:"resourceChoices"}).then(function (data) {
        if(!form.isConnected)return;
        var choices=data.choices;
        function draw(){
          resourceBox.replaceChildren();
          resourceBox.appendChild(h("p",{class:"fine",text:"Choose one survey and as many downloads or forms as you need. Save the story to keep your selections."}));
          var picked=readerKeys.map(function(k){return choices.find(function(r){return r.slug===k})});
          ["Surveys","Free Downloads","Forms"].forEach(function(category){
            var opts=choices.filter(function(r){return r.category===category});
            var survey=category==="Surveys";
            var selected=survey&&picked.find(function(r){return r&&r.category===category});
            var name=survey?"Survey":category==="Forms"?"Add a form":"Add a download";
            var rows=opts.filter(function(r){return survey||!readerKeys.includes(r.slug)});
            var hint=survey?"No survey":rows.length?"Choose…":opts.length?"All selected":"None available";
            var picker=select("resource"+category.replace(/ /g,""),[["",hint]].concat(rows.map(function(r){return [r.slug,r.title]})),selected?selected.slug:"");
            picker.disabled=!rows.length;
            picker.onchange=function(){
              if(selected)readerKeys=readerKeys.filter(function(k){return k!==selected.slug});
              if(picker.value)readerKeys.push(picker.value);
              editedResources=true;mark();draw();
              var next=resourceBox.querySelector('[name="'+picker.name+'"]');
              if(next&&!next.disabled)next.focus({preventScroll:true});
            };
            resourceBox.appendChild(field(name,picker));
            if(!survey)picked.filter(function(r){return r&&r.category===category}).forEach(function(r){showChoice(r.slug,r.title)});
          });
          function showChoice(key,title){
            resourceBox.appendChild(h("div",{class:"nr__resourceChoice"},[h("span",{text:title}),
              h("button",{type:"button",class:"linkbtn",text:"Remove","aria-label":"Remove "+title,onclick:function(){
                readerKeys=readerKeys.filter(function(k){return k!==key});editedResources=true;mark();draw()
              }})]));
          }
          readerKeys.filter(function(k,i){return !picked[i]}).forEach(function(k){showChoice(k,"Unavailable · "+k)});
          var buttons=h("div",{class:"nr__actions"});
          if(ME.role==="admin")buttons.appendChild(h("button",{type:"button",class:"btn btn--ink",text:"Upload new PDF",onclick:async function(){
            var modal=h("dialog",{class:"nr__resourceDialog","aria-label":"Upload approved PDF"});
            view.appendChild(modal);
            modal.onclose=function(){modal.remove()};
            modal.showModal();
            try{
              var m=await import("/resources-admin.mjs");
              var ctx=siteCtx();
              ctx.reload=function(){modal.close()};ctx.setDirty=function(){};
              await m.openLibrary(modal,ctx,function(item){
                modal.close();readerKeys.push(item.slug);editedResources=true;mark();loadChoices()
              });
            }catch(e){modal.close();toast("Upload unavailable. Try again.",true)}
          }}));
          buttons.appendChild(h("button",{type:"button",class:"linkbtn",text:"Refresh list",onclick:loadChoices}));
          resourceBox.appendChild(buttons);
        }
        draw()
      }).catch(function(){
        resourceBox.replaceChildren(h("p",{text:"Could not load resources. Saved links are preserved."}),h("button",{type:"button",class:"linkbtn",text:"Retry",onclick:loadChoices}));
      });
    }

    var docs = (a.documents || []).map(function (d) { return Object.assign({}, d); });
    var body = richText(a.body, { onchange: mark, onDocument: function (m, title) { addDoc({ mediaId: m.id, title: title, public: false }); } });

    // import a Word file into the editor, for review before saving
    var importer = h("input", { type: "file", accept: ".docx", class: "sr-only", id: "docx-in" });
    importer.addEventListener("change", function () {
      var f = importer.files[0]; if (!f) return;
      if (!window.mammoth) return toast("The Word importer did not load. Refresh the page.", true);
      f.arrayBuffer().then(function (buf) { return window.mammoth.convertToHtml({ arrayBuffer: buf }, { styleMap: ["p[style-name='Title'] => h2:fresh", "p[style-name='Quote'] => blockquote:fresh"] }); })
        .then(function (r) {
          var html = cleanPaste(r.value).replace(/<img[^>]*>/g, "");
          if (body.get().trim() && !confirm("Replace the text in the editor with " + f.name + "? (Photos inside Word files are not imported; add them with the Photo button.)")) return;
          body.set(html); mark();
          toast("Imported " + f.name + ". Review the formatting, then save.");
        }).catch(function () { toast("That Word file could not be read. Save it again as .docx and retry.", true); });
      importer.value = "";
    });

    var secOpts = SETUP.sections.map(function (s) { return [s.key, s.name]; });
    var topicOpts = SETUP.taxonomy.topics.map(function (t) { return [t.key, t.name]; });
    var placeOpts = SETUP.taxonomy.places.map(function (t) { return [t.key, t.name]; });
    var assignBox = checks("assignees", (SETUP.staff || []).map(function (u) { return [u.id, u.name]; }), a.authorIds || (a.id ? [] : [ME.id]));
    var secondary = checks("secondary", secOpts, a.secondary), topics = checks("topics", topicOpts, a.topics), places = checks("places", placeOpts, a.places);

    // photos: 3 to 5 per article. Photo 1 leads the story; the rest are spaced through it.
    var PMIN = (SETUP.photos && SETUP.photos.min) || 3, PMAX = (SETUP.photos && SETUP.photos.max) || 5;
    var pics = [a.image].concat(a.photos || []).filter(function (p) { return p && p.url; }).map(function (p) { return Object.assign({}, p); });
    var imgBox = h("div", { class: "nr__photos" });
    var GATE = ["pending-review", "fact-checking", "approved", "scheduled", "published"];
    function photoProblem(status) {
      if (GATE.indexOf(status) < 0) return "";
      if (pics.length < PMIN && !(form.photoException && form.photoException.value.trim()) && !(!isEditor() && a.photoException)) return "This story needs at least " + PMIN + " photos before it goes to the editors or is published. It has " + pics.length + ".";
      for (var i = 0; i < pics.length; i++) if (!(pics[i].alt || "").trim() || !(pics[i].credit || "").trim()) return "Photo " + (i + 1) + " needs its alt text and a photo credit.";
      return "";
    }
    function drawImage() {
      imgBox.textContent = "";
      var need = Math.max(0, PMIN - pics.length);
      imgBox.appendChild(h("p", { class: need ? "nr__count nr__count--short" : "nr__count", text: pics.length + " of " + PMAX + " photos" +
        (need ? " \u00b7 add " + need + " more before this story goes to the editors" : " \u00b7 ready") }));
      imgBox.appendChild(h("p", { class: "fine", text: "Photographers share their photos through Monday; the journalist or editor downloads the ones this story uses and uploads them here. Photo 1 is the lead photo at the top of the story. Photos 2 to " + PMAX + " are placed through the article automatically, evenly spaced, the same way on every story. Use Move up to change the order." }));
      pics.forEach(function (p, i) {
        var card = h("div", { class: "nr__photo" }, [
          h("div", { class: "nr__photohead" }, [h("img", { src: p.url, alt: "" }), h("strong", { text: i === 0 ? "Photo 1 \u00b7 lead photo" : "Photo " + (i + 1) + " \u00b7 inside the story" })]),
        ]);
        var fld = function (key, label, hint, req) {
          var inp = I("pic" + i + "_" + key, p[key]); if (req) inp.setAttribute("aria-required", "true");
          inp.addEventListener("input", function () { p[key] = inp.value; mark(); });
          return field(label + (req ? " (required)" : ""), inp, hint);
        };
        card.appendChild(fld("alt", "Alt text", "Describe the photo for readers who can't see it.", true));
        card.appendChild(fld("caption", "Caption"));
        card.appendChild(fld("credit", "Photo credit", "Photographer or source, e.g. Kami Redd/DBW News.", true));
        card.appendChild(h("details", {}, [h("summary", { text: "Rights and licensing" }), fld("source", "Source"), fld("copyright", "Copyright"), fld("license", "Usage or licensing notes")]));
        card.appendChild(h("div", { class: "nr__actions" }, [
          i > 0 ? h("button", { type: "button", class: "linkbtn", text: i === 1 ? "Make this the lead photo" : "Move up", onclick: function () { var t = pics[i - 1]; pics[i - 1] = pics[i]; pics[i] = t; mark(); drawImage(); } }) : null,
          h("button", { type: "button", class: "linkbtn", text: "Remove", onclick: function () { pics.splice(i, 1); mark(); drawImage(); } }),
        ]));
        imgBox.appendChild(card);
      });
      if (pics.length < PMAX) {
        var pick = h("input", { type: "file", multiple: true, accept: "image/jpeg,image/png,image/webp" });
        pick.addEventListener("change", function () {
          var files = Array.prototype.slice.call(pick.files, 0, PMAX - pics.length); if (!files.length) return;
          if (pick.files.length > files.length) toast("Only " + PMAX + " photos fit; the first " + files.length + " were added.", true);
          toast("Uploading " + files.length + (files.length === 1 ? " photo\u2026" : " photos\u2026"));
          files.reduce(function (chain, f) {
            return chain.then(function () { return shrink(f).then(upload).then(function (m) { pics.push({ mediaId: m.id, url: m.url }); mark(); drawImage(); }); });
          }, Promise.resolve()).then(function () { toast("Uploaded. Add each photo's alt text and credit."); }).catch(function (e) { toast(e.message, true); drawImage(); });
        });
        imgBox.appendChild(field(pics.length ? "Add more photos" : "Upload photos", pick, "You can pick several at once. Large photos are resized for the web; your original files are not changed."));
      }
    }
    drawImage();

    // investigative and supporting parts, in the editor's chosen order
    var comps = (a.components || []).map(function (c) { return Object.assign({}, c); });
    var compBox = h("div", { class: "nr__comps" });
    function drawComps() {
      compBox.textContent = "";
      comps.forEach(function (c, i) {
        var rt = richText(c.html, { label: c.type, onchange: function () { c.html = rt.get(); mark(); } });
        var type = select("ctype", SETUP.components.map(function (t) { return [t, t]; }), c.type);
        type.addEventListener("change", function () { c.type = type.value; });
        var title = I("ctitle", c.title, { placeholder: "Heading shown to readers (optional)" }); title.addEventListener("input", function () { c.title = title.value; });
        compBox.appendChild(h("fieldset", { class: "nr__comp" }, [
          h("legend", { text: (i + 1) + ". " + c.type }),
          h("div", { class: "row2" }, [field("Kind", type), field("Heading", title)]), rt.el,
          h("div", { class: "nr__row" }, [
            i > 0 ? h("button", { type: "button", class: "linkbtn", text: "Move up", onclick: function () { comps.splice(i - 1, 0, comps.splice(i, 1)[0]); mark(); drawComps(); } }) : null,
            i < comps.length - 1 ? h("button", { type: "button", class: "linkbtn", text: "Move down", onclick: function () { comps.splice(i + 1, 0, comps.splice(i, 1)[0]); mark(); drawComps(); } }) : null,
            h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove", onclick: function () { if (confirm("Remove this part?")) { comps.splice(i, 1); mark(); drawComps(); } } }),
          ]),
        ]));
      });
      var add = select("addcomp", [["", "Add a part\u2026"]].concat(SETUP.components.map(function (t) { return [t, t]; })));
      add.addEventListener("change", function () { if (add.value) { comps.push({ type: add.value, title: "", html: "" }); mark(); drawComps(); } });
      compBox.appendChild(field("Add key findings, a timeline, agency responses and more. Empty parts never show on the site.", add));
    }
    drawComps();

    // documents
    var docBox = h("div", { class: "nr__docs" });
    function addDoc(d) { docs.push(Object.assign({ title: "", description: "", date: "", org: "", credit: "", public: false }, d)); mark(); drawDocs(); }
    function drawDocs() {
      docBox.textContent = "";
      docs.forEach(function (d, i) {
        var g = function (k, label) { var inp = I("d_" + k, d[k]); inp.addEventListener("input", function () { d[k] = inp.value; }); return field(label, inp); };
        var pub = h("input", { type: "checkbox", checked: d.public, disabled: !isEditor() });
        pub.addEventListener("change", function () {
          if (pub.checked && !confirm("Publish this document? Only publish files that have been reviewed and redacted. Readers can open it once the article is live.")) { pub.checked = false; return; }
          d.public = pub.checked;
        });
        docBox.appendChild(h("fieldset", { class: "nr__doc" }, [
          h("legend", { text: d.title || "Document " + (i + 1) }),
          d.mediaId ? h("p", { class: "fine", text: "Uploaded file" + (d.public ? " (public once the article is live)" : " (private)") }) : g("url", "Or a link to the document (https://\u2026)"),
          h("div", { class: "row2" }, [g("title", "Title"), g("org", "Source organization")]),
          h("div", { class: "row2" }, [g("date", "Document date"), g("credit", "File credit")]),
          g("description", "Description"),
          h("label", { class: "check" }, [pub, h("span", { text: isEditor() ? " Publish this document with the article (reviewed and redacted)" : " Only an editor can publish documents" })]),
          h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove", onclick: function () { docs.splice(i, 1); mark(); drawDocs(); } }),
        ]));
      });
      var up = h("input", { type: "file", accept: ".pdf,.docx,.xlsx,.csv,.txt,application/pdf" });
      up.addEventListener("change", function () {
        var f = up.files[0]; if (!f) return;
        upload(f).then(function (m) { addDoc({ mediaId: m.id, title: f.name.replace(/\.\w+$/, "") }); }).catch(function (e) { toast(e.message, true); });
      });
      docBox.appendChild(field("Upload a public record or supporting document", up, "Uploaded files stay private until an editor ticks Publish. Never upload internal notes, confidential sources or unredacted records here."));
      docBox.appendChild(h("button", { type: "button", class: "linkbtn", text: "Add a link to a document instead", onclick: function () { addDoc({ url: "https://" }); } }));
    }
    drawDocs();

    // corrections and updates
    var corr = (a.corrections || []).map(function (c) { return Object.assign({}, c); });
    var corrBox = h("div");
    function drawCorr() {
      corrBox.textContent = "";
      corr.forEach(function (c, i) {
        var kind = select("ckind", [["correction", "Correction"], ["update", "Update"]], c.kind); kind.addEventListener("change", function () { c.kind = kind.value; });
        var date = I("cdate", c.date, { type: "date" }); date.addEventListener("input", function () { c.date = date.value; });
        var text = T("ctext", c.text, 2); text.addEventListener("input", function () { c.text = text.value; });
        corrBox.appendChild(h("div", { class: "nr__corr" }, [h("div", { class: "row2" }, [field("Kind", kind), field("Date", date)]), field("What changed", text),
          h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove", onclick: function () { corr.splice(i, 1); mark(); drawCorr(); } })]));
      });
      corrBox.appendChild(h("button", { type: "button", class: "linkbtn", text: "Add a correction or update", onclick: function () { corr.push({ kind: "correction", date: new Date().toISOString().slice(0, 10), text: "" }); mark(); drawCorr(); } }));
    }
    drawCorr();

    var seriesOpts = [["", "Not part of a series"]].concat(SETUP.series.map(function (s) { return [s.id, s.title]; }));
    var seriesSel = select("seriesId", seriesOpts, a.seriesId);
    function newSeries() {
      var name = (window.prompt("Name of the new series (for example, American Genocide):") || "").trim();
      if (!name) return;
      var have = SETUP.series.filter(function (x) { return x.title.toLowerCase() === name.toLowerCase(); })[0];
      if (have) { seriesSel.value = have.id; mark(); return toast("\u201c" + have.title + "\u201d already exists; it is now chosen."); }
      api("/api/articles", { action: "saveSeries", series: { title: name, status: "active", order: [] } }).then(function (d) {
        SETUP.series.push({ id: d.series.id, title: d.series.title, slug: d.series.slug });
        seriesSel.appendChild(h("option", { value: d.series.id, text: d.series.title }));
        seriesSel.value = d.series.id; mark();
        toast("Series started. Add its description and cover in the Series tab.");
      }).catch(function (x) { toast(x.message, true); });
    }
    // The evidence worksheet is internal. It never marks a source document public.
    var rc = a.review || {}, reviewer = isEditor();
    var evidence = h("div", {}), rows = [];
    function flag(label, value, disabled) {
      var input = h("input", {type:"checkbox", checked:value, disabled:disabled});
      return {box:input, label:h("label",{class:"nr__chk"},[input," "+label])};
    }
    function addFact(r) {
      var kind = select("",["Name","Date","Number","Charge","Quote","Claim"].map(function(k){return [k,k];}),r.kind || "Claim");
      var fact = T("",r.fact,2), url = I("",r.url,{type:"url",placeholder:"https://"});
      var verified = flag("Verified against original",r.verified);
      var row = {read:function(){return {kind:kind.value,fact:fact.value,url:url.value,verified:verified.box.checked};}};
      var wrap = h("div",{class:"nr__photo"},[field("Category",kind),field("Fact or lead",fact),field("Original source",url),verified.label,
        h("button",{type:"button",class:"linkbtn",text:"Remove entry",disabled:locked||liveLocked,onclick:function(){
          if ((fact.value || url.value) && !confirm("Remove this private evidence entry?")) return;
          rows.splice(rows.indexOf(row),1);wrap.remove();mark();resetReady();
        }})]);
      wrap.addEventListener("input",function(e){if(e.target!==verified.box)verified.box.checked=false;});
      rows.push(row);evidence.appendChild(wrap);
    }
    (rc.evidence||[]).forEach(addFact);
    var verdict = select("reviewVerdict",[["HOLD","HOLD"],["READY","READY"]],"HOLD");
    verdict.disabled = !reviewer;
    function resetReady(){verdict.value="HOLD";}
    form.addEventListener("input",function(e){if(e.target!==verdict && e.target.name!=="status")resetReady();});
    var reviewParts = [
      h("p",{class:"fine",text:"Private. Use one entry for each name, date, number, charge, quote or claim. Check each original source. Unchecked entries are leads. Do not enter identifying details about children."}),
      h("p",{text:"Last saved verdict: "+(rc.verdict || "HOLD")+". Confirm READY last before each approval, schedule or publication."}),
      evidence,h("button",{type:"button",class:"btn",text:"Add fact or lead",disabled:locked||liveLocked,onclick:function(){addFact({});mark();resetReady();}})
    ];
    var controls={};
    function toggle(k,label){var f=flag(label,rc[k]); controls[k]=f.box;reviewParts.push(f.label);}
    function entry(k,label,type){var el=type?I("",rc[k],{type:type}):T("",rc[k],2);controls[k]=el;reviewParts.push(field(label,el));return el;}
    toggle("coverage","U.S. coverage confirmed for DBW News");
    toggle("privacy","Children’s identities protected and private materials redacted");
    toggle("rights","Image permissions and credits checked");
    toggle("allFacts","All factual statements are covered by the evidence above");
    toggle("original","Original sources checked and quotations matched word for word");
    controls.agencyCase=select("caseType",[["","Choose a case type"],["yes","Missing person or death investigation"],["no","Other reporting"]],typeof rc.agencyCase==="boolean"?(rc.agencyCase?"yes":"no"):"");
    reviewParts.push(field("Case type",controls.agencyCase));
    entry("agency","Originating agency, if applicable","text");entry("agencyLink","Agency statement link","url");
    entry("wording","Exact agency status");entry("agencyDate","Agency check date in Atlanta","date");
    toggle("exact","I checked the originating agency today and used its exact status language");
    controls.interview=select("",[["","Select recording status"],["none","No adult recording used"],["pending","Release review pending"],["verified","All applicable releases verified before recording"]],rc.interview);
    reviewParts.push(field("Adult interview consent",controls.interview));
    entry("release","Private link to the signed Media & Marketing Release and Interview Consent Form for each adult, or the restricted index","url");
    [["mustFix","Must fix"],["unconfirmed","Could not confirm"],["checked","What you checked"]].forEach(function(pair){
      entry(pair[0],pair[1]).readOnly=!reviewer;
    });
    reviewParts.push(field("Editor verdict",verdict,"Leave resolved findings blank. Record the checks and resolutions in What you checked."));
    function reviewData(){
      var r={verdict:verdict.value,evidence:rows.map(function(row){return row.read();})};
      Object.keys(controls).forEach(function(k){var el=controls[k];r[k]=el.type==="checkbox"?el.checked:el.value;});
      r.agencyCase=r.agencyCase===""?null:r.agencyCase==="yes";
      r.coverage=r.coverage?"US":"";
      return r;
    }
    var group = function (title, kids, open) { return h("details", { class: "nr__group", open: open }, [h("summary", { text: title })].concat(kids)); };

    form.appendChild(h("div", { class: "nr__head" }, [
      h("h1", { text: a.id ? "Editing" : "New story" }),
      h("div", { class: "nr__actions" }, [saveState,
        h("label", { class: "btn btn--ink", for: "docx-in", text: "Import a Word file" }), importer,
        a.id ? h("button", { type: "button", class: "btn btn--ink", text: "Preview", onclick: preview }) : null,
        a.id && (a.status === "published" || a.status === "scheduled") ? h("button", { type: "button", class: "btn btn--ink", text: "Copy article link", onclick: function () { copyLink("/articles/" + a.slug); } }) : null,
        h("button", { type: "submit", class: "btn", text: "Save" }),
      ]),
    ]));
    if (locked) form.appendChild(h("p", { class: "nr__notice", text: "Locked: this story is with the editors (" + STAT(a.status) + "). You can read it but not change it. If the editor needs changes, they return it to you and it unlocks." }));
    if (liveLocked) form.appendChild(h("p", { class: "nr__notice", text: "This story is " + STAT(a.status).toLowerCase() + ". Only a designated publisher can change it or take it down." }));
    if (a.returnNote && WRITER_OPEN.indexOf(a.status) >= 0) form.appendChild(h("p", { class: "nr__notice", text: "Edits requested by the editor: " + a.returnNote }));
    if (isEditor() && ["pending-review", "fact-checking", "approved"].indexOf(a.status) >= 0)
      form.appendChild(h("div", { class: "nr__actions" }, [h("button", { type: "button", class: "btn btn--ink", text: "Return to writer for edits", onclick: function () {
        var note = window.prompt("What should the writer change? They see this note on the story and on their Today page.");
        if (note === null) return;
        returnNote = note.trim() || "See the editor\u2019s notes."; form.elements.namedItem("status").value = "draft"; resetReady(); save().catch(function () {});
      } }), h("span", { class: "fine", text: "Unlocks the story so the writer can edit it again." })]));
    if (autosave) {
      form.appendChild(h("div", { class: "nr__notice" }, [h("p", { text: "You have unsaved work in this article from " + fmt(autosave.savedAt) + ". " }),
        h("button", { type: "button", class: "btn btn--ink", text: "Restore it", onclick: function () { view.textContent = ""; buildEditor(view, Object.assign({}, a, autosave, { updatedAt: base }), null); dirty = true; } })]));
    }
    form.appendChild(h("div", { class: "nr__cols" }, [
      h("div", { class: "nr__main" }, [
        field("Title", I("title", a.title, { required: true, maxlength: 300 })),
        field("Subtitle", I("subtitle", a.subtitle, { maxlength: 400 })),
        h("div", { class: "field" }, [h("span", { text: "The full article" }), body.el]),
        h("p", { class: "fine", text: "Paste from Word or Google Docs: headings, bold, italics, lists, tables and links are kept; colors, fonts and anything unsafe are removed. There is no length limit." }),
        group("Investigative parts and supporting material", [compBox], comps.length > 0),
        group("Sources and public documents", [docBox], docs.length > 0),
        group("Corrections and updates", [corrBox], corr.length > 0),
        group("Private newsroom notes (never shown on the site)", [field("Notes", T("notes", a.notes, 4))], !!a.notes),
      ]),
      h("aside", { class: "nr__side" }, [
        group("Publishing", [
          field("Status", select("status", statuses, a.status)),
          field("Issue", select("planMonth", issueOptions(a.planMonth), a.planMonth), "The monthly issue and theme this story belongs to. Add or change themes in the Issues & themes tab."),
          field("Publication date and time", I("publishAt", localDT(a.publishAt), { type: "datetime-local" }), "For Scheduled, the article goes up at this time (your time zone). Published with no time uses now."),
          isEditor() ? h("label", { class: "check" }, [h("input", { type: "checkbox", name: "featured", checked: a.featured }), h("span", { text: " Featured article" })]) : null,
          isEditor() ? h("label", { class: "check" }, [h("input", { type: "checkbox", name: "breaking", checked: a.breaking }), h("span", { text: " Breaking news" })]) : null,
          a.updatedAt ? h("p", { class: "fine", text: "Last saved " + fmt(a.updatedAt) + (a.updatedByName ? " by " + a.updatedByName : "") }) : null,
        ], true),
        isEditor()&&!liveLocked ? h("details",{class:"nr__resourcePanel",open:true},[h("summary",{text:"Related resources"}),resourceBox]) : null,
        group("Section and type", [
          field("Primary section", select("section", [["", "Choose\u2026"]].concat(secOpts), a.section), a.section ? null : "A planned story can wait; choose one before it moves past planning."),
          field("Magazine feature or column (optional)", I("feature", a.feature, { placeholder: "e.g. Her Body, She Was Here, A Woman in Full" })),
          field("Also show in", secondary),
          field("Content type", select("contentType", [["", "Choose\u2026"]].concat(SETUP.contentTypes.map(function (t) { return [t, t]; })), a.contentType)),
        ], true),
        group("Previews", [
          field("Home page preview", T("preview", a.preview, 4), "Shown on the home page and section pages. Aim for 20 to 50 words (50 to 75 for a lead story). Left empty, the first sentences of the article are used."),
          field("Article summary", T("summary", a.summary, 3), "Shown at the top of the article page, under the photo."),
          h("div", { class: "nr__pvprev", "data-pvprev": "" }),
        ], true),
        group("Photos (" + PMIN + " required, up to " + PMAX + ")", [imgBox,
          isEditor() ? field("Photo exception (editors only)", I("photoException", a.photoException, { maxlength: 300, placeholder: "e.g. Records-only story; no photos that would identify the source" }),
            "For a records-only or sensitive story. With a reason here, the story can go to review and publish with fewer than " + PMIN + " photos. Leave empty for the usual rule.")
            : a.photoException ? h("p", { class: "nr__notice", text: "Photo exception approved by the editor: " + a.photoException }) : null], true),
        group("How every article is laid out online", [h("ol", { class: "nr__layout" }, [
          "Section and type labels, headline, subheadline", "Byline, date, reading time, share buttons", "Issue line and series line, when set",
          "Photo 1, the lead photo, with caption and credit", "Opinion label (opinion pieces only) and the summary",
          "The article, with photos 2 to " + PMAX + " spaced evenly through it", "Investigative parts, sources and documents, corrections",
          "About the author, the other parts of the series, related reporting", "Support the newsroom"].map(function (t) { return h("li", { text: t }); }))]),
        group("Source checks and verdict (private)", reviewParts, true),
        group("Workflow (private)", [
          h("div", { class: "row2" }, [field("Due date", I("dueDate", a.dueDate, { type: "date" })), field("Blocked by (leave empty when nothing is)", I("blocker", a.blocker, { maxlength: 200, placeholder: "e.g. Waiting on photo permission" }))]),
          field("Monday item link", I("mondayUrl", a.mondayUrl, { type: "url", placeholder: "https://dbw-news.monday.com/boards/\u2026" }), "Tasks, deadlines and follow-ups stay in Monday; paste the matching item\u2019s link here so each side points to the other."),
          a.mondayUrl ? h("p", { class: "fine" }, [h("a", { href: a.mondayUrl, target: "_blank", rel: "noopener", text: "Open the Monday item" })]) : null,
          a.id ? h("p", { class: "fine", text: "Story ID for Monday: " + a.id }) : null,
        ], true),
        group("Bylines and assignment", [
          isEditor() && SETUP.staff && SETUP.staff.length ? field("Assigned to", assignBox, "Assigned writers see this story in their Articles list and can write it. To add someone, create their login in the Staff tab.") : null,
          field("Author (as printed on the story)", I("author", a.author || (a.id ? "" : ME.name))), field("Contributing authors", I("contributors", a.contributors)), field("About the author", T("authorBio", a.authorBio || (a.id ? "" : ME.bio), 3))], isEditor()),
        group("Topics and places", [field("Topics", topics), field("Places", places), field("Tags (comma separated)", I("tags", (a.tags || []).join(", ")))]),
        group("Series and investigations", [
          field("Series", seriesSel, "An investigative series such as American Genocide. Readers who search the series name find every published part, and each part links to the series page."),
          isEditor() ? h("button", { type: "button", class: "linkbtn", text: "Start a new series", onclick: newSeries }) : null,
          field("Part", I("seriesPart", a.seriesPart, { placeholder: "e.g. Part One, Part Two, or Update" })),
          field("Follows up on (article ID)", I("parentId", a.parentId)), field("Related article IDs (comma separated)", I("related", (a.related || []).join(", "))),
          a.id ? h("p", { class: "fine", text: "This article's ID: " + a.id }) : null,
        ], true),
        group("Link and search engines", [
          field("Article link", I("slug", a.slug, { placeholder: "made from the title" }), a.slug ? "https://dbw-news.com/articles/" + a.slug + " \u2014 if you change it, the old link keeps working." : "Leave empty to make it from the title. It stays the same if the title changes."),
          field("Search engine title", I("seoTitle", a.seoTitle)), field("Search engine description", T("metaDescription", a.metaDescription, 2)),
          field("Social sharing description", T("socialDescription", a.socialDescription, 2)),
        ]),
        a.id ? group("Revision history", [h("div", { "data-revs": "" }, [h("button", { type: "button", class: "linkbtn", text: "Show earlier versions", onclick: showRevisions })])]) : null,
      ]),
    ]));
    view.appendChild(form);
    if(isEditor()&&!liveLocked)loadChoices();
    dirty = !!(a._restored);
    if (locked || liveLocked) {
      $$("input, select, textarea, button[type=submit]", form).forEach(function (el) { el.disabled = true; });
      $$("[contenteditable]", form).forEach(function (el) { el.setAttribute("contenteditable", "false"); });
      $$("label[for=docx-in]", form).forEach(function (el) { el.hidden = true; });
    }

    // live preview of the home-page card
    var pvBox = $("[data-pvprev]", form);
    function drawPv() {
      var words = (form.elements.namedItem("preview").value || body.area.innerText || "").trim().split(/\s+/).slice(0, 35).join(" ");
      pvBox.textContent = "";
      pvBox.appendChild(h("p", { class: "fine", text: "How the preview reads on the home page:" }));
      pvBox.appendChild(h("div", { class: "pv pv--standard" }, [h("div", { class: "pv__body" }, [
        h("div", { class: "pv__labels" }, [h("span", { class: "pv__section", text: SEC(form.elements.namedItem("section").value) || "Section" })]),
        h("h3", { class: "pv__title", text: form.elements.namedItem("title").value || "Title" }), h("p", { class: "pv__text", text: words }),
        h("span", { class: "pv__more", text: "Read the full article" })])]));
    }
    form.addEventListener("input", drawPv); drawPv();

    function collect() {
      var v = function (n) { return form.elements.namedItem(n) ? form.elements.namedItem(n).value : ""; };
      return {
        resourceKeys: isEditor() && (editedResources || dirty && a.resourceKeys && (a._restored || a.savedAt)) ? readerKeys.slice() : undefined,
        id: a.id, review: reviewData(), baseUpdatedAt: base, title: v("title"), subtitle: v("subtitle"), summary: v("summary"), preview: v("preview"), body: body.get(),
        author: v("author"), contributors: v("contributors"), authorBio: v("authorBio"), section: v("section"), secondary: checked(secondary),
        contentType: v("contentType"), topics: checked(topics), places: checked(places), feature: v("feature"), planMonth: v("planMonth"),
        assignees: isEditor() && SETUP.staff && SETUP.staff.length ? checked(assignBox) : undefined,
        tags: v("tags").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
        seriesId: v("seriesId"), seriesPart: v("seriesPart"), parentId: v("parentId"), photoException: isEditor() ? v("photoException") : undefined,
        dueDate: v("dueDate"), blocker: v("blocker"), mondayUrl: v("mondayUrl"), returnNote: returnNote,
        related: v("related").split(",").map(function (s) { return s.trim(); }).filter(Boolean),
        featured: form.elements.namedItem("featured") ? form.elements.namedItem("featured").checked : a.featured, breaking: form.elements.namedItem("breaking") ? form.elements.namedItem("breaking").checked : a.breaking,
        status: v("status"), publishAt: v("publishAt") ? new Date(v("publishAt")).toISOString() : "", image: pics[0] || null, photos: pics.slice(1),
        components: comps, documents: docs, corrections: corr, slug: v("slug"),
        seoTitle: v("seoTitle"), metaDescription: v("metaDescription"), socialDescription: v("socialDescription"), notes: v("notes"),
      };
    }
    function save() {
      var data = collect();
      var prob = (data.status !== a.status || pics.length >= PMIN) ? photoProblem(data.status) : "";
      if (prob) { toast(prob + " Add them under Photos.", true); var g = imgBox.closest("details"); if (g) { g.open = true; g.scrollIntoView({ block: "start" }); } return Promise.reject(new Error(prob)); }
      if (data.status === "published" && a.status !== "published" && !confirm("Publish \u201c" + data.title + "\u201d now? It goes on the public site.")) return Promise.reject(new Error("cancelled"));
      saveState.textContent = "Saving\u2026";
      return api("/api/articles", { action: "save", article: data }).then(function (d) {
        dirty = false; toast("Saved.");
        if (!a.id) { route.last = "#edit/" + d.article.id; history.replaceState(null, "", "#edit/" + d.article.id); }
        view.textContent = ""; buildEditor(view, d.article, null);
        return d.article;
      }).catch(function (x) { saveState.textContent = "Not saved"; toast(x.message, true); throw x; });
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); save().catch(function () {}); });

    // autosave every 30 seconds to a private copy (never changes the published article)
    var timer = setInterval(function () {
      if (!document.body.contains(form)) return clearInterval(timer);
      if (!dirty || !a.id) return;
      api("/api/articles", { action: "autosave", article: collect() }).then(function () { saveState.textContent = "Unsaved changes \u00b7 backed up " + new Date().toLocaleTimeString([], { timeStyle: "short" }); }).catch(function () { saveState.textContent = "Autosave failed. Save manually."; });
    }, 30000);

    function preview() {
      var go = function (id) { api("/api/articles", { action: "previewLink", id: id }).then(function (d) { openPreview(d.url); }).catch(function (x) { toast(x.message, true); }); };
      if (dirty && confirm("Save first, so the preview shows your latest changes?")) save().then(function (art) { go(art.id); }).catch(function () {});
      else go(a.id);
    }
    function showRevisions() {
      var box = $("[data-revs]", form);
      api("/api/articles", { action: "revisions", id: a.id }).then(function (d) {
        box.textContent = "";
        if (!d.revisions.length) { box.appendChild(h("p", { class: "fine", text: "No earlier versions yet. One is kept each time you save." })); return; }
        d.revisions.forEach(function (at) {
          box.appendChild(h("div", { class: "nr__row" }, [h("span", { text: fmt(at) }), h("button", { type: "button", class: "linkbtn", text: "Restore into the editor", onclick: function () {
            api("/api/articles", { action: "revision", id: a.id, at: at }).then(function (r) {
              if (!confirm("Load the version from " + fmt(at) + " into the editor? Nothing changes until you save.")) return;
              view.textContent = ""; buildEditor(view, Object.assign({}, r.revision, { updatedAt: base, status: a.status, _restored: true }), null);
              toast("Earlier version loaded. Save to keep it.");
            });
          } })]));
        });
      });
    }
  }
  function openPreview(url) {
    var frame = h("iframe", { src: url, title: "Preview", class: "nr__frame" });
    var dlg = h("div", { class: "nr__preview", role: "dialog", "aria-modal": "true", "aria-label": "Preview" }, [
      h("div", { class: "nr__row" }, [
        h("button", { type: "button", class: "btn btn--ink", text: "Desktop", onclick: function () { frame.style.width = "100%"; } }),
        h("button", { type: "button", class: "btn btn--ink", text: "Mobile", onclick: function () { frame.style.width = "390px"; } }),
        h("a", { class: "btn btn--ink", href: url, target: "_blank", rel: "noopener", text: "Open in a new tab" }),
        h("button", { type: "button", class: "btn", text: "Close", onclick: function () { dlg.remove(); } }),
      ]), frame]);
    document.body.appendChild(dlg);
  }

  /* ---------- series ---------- */
  function viewSeries(view) {
    view.appendChild(h("h1", { text: "Series and investigations" }));
    var list = h("div"), formBox = h("div");
    view.appendChild(list); view.appendChild(formBox);
    var articles = [];
    api("/api/articles", { action: "list" }).then(function (d) { articles = d.items; load(); });
    function load() {
      api("/api/articles", { action: "series" }).then(function (d) {
        list.textContent = "";
        d.series.forEach(function (s) { list.appendChild(h("div", { class: "nr__row" }, [h("strong", { text: s.title }), h("span", { text: " /series/" + s.slug + " \u00b7 " + s.status }), isEditor() ? h("button", { type: "button", class: "linkbtn", text: "Edit", onclick: function () { edit(s); } }) : null])); });
        if (!d.series.length) list.appendChild(h("p", { class: "note", text: "No series yet." }));
        if (isEditor()) list.appendChild(h("button", { type: "button", class: "btn", text: "New series", onclick: function () { edit({ order: [] }); } }));
      });
    }
    function edit(s) {
      formBox.textContent = "";
      var intro = richText(s.intro, { label: "Introduction" });
      var parts = articles.filter(function (a) { return a.series === s.id; });
      var order = (s.order || []).filter(function (id) { return parts.some(function (a) { return a.id === id; }); });
      parts.forEach(function (a) { if (order.indexOf(a.id) < 0) order.push(a.id); });
      var orderBox = h("ol");
      function drawOrder() {
        orderBox.textContent = "";
        order.forEach(function (id, i) {
          var a = parts.filter(function (x) { return x.id === id; })[0];
          orderBox.appendChild(h("li", {}, [a.title + " (" + STAT(a.status) + ") ",
            i ? h("button", { type: "button", class: "linkbtn", text: "Up", onclick: function () { order.splice(i - 1, 0, order.splice(i, 1)[0]); drawOrder(); } }) : null,
            i < order.length - 1 ? h("button", { type: "button", class: "linkbtn", text: "Down", onclick: function () { order.splice(i + 1, 0, order.splice(i, 1)[0]); drawOrder(); } }) : null]));
        });
        if (!order.length) orderBox.appendChild(h("li", { class: "fine", text: "Assign articles to this series from the article editor. Only published parts show to readers." }));
      }
      drawOrder();
      var cover = s.cover || null;
      var coverIn = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
      coverIn.addEventListener("change", function () { shrink(coverIn.files[0]).then(upload).then(function (m) { cover = { url: m.url, mediaId: m.id, alt: prompt("Describe the cover image:", "") || "" }; toast("Cover uploaded."); }); });
      var f = h("form", { class: "formbox" }, [
        h("h2", { text: s.id ? "Edit series" : "New series" }),
        field("Title", h("input", { name: "title", value: s.title || "" })), field("Link", h("input", { name: "slug", value: s.slug || "", placeholder: "made from the title" })),
        field("Short description", h("textarea", { name: "description", rows: 2, text: s.description || "" })),
        field("Reporting team", h("input", { name: "team", value: s.team || "" })),
        field("Status", select("status", [["active", "Active investigation"], ["continuing", "Continuing coverage"], ["concluded", "Concluded"]], s.status)),
        field("Cover image", coverIn), h("div", { class: "field" }, [h("span", { text: "Introduction" }), intro.el]), h("h3", { text: "Order of the parts" }), orderBox,
        h("button", { type: "submit", class: "btn", text: "Save the series" }),
      ]);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        api("/api/articles", { action: "saveSeries", series: { id: s.id, title: f.title.value, slug: f.slug.value, description: f.description.value, team: f.team.value, status: f.status.value, intro: intro.get(), cover: cover, order: order } })
          .then(function (d) { toast("Saved."); SETUP.series = SETUP.series.filter(function (x) { return x.id !== d.series.id; }).concat([{ id: d.series.id, title: d.series.title, slug: d.series.slug }]); formBox.textContent = ""; load(); })
          .catch(function (x) { toast(x.message, true); });
      });
      formBox.appendChild(f);
    }
  }

  /* ---------- Issues & themes ---------- */
  /* ---------- future issues (home page and Magazine page on dbw-news.com) ---------- */
  function viewFuture(view) {
    view.appendChild(h("h1", { text: "Future issues (public)" }));
    view.appendChild(h("p", { class: "note", text: "The issues coming next, shown under the current issue on the dbw-news.com home page and Magazine page, in this order. Upload each cover, then Save. Changes reach the live site within about a minute. When an issue comes out, remove it here." }));
    var list = [], box = h("div"), saveBtn;
    var planFor = function (m) { return (SETUP.issues || []).filter(function (p) { return p.month === m && p.title; })[0]; };
    view.appendChild(h("p", { class: "fine", text: "This is the public listing readers see. The Issue plan holds each month\u2019s theme and private notes; use \u201cFill title from the issue plan\u201d so you don\u2019t type the theme twice." }));
    var LIVE = "https://dbw-news.com";
    var src = function (c) { return /^\/covers\//.test(c || "") ? LIVE + c : c; }; // shipped covers live on the main site
    function postFile(file) {
      var fd = new FormData(); fd.append("file", file);
      return fetch("/api/future-issues", { method: "POST", headers: { "x-dbw": "1" }, body: fd, credentials: "same-origin" })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "Upload failed."); return d; }); });
    }
    function draw() {
      box.textContent = "";
      if (!list.length) box.appendChild(h("p", { class: "note", text: "No future issues. The section is hidden on the site until you add one." }));
      list.forEach(function (x, i) {
        var inp = function (k, label, attrs, area, hint) {
          var el = area ? h("textarea", { rows: 4, text: x[k] == null ? "" : String(x[k]) }) : h("input", Object.assign({ value: x[k] == null ? "" : String(x[k]) }, attrs || {}));
          el.addEventListener("input", function () { x[k] = el.value; dirty = true; if (k === "month" || k === "title") legend.textContent = label0(); });
          return field(label, el, hint);
        };
        var label0 = function () { return (monthName(x.month) || "New issue") + (x.title ? " \u00b7 " + x.title : ""); };
        var legend = h("legend", { text: label0() });
        var pic = h("div", { class: "nr__cover" }, x.cover ? [h("img", { src: src(x.cover), alt: "" })] : [h("p", { class: "fine", text: "No cover yet" })]);
        var file = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" });
        file.addEventListener("change", function () {
          var f = file.files[0]; if (!f) return; file.value = "";
          toast("Uploading the cover\u2026");
          shrink(f, 1600).then(postFile).then(function (d) { x.cover = d.cover; dirty = true; draw(); toast("Cover uploaded. Save to put it on the site."); })
            .catch(function (e) { toast(e.message, true); });
        });
        box.appendChild(h("fieldset", { class: "nr__doc nr__future" }, [legend,
          h("div", { class: "nr__futurerow" }, [pic, h("div", {}, [
            field(x.cover ? "Replace the cover" : "Upload the cover", file, "JPG, PNG or WebP. Large images are resized for the web."),
            h("div", { class: "row2" }, [inp("month", "Month", { type: "month" }), inp("issue", "Issue number", { type: "number", min: "1", max: "999", inputmode: "numeric" })]),
          ])]),
          inp("title", "Title"), inp("about", "Description", null, true), inp("alt", "Cover description for blind readers (optional)", null, false, "Left empty, the site uses the month, issue number and title."),
          h("div", { class: "nr__actions" }, [
            planFor(x.month) ? h("button", { type: "button", class: "linkbtn", text: "Fill title from the issue plan", onclick: function () { var pl = planFor(x.month); x.title = pl.title; if (!x.about && pl.description) x.about = pl.description; dirty = true; draw(); } }) : null,
            i > 0 ? h("button", { type: "button", class: "linkbtn", text: "Move up", onclick: function () { var t = list[i - 1]; list[i - 1] = x; list[i] = t; dirty = true; draw(); } }) : null,
            h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove", onclick: function () { if (confirm("Remove " + label0() + " from Future issues?")) { list.splice(i, 1); dirty = true; draw(); } } }),
          ])]));
      });
    }
    function add() {
      var last = list.map(function (x) { return x.month; }).sort().pop() || new Date().toISOString().slice(0, 7);
      var y = +last.slice(0, 4), m = +last.slice(5) + 1; if (m > 12) { m = 1; y++; }
      var n = list.reduce(function (a, x) { return Math.max(a, +x.issue || 0); }, 0);
      list.push({ month: y + "-" + ("0" + m).slice(-2), issue: n ? n + 1 : "", title: "", about: "", cover: "", alt: "" }); dirty = true; draw();
    }
    function save() {
      saveBtn.disabled = true;
      api("/api/future-issues", { action: "save", issues: list }).then(function (d) {
        list = d.issues.map(function (x) { return Object.assign({}, x); }); dirty = false; draw(); toast("Saved. The site shows it within about a minute.");
      }).catch(function (e) { toast(e.message, true); }).then(function () { saveBtn.disabled = false; });
    }
    saveBtn = h("button", { type: "button", class: "btn", text: "Save the future issues", onclick: save });
    view.appendChild(h("div", { class: "nr__actions" }, [saveBtn, h("button", { type: "button", class: "btn btn--ink", text: "Add an issue", onclick: add })]));
    view.appendChild(box);
    box.appendChild(h("p", { class: "note", text: "Loading\u2026" }));
    api("/api/future-issues", { action: "list" }).then(function (d) { list = d.issues.map(function (x) { return Object.assign({}, x); }); draw(); })
      .catch(function (e) { box.textContent = ""; box.appendChild(h("p", { class: "nr__bad", text: "The future issues could not load: " + e.message })); });
  }

  function viewIssues(view) {
    view.appendChild(h("h1", { text: "Issue plan" }));
    view.appendChild(h("p", { class: "note", text: "One issue per month, with its theme. Every article's Issue drop-down lists these. The title and subtitle can show on published articles (\u201cFrom the January 2027 issue: Who Taught You?\u201d); the private notes never do." }));
    var list = (SETUP.issues || []).map(function (x) { return Object.assign({}, x); });
    var box = h("div");
    var counts = {};
    api("/api/articles", { action: "list" }).then(function (d) { d.items.forEach(function (a) { if (a.planMonth) counts[a.planMonth] = (counts[a.planMonth] || 0) + 1; }); draw(); });
    function draw() {
      box.textContent = "";
      list.sort(function (a, b) { return a.month.localeCompare(b.month); });
      list.forEach(function (x, i) {
        var inp = function (k, label, attrs, area) {
          var el = area ? h("textarea", { rows: 3, text: x[k] || "" }) : h("input", Object.assign({ value: x[k] || "" }, attrs || {}));
          el.addEventListener("input", function () { x[k] = el.value; if (k === "month") legend.textContent = monthName(x.month) || "New issue"; });
          return field(label, el);
        };
        var legend = h("legend", { text: monthName(x.month) || "New issue" });
        box.appendChild(h("fieldset", { class: "nr__doc" }, [legend,
          h("p", { class: "fine", text: (counts[x.month] || 0) + " articles in this issue" }),
          h("div", { class: "row2" }, [inp("month", "Month", { type: "month" }), inp("title", "Theme title")]),
          inp("subtitle", "Subtitle"), inp("description", "Description", null, true), inp("notes", "Private notes (cover plans; never shown)", null, true),
          h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove this issue", onclick: function () {
            if (counts[x.month] && !confirm(counts[x.month] + " articles are in this issue. They keep their month but lose the theme name until you add the issue back. Remove it?")) return;
            list.splice(i, 1); draw();
          } })]));
      });
    }
    function addMonth() {
      var last = list.map(function (x) { return x.month; }).sort().pop() || new Date().toISOString().slice(0, 7);
      var y = +last.slice(0, 4), m = +last.slice(5) + 1; if (m > 12) { m = 1; y++; }
      list.push({ month: y + "-" + ("0" + m).slice(-2), title: "", subtitle: "", description: "", notes: "" }); draw();
    }
    // Read a Word theme calendar: each issue starts with a line like "JANUARY 2028", then its title,
    // subtitle and description; a planning note ("Planned cover\u2026", "Approved\u2026") goes to private notes.
    var importer = h("input", { type: "file", accept: ".docx", class: "sr-only", id: "theme-in" });
    importer.addEventListener("change", function () {
      var f = importer.files[0]; if (!f) return; importer.value = "";
      if (!window.mammoth) return toast("The Word reader did not load. Refresh the page.", true);
      f.arrayBuffer().then(function (buf) { return window.mammoth.extractRawText({ arrayBuffer: buf }); }).then(function (r) {
        var lines = r.value.split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean), found = [], cur = null;
        lines.forEach(function (l) {
          var m = /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})$/i.exec(l);
          if (m) { cur = { month: m[2] + "-" + ("0" + (MONTHNAMES_FULL.map(function (x) { return x.toLowerCase(); }).indexOf(m[1].toLowerCase()) + 1)).slice(-2), title: "", subtitle: "", description: "", notes: "", done: false }; found.push(cur); return; }
          if (!cur || cur.done) return;
          if (/^top (five|5)|^\d+\.\s/i.test(l) || /preview:/i.test(l)) { cur.done = true; return; }
          if (!cur.title) cur.title = l;
          else if (!cur.subtitle) cur.subtitle = l;
          else if (!cur.description) cur.description = l;
          else cur.notes = (cur.notes ? cur.notes + " " : "") + l;
        });
        if (!found.length) return toast("No months were found. Each issue should start with a line like \u201cJANUARY 2028\u201d.", true);
        var added = 0, updated = 0;
        found.forEach(function (n) {
          delete n.done;
          var ex = list.filter(function (x) { return x.month === n.month; })[0];
          if (ex) { Object.assign(ex, n); updated++; } else { list.push(n); added++; }
        });
        draw();
        toast("Read " + found.length + " issues from " + f.name + " (" + added + " new, " + updated + " updated). Review them, then tap Save.");
      }).catch(function () { toast("That Word file could not be read. Save it again as .docx and retry.", true); });
    });
    view.appendChild(h("div", { class: "nr__actions" }, [
      h("button", { type: "button", class: "btn", text: "Save the issues", onclick: function () {
        api("/api/articles", { action: "saveIssues", issues: list }).then(function (d) { SETUP.issues = d.issues; list = d.issues.map(function (x) { return Object.assign({}, x); }); draw(); toast("Saved."); })
          .catch(function (x) { toast(x.message, true); });
      } }),
      h("button", { type: "button", class: "btn btn--ink", text: "Add the next month", onclick: addMonth }),
      h("label", { class: "btn btn--ink", for: "theme-in", text: "Import a theme calendar (Word)" }), importer,
    ]));
    view.appendChild(box);
    draw();
  }

  /* ---------- Today in Black Women's History ---------- */
  function historyPost(fields) {
    var fd = new FormData();
    Object.keys(fields).forEach(function (k) { if (fields[k] != null) fd.append(k, fields[k]); });
    return fetch("/api/history", { method: "POST", headers: { "x-dbw": "1" }, body: fd, credentials: "same-origin" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || "That did not go through."); return d; }); });
  }
  function todayET() { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  function viewHistory(view) {
    view.appendChild(h("h1", { text: "Today in Black Women\u2019s History" }));
    view.appendChild(h("p", { class: "note", text: "Each day's graphic and paragraph. The newest day up to today shows on the home page, and every day stays on the Today in History page. To load a week at once, add each day with its own date: days dated ahead stay hidden until their morning (Atlanta time)." }));
    var formBox = h("div"), list = h("ul", { class: "desk__list" });
    var keepPhoto = false;
    var f = h("form", { class: "formbox nr__editor" }, [
      h("h2", { "data-hhead": "", text: "Add a day" }),
      h("div", { class: "row2" }, [field("Date", h("input", { type: "date", name: "date", value: todayET() })), field("Her name", h("input", { name: "name", maxlength: 120 }))]),
      field("The graphic", h("input", { type: "file", name: "image", accept: "image/jpeg,image/png,image/webp" }), "JPG, PNG or WebP. Large images are resized for the web."),
      h("p", { class: "fine", "data-keep": "", hidden: true, text: "Changing an existing day: leave the graphic empty to keep the one already up." }),
      field("The paragraph under it", h("textarea", { name: "text", rows: 8, maxlength: 3000, placeholder: "Leave a blank line between paragraphs." })),
      field("Describe the graphic for blind readers (optional)", h("input", { name: "alt", maxlength: 400 })),
      h("div", { class: "nr__actions" }, [h("button", { type: "submit", class: "btn", text: "Save: shows on its date" }), h("button", { type: "button", class: "btn btn--ink", text: "Start a new day", onclick: reset })]),
    ]);
    function reset() { f.reset(); f.date.value = todayET(); keepPhoto = false; $("[data-keep]", f).hidden = true; $("[data-hhead]", f).textContent = "Add a day"; }
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var file = f.image.files[0];
      if (!f.date.value || !f.name.value.trim() || !f.text.value.trim()) return toast("Add the date, her name and the paragraph.", true);
      if (!file && !keepPhoto) return toast("Add the graphic for this day.", true);
      shrink(file, 1800).then(function (img) {
        return historyPost({ action: "save", date: f.date.value, name: f.name.value, text: f.text.value, alt: f.alt.value, image: img || null });
      }).then(function (d) {
        var d0 = d.entry.date, t = todayET();
        toast(d0 > t ? "Scheduled for " + d0 + "." : d0 === t ? "It's up on the home page." : "Saved on the Today in History page.");
        reset(); load();
      }).catch(function (x) { toast(x.message, true); });
    });
    function load() {
      historyPost({ action: "list" }).then(function (d) {
        list.textContent = "";
        var t = todayET();
        (d.entries || []).forEach(function (en) {
          list.appendChild(h("li", {}, [
            h("strong", { text: en.date + (en.date > t ? " \u00b7 Scheduled" : en.date === t ? " \u00b7 Today" : "") }), h("span", { text: en.name }),
            en.date <= t ? h("a", { class: "desk__btn", href: "/today-in-history.html#d-" + en.date, target: "_blank", rel: "noopener", text: "View" }) : null,
            h("button", { type: "button", class: "desk__btn", text: "Change", onclick: function () {
              f.date.value = en.date; f.name.value = en.name; f.text.value = en.text; f.alt.value = en.alt || "";
              keepPhoto = true; $("[data-keep]", f).hidden = false; $("[data-hhead]", f).textContent = "Changing " + en.date; f.scrollIntoView({ behavior: "smooth" });
            } }),
            h("button", { type: "button", class: "desk__btn desk__btn--red", text: "Take down", onclick: function () {
              if (!confirm("Take down " + en.date + " (" + en.name + ")? It comes off the site.")) return;
              historyPost({ action: "remove", date: en.date }).then(load).catch(function (x) { toast(x.message, true); });
            } }),
          ]));
        });
        if (!list.children.length) list.appendChild(h("li", { text: "No days yet." }));
      }).catch(function (x) { list.textContent = x.message; });
    }
    formBox.appendChild(f);
    view.appendChild(formBox);
    view.appendChild(h("h2", { text: "Every day" }));
    view.appendChild(list);
    load();
  }

  /* ---------- the home page ---------- */
  function viewHome(view) {
    view.appendChild(h("h1", { text: "Home page" }));
    view.appendChild(h("p", { class: "note", text: "Choose the lead story and featured stories, and which blocks show, in what order. Removing a story here never deletes it. The home page shows previews only; each story opens on its own page." }));
    Promise.all([api("/api/articles", { action: "home" }), api("/api/articles", { action: "list" })]).then(function (r) {
      var cfg = r[0].home, blocks = r[0].blocks, live = r[1].items.filter(function (a) { return a.status === "published" || a.status === "scheduled"; });
      var opts = live.map(function (a) { return [a.id, a.title]; });
      var lead = select("lead", [["", "Automatic (newest featured story)"]].concat(opts), cfg.lead);
      var feat = [0, 1, 2].map(function (i) { return select("f" + i, [["", "Automatic"]].concat(opts), cfg.featured[i]); });
      var order = cfg.blocks.map(function (b) { return Object.assign({}, b); });
      blocks.forEach(function (b) { if (!order.some(function (x) { return x.key === b.key; })) order.push({ key: b.key, show: false, pinned: [] }); });
      var box = h("ol", { class: "nr__blocks" });
      function draw() {
        box.textContent = "";
        order.forEach(function (b, i) {
          var name = (blocks.filter(function (x) { return x.key === b.key; })[0] || {}).name || b.key;
          var show = h("input", { type: "checkbox", checked: b.show }); show.addEventListener("change", function () { b.show = show.checked; });
          box.appendChild(h("li", {}, [h("label", { class: "nr__chk" }, [show, " " + name]),
            i ? h("button", { type: "button", class: "linkbtn", text: "Up", onclick: function () { order.splice(i - 1, 0, order.splice(i, 1)[0]); draw(); } }) : null,
            i < order.length - 1 ? h("button", { type: "button", class: "linkbtn", text: "Down", onclick: function () { order.splice(i + 1, 0, order.splice(i, 1)[0]); draw(); } }) : null]));
        });
      }
      draw();
      var f = h("form", { class: "formbox" }, [field("Lead story", lead), h("fieldset", { class: "part" }, [h("legend", { text: "Featured stories" })].concat(feat.map(function (s, i) { return field("Featured " + (i + 1), s); }))),
        h("h3", { text: "Blocks, top to bottom" }), box, h("button", { type: "submit", class: "btn", text: "Save the home page" })]);
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        api("/api/articles", { action: "saveHome", home: { lead: lead.value, featured: feat.map(function (s) { return s.value; }).filter(Boolean), blocks: order } })
          .then(function () { toast("Saved. The home page updates within a minute."); }).catch(function (x) { toast(x.message, true); });
      });
      view.appendChild(f);
    });
  }

  /* ---------- topics and places ---------- */
  function viewTopics(view) {
    var t = SETUP.taxonomy;
    var topics = h("textarea", { rows: 16, text: t.topics.map(function (x) { return x.name; }).join("\n") });
    var places = h("textarea", { rows: 8, text: t.places.map(function (x) { return x.name; }).join("\n") });
    var f = h("form", { class: "formbox" }, [h("h1", { text: "Sections & topics" }),
      h("p", { class: "note", text: "One per line. These are tags for search and filtering; they do not add menu items. Renaming a topic does not retag stories already tagged with the old name." }),
      field("Topics", topics), field("U.S. places (states, counties, cities, National)", places), h("button", { type: "submit", class: "btn", text: "Save" })]);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      api("/api/articles", { action: "taxonomy", taxonomy: { topics: topics.value.split("\n"), places: places.value.split("\n") } })
        .then(function (d) { SETUP.taxonomy = d.taxonomy; toast("Saved."); }).catch(function (x) { toast(x.message, true); });
    });
    view.appendChild(f);
  }

  /* ---------- volunteer positions ---------- */
  async function viewResources(view) {
    var holder = h("div");
    view.appendChild(holder);
    try {
      var module = await import("/resources-admin.mjs");
      if (holder.isConnected && ME && ME.role === "admin") await module.openLibrary(holder, siteCtx());
    } catch (e) { holder.textContent = "Could not open the resource library. " + e.message; }
  }

  function viewVolunteer(view, id) {
    view.appendChild(h("div", { class: "sec__head" }, [h("h1", { text: "Volunteer listings" }), h("span", { class: "nr__actions" }, [
      h("button", { type: "button", class: "btn btn--ink", text: "Load the 15 positions as drafts", onclick: function () {
        api("/api/volunteer", { action: "seed" }).then(function (d) { toast("Added " + d.added.length + "; " + d.skipped.length + " were already here."); route(); }).catch(function (x) { toast(x.message, true); });
      } }),
      h("a", { class: "btn", href: "#volunteer/new", text: "New position" })])]));
    var box = h("div"); view.appendChild(box);
    api("/api/volunteer", { action: "list" }).then(function (d) {
      var statuses = d.statuses;
      if (id) { var p = id === "new" ? { status: "draft", links: [], remote: true, openings: 1 } : d.items.filter(function (x) { return x.id === id; })[0]; if (p) return editPosition(box, p, statuses); }
      var total = d.items.filter(function (p) { return p.status !== "archived"; }).reduce(function (n, p) { return n + (p.openings || 0); }, 0);
      box.appendChild(h("p", { class: "note", text: d.items.length + " positions \u00b7 " + total + " openings (not counting archived). Draft and Archived positions are hidden from the public." }));
      box.appendChild(h("table", { class: "nr__table" }, [h("thead", {}, [h("tr", {}, ["Order", "Position", "Department", "Openings", "Status", "Links", ""].map(function (t) { return h("th", { scope: "col", text: t }); }))]),
        h("tbody", {}, d.items.map(function (p) {
          var st = statuses.filter(function (s) { return s[0] === p.status; })[0];
          return h("tr", {}, [h("td", { text: String(p.order) }), h("td", {}, [h("a", { href: "#volunteer/" + p.id, text: p.title }), p.featured ? h("span", { class: "nr__pill", text: "Featured" }) : null]),
            h("td", { text: p.department }), h("td", { text: String(p.openings) }), h("td", { text: st ? st[1] : p.status }),
            h("td", { text: String(p.links.filter(function (l) { return l.active && l.url; }).length) }),
            h("td", {}, [h("button", { type: "button", class: "linkbtn", text: "Duplicate", onclick: function () {
              api("/api/volunteer", { action: "duplicate", id: p.id }).then(function (r) { location.hash = "#volunteer/" + r.position.id; }).catch(function (x) { toast(x.message, true); });
            } })])]);
        }))]));
      var statsBox = h("div", { class: "formbox" }, [h("h2", { text: "Visits and clicks" }), h("p", { class: "fine", text: "Counts only. A click on an application button is not an application: applications happen on the outside platform." })]);
      box.appendChild(statsBox);
      api("/api/volunteer", { action: "stats" }).then(function (s) {
        var names = {}; d.items.forEach(function (p) { names[p.id] = p.title; });
        Object.keys(s.stats).sort().reverse().forEach(function (m) {
          var rows = Object.keys(s.stats[m]).sort().map(function (k) {
            var parts = k.split(":"), label = { landing: "Volunteer page visits", view: "Position views", click: "Application-button clicks", partnership: "Partnership inquiries sent" }[parts[0]];
            return h("li", { text: label + (parts[1] ? " \u2014 " + (names[parts[1]] || parts[1]) : "") + (parts[2] ? " via " + parts[2] : "") + ": " + s.stats[m][k] });
          });
          statsBox.appendChild(h("h3", { text: m })); statsBox.appendChild(h("ul", {}, rows));
        });
        if (!Object.keys(s.stats).length) statsBox.appendChild(h("p", { class: "fine", text: "Nothing counted yet." }));
      });
    }).catch(function (x) { box.textContent = x.message; });
  }
  function editPosition(box, p, statuses) {
    var links = (p.links || []).map(function (l) { return Object.assign({}, l); });
    var image = p.image ? Object.assign({}, p.image) : null;
    var I = function (n, v, a) { return h("input", Object.assign({ name: n, value: v == null ? "" : v }, a || {})); };
    var T = function (n, v, r) { return h("textarea", { name: n, rows: r || 4, text: v || "" }); };
    var linkBox = h("div");
    function drawLinks() {
      linkBox.textContent = "";
      links.forEach(function (l, i) {
        var g = function (k, label, attrs) { var inp = I("l_" + k, l[k], attrs); inp.addEventListener("input", function () { l[k] = inp.value; }); return field(label, inp); };
        var prim = h("input", { type: "checkbox", checked: l.primary }); prim.addEventListener("change", function () { l.primary = prim.checked; });
        var act = h("input", { type: "checkbox", checked: l.active !== false }); act.addEventListener("change", function () { l.active = act.checked; });
        linkBox.appendChild(h("fieldset", { class: "nr__doc" }, [h("legend", { text: l.platform || "Application link" }),
          h("div", { class: "row2" }, [g("platform", "Platform (e.g. Idealist)"), g("label", "Button text (e.g. Apply Through Idealist)")]),
          g("url", "Direct link to this position's application page (https://\u2026)", { type: "url" }),
          h("div", { class: "row2" }, [g("opensAt", "Opens", { type: "date" }), g("closesAt", "Closes", { type: "date" })]),
          h("label", { class: "check" }, [prim, h("span", { text: " Primary button" })]), h("label", { class: "check" }, [act, h("span", { text: " Active" })]),
          h("button", { type: "button", class: "linkbtn linkbtn--red", text: "Remove", onclick: function () { links.splice(i, 1); drawLinks(); } })]));
      });
      linkBox.appendChild(h("button", { type: "button", class: "linkbtn", text: "Add an application link", onclick: function () { links.push({ platform: "", url: "", label: "", primary: !links.length, active: true }); drawLinks(); } }));
    }
    drawLinks();
    var imgIn = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp" }), imgNote = h("p", { class: "fine", text: image ? "Has a photo." : "No photo: the listing is text-only." });
    imgIn.addEventListener("change", function () { shrink(imgIn.files[0]).then(upload).then(function (m) { image = { url: m.url, mediaId: m.id, alt: (image && image.alt) || "" }; imgNote.textContent = "Photo uploaded. Add its alt text below, then save."; }).catch(function (x) { toast(x.message, true); }); });
    var alt = I("imgalt", image && image.alt);
    var f = h("form", { class: "formbox nr__editor" }, [
      h("h2", { text: p.id ? p.title : "New position" }),
      h("div", { class: "row2" }, [field("Title", I("title", p.title)), field("Department", I("department", p.department))]),
      h("div", { class: "row2" }, [field("Status", select("status", statuses, p.status)), field("Openings", I("openings", p.openings, { type: "number", min: 0, max: 99 }))]),
      h("div", { class: "row2" }, [field("Show from (optional)", I("publishAt", p.publishAt, { type: "date" })), field("Hide after (optional)", I("expireAt", p.expireAt, { type: "date" }))]),
      h("div", { class: "row2" }, [field("Order in the list", I("order", p.order, { type: "number" })), field("Link", I("slug", p.slug, { placeholder: "made from the title" }))]),
      h("label", { class: "check" }, [h("input", { type: "checkbox", name: "featured", checked: p.featured }), h("span", { text: " Featured opportunity" })]),
      h("label", { class: "check" }, [h("input", { type: "checkbox", name: "remote", checked: p.remote !== false }), h("span", { text: " Remote" })]),
      field("Summary (shown on the directory card)", T("summary", p.summary, 3)), field("About DBW Media", T("about", p.about, 2)),
      field("Responsibilities", T("responsibilities", p.responsibilities, 5)), field("Preferred qualifications", T("qualifications", p.qualifications, 4)),
      field("Training", T("training", p.training, 3)), field("Volunteer benefits", T("benefits", p.benefits, 3)),
      field("Time commitment", I("timeCommitment", p.timeCommitment)), field("Location and remote requirements", T("location", p.location, 3)),
      field("Age requirement", I("age", p.age, { placeholder: "Leave empty to leave it off the page" })), field("Other requirements", T("requirements", p.requirements, 2)),
      field("Application instructions", T("instructions", p.instructions, 3)),
      h("h3", { text: "Application links" }), h("p", { class: "fine", text: "Only the position's own page on each platform, never a platform's home page. With no active link, the page shows Coming Soon. Paused, filled and closed positions show no buttons." }), linkBox,
      h("h3", { text: "Photo" }), imgNote, field("Upload or replace", imgIn), field("Photo alt text", alt),
      field("Private notes (never shown)", T("internalNotes", p.internalNotes, 5)),
      h("div", { class: "nr__actions" }, [h("button", { type: "submit", class: "btn", text: "Save" }),
        p.id ? h("button", { type: "button", class: "btn btn--ink", text: "Preview", onclick: function () { api("/api/volunteer", { action: "previewLink", id: p.id }).then(function (d) { openPreview(d.url); }); } }) : null,
        h("a", { class: "btn btn--ink", href: "#volunteer", text: "Back to the list" })]),
    ]);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var v = {}; $$("input[name],textarea[name],select[name]", f).forEach(function (i) { if (!/^l_|^imgalt$/.test(i.name)) v[i.name] = i.type === "checkbox" ? i.checked : i.value; });
      if (image) image.alt = alt.value;
      api("/api/volunteer", { action: "save", position: Object.assign({}, v, { id: p.id, links: links, image: image }) })
        .then(function (d) { toast("Saved."); if (location.hash === "#volunteer/" + d.position.id) route(); else location.hash = "#volunteer/" + d.position.id; }).catch(function (x) { toast(x.message, true); });
    });
    box.appendChild(f);
  }

  /* ---------- staff accounts ---------- */
  function viewStaff(view) {
    view.appendChild(h("h1", { text: "Newsroom accounts" }));
    view.appendChild(h("p", { class: "note", text: "Administrators manage accounts. Editors review and approve stories. Only administrators and designated publishers can schedule or publish them. Journalists and contributing writers can submit their work for review. Research assistants can plan and draft only. Graphic designers work only in the Website Editor, on the pages you assign them: they save drafts and upload images, and an administrator publishes. Only administrators change the menu, footer, colors and fonts, or publish website pages. Editors and writers don\u2019t edit website pages: they send the request to an administrator or a graphic designer in Slack." }));
    var box = h("div"), formBox = h("div"); view.appendChild(box); view.appendChild(formBox);
    function load() {
      api("/api/staff", { action: "users" }).then(function (d) {
        box.textContent = "";
        box.appendChild(h("table", { class: "nr__table" }, [h("tbody", {}, d.users.map(function (u) {
          return h("tr", {}, [h("td", { text: u.name }), h("td", { text: u.email }), h("td", { text: u.roleName + (u.role === "editor" && u.publisher ? " \u00b7 Publisher" : "") + (u.role === "designer" ? " \u00b7 " + (u.sitePages || []).length + " page" + ((u.sitePages || []).length === 1 ? "" : "s") : "") + (u.disabled ? " (turned off)" : "") }),
            h("td", {}, [h("button", { type: "button", class: "linkbtn", text: "Edit", onclick: function () { edit(u, d.roles); } }),
              h("button", { type: "button", class: "linkbtn", text: "Sign out everywhere", onclick: function () { api("/api/staff", { action: "signOutEverywhere", id: u.id }).then(function () { toast("Signed out."); }); } })])]);
        }))]));
        box.appendChild(h("button", { type: "button", class: "btn", text: "Add a staff member", onclick: function () { edit({ role: "contributor" }, d.roles); } }));
      });
    }
    function edit(u, roles) {
      formBox.textContent = "";
      var f = h("form", { class: "formbox" }, [h("h2", { text: u.id ? "Edit " + u.name : "New staff member" }),
        field("Name", h("input", { name: "name", value: u.name || "" })), field("Email", h("input", { name: "email", type: "email", value: u.email || "" })),
        field("Role", select("role", Object.keys(roles).map(function (k) { return [k, roles[k].name]; }), u.role)),
        field("Short biography (offered under their articles)", h("textarea", { name: "bio", rows: 3, text: u.bio || "" })),
        field(u.id ? "New password (leave empty to keep theirs)" : "Starting password (12 or more characters; share it privately)", h("input", { name: "password", type: "text", autocomplete: "off" })),
        h("fieldset", { class: "nr__sitepages", "data-siterow": "" }, [h("legend", { text: "Website pages this graphic designer may edit (drafts only; an administrator publishes)" }), h("div", { "data-sitepages": "" }, [h("p", { class: "fine", text: "Loading pages\u2026" })])]),
        h("label", { class: "check", "data-pubrow": "" }, [h("input", { type: "checkbox", name: "publisher", checked: u.role === "editor" && u.publisher }), h("span", { text: " Designated publisher: can schedule and publish stories (editors only; administrators always can)" })]),
        h("label", { class: "check" }, [h("input", { type: "checkbox", name: "disabled", checked: u.disabled }), h("span", { text: " Turn this account off" })]),
        h("button", { type: "submit", class: "btn", text: "Save" })]);
      var siteRow = $("[data-siterow]", f), pubRow = $("[data-pubrow]", f);
      var syncRole = function () { siteRow.hidden = f.role.value !== "designer"; pubRow.hidden = f.role.value !== "editor"; };
      f.role.addEventListener("change", syncRole); syncRole();
      api("/api/site", { action: "overview" }).then(function (ov) {
        var box = $("[data-sitepages]", f); box.textContent = "";
        box.appendChild(checks("sitePages", ov.pages.map(function (p) { return [p.key, p.name + " (" + p.path + ")"]; }), u.sitePages || []));
      }).catch(function () { $("[data-sitepages]", f).textContent = "The page list could not load."; });
      f.addEventListener("submit", function (e) {
        e.preventDefault();
        var sp = $("[data-checks=sitePages]", f);
        api("/api/staff", { action: "saveUser", id: u.id, name: f.name.value, email: f.email.value, role: f.role.value, bio: f.bio.value, password: f.password.value, disabled: f.disabled.checked, publisher: f.role.value === "editor" && f.publisher.checked, sitePages: f.role.value === "designer" && sp ? checked(sp) : [] })
          .then(function () { toast("Saved."); formBox.textContent = ""; load(); }).catch(function (x) { toast(x.message, true); });
      });
      formBox.appendChild(f);
    }
    load();
  }
  function viewAccount(view) {
    var f = h("form", { class: "formbox" }, [h("h1", { text: "My account" }), h("p", { text: ME.name + " \u00b7 " + ME.email + " \u00b7 " + ME.roleName }),
      field("Current password", h("input", { type: "password", name: "current", autocomplete: "current-password" })),
      field("New password (12 or more characters)", h("input", { type: "password", name: "password", autocomplete: "new-password" })),
      h("button", { type: "submit", class: "btn", text: "Change my password" })]);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      api("/api/staff", { action: "changePassword", current: f.current.value, password: f.password.value }).then(function () { toast("Changed. Sign in again with the new password."); showGate(); }).catch(function (x) { toast(x.message, true); });
    });
    view.appendChild(f);
  }

  // The newsroom ran on a preview copy until Dec. 22, 2026, then moved to dbw-news.com.
  // Anyone who opens the old address is sent on, so no one works in the old copy.
  if (location.hostname.indexOf("newsroom-preview--") === 0) {
    root.textContent = "";
    root.appendChild(h("div", { class: "formbox" }, [h("h1", { text: "The newsroom has moved" }),
      h("p", { text: "The DBW Newsroom now lives on the main site. Sign in there with the same email and password; your stories and assignments came with it." }),
      h("a", { class: "btn", href: "https://dbw-news.com/staff", text: "Go to the newsroom" })]));
    return;
  }
  api("/api/staff", { action: "me" }).then(start).catch(function () { showGate(); });
})();
