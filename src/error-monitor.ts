// JS error monitoring: Sentry (errors only, EU ingest) plus a sanitised
// GoatCounter slug event. No cookies, no PII, no replay/tracing/logs/
// breadcrumbs. A hand-rolled minimal Sentry envelope replaces the full
// Sentry React SDK (v1.12.0 trim: it added ~96KB to the bundle for a
// handful of error events). Only fires on the live hostname, never
// staging/preview/localhost, and the analytics opt-out (skipgc)
// silences both channels. Capped and de-duplicated so a render loop
// cannot flood either service.

const SENTRY_DSN =
  "https://7043b69be40c5a71c330e6feac50097f@o4512661251424256.ingest.de.sentry.io/4512661259223120";
const SENTRY_ENVELOPE_URL =
  "https://o4512661251424256.ingest.de.sentry.io/api/4512661259223120/envelope/" +
  "?sentry_key=7043b69be40c5a71c330e6feac50097f&sentry_version=7";

function sentryAllowed(): boolean {
  return (
    window.location.hostname === "skybluesurvival.co.uk" &&
    !window.location.pathname.includes("/staging/") &&
    window.localStorage.getItem("skipgc") !== "t"
  );
}

type Frame = { filename: string; function: string; lineno?: number; colno?: number };

/** Parse Chrome ("at fn (url:line:col)") and Firefox ("fn@url:line:col")
 * stack lines into Sentry frames, oldest first. Query/hash stripped. */
export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n").slice(1, 21)) {
    const chrome = line.match(/at\s+(.+?)\s+\((.+?):(\d+):(\d+)\)/);
    const firefox = line.match(/^([^@]*)@(.+?):(\d+):(\d+)$/);
    const m = chrome ?? firefox;
    if (!m) continue;
    frames.push({
      filename: m[2].split(/[?#]/)[0],
      function: m[1].trim() || "?",
      lineno: Number(m[3]),
      colno: Number(m[4]),
    });
  }
  return frames.reverse();
}

/** Generic cross-origin "Script error." with no stack (Kevin, 29 Dec
 * 2026): browsers hide the details, usually an extension/third-party
 * script. Still recorded in Sentry (tagged + fingerprinted, level
 * warning) so a spike is visible, but the alert rule can exclude
 * tag generic_script_error=true — real errors with a stack, and any
 * other message, stay level error and alert as before. */
export function isGenericScriptError(raw: unknown): boolean {
  const message = raw instanceof Error ? raw.message : String(raw ?? "");
  if (message.trim() !== "Script error.") return false;
  const stack = raw instanceof Error ? raw.stack : undefined;
  return parseStack(stack).length === 0;
}

/** Minimal Sentry envelope body (header, item header, event). Pure so
 * tests can pin the shape without sending a test error to live. */
export function buildSentryEnvelope(
  raw: unknown,
  pageUrl: string,
  eventId: string,
  timestamp: number,
): string {
  const err = raw instanceof Error ? raw : new Error(String(raw ?? "unknown"));
  const frames = parseStack(err.stack);
  const generic = isGenericScriptError(raw);
  const event = {
    event_id: eventId,
    timestamp,
    platform: "javascript",
    level: generic ? "warning" : "error",
    ...(generic ? { fingerprint: ["generic-script-error"], tags: { generic_script_error: "true" } } : {}),
    environment: "production",
    exception: {
      values: [{
        type: err.name || "Error",
        value: String(err.message || "unknown").slice(0, 500),
        ...(frames.length ? { stacktrace: { frames } } : {}),
      }],
    },
    // Path only: no query, hash, headers, cookies or user data.
    request: { url: pageUrl.split(/[?#]/)[0] },
    sdk: { name: "sky-blue-survival.minimal", version: "1.0.0" },
  };
  return [
    JSON.stringify({ event_id: eventId, sent_at: new Date(timestamp * 1000).toISOString(), dsn: SENTRY_DSN }),
    JSON.stringify({ type: "event" }),
    JSON.stringify(event),
  ].join("\n");
}

function sendToSentry(raw: unknown): void {
  const eventId = crypto.randomUUID().replaceAll("-", "");
  const body = buildSentryEnvelope(raw, window.location.href, eventId, Date.now() / 1000);
  // keepalive so an error during unload still lands; failures ignored.
  void fetch(SENTRY_ENVELOPE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-sentry-envelope" },
    body,
    keepalive: true,
    credentials: "omit",
  }).catch(() => { /* monitoring must never break the page */ });
}

type GoatCounter = { count?: (o: { path: string; event: boolean }) => void };

const sent = new Set<string>();
let attempts = 0;

export function errorSlug(raw: unknown): string {
  const text = raw instanceof Error ? `${raw.name} ${raw.message}` : String(raw ?? "unknown");
  const clean = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " url ")
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " email ")
    .replace(/\d+/g, "#")
    .replace(/[^a-z# ]+/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 8)
    .join("-")
    .slice(0, 64);
  return `js-error-${clean || "unknown"}`;
}

export function reportError(raw: unknown): void {
  try {
    if (typeof window === "undefined") return;
    if (window.location.pathname.includes("/staging/")) return;
    if (window.localStorage.getItem("skipgc") === "t") return;
    if (!sentryAllowed()) return;
    const slug = errorSlug(raw);
    if (sent.has(slug) || sent.size >= 5) return;
    sent.add(slug);
    sendToSentry(raw);
    const sendSlug = () => {
      const gc = (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
      if (gc?.count) gc.count({ path: slug, event: true });
      else if (attempts < 10) {
        attempts += 1;
        window.setTimeout(sendSlug, 1000);
      }
    };
    sendSlug();
  } catch { /* monitoring must never break the page */ }
}

export function installErrorMonitor(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("error", (e) => reportError(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}
