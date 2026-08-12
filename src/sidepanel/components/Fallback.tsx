import { useState } from "react";
import { buildReport, record } from "../../lib/analytics";
import type { ExtractionResult, ParsedProduct } from "../../lib/types";

/** Where a copied report goes. A link the user chooses to open, so the
 *  extension still never calls out to the network on its own. */
const REPORT_FORM_URL = "https://forms.gle/5CipZBzmf8nPnw8SA";

interface Props {
  failure?: ExtractionResult;
  /** Set when the adapter DID extract a product but the fit math couldn't
   *  produce a verdict (e.g. chart missing the primary axis). Distinguishing
   *  this from "not on a product page" prevents the misleading "Not on a
   *  product page" copy when the user is clearly on one. */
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
        <p className="fallback-title">Can't compute a fit for this product</p>
        <p className="fallback-body">
          We read the product page but the size chart is missing a measurement
          we need (usually bust, waist, or length). Try a different product.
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
        <p className="fallback-title">Not on a product page</p>
        <p className="fallback-body">
          Open a product on Myntra, Ajio, or H&amp;M India to get a fit verdict.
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
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const [text, setText] = useState("");

  async function onReport() {
    void record({ kind: "fallback_action", action: "report_page" });
    const report = await buildReport({ tabUrl, reason });
    setText(report);
    try {
      await navigator.clipboard.writeText(report);
      setState("copied");
    } catch {
      setState("manual");
    }
  }

  if (state === "copied") {
    return (
      <p className="fallback-note" role="status">
        Copied.{" "}
        <a
          className="report-form-link"
          href={REPORT_FORM_URL}
          target="_blank"
          rel="noreferrer"
        >
          Paste it here
        </a>{" "}
        and I&rsquo;ll test this page.
      </p>
    );
  }

  if (state === "manual") {
    return (
      <div className="fallback-note">
        <p>
          Copy this and paste it{" "}
          <a
            className="report-form-link"
            href={REPORT_FORM_URL}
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
          value={text}
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Bug report to copy"
        />
      </div>
    );
  }

  return (
    <button className="report-link" onClick={() => void onReport()} type="button">
      Copy a report for this page
    </button>
  );
}

function copyFor(reason?: ExtractionResult["reason"]): { title: string; body: string } {
  switch (reason) {
    case "chart_was_image":
      return {
        title: "Couldn't read this size chart",
        body: "This product's size guide is a picture rather than a table, so there are no numbers to read.",
      };
    case "no_size_chart_found":
      return {
        title: "No size chart on this page",
        body: "We couldn't find a size chart for this product, so there is nothing to measure against.",
      };
    case "no_sizes_listed":
      return {
        title: "No sizes available",
        body: "This product doesn't have selectable sizes — could be one-size or sold out.",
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
