// JS error monitoring: Sentry (errors only, EU ingest) plus a sanitised
// GoatCounter slug event. No cookies, no PII (dataCollection all off, request
// data scrubbed in beforeSend), no replay/tracing/logs/breadcrumbs.
// Sentry only initialises on the live hostname, never staging/preview/
// localhost, and the analytics opt-out (skipgc) silences both channels.
// Capped and de-duplicated so a render loop cannot flood either service.
import * as Sentry from "@sentry/react";

const SENTRY_DSN =
  "https://7043b69be40c5a71c330e6feac50097f@o4512661251424256.ingest.de.sentry.io/4512661259223120";

let sentryReady = false;

function sentryAllowed(): boolean {
  return (
    window.location.hostname === "skybluesurvival.co.uk" &&
    !window.location.pathname.includes("/staging/") &&
    window.localStorage.getItem("skipgc") !== "t"
  );
}

function initSentry(): void {
  if (sentryReady || !sentryAllowed()) return;
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: "production",
    // v11 replacement for sendDefaultPii:false — collect nothing personal.
    dataCollection: {
      userInfo: false, cookies: false, httpHeaders: false, httpBodies: [],
      urlQueryParams: false, graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false, queues: false,
      stackFrameVariables: false, frameContextLines: 0,
    },
    tracesSampleRate: 0,
    sampleRate: 1.0,
    integrations: [],
    beforeSend(event) {
      delete event.user;
      delete event.breadcrumbs;
      if (event.request) {
        event.request = { url: event.request.url?.split(/[?#]/)[0] };
      }
      return event;
    },
  });
  sentryReady = true;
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
    // Analytics opt-out (skipgc) also silences error events from
    // Kevin/Hugo browsers; real visitors are unaffected.
    if (window.localStorage.getItem("skipgc") === "t") return;
    if (!sentryAllowed()) return;
    const slug = errorSlug(raw);
    if (sent.has(slug) || sent.size >= 5) return;
    initSentry();
    if (sentryReady) Sentry.captureException(raw instanceof Error ? raw : new Error(String(raw ?? "unknown")));
    sent.add(slug);
    const sendSlug = () => {
      const gc = (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
      if (gc?.count) gc.count({ path: slug, event: true });
      else if (attempts < 10) {
        // GoatCounter loads async; retry the slug only, never Sentry.
        attempts += 1;
        window.setTimeout(sendSlug, 1000);
      }
    };
    sendSlug();
  } catch { /* monitoring must never break the page */ }
}

export function installErrorMonitor(): void {
  if (typeof window === "undefined") return;
  try { initSentry(); } catch { /* monitoring must never break the page */ }
  window.addEventListener("error", (e) => reportError(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}
