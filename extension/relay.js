/*
 * Vinted Scout capture: relays captured records from the Vinted page
 * (capture.js, page context) to the extension's background worker.
 */
(function () {
  "use strict";
  window.addEventListener("message", function (event) {
    if (event.source !== window || event.origin !== location.origin) return;
    var data = event.data;
    if (!data || data.__vintedScout !== "capture" || !Array.isArray(data.records) || data.records.length === 0) return;
    try {
      chrome.runtime.sendMessage({ type: "capture", records: data.records.slice(0, 500), pageUrl: String(data.pageUrl || location.href) }).catch(function () {});
    } catch (e) {
      /* extension was reloaded; the page needs a refresh to reconnect */
    }
  });
})();
