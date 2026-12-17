/* Counts volunteer page visits, position views and application-button clicks.
   Counts only: nothing about the visitor is sent. A click is not an application. */
(function () {
  function send(ev) {
    var body = JSON.stringify(Object.assign({ action: "track" }, ev));
    try { if (navigator.sendBeacon) { navigator.sendBeacon("/api/volunteer", new Blob([body], { type: "application/json" })); return; } } catch (e) {}
    fetch("/api/volunteer", { method: "POST", headers: { "content-type": "application/json" }, body: body, keepalive: true }).catch(function () {});
  }
  var v = document.querySelector("[data-track-view]");
  if (v) send({ event: "view", position: v.getAttribute("data-position") });
  if (document.querySelector("[data-vdirectory]")) send({ event: "landing" });
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-track-click]");
    if (a) send({ event: "click", position: a.getAttribute("data-position"), platform: a.getAttribute("data-platform") });
  });
  var done = document.querySelector("[data-track-done]");
  if (done && window.MutationObserver) new MutationObserver(function () { if (!done.hidden) { send({ event: "partnership" }); this.disconnect(); } }).observe(done, { attributes: true });
})();
