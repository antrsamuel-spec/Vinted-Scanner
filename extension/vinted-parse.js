/*
 * Vinted Scout capture: parsing helpers (no side effects, no network).
 *
 * Turns the listing data that Vinted's own page has already loaded for the
 * user into flat records in Vinted Scout's import format. Loaded as a plain
 * script (content scripts cannot be ES modules) and exposed on
 * globalThis.VintedScoutParse so the app's test suite can exercise it too.
 */
(function (root) {
  "use strict";

  var ITEM_PATH = /\/items\/(\d+)/;
  var MAX_DEPTH = 14;

  function str(v) {
    if (v == null) return undefined;
    var s = String(v).trim();
    return s ? s : undefined;
  }

  function isId(v) {
    return (typeof v === "number" && isFinite(v) && v > 0) || (typeof v === "string" && /^\d+$/.test(v));
  }

  /** Does this object look like a Vinted listing? */
  function isItemLike(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return false;
    if (!isId(o.id)) return false;
    if (typeof o.title !== "string" || !o.title.trim()) return false;
    if (o.price == null && o.price_numeric == null) return false;
    var link = typeof o.url === "string" ? o.url : typeof o.path === "string" ? o.path : "";
    return ITEM_PATH.test(link) || "favourite_count" in o || "is_favourite" in o;
  }

  /** Collect every listing-shaped object inside an arbitrary JSON value. */
  function findItems(value, out, depth) {
    out = out || [];
    depth = depth || 0;
    if (value == null || typeof value !== "object" || depth > MAX_DEPTH) return out;
    if (Array.isArray(value)) {
      for (var i = 0; i < value.length; i++) findItems(value[i], out, depth + 1);
      return out;
    }
    if (isItemLike(value)) {
      out.push(value);
      return out;
    }
    for (var k in value) {
      if (Object.prototype.hasOwnProperty.call(value, k)) findItems(value[k], out, depth + 1);
    }
    return out;
  }

  function money(p) {
    if (p == null) return {};
    if (typeof p === "object") return { amount: str(p.amount != null ? p.amount : p.value), currency: str(p.currency_code || p.currency) };
    return { amount: str(p) };
  }

  function isoFromSeconds(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return undefined;
    return new Date(n < 1e12 ? n * 1000 : n).toISOString();
  }

  /** "Search: levi 501" / "Catalog: mens jeans", derived from the page URL. */
  function contextLabel(pageUrl) {
    var u;
    try {
      u = new URL(pageUrl);
    } catch (e) {
      return undefined;
    }
    var q = str(u.searchParams.get("search_text"));
    if (q) return "Search: " + q.toLowerCase().replace(/\s+/g, " ");
    var m = u.pathname.match(/\/catalog\/\d+-([^/?#]+)/);
    if (m) return "Catalog: " + decodeURIComponent(m[1]).replace(/-/g, " ").toLowerCase();
    return undefined;
  }

  /**
   * Map one Vinted item object to a flat Vinted Scout record.
   * Only fields that are present are set; nothing is invented.
   */
  function toRecord(o, ctx) {
    ctx = ctx || {};
    var origin = ctx.origin || "https://www.vinted.com";
    var link = str(o.url) || str(o.path);
    var url = link ? (/^https?:\/\//i.test(link) ? link : origin + (link.charAt(0) === "/" ? "" : "/") + link) : origin + "/items/" + o.id;
    var p = money(o.price != null ? o.price : o.price_numeric);
    var photos = [];
    if (o.photo && o.photo.url) photos.push(o.photo.url);
    if (Array.isArray(o.photos)) for (var i = 0; i < o.photos.length; i++) if (o.photos[i] && o.photos[i].url) photos.push(o.photos[i].url);
    var user = o.user && typeof o.user === "object" ? o.user : {};
    var brand = str(o.brand_title) || (o.brand && typeof o.brand === "object" ? str(o.brand.title) : str(o.brand));
    var size = str(o.size_title) || (o.size && typeof o.size === "object" ? str(o.size.title) : str(o.size));
    var created = o.created_at_ts != null ? (typeof o.created_at_ts === "number" ? isoFromSeconds(o.created_at_ts) : str(o.created_at_ts)) : undefined;
    // Vinted's search results do not carry a creation date; the main photo's upload time is the closest proxy.
    if (!created && o.photo && o.photo.high_resolution && o.photo.high_resolution.timestamp) created = isoFromSeconds(o.photo.high_resolution.timestamp);
    var favs = o.favourite_count != null ? o.favourite_count : o.favorite_count;
    // Search results report view_count as 0 for everyone; treat 0 as "not provided" rather than a real zero.
    var views = typeof o.view_count === "number" && o.view_count > 0 ? o.view_count : undefined;
    var category = str(o.catalog_title) || str(o.category_title) || ctx.label;

    var rec = {
      platform: "vinted",
      id: String(o.id),
      url: url,
      title: o.title.trim(),
      price: p.amount,
      currency: p.currency || str(o.currency),
      brand: brand,
      size: size,
      condition: str(o.status) || (o.status_id != null ? String(o.status_id) : undefined),
      category: category,
      favourites: typeof favs === "number" ? favs : undefined,
      views: views,
      listed_at: created,
      observed_at: ctx.observedAt || new Date().toISOString(),
      seller_id: user.id != null ? String(user.id) : undefined,
      seller_name: str(user.login),
      images: photos,
      description: str(o.description),
      colour: str(o.color1) || str(o.colour),
    };
    if (o.is_reserved === true) rec.is_reserved = true;
    if (o.is_closed === true || o.is_hidden === true) rec.is_closed = true;
    var out = {};
    for (var k in rec) if (rec[k] !== undefined && !(Array.isArray(rec[k]) && rec[k].length === 0)) out[k] = rec[k];
    return out;
  }

  /** Extract records from parsed JSON (e.g. an API response). Deduplicates by id. */
  function recordsFromJson(json, ctx) {
    var seen = {};
    var out = [];
    var items = findItems(json);
    for (var i = 0; i < items.length; i++) {
      var id = String(items[i].id);
      if (seen[id]) continue;
      seen[id] = true;
      out.push(toRecord(items[i], ctx));
    }
    return out;
  }

  /** Try to parse JSON fragments from React server-component payload lines ("1a:{...}"). */
  function jsonFromRscText(text) {
    var out = [];
    var lines = String(text).split("\n");
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var c = line.indexOf(":");
      if (c < 0 || c > 8) continue;
      var body = line.slice(c + 1);
      var first = body.charAt(0);
      if (first !== "{" && first !== "[") continue;
      if (body.indexOf("title") < 0 || body.indexOf("price") < 0) continue;
      try {
        out.push(JSON.parse(body));
      } catch (e) {
        /* not JSON */
      }
    }
    return out;
  }

  /**
   * Parse the accessible label of a Vinted result card, e.g.
   * "Levi's 501, brand: Levi's, condition: Very good, size: W32, €18.00, €19.60 includes Buyer Protection".
   */
  function parseCardLabel(label) {
    var res = {};
    if (!label) return res;
    var parts = String(label).split(/,\s+/);
    res.title = str(parts[0]);
    for (var i = 1; i < parts.length; i++) {
      var kv = parts[i].match(/^([a-zA-Z ]+):\s*(.+)$/);
      if (kv) {
        var key = kv[1].toLowerCase().trim();
        if (key === "brand") res.brand = kv[2].trim();
        else if (key === "condition") res.condition = kv[2].trim();
        else if (key === "size") res.size = kv[2].trim();
        continue;
      }
      if (res.price === undefined && /\d/.test(parts[i]) && !/includ|inkl|compris|incl/i.test(parts[i])) {
        // Separators are ", " (comma + space), so a decimal comma such as "18,50 €" stays intact.
        res.price = parts[i].trim();
      }
    }
    return res;
  }

  root.VintedScoutParse = {
    isItemLike: isItemLike,
    findItems: findItems,
    toRecord: toRecord,
    recordsFromJson: recordsFromJson,
    jsonFromRscText: jsonFromRscText,
    contextLabel: contextLabel,
    parseCardLabel: parseCardLabel,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
