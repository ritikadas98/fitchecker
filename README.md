# FitCheck

> Personalized clothing fit verdicts at the point of purchase, for Indian fashion shoppers on Myntra, AJIO, and H&M India.

**[Add to Chrome](https://chromewebstore.google.com/detail/fitcheck/cbphllbpaghgfibimahaoaefdfpmljlb)** · **[Live demo](https://fitcheck.ritikadas.in)** · **[About this project](#about-this-project)**

![FitCheck side panel showing a "Perfect fit" verdict on a real H&M India product page](docs/screenshots/hero.png)

## Why this exists

Apparel return rates in India sit at roughly 25-30%, and sizing is the leading driver. Every product page already shows a size chart, so the chart itself isn't the problem; trusting it is. A "36 inch bust" entry on the chart doesn't tell you whether *your* 34 inch bust will look snug, perfect, or roomy on *this particular cut*.

FitCheck doesn't replace the chart. It translates it into a verdict the shopper can act on, with a per-axis breakdown of *why*. The user enters their measurements once. On any supported product page, the side panel renders a recommended size with a tinted silhouette showing which axes (bust, waist, hip, length) will be snug, perfect, or loose.

## Real-world validation

The fit math has been tested against my own purchase history. A representative case from AJIO:

> I ordered size 30 jeans. They arrived too loose. I shipped them back and exchanged for size 28, which fit. The chart label and my waist measurement (both "30") seemed to agree, but the *actual* body-chart waist value for "size 28" on that Levi's cut is 30 inches — the size labels were misleading. With FitCheck running on the same product page, the extension recommends **size 28** directly. Same product, same body, would have skipped the exchange shipment.

| FitCheck recommendation on the live PDP | My actual order — exchanged 30 → 28 |
|---|---|
| ![FitCheck side panel showing size 28 Perfect Fit on the AJIO Levi's Women Straight Fit High Rise Jeans page, with "Waist on target" and a green silhouette](docs/screenshots/state-recommended.png) | ![AJIO order history showing the same Levi's jeans were originally ordered in size 30 and exchanged for size 28, marked "Exchange Order" with "Delivered" status](docs/screenshots/real-world-order.png) |

On **Myntra** order-history URLs (which surface a `size=` query param from past purchases), the side panel goes one step further and compares the recommendation against your past purchase explicitly: a green "Matches your previous order" callout when the math picks the size you actually wore, or an amber "You bought X · Math now recommends Y" when your body has shifted since. See the "Validated against past purchase" row below for examples.

## Try it

Two paths to evaluate the product, depending on how much friction you're willing to accept.

### 1. Interactive demo (no install, ~30 seconds)

Open the [live demo](https://fitcheck.ritikadas.in) and click through ten real product fixtures across the three retailers. Enter your measurements once; the side panel runs the real fit math against each product's actual size chart. Pure browser, nothing to install.

### 2. Chrome extension on real product pages (~1 minute)

Use the real extension on actual Myntra / AJIO / H&M India product pages.

**Chromium browsers only** — Chrome, Edge, Brave, Arc, Opera or Vivaldi. It uses
the side panel API and a Manifest V3 service worker, neither of which Firefox or
Safari implement the same way, so it will not load there.

1. **[Add to Chrome](https://chromewebstore.google.com/detail/fitcheck/cbphllbpaghgfibimahaoaefdfpmljlb)** from the Chrome Web Store.
2. Pin FitCheck to your toolbar via the puzzle-piece menu.
3. Open any product on [Myntra](https://www.myntra.com), [AJIO](https://www.ajio.com), or [H&M India](https://www2.hm.com/en_in) and click the FitCheck icon.

<details>
<summary>Loading it unpacked instead</summary>

Only needed if you want to run a build that isn't the published one — a fork, a
branch, or a local change.

1. Download `fitcheck-0.8.3.zip` from the [latest release](https://github.com/ritikadas98/fitchecker/releases/latest), or run `npm run build` for `dist/`.
2. Unzip the archive anywhere on your machine.
3. Open `chrome://extensions` in Chrome.
4. Toggle **Developer mode** ON (top right).
5. Click **Load unpacked** and select the unzipped folder.

</details>

## How it works

Three components, each scoped to one job:

- **Content script + per-retailer adapters** (`src/content/`) read the size chart and product info from the rendered DOM. Each retailer ships data differently — Myntra exposes a hydration store, AJIO uses a Redux preload, H&M India relies on a static chart that ships as Next.js hydration metadata. The adapters normalize all of that into one `ParsedProduct` shape.
- **Background service worker** (`src/background/`) receives the parsed product, computes the verdict against the stored user profile, caches state per tab.
- **Side panel React app** (`src/sidepanel/`) renders the verdict: recommended size, tinted silhouette, per-axis pins (bust/waist/hip/length where applicable), and a size-comparison row.

The fit math (`src/lib/fit-math.ts`) is the most non-obvious layer. Two paths:
- **Tops & bottoms**: two-axis (width + length).
- **Dresses**: four-axis (bust + waist + hip + length).

For tops and dresses the math is *ease-aware* — it knows the difference between body chart numbers ("this size fits a 34 inch bust") and garment-flat numbers ("the garment itself is 38 inches around"). The gap between the two encodes designer intent: 2 inches of ease is slim-fit, 8 inches is oversized. The verdict respects that. An oversized t-shirt on a 36 inch bust isn't "too tight" just because the chart targets a 32 inch body — it's actually loose because the garment itself is 40 inches.

For bottoms the math is body-chart-only since there's typically no ease at the waist (or even negative ease for stretch denim).

Two touchpoints sit on top of the verdict view:

- **Calibrate from a known-good item.** Most shoppers don't know their measurements in inches but do know "size M from AJIO fits me well." The side panel exposes a "This fits me" action that reads the body chart for the picked size and writes it into the profile, merging instead of overwriting: a top fills upper-body, a bottom fills waist/hip, calibrating from more than one item over time fills gaps. On an order-history page it starts from the size you actually bought rather than the size the math recommends — a size you own is ground truth, and order history is the one signal that survives a reinstall when the local profile does not (FC.29). Height stays a separate input since no garment chart carries it. Only Myntra / AJIO / H&M PDPs can calibrate (we need the retailer's published body chart); the UI says so.
- **Fit-outcome feedback (local).** A "Did size X fit?" control records a typed `fit_outcome` event (fit / too tight / too loose) to the local ring buffer in `lib/analytics.ts`. The override event already captures "disagreed at purchase"; this captures the cleaner accuracy signal — did the verdict survive contact with reality? Stays on-device; readable via `readEvents()`.

## What it looks like

The verdict has three tiers that the silhouette tints accordingly:

| Recommended for you | May work for you | Not recommended |
|---|---|---|
| ![Side panel showing a green Recommended-for-you verdict with a green-tinted silhouette](docs/screenshots/state-recommended.png) | ![Side panel showing an amber May-work verdict with an amber-tinted silhouette](docs/screenshots/state-may-work.png) | ![Side panel showing a red Not-recommended verdict with a red-tinted silhouette](docs/screenshots/state-not-recommended.png) |
| All axes "perfect" or "good" — every dimension lands on target. | A minority of axes flagged "poor", or any axis flagged "okay". The bad axis is still named in the size-verdict headline and shows a red dot in the per-axis breakdown — the chip just doesn't blare red when most axes are fine. | A *strict majority* of axes flagged "poor" — multiple dimensions fight the body at once, not just one. |

### Validated against past purchase

On Myntra order-history URLs the side panel compares the math against the size you actually bought, in two states:

| Math matches your past purchase | Body changed since the past purchase |
|---|---|
| ![Side panel with a green "Matches your previous order" callout above the recommendation chip on a Myntra kurti page](docs/screenshots/state-validated-match.png) | ![Side panel with an amber callout reading "You previously bought size M. The math now recommends L" on a Myntra kurta page](docs/screenshots/state-validated-differ.png) |
| Green callout: you bought size M, the math now picks M too. Direct ground-truth confirmation that the recommendation matches a size you've actually worn. | Amber callout: you bought M previously, the math now recommends L — your body has shifted, and the math reflects it honestly rather than rubber-stamping the past purchase. |

## Project structure

```
src/
├── background/
│   └── index.ts          # Service worker — owns profile, runs fit math, caches per-tab state
├── content/
│   ├── index.ts          # Content script entry — watches for SPA navigation
│   ├── adapters/
│   │   ├── types.ts      # SiteAdapter interface
│   │   ├── index.ts      # Adapter registry
│   │   ├── myntra.ts     # Hydration-store extraction
│   │   ├── ajio.ts       # __PRELOADED_STATE__ extraction
│   │   └── hm.ts         # __NEXT_DATA__ + static size chart
│   └── utils/
│       ├── observer.ts   # URL change observer for SPAs
│       └── extractJson.ts # Brace-counting JSON extractor (Myntra + AJIO)
├── lib/
│   ├── types.ts          # Shared types across processes
│   ├── storage.ts        # chrome.storage.local wrapper
│   ├── messages.ts       # Typed message passing
│   ├── fit-math.ts       # Per-axis verdict math
│   ├── silhouette.ts     # Per-style pin layout config
│   ├── style.ts          # Garment style classifier
│   ├── tint.ts           # Canvas-based silhouette tinting
│   ├── hm-size-chart.ts  # H&M's published size chart (static)
│   └── analytics.ts      # Local event log
└── sidepanel/
    ├── index.html
    ├── main.tsx
    ├── App.tsx           # Three-state router
    ├── components/
    │   ├── ProfileSetup.tsx
    │   ├── CalibrateProfile.tsx  # Seed the profile from a known-good item
    │   ├── FitVerdict.tsx
    │   ├── FitIndicators.tsx     # Pins + tags overlaid on silhouette
    │   ├── TintedComposite.tsx   # Runtime garment tinting
    │   └── Fallback.tsx
    └── styles.css

demo/                     # Interactive standalone demo (Netlify-deployed)
├── index.html
├── main.tsx
└── src/
    ├── DemoApp.tsx       # Chrome window mock + tab switcher
    ├── ChromeWindow.tsx
    ├── PdpMock.tsx       # Per-retailer PDP near-clones
    ├── shims/chrome.ts   # Shims chrome.* APIs onto globalThis
    ├── fixtures/         # 10 real product fixtures
    └── styles.css

eval/                     # Golden-set regression suite (npm run eval)
├── expectations.ts       # (fixture, profile, expected verdict) rows
└── run.test.ts           # vitest runner; imports the real computeFit
```

## Build from source

```bash
npm install
npm run build              # extension build → dist/
npm run build:demo         # standalone demo build → demo-dist/
npm run dev:demo           # local dev server for the demo on port 5174
npm run eval               # regression suites (vitest)
npm run package            # eval → build → fitcheck-<version>.zip for a release
```

The version lives in **one** place: `package.json`. `vite.config.ts` injects it into the
generated manifest and into the content script's `[FitCheck] content script v…` log, and
`npm run package` refuses to build a zip if the two ever disagree. Bump `package.json`,
run `npm run package`, tag, upload — nothing else to keep in step.

After `npm run build`, load it via **Loading it unpacked instead** in the Try it section above, pointing **Load unpacked** at the `dist/` folder.

### Regression suite

`npm run eval` runs a regression suite under `eval/` that imports the real `computeFit` from `src/lib/fit-math.ts` and runs it against the 10 demo fixtures with locked-in expected verdicts (recommended size + tier). Nine rows are snapshots of what the math currently produces — they catch regressions, not accuracy misses. Two rows are externally grounded: the AJIO Levi's "recommends size 28 for a 30-inch-waist body" case (anchored to a real return / exchange) and the Flying Machine drop-shoulder tee "reads loose, not tight" ease-aware case. Adapter *parsing* is not exercised — fixtures are hand-transcribed, so a retailer redesign leaves this suite green. A coverage check ensures every fixture has at least one expectation. Inverting the snapshot-to-grounded ratio needs real `fit_outcome` data, which `src/lib/analytics.ts` already collects.

A second suite (`eval/adapter-matching.test.ts`) covers adapter **URL matching** — the first gate in the pipeline, and the one that fails silently. When `matches()` rejects a URL, no adapter runs, the content script reports `no_pdp`, and the panel renders its not-a-PDP state: a blank panel with no error to debug. That is how 0.6.0 shipped without Myntra order-history support. The suite pins real URL shapes for all three retailers — canonical PDPs, Myntra order-history PDPs (`/<id>?orderId=…&size=M`), listing pages, an unsupported retailer, and malformed input — plus a check that no URL is claimed by two adapters.

## Adding a new retailer

Three steps, in order:

1. Create `src/content/adapters/<retailer>.ts` implementing the `SiteAdapter` interface. See `ajio.ts` for the cleanest example.
2. Register it in `src/content/adapters/index.ts`.
3. Add the host to `manifest.json` under both `host_permissions` and `content_scripts.matches`.

No other files need to change. The fit math, silhouettes, tinting, and side panel all consume the `ParsedProduct` shape — once your adapter emits a valid one, every downstream piece works automatically.

## How each adapter extracts data

The three adapters illustrate three different data architectures, and that variety is part of the v1 narrative:

- **Myntra** — global hydration via `window.__myx = {...}` script tag. Brace-counted JSON extraction. Has its own per-product size chart with measurements in inches. Cleanest data of the three.
- **AJIO** — Redux preload via `window.__PRELOADED_STATE__ = {...}`. Same brace-counting technique (shared util). Per-product size chart at `state.product.sizeData.sizechart[0].brickBrandSizes[]`, measurements in inches as strings (often with empty values for dims a brick category doesn't carry).
- **H&M India** — Next.js hydration via `<script id="__NEXT_DATA__" type="application/json">{...}</script>`. Identity and size labels come from the page; per-size body measurements do NOT — the size guide modal lazy-loads from `api.hm.com` after render, which a content-script-only architecture cannot fetch. The adapter falls back to H&M's standardized published size chart (shipped as static data in `lib/hm-size-chart.ts`) for bust/waist/hip, and pulls per-product garment length from `productAttributes.measurement` when available.

## Why Westside isn't in v1

Investigated and intentionally scoped out. Westside (Shopify-based) exposes its size chart **only as a PNG image** in the size-guide drawer:

```html
<img id="sizeGuideImage"
     src="//www.westside.com/cdn/shop/files/STUDIOFIT_WOMEN_TOPWEAR-CM.png"
     data-inch="//www.westside.com/cdn/shop/files/STUDIOFIT_WOMEN_TOPWEAR-IN.png">
```

There are zero `<table>` tags in a Westside PDP and zero machine-readable bust/waist/hip values anywhere in the rendered HTML. A content-script architecture cannot OCR PNGs at runtime without external services, and adapters MUST NOT touch the network.

Two paths to add Westside in a future iteration:

1. **Static-chart capture** — same approach used for H&M. Capture the `STUDIOFIT_*` PNGs once (women's topwear, bottomwear, dresses; men's topwear, bottomwear), transcribe the values manually into a `lib/westside-size-chart.ts` module, and ship as static data. Westside's "Studio Fit" sizing has been stable.
2. **OCR via background script** — the service worker could fetch and OCR the size-guide PNG (e.g. via a Tesseract.js bundle), since the network restriction applies only to adapters running in content scripts. Larger architectural change, useful only if more than one retailer follows this pattern.

This is a documented v1 scope decision, not an oversight.

## Debugging adapters

When an adapter selector breaks (a retailer ships a redesign, etc.):

1. Open a PDP on the affected site.
2. Open the side panel — it shows the fallback state with a brief message.
3. Open `chrome://extensions`, find FitCheck, click **Service worker** to open its DevTools.
4. The console shows `[FitCheck]` logs including the `reason` and `detail` strings from the failed `ExtractionResult`. Each adapter's failure modes are documented at the top of its `.ts` file with their exact strings — that's how you map an error back to the broken extraction path.
5. Update the selector / path in the adapter file. Run `npm run build`, refresh the extension card.

## What's NOT in v1

Intentionally scoped out:

- Image-based size charts (OCR) — see Westside section above.
- `chrome.storage.sync` (cross-device profile).
- External analytics.
- A debug page for the event log.
- Mobile support.

## Roadmap (post-v1)

In priority order:

1. **Soak test on real PDPs** for all three retailers — verify silhouette/pin alignment and verdict accuracy against actual fit experience.
2. **Westside via static chart capture** if user demand justifies it.
3. **A debug page** to visualize the analytics events (`src/lib/analytics.ts` `Event` type).
4. **First verdict-tone experiment** — A/B between two phrasings of "may work" verdicts.
5. **Background-script SPA re-extraction** — currently the side panel asks the user to refresh after profile edits or product changes; a smarter content-script observer could re-extract automatically.

## The PM view

FitCheck is a consumer product with a B2B endgame. The framing I build against:

- **North Star: verdict-to-purchase conversion.** Of shoppers who see a verdict, how many buy the recommended size. It's the metric a retailer would pay for, because it ties directly to fewer size-driven returns.
- **Counter-metric: override rate.** How often users pick a size other than the one recommended. The cleanest proxy for trust, and the metric most fit tools forget to instrument.
- **Activation: profile completion within 24h.** The single measurement entry is the make-or-break step; same-session vs 24h-plus completion is my hypothesis for the strongest predictor of week-4 retention.

Why a Chrome extension rather than, say, a Myntra-only feature: it's the only way to test the fit-verdict idea across multiple real retailers without being one of them. The proof-of-concept user is the desktop, considered-purchase shopper; the retailer-side SDK on every PDP is the everywhere endgame.

The consumer extension validates the fit-verdict hypothesis on the easiest surface, but ~60% of Indian fashion traffic is mobile, where an extension can't reach. The endgame isn't a bigger extension. It's licensing the fit engine as a retailer-side SDK that runs natively on the product page. The ladder: instrument at 1k MAU → first verdict-tone A/B at 10k → a returns-measurement pilot with one retailer (AJIO first, cleanest data) at 50k → license the engine as an SDK at 100k, with the extension as the proof point, not the product.

## About this project

I built FitCheck as a portfolio piece during my transition from SAP consulting toward consumer product management. The work is end-to-end on purpose: a real extension users can install, three retailer adapters built against live page data, a fit-math layer calibrated against real Indian-retail sizing conventions, and a side-panel UI shipped with the same care as the underlying logic.

The most representative PM artifacts in this repo are the [Westside scope-out](#why-westside-isnt-in-v1), the [real-world validation](#real-world-validation) (ground-truth against my own returns), the [PM view](#the-pm-view), and the [post-v1 roadmap](#roadmap-post-v1). Together they show how I think about saying no, validating against reality, framing metrics and the business case, and writing the *why* down.

Every product call and its reasoning is logged in [docs/PM_DECISIONS.md](docs/PM_DECISIONS.md) — positioning, scope-outs, math choices, surface decisions, and the post-ship corrections.

If you're hiring for APM or consumer PM roles, the live demo is the fastest way to see what I built and how it thinks. The repo is the fastest way to see how I built it.

— Ritika Das · [ritikadas98@gmail.com](mailto:ritikadas98@gmail.com)
