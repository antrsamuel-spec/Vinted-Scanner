/*
 * Vinted Scout capture: runs in the page's own context on Vinted pages.
 *
 * Passive only. It reads listing data the page has already received for the
 * signed-in user (the page's own API responses and embedded page data) and
 * forwards it to the extension. It never makes requests of its own, never
 * scrolls, clicks or navigates, and does nothing on pages you are not viewing.
 */
(function () {
  "use strict";
  var P = window.VintedScoutParse;
  if (!P || window.__vintedScoutCapture) return;
  window.__vintedScoutCapture = true;

  var sent = {}; // id -> signature of the last version forwarded from this page
  var pending = [];
  var flushTimer = null;

  function ctx() {
    return { origin: location.origin, label: P.contextLabel(location.href), observedAt: new Date().toISOString() };
  }

  function queue(records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      var sig = [r.price, r.favourites, r.is_reserved, r.is_closed, r.title].join("|");
      if (sent[r.id] === sig) continue;
      sent[r.id] = sig;
      pending.push(r);
    }
    if (pending.length && !flushTimer) flushTimer = setTimeout(flush, 400);
  }

  function flush() {
    flushTimer = null;
    if (!pending.length) return;
    var batch = pending.splice(0, pending.length);
    window.postMessage({ __vintedScout: "capture", records: batch, pageUrl: location.href }, location.origin);
  }

  function fromJson(json) {
    try {
      queue(P.recordsFromJson(json, ctx()));
    } catch (e) {
      /* ignore malformed data */
    }
  }

  function isOwnApi(url) {
    try {
      var u = new URL(url, location.href);
      return u.origin === location.origin && u.pathname.indexOf("/api/") === 0;
    } catch (e) {
      return false;
    }
  }

  // 1. Listen to the API responses the page itself requests (search pages, "load more", item pages).
  var origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (input, init) {
      var url = typeof input === "string" ? input : input && input.url;
      return origFetch.apply(this, arguments).then(function (res) {
        try {
          if (url && isOwnApi(url) && res.ok && (res.headers.get("content-type") || "").indexOf("json") >= 0) {
            res.clone().json().then(fromJson, function () {});
          }
        } catch (e) {
          /* never interfere with the page */
        }
        return res;
      });
    };
  }
  var origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    try {
      if (isOwnApi(String(url))) {
        this.addEventListener("load", function () {
          try {
            if (this.status >= 200 && this.status < 300 && (this.responseType === "" || this.responseType === "text")) fromJson(JSON.parse(this.responseText));
            else if (this.responseType === "json" && this.response) fromJson(this.response);
          } catch (e) {
            /* not JSON */
          }
        });
      }
    } catch (e) {
      /* never interfere with the page */
    }
    return origOpen.apply(this, arguments);
  };

  // 2. Read data embedded in the page when it was rendered (the first page of results).
  function scanEmbedded() {
    var scripts = document.querySelectorAll('script[type="application/json"], script#__NEXT_DATA__');
    for (var i = 0; i < scripts.length; i++) {
      var t = scripts[i].textContent || "";
      if (t.indexOf("price") < 0) continue;
      try {
        fromJson(JSON.parse(t));
      } catch (e) {
        /* not JSON */
      }
    }
    var chunks = window.__next_f;
    if (Array.isArray(chunks)) {
      var text = "";
      for (var j = 0; j < chunks.length; j++) if (chunks[j] && typeof chunks[j][1] === "string") text += chunks[j][1];
      var parsed = P.jsonFromRscText(text);
      for (var k = 0; k < parsed.length; k++) fromJson(parsed[k]);
    }
  }

  // 3. Fallback: result cards rendered on the page whose data was not found above.
  function scanCards() {
    var cards = document.querySelectorAll('[data-testid^="product-item-id-"]');
    var c = ctx();
    var records = [];
    for (var i = 0; i < cards.length; i++) {
      var m = (cards[i].getAttribute("data-testid") || "").match(/product-item-id-(\d+)/);
      if (!m || sent[m[1]] !== undefined) continue;
      var a = cards[i].querySelector('a[href*="/items/"]');
      var label = P.parseCardLabel((a && (a.getAttribute("title") || a.getAttribute("aria-label"))) || "");
      if (!label.title || !label.price) continue;
      var img = cards[i].querySelector("img");
      var rec = {
        platform: "vinted",
        id: m[1],
        url: a ? new URL(a.getAttribute("href"), location.href).href : location.origin + "/items/" + m[1],
        title: label.title,
        price: label.price,
        brand: label.brand,
        size: label.size,
        condition: label.condition,
        category: c.label,
        observed_at: c.observedAt,
        images: img && img.src && /^https?:/.test(img.src) ? [img.src] : undefined,
      };
      var clean = {};
      for (var k in rec) if (rec[k] !== undefined) clean[k] = rec[k];
      records.push(clean);
    }
    if (records.length) queue(records);
  }

  function scanPage() {
    scanEmbedded();
    // Give embedded/API data a head start so cards found there are not re-read from the DOM.
    setTimeout(scanCards, 600);
  }

  // Re-scan when the page content changes (your own scrolling or navigation inside Vinted).
  var lastHref = location.href;
  var mutationTimer = null;
  function onMutation() {
    if (mutationTimer) return;
    mutationTimer = setTimeout(function () {
      mutationTimer = null;
      if (location.href !== lastHref) {
        lastHref = location.href;
        sent = {};
        scanPage();
      } else {
        scanCards(); // cheap; embedded data only changes on navigation
      }
    }, 1200);
  }

  function start() {
    scanPage();
    setTimeout(scanPage, 2500);
    new MutationObserver(onMutation).observe(document.documentElement, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
