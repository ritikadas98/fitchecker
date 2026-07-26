/**
 * Adapter URL-matching regression suite.
 *
 * `SiteAdapter.matches()` is the very first gate in the pipeline: if it
 * returns false, `adapterFor()` yields null, the content script reports
 * `no_pdp`, and the side panel renders its not-a-PDP state. From the
 * user's side that looks identical to the extension being broken — a
 * blank panel, no error, nothing in the UI to debug.
 *
 * That is exactly how the v0.6.0 release shipped without Myntra
 * order-history support: the fit math was fine, the adapter parsing was
 * fine, but `matches()` rejected the URL before either one ran. The
 * golden-set suite in run.test.ts could not catch it, because it feeds
 * hand-transcribed fixtures straight into computeFit and never exercises
 * an adapter or a URL.
 *
 * These cases are real URL shapes, kept deliberately cheap: no network,
 * no DOM, no fixtures. Pure string-in / boolean-out.
 */
import { describe, expect, it } from "vitest";
import { adapterFor, adapters } from "../src/content/adapters";

/** Expected adapter site, or null when no adapter should claim the URL. */
type Expected = "myntra" | "ajio" | "hm" | null;

const CASES: Array<{ url: string; expect: Expected; why: string }> = [
  // --- Myntra: canonical PDP -------------------------------------------
  {
    url: "https://www.myntra.com/tshirts/nobero/nobero-men-solid-polo-collar-cotton-t-shirt/34251695/buy",
    expect: "myntra",
    why: "canonical PDP, path ends /<id>/buy",
  },
  {
    url: "https://www.myntra.com/tshirts/flying+machine/flying-machine-drop-shoulder-t-shirt/36008882/buy/",
    expect: "myntra",
    why: "canonical PDP with trailing slash",
  },

  // --- Myntra: order-history PDP ---------------------------------------
  // Path is just /<id>; the order metadata rides in the query string.
  // Myntra serves the same window.__myx.pdpData hydration here, and the
  // `size=` param is what powers the "matches your previous order"
  // callout. Regressing any of these silently kills that feature.
  {
    url: "https://www.myntra.com/15873784?skuId=50750622&sellerPartnerId=14768&orderDate=1647808946000&orderId=4588690205&productName=Dennis%20Lingo%20Men%20Green%20Casual%20Shirt&itemId=8770797576&orderStatusName=Delivered&size=38",
    expect: "myntra",
    why: "order-history PDP (top) — /<id> + orderId",
  },
  {
    url: "https://www.myntra.com/39685994?skuId=126745724&orderId=5922001146&orderStatusName=Delivered&size=30",
    expect: "myntra",
    why: "order-history PDP (bottom) — /<id> + orderId",
  },
  {
    url: "https://www.myntra.com/7288105?skuId=31583282&orderId=4588690205&productName=HERE%26NOW%20Men%20Maroon%20Cotton%20Casual%20Shirt&size=38",
    expect: "myntra",
    why: "order-history PDP with an escaped ampersand in productName",
  },

  // --- Myntra: things that must NOT match -------------------------------
  {
    url: "https://www.myntra.com/15873784",
    expect: null,
    why: "bare /<id> without orderId is not a recognized PDP shape",
  },
  {
    url: "https://www.myntra.com/men-tshirts",
    expect: null,
    why: "category listing page — ships searchData, no pdpData",
  },
  {
    url: "https://www.myntra.com/my/orders",
    expect: null,
    why: "orders list page, not a product page",
  },

  // --- AJIO --------------------------------------------------------------
  {
    url: "https://www.ajio.com/levis-women-straight-fit-high-rise-jeans/p/463136459_blue",
    expect: "ajio",
    why: "AJIO PDP — /p/<id>",
  },
  {
    url: "https://www.ajio.com/s/women-clothing",
    expect: null,
    why: "AJIO listing page",
  },

  // --- H&M India ---------------------------------------------------------
  {
    url: "https://www2.hm.com/en_in/productpage.1227154001.html",
    expect: "hm",
    why: "H&M PDP — productpage.<id>.html",
  },
  {
    url: "https://www2.hm.com/en_in/women/products/dresses.html",
    expect: null,
    why: "H&M category page",
  },

  // --- Cross-retailer / malformed ---------------------------------------
  {
    url: "https://www.westside.com/products/some-top",
    expect: null,
    why: "unsupported retailer (see README: Westside scope-out)",
  },
  {
    url: "not a url at all",
    expect: null,
    why: "malformed input must be swallowed, not thrown",
  },
];

describe("adapters · URL matching", () => {
  for (const c of CASES) {
    const label = c.expect ?? "no adapter";
    it(`${label} ← ${c.why}`, () => {
      const adapter = adapterFor(c.url);
      expect(adapter?.site ?? null, c.url).toBe(c.expect);
    });
  }

  it("no URL is claimed by more than one adapter", () => {
    // Overlapping matchers would make routing depend on registry order,
    // turning "add a retailer" into a silent hazard for existing ones.
    for (const c of CASES) {
      const claimants = adapters.filter((a) => a.matches(c.url)).map((a) => a.site);
      expect(claimants.length, `${c.url} claimed by [${claimants.join(", ")}]`)
        .toBeLessThanOrEqual(1);
    }
  });
});
