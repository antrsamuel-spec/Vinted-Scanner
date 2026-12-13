/*
 * Vinted Scout capture: background service worker.
 *
 * - Queues records captured on Vinted pages until the Vinted Scout app picks them up.
 * - "Run my searches": when you click the button in the app, opens each saved
 *   search in a normal (visible, unfocused) tab, one at a time, waits until the
 *   page's results have been captured, then closes that tab. It only runs when
 *   you start it; there is no timer, no repeat and no hidden window.
 * - Opens selected listings in new tabs.
 */
"use strict";

const VERSION = chrome.runtime.getManifest().version;
const QUEUE_KEY = "queue";
const STATS_KEY = "stats";
const MAX_QUEUE = 5000;
const MAX_SEARCHES_PER_RUN = 30;
const PAGE_TIMEOUT_MS = 25000;
const QUIET_AFTER_CAPTURE_MS = 3000;

const VINTED_HOST = /^www\.vinted\.(com|fr|de|co\.uk|es|it|nl|be|at|pl|lt|cz|sk|pt|lu|se|fi|dk|gr|hu|ro|hr|si|ie)$/;

/** In-memory state of the current "Run my searches" job (null when idle). */
let run = null;

function isVintedUrl(raw, itemOnly) {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !VINTED_HOST.test(u.hostname)) return false;
    return itemOnly ? /^\/items\/\d+/.test(u.pathname) : true;
  } catch {
    return false;
  }
}

async function getQueue() {
  const { [QUEUE_KEY]: q } = await chrome.storage.local.get(QUEUE_KEY);
  return Array.isArray(q) ? q : [];
}

async function getStats() {
  const { [STATS_KEY]: s } = await chrome.storage.local.get(STATS_KEY);
  return s || { capturedTotal: 0, lastCaptureAt: null, lastPageUrl: null };
}

async function enqueue(records, pageUrl) {
  const queue = await getQueue();
  const now = Date.now();
  for (const r of records) {
    if (!r || typeof r !== "object" || !r.id || !r.title) continue;
    queue.push({ key: `${r.id}@${r.observed_at || now}`, record: r });
  }
  // Keep the newest entries if the app has not been opened for a long time.
  const trimmed = queue.length > MAX_QUEUE ? queue.slice(queue.length - MAX_QUEUE) : queue;
  const stats = await getStats();
  stats.capturedTotal += records.length;
  stats.lastCaptureAt = now;
  stats.lastPageUrl = pageUrl;
  await chrome.storage.local.set({ [QUEUE_KEY]: trimmed, [STATS_KEY]: stats });
}

async function ack(keys) {
  if (!Array.isArray(keys) || keys.length === 0) return;
  const done = new Set(keys);
  const queue = await getQueue();
  await chrome.storage.local.set({ [QUEUE_KEY]: queue.filter((e) => !done.has(e.key)) });
}

function runStatus() {
  if (!run) return null;
  return { active: !run.finished, total: run.searches.length, done: run.done, current: run.currentLabel, captured: run.captured, cancelled: run.cancelled, finishedAt: run.finishedAt || null };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Wait until the tab's results were captured (then a short quiet period), or time out. */
function waitForCapture(tabId) {
  return new Promise((resolve) => {
    const state = { tabId, quietTimer: null, resolve };
    const hardTimer = setTimeout(finish, PAGE_TIMEOUT_MS);
    function finish() {
      clearTimeout(hardTimer);
      clearTimeout(state.quietTimer);
      if (run && run.waiting === state) run.waiting = null;
      resolve();
    }
    state.onCapture = () => {
      clearTimeout(state.quietTimer);
      state.quietTimer = setTimeout(finish, QUIET_AFTER_CAPTURE_MS);
    };
    state.finish = finish;
    if (run) run.waiting = state;
  });
}

async function runSearches(searches) {
  run = { searches, done: 0, captured: 0, currentLabel: null, waiting: null, finished: false, cancelled: false };
  try {
    for (const s of searches) {
      if (run.cancelled) break;
      run.currentLabel = s.label;
      let tab = null;
      try {
        tab = await chrome.tabs.create({ url: s.url, active: false });
        await waitForCapture(tab.id);
      } catch {
        /* tab could not be opened or was closed by the user: move on */
      } finally {
        if (tab && tab.id != null) await chrome.tabs.remove(tab.id).catch(() => {});
      }
      run.done += 1;
      // Pause between pages, like a person moving from one search to the next.
      if (run.done < searches.length && !run.cancelled) await sleep(1500 + Math.random() * 1500);
    }
  } finally {
    run.finished = true;
    run.currentLabel = null;
    run.finishedAt = Date.now();
  }
}

async function handle(msg, sender) {
  switch (msg && msg.type) {
    case "capture": {
      if (!sender.tab || !isVintedUrl(sender.tab.url || msg.pageUrl, false)) return { ok: false };
      const records = Array.isArray(msg.records) ? msg.records.slice(0, 500) : [];
      await enqueue(records, msg.pageUrl);
      if (run && run.waiting && run.waiting.tabId === sender.tab.id) {
        run.captured += records.length;
        run.waiting.onCapture();
      }
      return { ok: true };
    }
    case "pull": {
      const queue = await getQueue();
      return { version: VERSION, pending: queue.slice(0, 400), queued: queue.length, stats: await getStats(), run: runStatus() };
    }
    case "ack":
      await ack(msg.keys);
      return { ok: true };
    case "run-searches": {
      if (run && !run.finished) return { error: "A search run is already in progress." };
      const searches = (Array.isArray(msg.searches) ? msg.searches : [])
        .filter((s) => s && isVintedUrl(s.url, false))
        .slice(0, MAX_SEARCHES_PER_RUN)
        .map((s) => ({ url: String(s.url), label: String(s.label || "Search").slice(0, 80) }));
      if (searches.length === 0) return { error: "No valid Vinted search URLs." };
      runSearches(searches);
      return { ok: true, total: searches.length };
    }
    case "cancel-run":
      if (run && !run.finished) {
        run.cancelled = true;
        if (run.waiting) run.waiting.finish();
      }
      return { ok: true };
    case "open-urls": {
      const urls = (Array.isArray(msg.urls) ? msg.urls : []).filter((u) => isVintedUrl(u, true)).slice(0, 30);
      for (let i = 0; i < urls.length; i++) await chrome.tabs.create({ url: urls[i], active: i === 0 });
      return { ok: true, opened: urls.length };
    }
    default:
      return { error: "Unknown request" };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  handle(msg, sender).then(sendResponse, (e) => sendResponse({ error: String((e && e.message) || e) }));
  return true; // async response
});
