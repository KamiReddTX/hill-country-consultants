/* Share buttons on an article: copy the link, email, and the phone's own share sheet. No outside scripts. */
(function () {
  var box = document.querySelector("[data-share]");
  if (!box) return;
  var url = box.getAttribute("data-url"), title = box.getAttribute("data-title");
  function btn(label, fn) { var b = document.createElement("button"); b.type = "button"; b.className = "share__btn"; b.textContent = label; b.addEventListener("click", fn); box.appendChild(b); return b; }
  if (navigator.share) btn("Share", function () { navigator.share({ title: title, url: url }).catch(function () {}); });
  var copy = btn("Copy link", function () {
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { copy.textContent = "Link copied"; setTimeout(function () { copy.textContent = "Copy link"; }, 2500); })
      .catch(function () { prompt("Copy this link:", url); });
  });
  var mail = document.createElement("a"); mail.className = "share__btn"; mail.textContent = "Email";
  mail.href = "mailto:?subject=" + encodeURIComponent(title) + "&body=" + encodeURIComponent(url); box.appendChild(mail);
  var pr = btn("Print", function () { window.print(); });
})();
