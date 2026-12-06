/* History desk: add, change or take down a day of Today in Black Women's History. */
(function () {
  var form = document.getElementById("desk");
  if (!form) return;
  var $ = function (s, root) { return (root || document).querySelector(s); };
  var err = $("[data-err]", form), done = $("[data-done]", form), save = $("[data-save]", form);
  var preview = $("[data-preview]", form), keep = $("[data-keep]", form), list = $("[data-list]");
  var KEY = "dbw-history-desk";

  function todayET() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  form.date.value = todayET();
  try { var saved = localStorage.getItem(KEY); if (saved) { form.passcode.value = saved; form.remember.checked = true; } } catch (e) {}

  function say(msg) { err.textContent = msg; err.hidden = !msg; if (msg) err.focus(); }
  function passcode() { return form.passcode.value.trim(); }
  function remember() {
    try { if (form.remember.checked) localStorage.setItem(KEY, passcode()); else localStorage.removeItem(KEY); } catch (e) {}
  }

  // Phones take big photos; send a sharp but sensible copy (long side 1800px).
  function shrink(file) {
    return new Promise(function (resolve) {
      if (!file || !/^image\//.test(file.type)) return resolve(file);
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
        if (scale === 1 && file.size < 1500000) { URL.revokeObjectURL(url); return resolve(file); }
        var c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * scale);
        c.height = Math.round(img.naturalHeight * scale);
        var g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve(b ? new File([b], "graphic.jpg", { type: "image/jpeg" }) : file); }, "image/jpeg", 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }

  form.image.addEventListener("change", function () {
    var f = form.image.files[0];
    if (f) { preview.src = URL.createObjectURL(f); preview.hidden = false; } else { preview.hidden = true; }
  });

  function post(fields) {
    var fd = new FormData();
    fd.append("passcode", passcode());
    Object.keys(fields).forEach(function (k) { if (fields[k] != null) fd.append(k, fields[k]); });
    return fetch("/api/history", { method: "POST", body: fd }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || "That did not go through. Try again.");
        return data;
      });
    });
  }

  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    say(""); done.hidden = true;
    if (!passcode()) return say("Enter the desk passcode.");
    if (!form.date.value) return say("Choose the date.");
    if (!form.name.value.trim()) return say("Add her name.");
    if (!form.text.value.trim()) return say("Add the paragraph that goes under the graphic.");
    var file = form.image.files[0];
    if (!file && keep.hidden) return say("Add the graphic for this day.");
    save.disabled = true; save.textContent = "Putting it up…";
    shrink(file).then(function (img) {
      return post({ action: "save", date: form.date.value, name: form.name.value, text: form.text.value, alt: form.alt.value, image: img || null });
    }).then(function (data) {
      remember();
      var d = data.entry.date, isLater = d > todayET();
      done.innerHTML = "";
      var strong = document.createElement("strong");
      strong.textContent = isLater ? "Scheduled. " : "It’s up. ";
      done.appendChild(strong);
      done.appendChild(document.createTextNode(isLater
        ? "It appears on the home page on " + d + "."
        : d === todayET()
          ? "It is on the home page now, and on the every-day page. Refresh to see it (allow a minute)."
          : "It is on the every-day page, in date order. The home page always shows the newest day."));
      done.hidden = false; done.focus();
      form.image.value = ""; preview.hidden = true; keep.hidden = true;
      form.name.value = ""; form.text.value = ""; form.alt.value = "";
      if (list.children.length) load();
    }).catch(function (e) { say(e.message); })
      .then(function () { save.disabled = false; save.textContent = "Put it up"; });
  });

  function load() {
    say("");
    if (!passcode()) return say("Enter the desk passcode first.");
    post({ action: "list" }).then(function (data) {
      remember();
      list.textContent = "";
      var t = todayET();
      (data.entries || []).forEach(function (e) {
        var li = document.createElement("li");
        var when = document.createElement("strong");
        when.textContent = e.date + (e.date > t ? " · Scheduled" : "");
        var name = document.createElement("span");
        name.textContent = e.name;
        var edit = document.createElement("button");
        edit.type = "button"; edit.className = "desk__btn"; edit.textContent = "Change";
        edit.addEventListener("click", function () {
          form.date.value = e.date; form.name.value = e.name; form.text.value = e.text; form.alt.value = e.alt || "";
          keep.hidden = false; form.scrollIntoView({ behavior: "smooth" });
        });
        var del = document.createElement("button");
        del.type = "button"; del.className = "desk__btn desk__btn--red"; del.textContent = "Take down";
        del.addEventListener("click", function () {
          if (!confirm("Take down " + e.date + " (" + e.name + ")? It comes off the site.")) return;
          post({ action: "remove", date: e.date }).then(load).catch(function (x) { say(x.message); });
        });
        li.appendChild(when); li.appendChild(name); li.appendChild(edit); li.appendChild(del);
        list.appendChild(li);
      });
      if (!list.children.length) list.innerHTML = "<li>Nothing on the desk yet.</li>";
    }).catch(function (e) { say(e.message); });
  }
  $("[data-load]").addEventListener("click", load);
})();
