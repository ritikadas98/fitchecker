/**
 * Local-only event log. Writes to chrome.storage.local as a ring buffer.
 *
 * Why local-only for v1: avoids needing a server, an analytics vendor, or
 * a privacy policy review before we have any users. When we ship publicly,
 * swap the `record` implementation to Plausible/PostHog without changing
 * call sites.
 *
 * Events are intentionally low-cardinality. The fields here become the
 * dimensions in the metrics table in the PRD.
 */

const KEY = "events";
const MAX_EVENTS = 1000;

export type Event =
  | { kind: "extraction_attempted"; site: string; ok: boolean; reason?: string; ts: string }
  | { kind: "verdict_shown"; site: string; recommendedSize: string; status: string; ts: string }
  | { kind: "size_overridden"; site: string; recommendedSize: string; chosenSize: string; ts: string }
  | { kind: "profile_completed"; ts: string }
  | { kind: "fallback_action"; action: "open_chart" | "manual_entry" | "report_page"; ts: string }
  // User reporting back whether a size actually fit. Override tells us they
  // disagreed with the recommendation at purchase time; this is the cleaner
  // accuracy signal — did the verdict survive contact with reality?
  | {
      kind: "fit_outcome";
      site: string;
      size: string;
      outcome: "fit" | "too_tight" | "too_loose";
      recommendedSize?: string;
      ts: string;
    };

// Distribute Omit/Partial across the discriminated union so each arm keeps its own keys.
type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;
export type EventInput = DistributiveOmit<Event, "ts"> & { ts?: string };

export async function record(event: EventInput): Promise<void> {
  const ts = event.ts ?? new Date().toISOString();
  const stored = await chrome.storage.local.get(KEY);
  const events: Event[] = (stored[KEY] as Event[] | undefined) ?? [];
  events.push({ ...event, ts } as Event);
  // Ring buffer — trim oldest if over capacity.
  const trimmed = events.length > MAX_EVENTS ? events.slice(events.length - MAX_EVENTS) : events;
  await chrome.storage.local.set({ [KEY]: trimmed });
}

export async function readEvents(): Promise<Event[]> {
  const stored = await chrome.storage.local.get(KEY);
  return (stored[KEY] as Event[] | undefined) ?? [];
}

export async function clearEvents(): Promise<void> {
  await chrome.storage.local.remove(KEY);
}

/**
 * Build a plain-text bug report the user can paste somewhere.
 *
 * The extension never calls out to the network, which is the whole point of it,
 * so a "report this page" button cannot send anything. This is the honest
 * version: assemble what we know, hand it to the user, and let them decide
 * whether to pass it on.
 *
 * Deliberately contains no body measurements. Events carry sizes and outcomes,
 * never the profile, so a user can paste this without sharing their bust or
 * waist. Capped at the last 50 events so it stays pasteable.
 */
export async function buildReport(context?: {
  tabUrl?: string;
  reason?: string;
  /** How many recent events to include. Kept small for the prefilled-form URL,
   *  which stops being reliable past roughly 8,000 characters. */
  maxEvents?: number;
}): Promise<string> {
  const events = await readEvents();
  const keep = context?.maxEvents ?? 50;
  return JSON.stringify(
    {
      fitcheck: chrome.runtime.getManifest().version,
      generatedAt: new Date().toISOString(),
      page: context?.tabUrl ?? "unknown",
      failedBecause: context?.reason ?? null,
      recentEvents: events.slice(-keep),
    },
    null,
    keep <= 10 ? 0 : 2, // drop the pretty-printing when it has to fit in a URL
  );
}
