/*
 * Vinted Scout capture: connects the extension to the Vinted Scout web app.
 * Only activates on pages that identify themselves as Vinted Scout.
 */
(function () {
  "use strict";
  if (!document.querySelector('meta[name="vinted-scout-app"]')) return;

  var ALLOWED = { "run-searches": 1, "cancel-run": 1, "open-urls": 1, ack: 1, pull: 1 };
  var alive = true;

  function post(type, payload) {
    var msg = Object.assign({ __vintedScoutExt: type }, payload || {});
    window.postMessage(msg, location.origin);
  }

  function send(msg) {
    if (!alive) return Promise.resolve({ error: "Extension was reloaded. Refresh this page." });
    try {
      return chrome.runtime.sendMessage(msg).catch(function (e) {
        return { error: String((e && e.message) || e) };
      });
    } catch (e) {
      alive = false; // extension context invalidated (extension updated or removed)
      return Promise.resolve({ error: "Extension was reloaded. Refresh this page." });
    }
  }

  window.addEventListener("message", function (event) {
    if (event.source !== window || event.origin !== location.origin) return;
    var data = event.data;
    if (!data || typeof data.__vintedScoutApp !== "string" || !ALLOWED[data.__vintedScoutApp]) return;
    var request = Object.assign({}, data, { type: data.__vintedScoutApp });
    delete request.__vintedScoutApp;
    delete request.requestId;
    send(request).then(function (result) {
      post("response", { requestId: data.requestId, result: result });
      if (data.__vintedScoutApp !== "pull") tick();
    });
  });

  function tick() {
    send({ type: "pull" }).then(function (res) {
      if (res && !res.error) post("state", res);
    });
  }

  tick();
  setInterval(function () {
    if (alive && document.visibilityState === "visible") tick();
  }, 2000);
})();
