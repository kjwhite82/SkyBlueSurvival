// Privacy-friendly JS error monitoring via GoatCounter events (£0, no new
// account, no cookies). Only a sanitised error slug is sent: no stack, no
// URL query, no user data, no free text beyond the error name + first words
// of the message with digits/emails/URLs stripped. Capped per session and
// de-duplicated so a render loop cannot flood analytics. Staging (path
// containing /staging/) is excluded so test errors never pollute live data.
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
    const slug = errorSlug(raw);
    if (sent.has(slug) || sent.size >= 5) return;
    const gc = (window as unknown as { goatcounter?: GoatCounter }).goatcounter;
    if (gc?.count) {
      gc.count({ path: slug, event: true });
      sent.add(slug);
    } else if (attempts < 10) {
      // GoatCounter loads async; retry briefly, then give up silently.
      attempts += 1;
      window.setTimeout(() => reportError(raw), 1000);
    }
  } catch { /* monitoring must never break the page */ }
}

export function installErrorMonitor(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("error", (e) => reportError(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}
