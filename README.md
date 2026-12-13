# Vinted Scout

Vinted Scout is a resale intelligence workspace for second-hand fashion. It runs entirely in the browser. It ingests listing data that you are allowed to use, tracks every listing over time, estimates resale value and profit, and ranks them by a simple, explainable deal score. You search Vinted from the app and filter the results on things Vinted's own search can't do, such as profit, discount vs. similar listings and favourite growth.

There is no backend and no account. All data lives in your browser's IndexedDB, and the app deploys as a static site, for example on Vercel.

> **Data policy.** Vinted Scout has no scraping server. It never bypasses authentication, CAPTCHAs, rate limits or anti-bot protection, and it never browses in a hidden window or on a timer. Vinted listings come in through the optional **browser extension**, which reads the listings on Vinted pages opened in *your own* browser: pages you visit, or searches you start with one click. Other data comes from files you import or a feed URL you are authorised to use. Nothing is fabricated: a value the data doesn't contain is shown as *unavailable*, never as zero. The optional demo dataset uses fictional brands, is labelled **DEMO** everywhere, and can be removed in one click.

---

## Features

| Area | What it does |
| --- | --- |
| **Find deals** (home page) | One page: type what you're looking for (several searches separated by commas), an optional price range and how many result pages to capture (1, 2, 3 or 5 per search). **Search Vinted** opens those results pages through the browser extension, captures the listings, and ranks them by **deal score**. Results can be scoped to one captured search, filtered by title, sorted 7 ways, and shown as a table or cards. |
| **Filters Vinted doesn't have** | Net profit range, % below similar listings, minimum deal score, favourites, favourites gained in the last 24 h, favourites per day, selling likelihood, *listed within N hours*, exclude words, hide damaged items and replicas (multilingual word lists), and hide listings without a resale estimate. One-click presets: €10+ profit, €10–20 flips, fresh & underpriced, trending, wanted. A listing whose value is unknown never passes a minimum on it. |
| **Open on Vinted** | Every result links to its Vinted listing. Tick several and click **Open on Vinted** to open them in tabs, **Price check** to search Vinted for similar items, **Copy links**, or **Delete**. **Clear captured** removes everything captured so the next search starts clean. |
| **Product detail** | Gallery, deal score, financial breakdown (every fee and cost), resale basis and similar listings, market comparison, price/favourites history, the detailed opportunity score with its five components, and a *Why this is an opportunity* section built only from real data. |
| **Saved** | Statuses (watching, contacted, bought, listed, sold, passed, unavailable), notes, actual purchase and sale prices, realized profit, and multiple watchlists. |
| **Setup & data** | Browser extension status and setup, your Vinted site, JSON/CSV import with preview and validation, the authorised feed URL, demo data controls, and the import history. |
| **Notifications** | In-app notification centre: high-score items, price drops, items back in stock, and sold or unavailable saved items. |
| **Settings** | Currency and locale, theme, fees, profit thresholds, resale model, detailed-score weights, hidden listings (re-posts, sold), notification thresholds, and data management (backup, restore, clear). |

### Deal score (0–100)

The Find deals page ranks by one number made of three parts:

| Part | Points | Full points at |
| --- | --- | --- |
| Estimated net profit | up to 60 | €20 net profit (scales linearly from €0) |
| Selling likelihood | up to 25 | 100 (40 assumed when unknown, and the tooltip says so) |
| Discount vs. similar listings | up to 15 | 40% below the median of similar listings |

A listing with €20 net profit, average selling likelihood (50) and a 30% discount scores about 84. A loss earns no profit points, so it can't score above 40. Without a resale estimate there is no deal score. Tiers: top deal 80+, good 60+, fair 40+. Hover over the ring to see the breakdown.

### The detailed opportunity score (product page)

The product page also shows the original multi-factor score, built from five scores (each 0–100):

| Score | Meaning |
| --- | --- |
| **Profitability** | Net profit, margin and ROI, each measured against your minimum thresholds, scaled by how reliable the resale estimate is. |
| **Selling likelihood** | How readily similar items have sold: sell-through rate (cohort method), time to sell, demand and price position. This is a **relative heuristic score, not a calibrated probability**. Its confidence is shown separately. |
| **Demand** | Favourites, favourites per day, views, favourites-to-views ratio, and brand/category popularity relative to your data. |
| **Competition** | An *attractiveness* metric: a higher score means **less** competition. It is based on the number of comparable active listings and sellers, and how the item is priced among them. |
| **Freshness** | Listing age, with exponential decay (configurable half-life). |

**Opportunity score.** This is a weighted mean with editable weights (defaults 30 / 30 / 20 / 10 / 10).

**Missing-data strategy.** Each score is built from components. A component without data is **left out** rather than counted as 0. Every score therefore carries a value plus a *confidence*: the share of total weight, times reliability, that was actually available. The opportunity score is then shrunk toward a neutral prior (25 by default) in proportion to missing evidence: `score = E·raw + (1 − E)·prior`, where `E = min(1, C / 0.75)`. Evidence that is at least 75% complete counts as complete, so well-evidenced listings can use the whole scale up to 100. Thin evidence is still pulled down hard, so a listing with very little data can't outrank a well-evidenced one by luck. The threshold is adjustable in *Settings → Ranking* (100% gives the strictest behaviour), and the confidence shown is always the real `C`.

Hard caps apply on top:

| Condition | Score capped at |
| --- | --- |
| No resale estimate | 50 |
| Net profit ≤ 0 | 20 |
| Net profit below your minimum | 50 |
| Weak selling likelihood, with sufficient confidence | 55 |

These caps ensure that **a high-profit listing with weak demand does not automatically outrank a strong all-round opportunity**. A test covers this.

**Deterministic sorting.** Ties are broken by net profit, then selling likelihood, then demand, then confidence, then the newer listing, then the stable id. Rankings never jitter between renders.

**Resale value: similar titles (default).** The resale price is the **median price of listings with the same or a similar title, plus 10%**.
- **Matching:** titles are compared word by word. Case, punctuation, apostrophes, plurals and filler words are ignored, so "Levi's 501 Jeans" matches "Levis 501 jean". A listing counts as similar when at least 70% of the words match. That keeps size variants of the same item but rejects other item types, such as a bomber jacket vs. a rain jacket.
- **Never counted:** a different known brand, a different currency, the item itself, and its re-posts.
- **Minimum:** at least 3 matches are needed (the *minimum comparables* setting).
- **Finding more matches:** **Price check on Vinted**, on a product page or for selected results, searches Vinted for the item's title through the extension. The captured listings become its matches.
- **Settings:** the markup, the match threshold and the method itself are in *Settings → Profitability*.

**Fallback hierarchy.** This applies when there are too few similar titles, or when the *category comparables* method is selected. The first available source is used:

1. Your own override (this always wins).
2. Your verified sales (2 or more).
3. Comparable listings reported sold.
4. Median active asking price of comparables. With the *similar titles* method and a same-brand group (same brand and same search or category), your markup is applied (+10% by default), the same rule as for similar titles. Broader groups, or the *category comparables* method, use the asking-to-sale ratio (0.9 by default).
5. Unavailable.

Comparables fall back from brand + category + condition, to brand + category, to category + condition, to category. The source and sample size are always shown.

Every metric carries a provenance label: **observed**, **derived**, **estimated** or **unavailable**.

---

## Tech stack

React 19 · TypeScript · Vite · Tailwind CSS v4 · shadcn/ui-style components on Radix · Lucide icons · Recharts · Dexie (IndexedDB) · React Router · Zod · Vitest (with fake-indexeddb).

## Project structure

```
extension/                       Chrome/Edge extension (Manifest V3): capture, bridge, search runner
src/
  App.tsx, main.tsx, index.css   router (lazy pages), theme, global styles
  config/defaults.ts             default settings, profile factory
  types/                         domain types (product, analysis, rules, settings, notifications)
  database/                      Dexie schema, versioned migrations, settings helpers
  services/
    data-providers/              provider interface, CSV parser, normalizer, file import, feed provider, registry
    tracking/                    stable identity, fingerprint duplicates, snapshot ingest, history rebuild
    market-analysis/             comparable index, sell-through cohorts, brand/category popularity
    profitability/               profit/margin/ROI, resale estimation
    ranking/                     demand signals, five scores, opportunity score, deal score, sorting, explanations
    search/                      Find deals filters, presets and sorting
    rules/                       metric catalogue, three-valued rule evaluator, profile matching
    analysis/                    analysis engine (context + per-product analysis)
    scanner/                     scanner controller (interval, queue) and persistence pipeline
    notifications/               notification detection
    backup/                      export, validate, restore, clear, storage info
    import/                      import preview/commit, templates
    saved/                       saved products and watchlists
    extension/                   extension bridge client, Vinted search links, open-listings helper
  hooks/                         useSettings, useScanner, useRows, useLocalState
  components/
    ui/                          buttons, inputs, selects, dialogs, tabs, toasts, …
    layout/                      app shell, navigation, scanner status, notifications
    products/ search/ rules/ charts/ dashboard/
  pages/                         Search (Find deals), SavedProducts, DataSources, Settings, ProductDetail
  demo/                          seeded, clearly labelled demo dataset generator
  test/                          test setup and factories
  utils/                         stats, formatting, text, ids
```

Tests sit next to the code they cover (`*.test.ts`).

---

## Getting data in

### 1. Browser extension (Vinted)

The `extension/` folder holds a Chrome/Edge extension (Manifest V3, no build step).

**Install**
1. Download this repository (GitHub: **Code → Download ZIP**) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the `extension` folder.
4. Open Vinted Scout and choose your Vinted site on **Find deals** (or **Setup & data**). The badge turns green when the extension is connected.

**Use**
- **Find deals → Search Vinted** opens the results pages for what you typed (search text and price range, newest first). Several searches can be separated by commas. Each page opens in an unfocused tab, which is closed again once its listings are captured. Pages run one after another with a short pause between them. Page 1 of every search runs first, then page 2, and so on, with at most 30 pages per click. Extension 1.0 allows only 10 pages per run; reload the updated extension to get 30. There is no timer and nothing repeats on its own.
- Listings on any Vinted page you browse yourself are captured too.
- **Clear captured** (on *Find deals*) deletes everything captured from Vinted, optionally keeping saved listings, so the next scan starts clean. To delete individual listings, tick them in the results and click **Delete**. Deleting removes a listing's history, so favourite growth starts over if it is captured again.
- Run the same searches again later to build history. That is what metrics like *favourites gained* and *price drops* need.

**What it reads:** only data the Vinted page has already loaded: its own API responses, the data embedded in the page, and, as a fallback, the result cards. It sends no requests of its own and does not scroll, click or log in.

**What it records:** id, link, title, price, brand, size, condition, favourites, seller, photo, and upload time. The upload time is taken from the main photo's timestamp, because search results don't include a listing date. Vinted's search results report views as 0 for every item, so views are stored as *unavailable*. Search results have no category either, so captured items are grouped by the search they came from (for example `Search: levis 501` or `Catalog: mens jeans`). That grouping is what the comparable-price analysis uses.

**Connecting to the app:** the extension talks to Vinted Scout on `localhost`, `127.0.0.1` and `*.vercel.app`. It only activates on pages that carry Vinted Scout's `<meta name="vinted-scout-app">` tag. For a custom domain, add it to the `matches` of the last content script in `extension/manifest.json`. Captured listings wait in the extension until the app is open, then are imported and acknowledged.

> Vinted's terms may restrict automated collection of its data. The extension works only in your own browser and session, on pages you open or ask it to open, at a human pace. Whether to use it is your call.

### 2. File import (JSON or CSV)

Go to **Data Sources → Import**, then drop a file or paste text. You get a preview showing accepted, rejected and duplicate records, plus the field mapping, before anything is saved. Download the CSV or JSON template from the same page.

Accepted fields use flexible names; for example `price`, `price_numeric` or `amount` all work.

| Field | Notes |
| --- | --- |
| `id` | External listing id. It is used for stable identity across imports, together with `platform`. |
| `title`, `brand`, `category`, `subcategory`, `size`, `condition`, `colour`, `material`, `gender`, `location`, `country`, `description` | Condition accepts English, French, German, Spanish, Italian and Polish labels, plus Vinted status ids. |
| `price`, `currency`, `original_price`, `shipping_price` | Formats like `€18,50` or `1.234,00` are parsed. |
| `favourites`, `views` | Optional. If missing, the value stays unavailable. |
| `listed_at`, `observed_at` | ISO dates or Unix timestamps. `observed_at` lets you import **historical snapshots**: import the same `id` several times with different `observed_at` values to build price and favourite history. |
| `status` / `is_sold` / `is_reserved` | Values: active, reserved, sold or unavailable. |
| `images` | A URL or a `|`-separated list. |
| `url`, `seller_id`, `seller_name` | Optional. |

JSON may be an array, or an object with a `listings`, `items`, `products`, `data`, `results` or `catalog_items` array.

### 3. Authorised feed URL (optional)

On the **Data Sources** page, you can point the scanner at an HTTPS endpoint you operate or are licensed to use. The endpoint must return listings in the same JSON shape. On each scan the app sends `GET <url>?queries=<json>`, where `queries` is an empty list (search profiles were removed; filtering happens on the Find deals page). The endpoint must allow CORS from your deployment's origin. A 429 (rate-limited) response is reported as an error with a hint to raise the scan interval. Nothing is retried automatically, and requests time out after 30 s.

### 4. Adding a provider

Providers implement `ListingProvider` in `src/services/data-providers/types.ts`:

```ts
interface ListingProvider {
  id: string;
  label: string;
  description: string;
  capabilities: { polling: boolean; fileImport: boolean; reportsStatus: "yes" | "if-present" | "no" };
  fetchListings?(request: ProviderRequest): Promise<ProviderResult>;
}
```

Register it in `registry.ts`. Everything downstream (normalisation, dedupe, history, analysis, rules and notifications) is provider-agnostic. Only add integrations that use official or permitted access.

---

## Running locally

Requires Node.js 20+ and npm.

```bash
npm install
npm run dev          # http://localhost:5173
```

Other scripts:

```bash
npm run typecheck    # tsc -b
npm test             # vitest run (unit + IndexedDB persistence tests)
npm run build        # typecheck + production build to dist/
npm run preview      # serve the production build locally
```

On first launch the database is empty. Import a file, or click **Load demo dataset** on the Data Sources page to explore. Remove the demo data again from the same page or from Settings.

### Environment variables

None are required. The optional variable is listed in `.env.example`:

| Variable | Purpose |
| --- | --- |
| `VITE_DEFAULT_FEED_URL` | Pre-fills the feed URL on first launch. It is public: it is embedded in the client bundle, so never put secrets in `VITE_*` variables. |

---

## Push to GitHub

```bash
git init                      # if not already a repository
git add .
git commit -m "Initial commit: Vinted Scout"
git branch -M main
git remote add origin https://github.com/<you>/vinted-scout.git
git push -u origin main
```

`.gitignore` already excludes `node_modules`, `dist` and local `.env` files.

## Deploy to Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and import the GitHub repository.
2. Vercel detects **Vite**. Keep the defaults: build command `npm run build`, output directory `dist`.
3. Optionally add `VITE_DEFAULT_FEED_URL` under *Environment Variables*.
4. Click **Deploy**. Every later push to `main` redeploys automatically, and pull requests get preview URLs.

`vercel.json` rewrites all paths to `index.html`, so deep links such as `/products/<id>` work after a refresh.

From the CLI instead:

```bash
npm i -g vercel
vercel            # preview deployment
vercel --prod     # production
```

Each visitor's data stays in their own browser. Deploying shares the app, not your data. To move data between browsers or devices, use **Settings → Data management → Export / Import backup**.

---

## Limitations

- **Vinted data needs the browser extension, and a browser.** Vinted offers no public listing API. Listings arrive only when Vinted pages are open in your browser, either browsed by you or opened by **Search Vinted**. Nothing is collected while your browser is closed, and nothing runs on a server.
- **Extension parsing depends on Vinted's page format.** If Vinted changes how its pages load data, capture may stop working until `extension/vinted-parse.js` is updated. The result-card fallback still records title, price, brand, size and condition.
- **Search links carry only the search text and price.** Vinted's own brand, size and category filters use internal ids, so put brand and size words into the search text. Every other filter is applied after capture.
- **A few results pages per search.** **Search Vinted** captures the first 1–5 pages of each search, newest first, by opening each page's link. It doesn't scroll. Typically only a small share of any search (often under 10%) is priced low enough for €10+ net profit, so volume comes from more pages and more searches.
- **The scanner runs only while the tab is open.** Browsers throttle background tabs, so intervals may stretch when the tab is hidden. There are no server-side jobs or push notifications.
- **Local, per-browser storage.** IndexedDB doesn't sync and can be cleared by the browser under storage pressure. Request persistent storage in Settings and export backups regularly.
- **Estimates are only as good as your data.** Comparables, sell-through and popularity are computed from listings *you* have stored. With few comparables, confidence is low and the UI says so. Selling likelihood is a relative score, not a calibrated probability.
- **Sold status depends on the source.** Sell-through and time-to-sell need sources that report sold or unavailable status, or repeated observations.
- **The feed endpoint must allow CORS**, because requests come from the browser.
- **UI text is English only.** The locale setting changes number, date and currency formatting.
- **Favourite growth needs repeat captures.** *Gained in 24 h* compares two captures of the same listing, so search again a few hours later. Until then that filter matches nothing.
- **Bundle size.** The main chunk is about 255 KB gzipped (the warning threshold is raised). Pages are lazy-loaded, but Recharts and Radix are shared.
- **No multi-currency conversion.** Amounts are assumed to be in the configured currency.
