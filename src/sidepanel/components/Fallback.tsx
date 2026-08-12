import { useEffect, useState } from "react";
import { buildReport, record } from "../../lib/analytics";
import type { ExtractionResult, ParsedProduct } from "../../lib/types";

/**
 * The report form, opened prefilled.
 *
 * Google Forms accepts field values as query parameters, so the extension can
 * hand the user a form that is already filled in and let them press Submit.
 * That matters: the extension still sends nothing anywhere. Opening a tab is
 * navigation the user asked for, not a call out to the network, so the rule
 * this product is built on survives intact — and the user sees exactly what is
 * being submitted before it goes.
 */
const REPORT_FORM =
  "https://docs.google.com/forms/d/e/1FAIpQLScX7j0Ak4q_-s-eTzNjC1i4jlGuPNgOxgKQ_p5XLYAbicBQtw/viewform";
const REPORT_FIELD = "entry.1591633300";

/** The forms.gle short link. Only used where there is nothing to prefill: a
 *  shortener drops query parameters on redirect, so it cannot carry the
 *  answer and would open an empty form. */
const REPORT_FORM_SHORT = "https://forms.gle/MQFWVfvbNqT91ikTA";

/** Chrome stops handling very long URLs reliably somewhere above 8k. Stay well
 *  under, and fall back to the empty form plus the clipboard when we exceed it. */
const MAX_URL = 7500;

function prefilledUrl(report: string): string | null {
  const url = `${REPORT_FORM}?usp=pp_url&${REPORT_FIELD}=${encodeURIComponent(report)}`;
  return url.length <= MAX_URL ? url : null;
}

interface Props {
  failure?: ExtractionResult;
  /** Set when the adapter DID extract a product but the fit math couldn't
   *  produce a verdict (e.g. chart missing the primary axis). Distinguishing
   *  this from "no clothing here" prevents that copy showing when the user is
   *  plainly looking at a garment. */
  product?: ParsedProduct;
  /** The page this failure happened on, so a report can name it. */
  tabUrl?: string;
}

export function Fallback({ failure, product, tabUrl }: Props) {
  // Product was extracted but the math returned no verdict. Show a
  // specific message instead of falling through to the "not on a PDP"
  // branch (which would be wrong).
  if (product && (!failure || failure.reason === "no_pdp")) {
    return (
      <div className="fallback">
        <div className="fallback-icon warn" aria-hidden>!</div>
        <p className="fallback-title">Can&rsquo;t work out a fit for this one</p>
        <p className="fallback-body">
          The size chart here is missing a measurement I need, usually bust,
          waist or length. Try another item.
        </p>
        <ReportPage tabUrl={tabUrl} reason={failure?.reason} />
      </div>
    );
  }

  // No failure object means we're not on a supported PDP.
  if (!failure || failure.reason === "no_pdp") {
    return (
      <div className="fallback">
        <div className="fallback-icon" aria-hidden>○</div>
        <p className="fallback-title">No clothing on this page</p>
        <p className="fallback-body">
          Open a shirt, dress, kurta or pair of jeans on Myntra, AJIO or H&amp;M
          India and I&rsquo;ll check the size. Shoes, bags and watches aren&rsquo;t
          sized this way, so those are skipped.
        </p>
      </div>
    );
  }

  // Reason-specific copy.
  const { title, body } = copyFor(failure.reason);

  return (
    <div className="fallback">
      <div className="fallback-icon warn" aria-hidden>!</div>
      <p className="fallback-title">{title}</p>
      <p className="fallback-body">{body}</p>
      <ReportPage tabUrl={tabUrl} reason={failure.reason} />
    </div>
  );
}

/**
 * The report control.
 *
 * The extension never calls out to the network — that rule is the product —
 * so this cannot send anything anywhere. It used to log the click locally and
 * do nothing else, which meant the copy invited people to tap a button that
 * had no effect, on the one screen where we had already failed them.
 *
 * So it copies the report to the clipboard instead, and says so. If the
 * clipboard is unavailable (side panel not focused, permission denied) the
 * text is shown in a selectable box rather than silently failing.
 */
function ReportPage({ tabUrl, reason }: { tabUrl?: string; reason?: string }) {
  // Built on mount so the link has a real href before it is clicked. A button
  // that assembles a URL and then navigates would be two interactions and would
  // lose the browser's own "open in new tab" behaviour.
  const [href, setHref] = useState<string | null>(null);
  const [copied, setCopied] = useState<"idle" | "copied" | "manual">("idle");
  const [full, setFull] = useState("");

  useEffect(() => {
    let alive = true;
    void buildReport({ tabUrl, reason, maxEvents: 10 }).then((short) => {
      if (alive) setHref(prefilledUrl(short) ?? REPORT_FORM);
    });
    return () => {
      alive = false;
    };
  }, [tabUrl, reason]);

  async function onCopyFull() {
    const report = await buildReport({ tabUrl, reason });
    setFull(report);
    try {
      await navigator.clipboard.writeText(report);
      setCopied("copied");
    } catch {
      setCopied("manual");
    }
  }

  return (
    <div className="report-block">
      <a
        className="report-cta"
        href={href ?? REPORT_FORM}
        target="_blank"
        rel="noreferrer"
        onClick={() => void record({ kind: "fallback_action", action: "report_page" })}
      >
        Report this page
      </a>
      <p className="report-help">
        Opens a form that is already filled in. Nothing is sent until you press
        submit.
      </p>

      {copied === "idle" && (
        <button className="report-link" onClick={() => void onCopyFull()} type="button">
          or copy the full report
        </button>
      )}
      {copied === "copied" && (
        <p className="fallback-note" role="status">
          Full report copied.
        </p>
      )}
      {copied === "manual" && (
        <div className="fallback-note">
          <p>
            Copy this and paste it{" "}
            <a
              className="report-form-link"
              href={REPORT_FORM_SHORT}
              target="_blank"
              rel="noreferrer"
            >
              into the form
            </a>
            :
          </p>
          <textarea
            className="report-dump"
            readOnly
            rows={6}
            value={full}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Bug report to copy"
          />
        </div>
      )}
    </div>
  );
}

function copyFor(reason?: ExtractionResult["reason"]): { title: string; body: string } {
  switch (reason) {
    case "chart_was_image":
      return {
        title: "Couldn't read this size chart",
        body: "The size guide here is a picture rather than a table, so there are no numbers to read.",
      };
    case "no_size_chart_found":
      return {
        title: "No size chart on this page",
        body: "There is no size chart on this page, so there is nothing to measure against.",
      };
    case "no_sizes_listed":
      return {
        title: "No sizes available",
        body: "This item has no sizes to choose from. It could be one-size, or sold out.",
      };
    case "unsupported_units":
      return {
        title: "Unfamiliar size format",
        body: "We couldn't interpret the units in this size chart.",
      };
    case "selectors_failed":
      return {
        title: "Couldn't read the page",
        body: "This page is laid out in a way we don't handle yet.",
      };
    // A dress needs a hip measurement and the profile hasn't got one. The user
    // can fix this themselves in about ten seconds, so say that rather than
    // showing them the generic error.
    case "no_hip_profile":
      return {
        title: "Add your hip measurement",
        body: "This is a dress, so we size it on hip as well as bust. Add your hip measurement to your fit profile and this page will work.",
      };
    default:
      return {
        title: "Something went wrong",
        body: "We couldn't compute a verdict for this page.",
      };
  }
}
