# FitCheck — How it works, end to end

A walkthrough of the path from page load to rendered verdict: what each process does, where
each retailer hides its data, how the fit math reaches an answer, and where it deliberately
refuses to.

Reflects **v0.7.0**. Traced from `src/content/`, `src/background/`, `src/lib/fit-math.ts`,
and `src/sidepanel/`.

---

## Three processes, one job each

The split is forced by Chrome's extension model, and each part is kept ignorant of the others'
concerns.

| Process | Location | Job |
|---|---|---|
| **Content script** | `src/content/` | Reads the page. The only part that touches retailer DOM, and it knows nothing about fit — its entire job is "given this page, what product is this?" |
| **Service worker** | `src/background/` | Does the thinking. Owns the profile, runs the fit math, caches one verdict per tab. Never sees a DOM. |
| **Side panel** | `src/sidepanel/` | Shows the answer. Renders verdict, tinted silhouette, per-axis breakdown. Computes nothing. |

```mermaid
flowchart TD
    A[Product page loads] --> B{URL matches<br/>an adapter?}
    B -- no --> Z[Panel shows<br/>not-a-PDP state]
    B -- yes --> C[Adapter extracts<br/>hydration JSON]
    C -- fails --> D{Retryable?}
    D -- yes, &lt;6 attempts --> C
    D -- no --> Y[Panel shows fallback<br/>+ reason code]
    C -- ok --> E[Normalize to<br/>ParsedProduct]
    E --> F[PDP_PARSED message]
    F --> G{Profile stored?}
    G -- no --> H[Cache product,<br/>await profile setup]
    G -- yes --> I[computeFit]
    I --> J[Cache verdict per tab]
    J --> K[VERDICT message]
    K --> L[Panel renders]

    subgraph CS [Content script]
        A
        B
        C
        D
        E
        F
    end
    subgraph SW [Service worker]
        G
        H
        I
        J
        K
    end
    subgraph SP [Side panel]
        L
        Y
        Z
    end
```

---

## The pipeline, stage by stage

Eight stages in actual execution order. Each can only start once the previous hands off.

### Content script

**1 · Injection.** Chrome injects at `document_idle` on the three permitted hosts. The script
announces itself with `[FitCheck] content script v0.7.0 loaded` — the canonical answer to
"which build is actually running here?"

**2 · Watch for navigation.** All three retailers are single-page apps, so a product change may
never trigger a page load. The observer patches `pushState`/`replaceState`, listens for
`popstate`, and polls once a second as a backstop.

**3 · Route to an adapter.** The first adapter whose `matches(url)` returns true wins; no match
means this isn't a product page and the panel is told so.

> **This gate fails silently.** Reject a valid URL here and the panel simply goes blank — no
> error, nothing to debug. That is exactly how v0.6.0 shipped without Myntra order-history
> support. `eval/adapter-matching.test.ts` exists to keep it from happening again.

**4 · Extract.** Each retailer hides its data somewhere different (see below). If extraction
fails because the page hasn't finished rendering, it retries up to six times at 400 ms intervals
— but only for failure modes that further rendering could plausibly fix. Deterministic failures
(an image-only chart) don't retry.

**5 · Normalize.** Three very different shapes collapse into one `ParsedProduct`: identity,
gender, category, garment style, sizes, and per-size measurements. Everything downstream consumes
only this shape, which is why adding a retailer touches no other file.

### Service worker

**6 · Receive and look up the profile.** The parsed product arrives by message; the worker loads
the stored body profile. If there's no profile yet the product is still cached, so the verdict
appears the moment setup finishes.

**7 · Compute the verdict.** Every listed size is scored axis by axis, then one is recommended.
The result is cached per tab so reopening the panel is instant. Editing the profile re-runs the
math for every cached tab at once.

### Side panel

**8 · Render.** Recommended size, a silhouette tinted by verdict, and a per-axis breakdown naming
which dimension will be snug, on-target, or loose. On Myntra order-history URLs it additionally
compares the recommendation against the size actually purchased.

---

## Where each retailer hides its data

| Retailer | Source | Technique | Measurement columns |
|---|---|---|---|
| **Myntra** | `window.__myx` | Brace-counting JSON extraction from an inline script | Both — body chart *and* garment flat |
| **AJIO** | `window.__PRELOADED_STATE__` | Same brace-counter, shared utility | Body chart only |
| **H&M India** | `__NEXT_DATA__` | Pure JSON script tag, plus a transcribed static chart | Body chart from static data; length from the page |

H&M is the awkward one: its real size guide lazy-loads from an API after render, and adapters are
forbidden from making network calls. So the published chart ships as static data in
`src/lib/hm-size-chart.ts` instead.

---

## Inside the fit math

Two paths, depending on what's being worn:

- **Tops & bottoms** — two axes: width and length. Tops additionally pick up waist and hip when
  the chart carries them.
- **Dresses** — four axes: bust, waist, hip, length. A dress can fail at any one independently.

### Ease is the whole trick

A size chart carries two different numbers that most people conflate:

- **Body chart** — "this size is designed for a 38″ chest"
- **Garment flat** — "the garment itself measures 46″ around"

The gap between them is the designer's intent. 2″ is slim-fit; 8″ is oversized. Comparing your
body to the *body chart alone* is what makes naive size tools call an oversized tee "too tight."
FitCheck compares the ease you'd actually get against the ease the cut was designed for.

#### Worked example — oversized tee, size M

| | |
|---|---|
| Body chart says it fits | 38.0″ |
| Garment actually measures | 46.0″ |
| **Designed ease (intent)** | **8.0″ · oversized** |
| Your chest | 40.0″ |
| **Ease you actually get** | **6.0″** |
| **Gap vs intent** | **−2.0″** |

Verdict: **"Slightly closer than intended"** — still comfortably loose, still recommended.

A tool comparing your 40″ chest to the chart's 38″ would have flagged this "too tight" and told
you to size up into a tent.

### When only one column exists

AJIO and H&M publish just the body chart, so the ease is inferred — first from explicit signals in
the product title (`oversized` → 8″, `slim fit` → 1.5″, `relaxed` → 5″), otherwise from a per-style
default calibrated against Indian retail cuts.

**Bottoms skip all of this.** There's no meaningful ease at the waist, and stretch denim is often
negative, so the body chart is compared directly against the body.

### Length is height-relative

Every garment style has a baseline length, anchored to a reference height (5'4″ for women, 5'9″
for men) and adjusted by 0.3″ per inch of difference. A 46″ kurta is knee-length on one person and
mid-calf on another, and the verdict says so.

---

## How a tier gets chosen

Each axis returns its own status. The overall recommendation aggregates them under three rules,
checked in order:

| Tier | Condition |
|---|---|
| **Recommended** | Every axis lands on `perfect` or `good`. Nothing fights the body. |
| **Not recommended** | Any axis is a genuine physical squeeze (severity veto), **or** a *strict majority* of axes are poor. |
| **May work** | Everything else. The bad axis is still named in the headline — the chip just doesn't blare red when most dimensions are fine. |

The severity veto exists because the majority rule alone can't reach "not recommended" on a
two-axis product: one squeezed axis out of two never clears 50%.

Among qualifying sizes, the one with the smallest deviation on the primary axis wins.

---

## When it refuses to answer

A wrong verdict costs more trust than no verdict, so the engine abstains in specific, deliberate
places rather than guessing:

- **No measurements for a size** — that size is dropped from consideration entirely.
- **No length data** — the length axis returns `unknown` and is excluded from the tally, rather
  than comparing an expected value to itself and producing a free green tick.
- **Size chart is an image** — recognized and reported as such. No OCR, no guessing.
- **Gender mismatch** — a men's product against a women's profile produces no verdict, not a bad one.
- **Extraction failed** — the panel shows a fallback and the console carries a specific reason
  code, so a broken selector maps back to one line in one adapter.

This is [FC.13](PM_DECISIONS.md) enforced in code rather than stated as an aspiration.

---

## What never happens

Constraints held throughout the codebase:

- **No network calls.** Nothing in the extension fetches anything, ever. Everything comes from the
  page or ships with the build.
- **No data leaves the device.** Measurements and the local event log live in `chrome.storage.local`
  and are never synced or transmitted.
- **No HTML injection.** Page-derived text renders as text; the extension never writes markup into
  a page or into its own UI.
- **Access limited to three domains.** The extension cannot see any other site.

---

## Known deviation

Stage 8 above describes the *intended* flow. In practice the side panel accepts any tab's verdict
broadcast rather than filtering to the active tab, so with several product tabs open it can display
the wrong product. The `VERDICT` message doesn't carry a tab id, so the panel currently can't
filter. Fixing it means adding the tab id to the message and ignoring non-active tabs.
