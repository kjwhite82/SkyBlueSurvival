import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import {
  MONTHS, PUNDIT_SENTIMENTS, blendedXPts, bookiesFair,
  cleanSourceLabel, computedVerdict, DISTRIBUTION_BANDS, distributionBand, distributionThreshold, distributionWindow, latestKicker, latestKickerLabel, isRumourStory, fanHeadline, fanTeamName, isLocalPundit, countdownState, cushionBarModel, cushionTileModel, gamesLeftTileModel, gamesLeftExtraModel, positionTileModel, rivalBarFill, daysUntilFixture, fanVoice, formXPts,
  formatFixtureOdds, impliedPct, isSixPointer, marketXPts, matchweekTiming, ordinal, sortStatsRows, statsTileModel,
  effectiveNextFixture, frequencyLine, heroGameweekFocus, fixturesCollapseLabel, fixturesExpandLabel, latestBattleItems, latestStoryShirtTeam, matchweekPhase, weekendProgress, pctWhole, sortRootingFixtures, parseDateLabel, punditArc, punditDateLabel, punditFlip, punditOutletLabel, punditTime, effectiveWanted, resultImpact, resultOutcomeLabel, rootingSide, rootingWanted, roundVerdictHeadline, scrapTeams, shareCardModel, shortTeam, shortTeamNamesInText, noOrphanHeadline, simulateSteps,
  shirtColours, survivalColour, transferWindowCountdown, transferWindowModel, swingSignificance, sparklineModel, sortRivals, formPoints, weekendCushionLine, weekendResultVerdict, type RivalLens, type Fixture, type Pundit, type Result,
  type ShareCardModel, type SimJob, type SimKey, type SimRequest, type SimResponse, type SimResult, type Snapshot, type StatsSortDirection, type StatsSortKey, type StatsTileModel, type TransferWindowModel, type WeekendRound,
} from "./lib";

// Baked in by build.mjs (content-hashed worker URL); absent in tests/dev.
declare const __SIM_WORKER_PATH__: string | undefined;
const SIM_WORKER_PATH =
  typeof __SIM_WORKER_PATH__ !== "undefined" ? __SIM_WORKER_PATH__ : "./assets/sim-worker.js";

/** Pending site-model figure: same glyph count as "55.4%", so panels
 * keep their exact height while the simulation runs — no layout shift,
 * and no borrowed Opta number dressed up as the model's. */
const PENDING_PCT = "––.–%";
const pct1 = (value: number | null | undefined) =>
  value == null ? PENDING_PCT : `${value.toFixed(1)}%`;

const onStaging = typeof window !== "undefined" && window.location.pathname.includes("/staging/");
// Share-card canvas keeps the full PNG (drawn at 131x168 on a 1080px
// card, fetched only when the card opens). The hero uses responsive
// WebP (v1.5.8): 160w phone/tablet, 352w desktop, ~6.6/16KB instead
// of the 512px/127KB PNG at 44-137px display width. Literal paths
// (not a template base) so make-preview can inline them.
const badgeUrl = onStaging ? "../assets/badge.png" : "./assets/badge.png";
const badge160 = onStaging ? "../assets/badge-160.webp" : "./assets/badge-160.webp";
const badge352 = onStaging ? "../assets/badge-352.webp" : "./assets/badge-352.webp";
const badgeSrcSet = `${badge160} 160w, ${badge352} 352w`;
const X_FOLLOW_URL = "https://x.com/skybluesurvival?utm_source=site&utm_medium=share&utm_campaign=follow";
const KOFI_URL = "https://ko-fi.com/skybluesurvival";

const SafeAreaTopScrim = (_: { backgroundColor?: string }) => null;
const RefreshStatusLine = ({ status }: { status: unknown; text?: unknown }) => {
  const st = status as { error?: string | null; late?: boolean } | null;
  return <span>{st?.error ? "last refresh failed — showing last good data" : st?.late ? "refresh overdue — showing last good data" : ""}</span>;
};
// Honest freshness (Kevin, 27 Dec 2026): "last checked" advances on
// every scheduled full check; "last change" only when data actually
// changed. Europe/London always, today/yesterday explicit.
function freshnessLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const tz = "Europe/London";
  const day = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const time = date.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const today = day(new Date());
  const yesterday = day(new Date(Date.now() - 86_400_000));
  if (day(date) === today) return `today ${time}`;
  if (day(date) === yesterday) return `yesterday ${time}`;
  return `${date.toLocaleDateString("en-GB", { timeZone: tz, day: "numeric", month: "short" })} ${time}`;
}

// Privacy-friendly GoatCounter events: no cookies, no personal data.
// Guarded so the site works if analytics is blocked/absent.
function track(event: string) {
  try {
    // Respect the analytics opt-out (analytics-opt-out.html sets
    // GoatCounter's skipgc flag) for custom events too, not just
    // pageviews — Kevin/Hugo testing must never pollute the stats.
    if (window.localStorage.getItem("skipgc") === "t") return;
    const gc = (window as unknown as { goatcounter?: { count?: (o: { path: string; event: boolean }) => void } }).goatcounter;
    gc?.count?.({ path: event, event: true });
  } catch { /* analytics must never break the page */ }
}

/** One inline-SVG icon set for pills/filters (UI17 #15): same 1.9
 * stroke as section icons, no OS-font glyphs (arrows/home/ball/star). */
type InlineIconName = "up" | "down" | "sideways" | "dot" | "home" | "ball" | "star" | "chevron-down" | "chevron-up" | "eye" | "pressure" | "shield" | "swap" | "injury" | "thumbs-up" | "worried" | "thumbs-down";
const INLINE_ICON_PATHS: Record<InlineIconName, ReactNode> = {
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  down: <path d="M12 5v14M19 12l-7 7-7-7" />,
  sideways: <path d="M5 12h14M12 5l7 7-7 7" />,
  dot: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
  home: <path d="M3 11l9-8 9 8M5 10v10h14V10" />,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M12 7l3 2.2-1.1 3.6h-3.8L9 9.2z" /></>,
  star: <path d="M12 3l2.2 5.3L20 9l-4.2 3.9 1.1 5.8L12 15.8l-4.9 2.9 1.1-5.8L4 9l5.8-.7z" />,
  "chevron-down": <path d="M5 9l7 7 7-7" />,
  "chevron-up": <path d="M5 15l7-7 7 7" />,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  pressure: <><path d="M4 14a8 8 0 1 1 16 0" /><path d="M12 14l4-5" /><path d="M3 18h18" /></>,
  shield: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />,
  swap: <path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4" />,
  injury: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  "thumbs-up": <path d="M7 11v9H4v-9zM7 11l4-7c1.5 0 2.5 1 2.3 2.5L12.5 10H20l-1.2 8.2A2 2 0 0 1 16.8 20H7" />,
  worried: <><circle cx="12" cy="12" r="9" /><path d="M8.5 16.5c1-1.2 2.2-1.8 3.5-1.8s2.5.6 3.5 1.8M8.5 9.5h.01M15.5 9.5h.01" /></>,
  "thumbs-down": <path d="M17 13V4h3v9zM17 13l-4 7c-1.5 0-2.5-1-2.3-2.5l.8-3.5H4l1.2-8.2A2 2 0 0 1 7.2 4H17" />,
};
/** Pundit background tags read as tags, not sentences (Kevin,
 * 24 Dec 2026): capitalise each word, keeping acronyms (PL) and
 * numbers as written. */
function capitaliseTag(tag: string): string {
  return tag.split(" ").map((w) =>
    /^[A-Z]{2,}$/.test(w.replace(/[^A-Za-z]/g, "")) || /\d/.test(w)
      ? w
      : w.charAt(0).toUpperCase() + w.slice(1),
  ).join(" ");
}
const PUNDIT_ICONS: Record<string, InlineIconName> = {
  backing: "thumbs-up", worried: "worried", "writing-off": "thumbs-down",
};
/** Floating collapse pill (Kevin, 24-25 Dec 2026): once a Latest/Pundits/Fixtures
 * list is expanded and the reader has scrolled into it, a small
 * pill stays reachable at the bottom instead of forcing a scroll
 * to the end. It hides again near the section top/bottom (where
 * the normal button is) so it never covers the end of the list. */
function FloatingShowFewer({ sectionId, expanded, onCollapse, label, text = "Show fewer" }: {
  sectionId: string; expanded: boolean; onCollapse: () => void; label: string; text?: string;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!expanded) { setShow(false); return; }
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = document.getElementById(sectionId);
      if (!el) { setShow(false); return; }
      const r = el.getBoundingClientRect();
      // In the expanded list: section top scrolled past, and its
      // bottom (with the normal Show fewer) not yet on screen.
      setShow(r.top < -240 && r.bottom > window.innerHeight + 120);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [expanded, sectionId]);
  if (!expanded || !show) return null;
  return (
    <button
      type="button"
      data-floating-show-fewer={sectionId}
      aria-label={label}
      onClick={() => {
        onCollapse();
        document.getElementById(sectionId)?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
          block: "start",
        });
      }}
      className="fixed bottom-5 left-1/2 z-30 flex min-h-11 -translate-x-1/2 items-center gap-1.5 pill px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
      style={{ background: "rgba(8,34,61,0.95)", boxShadow: "inset 0 0 0 1px var(--sky), var(--shadow-pop)" }}
    >
      {text} <InlineIcon name="chevron-up" />
    </button>
  );
}
function InlineIcon({ name }: { name: InlineIconName }) {
  return (
    <svg aria-hidden="true" data-inline-icon={name} viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{INLINE_ICON_PATHS[name]}</svg>
  );
}
/** Muted generic shirt beside club names (Kevin picked preview B,
 * 24 Dec 2026, then opponent-only option A for Fixtures, Simulator
 * and next-fixture spots): 24px, desaturated, decorative only.
 * Broad colours/patterns from lib.ts; no crests or kit details. */
function ShirtIcon({ team, context = "rival" }: { team: string; context?: string }) {
  const colours = shirtColours(team);
  const clipId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const outline = "M14 4 L22 2 Q24 6 26 2 L34 4 L42 13 L35 17 L35 42 L13 42 L13 17 L6 13 Z";
  return (
    <span data-shirt-icon={team} data-shirt-context={context} data-shirt-pattern={colours.pattern} aria-hidden="true" className="grid shrink-0 place-items-center">
      <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="block h-[22px] w-[22px] [filter:saturate(0.55)_brightness(1.08)] sm:h-6 sm:w-6">
        <defs><clipPath id={clipId}><path d={outline} /></clipPath></defs>
        <path d={outline} fill={colours.body} />
        <g clipPath={`url(#${clipId})`}>
          {colours.pattern === "stripes" ? <><rect x="13" y="0" width="4" height="48" fill={colours.accent} /><rect x="21" y="0" width="4" height="48" fill={colours.accent} /><rect x="29" y="0" width="4" height="48" fill={colours.accent} /></> : null}
          {colours.pattern === "halves" ? <rect x="24" y="0" width="24" height="48" fill={colours.accent} /> : null}
          {colours.pattern === "sleeves" ? <><path d="M14 4 L6 13 L13 17 L13 8 Z" fill={colours.accent} /><path d="M34 4 L42 13 L35 17 L35 8 Z" fill={colours.accent} /></> : null}
        </g>
        <path d={outline} fill="none" stroke="rgba(255,255,255,.45)" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M20.5 2.6 Q24 6.4 27.5 2.6" fill="none" stroke="rgba(7,24,44,.35)" strokeWidth="1.6" />
      </svg>
    </span>
  );
}
function HighlightedVerdict({ text }: { text: string }) {
  const parts = text.split(/(\d+(?:\.\d+)?%|\d+\/\d+)/g);
  return (
    <>
      {parts.map((part, i) => {
        const pct = part.match(/^(\d+(?:\.\d+)?)%$/);
        const odds = part.match(/^(\d+)\/(\d+)$/);
        if (!pct && !odds) return <span key={i}>{part}</span>;
        let survival: number;
        if (odds) {
          // Verdict odds are always the price on us going down.
          survival = 100 - impliedPct(part);
        } else {
          const value = Number(pct![1]);
          const after = (parts[i + 1] ?? "").slice(0, 48).toLowerCase();
          const before = (parts[i - 1] ?? "").slice(-48).toLowerCase();
          const relegation =
            /go(ing)? down|relegat|drop/.test(after) && !/stay|surviv|safe/.test(after);
          const relegationBefore = /relegat|going down/.test(before) && !/stay|surviv/.test(before);
          survival = relegation || relegationBefore ? 100 - value : value;
        }
        const c = survivalColour(survival);
        return (
          <strong
            key={i}
            className="whitespace-nowrap font-[family-name:var(--font-display)] font-black tracking-tight"
            style={{ color: c.text }}
          >
            {part}
          </strong>
        );
      })}
    </>
  );
}

/**
 * Live countdown in the hero next-fixture tile: ticks every second to
 * kick-off, flips to matchday on the day, "Live now" after kick-off,
 * then result-pending until the hourly refresh rolls to the next game.
 * Ticking text is aria-hidden (a screen reader announcing every second
 * helps nobody); the fixture label above it carries the facts.
 */
function NextFixtureCountdown({ date, kickoff }: { date?: string; kickoff?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const state = countdownState(date, kickoff, now);
  if (!state) return null;
  if (!state.units) {
    return (
      <p
        aria-hidden="true"
        data-countdown-phase={state.phase}
        className={`mt-2.5 rounded-lg border px-2 py-2 text-center font-[family-name:var(--font-display)] text-base font-black leading-snug tracking-tight sm:text-lg ${
          state.phase === "live"
            ? "border-[#7ee2a8]/60 bg-[rgba(126,226,168,0.12)] text-[#7ee2a8]"
            : "border-[var(--sky)]/60 bg-[var(--sky-16)] text-[var(--sky)]"
        }`}
      >
        {state.text}
      </p>
    );
  }
  return (
    <div aria-hidden="true" data-countdown-phase={state.phase} className="mt-2 border-t border-[var(--border)] pt-2">
      {state.phase === "matchday" && (
        <p data-matchday-pill className="mb-1.5 inline-flex items-center gap-1.5 pill bg-[var(--sky)] px-2 py-0.5 text-xs font-black uppercase tracking-[0.14em] text-[#07182c]">
          <span className="h-2 w-2 shrink-0 pill bg-[#07182c]" />
          Matchday
        </p>
      )}
      <div className="grid grid-cols-4 gap-0.5 sm:gap-1.5">
        {state.units.map((unit) => (
          <div
            key={unit.label}
            className="min-w-0 overflow-hidden rounded-xl border border-[var(--sky)]/70 bg-[linear-gradient(180deg,var(--sky-16),rgba(3,18,36,0.55)_55%)] px-0 py-1.5 text-center sm:px-0.5"
          >
            <p className="font-[family-name:var(--font-display)] text-lg font-black leading-none tracking-tighter tabular-nums text-white sm:text-2xl">
              {unit.value}
            </p>
            <p className="mt-1 border-t border-[var(--border)] pt-1 text-xs font-semibold uppercase leading-none tracking-[0.14em] text-[var(--hero-dim)]">
              {unit.label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Hero survival metrics: all three estimates as equal rows (Kevin,
 * 26 Dec 2026 — Opta was oversized and percentages ragged). Same
 * type size, aligned right, same bar height; colour-coded on the
 * red-amber-green survival scale.
 */
function HeroMetrics({
  opta,
  model,
  bookies,
  variant,
  deltaPp,
  deltaLabel,
}: {
  opta: number;
  model: number | null;
  bookies: number;
  variant: "desktop" | "mobile";
  deltaPp?: number | null;
  deltaLabel?: string;
}) {
  const rows = [
    { name: "Opta", value: opta, headline: true },
    { name: "Site model", value: model, headline: false },
    { name: "Bookmakers", value: bookies, headline: false },
  ];
  return (
    <div aria-label="Our survival chance by estimate">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--hero-dim)]">
        Our survival chance
      </p>
      <div data-hero-metrics className="mt-2.5 space-y-3">
        {rows.map((row) => {
          const pending = row.value == null;
          const colour = survivalColour(row.value ?? 50);
          return (
            <div key={row.name}>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--hero-dim)]">
                  {row.name}
                </span>
                <span
                  data-hero-metric-value
                  className={`min-w-[4.5rem] text-right font-[family-name:var(--font-display)] font-black leading-none tracking-tighter ${variant === "desktop" ? "text-4xl" : "text-3xl"}`}
                  style={pending
                    ? { color: "var(--dim)" }
                    : {
                        color: colour.text,
                        }}
                >
                  {pending ? "––" : Math.round(row.value!)}
                  <span className="text-[0.62em]">%</span>
                </span>
              </div>
              <div
                className="mt-1.5 h-2 overflow-hidden pill bg-[var(--white-14)]"
                role="img"
                aria-label={pending ? `${row.name} survival chance: calculating` : `${row.name} survival chance: ${Math.round(row.value!)} percent`}
              >
                <div
                  className="h-full pill"
                  style={{
                    width: `${Math.min(100, Math.max(0, row.value ?? 0))}%`,
                    background: colour.text,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p data-hero-frequency className={`mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm font-semibold leading-snug text-white ${variant === "mobile" ? "justify-center text-center" : ""}`}>
        {frequencyLine(opta)}
        {deltaPp != null && Math.abs(deltaPp) >= 0.05 ? (
          <span
            data-hero-delta
            title={`${deltaPp > 0 ? "Up" : "Down"} ${Math.abs(deltaPp).toFixed(1)} percentage points${deltaLabel ? ` since ${deltaLabel}` : ""}`}
            aria-label={`${deltaPp > 0 ? "Up" : "Down"} ${Math.abs(deltaPp).toFixed(1)} percentage points${deltaLabel ? ` since ${deltaLabel}` : ""}`}
            className="inline-flex items-center gap-1 pill border border-[var(--border)] bg-[var(--white-08)] px-2 py-0.5 align-middle text-xs font-semibold uppercase tracking-wide text-[var(--sky)]"
          >
            <InlineIcon name={deltaPp > 0 ? "up" : "down"} />
            {deltaPp > 0 ? "Up" : "Down"} {Math.abs(deltaPp).toFixed(1)}%{deltaLabel ? ` since ${deltaLabel.replace(/^after\s+/i, "")}` : ""}
          </span>
        ) : null}
      </p>
    </div>
  );
}


/**
 * Share card: one tap turns the live hero numbers into a portrait PNG
 * (1080×1350, feeds well on WhatsApp / X / Reddit) drawn on a canvas
 * from the same snapshot figures as the page — no server, no stale
 * image. The modal previews the exact image; Share uses the phone
 * share sheet with the file attached where supported, Download is the
 * desktop/fallback route. Deep link: #share opens it straight away.
 */
async function drawShareCard(card: ShareCardModel): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const PAD = 72;
  try {
    await Promise.all([
      document.fonts.load('900 64px Archivo'),
      document.fonts.load('800 28px Archivo'),
    ]);
  } catch { /* fallback fonts still draw a clean card */ }
  const badge = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = badgeUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  const display = (px: number) => `900 ${px}px Archivo, "Arial Narrow", system-ui, sans-serif`;
  const sans = (px: number, weight = 600) => `${weight} ${px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  const spaced = (px: string) => {
    (ctx as unknown as { letterSpacing?: string }).letterSpacing = px;
  };
  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  const wrap = (text: string, maxWidth: number): string[] => {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = trial;
      }
    }
    if (line) lines.push(line);
    return lines;
  };

  // Background: navy gradient, sky glow, diagonal energy lines, frame.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0d3054");
  bg.addColorStop(1, "#05182b");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W - 60, -40, 40, W - 60, -40, 640);
  glow.addColorStop(0, "rgba(108,180,228,0.45)");
  glow.addColorStop(1, "rgba(108,180,228,0.08)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = "rgba(108,180,228,0.08)";
  ctx.lineWidth = 3;
  for (let x = -H; x < W; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + H * 0.45, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(108,180,228,0.45)";
  ctx.lineWidth = 2;
  roundRect(28, 28, W - 56, H - 56, 36);
  ctx.stroke();

  // Header: badge + season eyebrow + two-line title.
  if (badge) ctx.drawImage(badge, PAD, 62, 131, 168);
  const titleX = badge ? PAD + 164 : PAD;
  // Share-card text is centred (Kevin, 24 Dec 2026): header centred
  // in the space beside the badge, everything below centred on W/2.
  const headerX = (titleX + (W - PAD)) / 2;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#6cb4e4";
  ctx.font = sans(27, 800);
  spaced("4px");
  ctx.fillText(`${card.season} · the scrap`.toUpperCase(), headerX, 108);
  spaced("0px");
  ctx.font = display(63);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("COVENTRY CITY", headerX, 178);
  ctx.fillStyle = "#6cb4e4";
  ctx.shadowColor = "rgba(108,180,228,0.45)";
  ctx.shadowBlur = 26;
  ctx.fillText("SURVIVAL TRACKER", headerX, 246);
  ctx.shadowBlur = 0;

  // Verdict lead, wrapped; shrink a step if it runs past three lines.
  ctx.fillStyle = "#ffffff";
  let verdictPx = 58;
  ctx.font = display(verdictPx);
  let verdictLines = wrap(card.lead, W - PAD * 2);
  if (verdictLines.length > 3) {
    verdictPx = 48;
    ctx.font = display(verdictPx);
    verdictLines = wrap(card.lead, W - PAD * 2);
  }
  verdictLines.slice(0, 3).forEach((line, i) => {
    ctx.fillText(line, W / 2, 348 + i * (verdictPx + 12));
  });
  // Punchy strap in sky under the lead, clear of the metrics panel
  // (panelY 540) whether the lead runs to one, two or three lines.
  const strapY = Math.min(
    348 + Math.min(verdictLines.length, 3) * (verdictPx + 12) + 4,
    512,
  );
  ctx.fillStyle = "#6cb4e4";
  ctx.font = sans(36, 800);
  if (ctx.measureText(card.strap).width > W - PAD * 2) ctx.font = sans(31, 800);
  ctx.fillText(card.strap, W / 2, strapY);

  // Metrics panel: Opta headline with bar, model + bookies beneath.
  const panelY = 540;
  const panelH = 396;
  ctx.fillStyle = "rgba(108,180,228,0.16)";
  roundRect(PAD, panelY, W - PAD * 2, panelH, 28);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const innerX = PAD + 40;
  const innerW = W - PAD * 2 - 80;
  ctx.fillStyle = "#c4def2";
  ctx.font = sans(27, 800);
  spaced("4px");
  ctx.fillText(card.chanceHeading.toUpperCase(), W / 2, panelY + 58);
  spaced("0px");
  const optaColour = survivalColour(card.optaValue);
  // No "Opta's call" label: the heading above already says Opta back
  // us (or say we're in trouble), so it just duplicated. Headline
  // moved up to close the gap the label left.
  ctx.font = display(148);
  ctx.fillStyle = optaColour.text;
  ctx.shadowColor = optaColour.glow;
  ctx.shadowBlur = 38;
  ctx.fillText(card.optaPct, W / 2, panelY + 232);
  ctx.shadowBlur = 0;
  // Survival bar under the headline figure.
  const barY = panelY + 272;
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  roundRect(innerX, barY, innerW, 16, 8);
  ctx.fill();
  ctx.fillStyle = optaColour.text;
  roundRect(innerX, barY, Math.max(16, (innerW * Math.min(100, Math.max(0, card.optaValue))) / 100), 16, 8);
  ctx.fill();
  // Model / bookmakers row.
  const rowY = panelY + panelH - 28;
  const halves: [string, string][] = [
    ["OUR MODEL", card.modelPct],
    // Bookies label (Kevin, 26 Dec 2026): "STILL 10/11 TO DROP" over
    // a survival % read backwards. Name whose % it is, price after.
    [card.bookiesLabel.toUpperCase(), card.bookiesPct],
  ];
  halves.forEach(([name, value], i) => {
    const x = innerX + innerW / 4 + i * (innerW / 2);
    ctx.fillStyle = "#c4def2";
    let namePx = 24;
    ctx.font = sans(namePx, 800);
    while (ctx.measureText(name).width > innerW / 2 - 24 && namePx > 17) {
      namePx -= 1;
      ctx.font = sans(namePx, 800);
    }
    spaced("3px");
    ctx.fillText(name, x, rowY - 52);
    spaced("0px");
    ctx.font = display(52);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(value, x, rowY);
  });

  // Stat boxes: position, cushion, next fixture.
  const stats: [string, string][] = [
    [card.position, card.positionLabel],
    [card.cushion, card.cushionLabel],
    [card.nextValue, card.nextLabel],
  ];
  const boxY = panelY + panelH + 28;
  const boxH = 158;
  const gap = 20;
  const boxW = (W - PAD * 2 - gap * 2) / 3;
  // Equal weight/baseline (Kevin, 29 Dec 2026 v1.17.1): one shared
  // value size (longest tile sets it) and exactly two label lines
  // on every tile, same baselines — opponent tile no longer reads
  // smaller than position/cushion.
  const splitTwo = (text: string, px: number): [string, string] => {
    ctx.font = sans(px, 800);
    const words = text.split(" ");
    let best: [string, string] = [text, ""];
    let bestScore = Infinity;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(" ");
      const b = words.slice(k).join(" ");
      const score = Math.abs(ctx.measureText(a).width - ctx.measureText(b).width);
      if (score < bestScore) { bestScore = score; best = [a, b]; }
    }
    return best;
  };
  let valuePx = 62;
  const fitsValue = (px: number) => { ctx.font = display(px); return stats.every(([v]) => ctx.measureText(v.toUpperCase()).width <= boxW - 40); };
  while (!fitsValue(valuePx) && valuePx > 30) valuePx -= 2;
  let labelPx = 23;
  const fitsLabel = (px: number) => stats.every(([, l]) => splitTwo(l.toUpperCase(), px).every((line) => { ctx.font = sans(px, 800); return ctx.measureText(line).width <= boxW - 36; }));
  while (!fitsLabel(labelPx) && labelPx > 15) labelPx -= 1;
  stats.forEach(([value, label], i) => {
    const x = PAD + i * (boxW + gap);
    ctx.fillStyle = "rgba(108,180,228,0.16)";
    roundRect(x, boxY, boxW, boxH, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#6cb4e4";
    ctx.font = display(valuePx);
    ctx.fillText(value.toUpperCase(), x + boxW / 2, boxY + 70);
    ctx.fillStyle = "#c4def2";
    spaced("1px");
    ctx.font = sans(labelPx, 800);
    const [l1, l2] = splitTwo(label.toUpperCase(), labelPx);
    ctx.fillText(l1, x + boxW / 2, boxY + 108);
    if (l2) ctx.fillText(l2, x + boxW / 2, boxY + 136);
    spaced("0px");
  });

  // Footer: centred stack under a divider. The old left-URL /
  // right-small-print split looked staggered at PC size — the date
  // floated above the URL with empty space top-left. Centring the
  // address over one small-print line aligns at every display size.
  ctx.strokeStyle = "rgba(108,180,228,0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, H - 182);
  ctx.lineTo(W - PAD, H - 182);
  ctx.stroke();
  ctx.textAlign = "center";
  // Domain + X handle on one centred line, so reposts can tag us.
  const domain = "skybluesurvival.co.uk";
  const handle = " · @skybluesurvival";
  let domainPx = 48;
  ctx.font = display(domainPx);
  while (ctx.measureText(domain + handle).width > W - PAD * 2 && domainPx > 30) {
    domainPx -= 2;
    ctx.font = display(domainPx);
  }
  const domainW = ctx.measureText(domain).width;
  const handleW = ctx.measureText(handle).width;
  const footerX = W / 2 - (domainW + handleW) / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = "#6cb4e4";
  ctx.fillText(domain, footerX, H - 114);
  ctx.fillStyle = "#9fc6e4";
  ctx.fillText(handle, footerX + domainW, H - 114);
  ctx.textAlign = "center";
  ctx.fillStyle = "#c4def2";
  const small = `${card.asOf} · Unofficial fan site · PUSB!`;
  let smallPx = 25;
  ctx.font = sans(smallPx, 600);
  while (ctx.measureText(small).width > W - PAD * 2 && smallPx > 19) {
    smallPx -= 1;
    ctx.font = sans(smallPx, 600);
  }
  ctx.fillText(small, W / 2, H - 68);
  ctx.textAlign = "left";

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("image generation failed"))),
      "image/png",
    );
  });
}

function ShareCardButton({ card }: { card: ShareCardModel }) {
  const [open, setOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  // #share deep link opens the card straight away (promotion links).
  useEffect(() => {
    if (window.location.hash === "#share") setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    track("share-card-open");
    setStatus("");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Regenerate when the figures land, not just on open: a #share deep
  // link opens before the model simulation finishes, and freezing the
  // card then would bake in the ––.–% placeholder.
  // Every drawn/shared field, not a hand-picked subset: an update
  // that only moves the odds, date or next kick-off must still
  // redraw the card (Kevin, 26 Dec 2026: dynamic each update).
  const cardKey = JSON.stringify(card);
  useEffect(() => {
    if (!open) {
      setImageUrl(null);
      setFile(null);
      return;
    }
    setFailed(false);
    let cancelled = false;
    const parsedCard = JSON.parse(cardKey) as typeof card;
    drawShareCard(parsedCard)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        setImageUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setFile(new File([blob], parsedCard.filename, { type: "image/png" }));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // cardKey covers every figure drawn; parsing it inside the effect
    // keeps the dependency list honest (card identity changes per render).
  }, [open, cardKey]);

  const download = () => {
    if (!imageUrl) return;
    const a = document.createElement("a");
    a.href = imageUrl;
    a.download = card.filename;
    a.click();
    track("share-card-download");
    setStatus("Saved. Now drop it in the group chat.");
  };

  const share = async () => {
    const nav = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
      share?: (data: { title?: string; text?: string; url?: string; files?: File[] }) => Promise<void>;
    };
    try {
      if (file && nav.canShare?.({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], title: card.shareTitle, text: card.shareText, url: card.shareUrl });
      } else if (nav.share) {
        await nav.share({ title: card.shareTitle, text: card.shareText, url: card.shareUrl });
      } else {
        download();
        return;
      }
      track("share-card-shared");
      setStatus("Shared. PUSB!");
    } catch (err) {
      // User dismissed the share sheet: not an error, say nothing.
      if ((err as Error)?.name === "AbortError") return;
      download();
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 pill bg-[var(--sky)] px-5 py-2.5 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--on-accent)]"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12" />
          <path d="m7 8 5-5 5 5" />
          <path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
        </svg>
        {card.buttonLabel}
      </button>
      {open && (
        // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop click-to-close; Escape + close button are the keyboard path
        // biome-ignore lint/a11y/noStaticElementInteractions: backdrop only, dialog inside carries the semantics
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center"
          onClick={() => setOpen(false)}
        >
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops backdrop close only; no action of its own */}
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share the survival card"
            className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-pop)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center">
              <span aria-hidden="true" />
              <h2 className="text-center font-[family-name:var(--font-display)] text-xl font-black uppercase leading-tight tracking-tight text-white">
                {card.modalTitle}
              </h2>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close share card"
                className="flex h-11 w-11 shrink-0 items-center justify-center justify-self-end pill border border-[var(--border)] text-white"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            <div className="mt-3 flex min-h-64 items-center justify-center">
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt={`Share card: ${card.lead} ${card.strap} Opta survival chance ${card.optaPct}, ${card.positionLabel.toLowerCase()}, ${card.cushionLabel.toLowerCase()}, ${card.nextLabel.toLowerCase()}.`}
                  className="max-h-[58dvh] w-auto max-w-full rounded-2xl border border-[var(--border)]"
                />
              ) : (
                <p className="py-16 text-center font-medium text-[var(--dim)]" role="status">
                  {failed ? "Couldn't draw the card here — try another browser." : "Cooking up the card…"}
                </p>
              )}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={share}
                disabled={!imageUrl && !failed}
                className="min-h-12 pill bg-[var(--sky)] px-4 py-3 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--on-accent)] disabled:opacity-50"
              >
                Share it
              </button>
              <button
                type="button"
                onClick={download}
                disabled={!imageUrl}
                className="min-h-12 pill border border-[var(--sky)]/60 px-4 py-3 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--sky)] disabled:opacity-50"
              >
                Save it
              </button>
            </div>
            <p aria-live="polite" className="mt-2 min-h-5 text-center text-sm font-medium text-[var(--dim)]">
              {status}
            </p>
            <p className="mt-1 flex flex-col items-center gap-1 text-center">
              <a
                href={X_FOLLOW_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("x-follow-click")}
                className="inline-flex min-h-11 max-w-full items-center justify-center px-2 text-center text-sm font-semibold text-balance text-[var(--sky)] underline decoration-dotted underline-offset-4"
              >
                Follow @skybluesurvival on X
              </a>
              <a
                href={KOFI_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track("kofi-click")}
                className="inline-flex min-h-11 max-w-full items-center justify-center px-2 text-center text-sm font-semibold text-balance text-[var(--sky)] underline decoration-dotted underline-offset-4"
              >
                Built by a City fan — chip in for hosting costs
              </a>
            </p>
          </div>
        </div>
      )}
    </>
  );
}

interface MoodPoint {
  label: string;
  survival: number;
  predictedPoints: number | null;
}

const PUNCHY = "text-base font-semibold leading-snug text-white/95 sm:text-lg";
const BODY = "text-base font-medium leading-relaxed text-[var(--dim)] sm:text-base";
const MICRO = "break-words text-xs font-semibold uppercase tracking-[0.05em] text-[var(--dim)] sm:tracking-[0.12em]";
const CLUB_NAME = "font-[family-name:var(--font-display)] text-lg font-black uppercase leading-tight tracking-[-0.02em]";


/** Consistent sky-blue section icons (23 Dec 2026 pizazz preview). */
type SectionIconName = "gauge"|"trend"|"flame"|"calendar"|"target"|"shield"|"table"|"mic"|"sliders"|"pace"|"checklist"|"fixtures"|"wildcard"|"method"|"history";
const SECTION_ICON_PATHS: Record<SectionIconName, ReactNode> = {
  gauge: <><path d="M4 14a8 8 0 1 1 16 0"/><path d="M12 14l4-4"/><path d="M2 18h20"/></>,
  trend: <><path d="M3 17l5-6 4 3 6-8"/><path d="M14 6h4v4"/></>,
  flame: <path d="M12 3c1 3-3 5-3 8a3 3 0 0 0 6 0c0-1-.5-2-1-3 2 1 4 3.5 4 6a6 6 0 1 1-12 0c0-4 4-6 6-11z"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></>,
  target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></>,
  shield: <><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M12 8v5M12 16.5v.5"/></>,
  table: <><path d="M4 6h16M4 12h16M4 18h16"/><path d="M9 4v16"/></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></>,
  sliders: <><path d="M5 7h9M18 7h1M5 17h3M12 17h7"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></>,
  pace: <><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></>,
  checklist: <><path d="M9 6h11M9 12h11M9 18h11"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/></>,
  fixtures: <><circle cx="12" cy="12" r="9"/><path d="M12 7l3 2.2-1.1 3.6h-3.8L9 9.2zM12 3v4M20.5 9L15 9.2M17.5 19.5L13.9 12.8M6.5 19.5l3.6-6.7M3.5 9L9 9.2"/></>,
  wildcard: <><path d="M12 3l2.2 5.3L20 9l-4.2 3.9 1.1 5.8L12 15.8l-4.9 2.9 1.1-5.8L4 9l5.8-.7z"/></>,
  method: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></>,
};
function SectionIcon({ name, small }: { name: SectionIconName; small?: boolean }) {
  return (
    <span aria-hidden="true" data-section-icon={small ? "small" : "standard"} className={`flex shrink-0 items-center justify-center rounded-xl border border-[var(--sky)]/50 bg-[var(--sky-16)] text-[var(--sky)] ${small ? "h-7 w-7 sm:h-8 sm:w-8" : "h-9 w-9 sm:h-10 sm:w-10"}`}>
      <svg viewBox="0 0 24 24" className={small ? "h-4 w-4" : "h-5 w-5 sm:h-[22px] sm:w-[22px]"} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{SECTION_ICON_PATHS[name]}</svg>
    </span>
  );
}

function SectionTitle({
  children,
  sub,
  tight,
  oneLine,
  oneLineDesktop,
  longOneLine,
  subClassName,
  action,
  icon,
  alignStart,
}: {
  children: ReactNode;
  sub?: string;
  tight?: boolean;
  /** Top-align icon with a multi-line title (method/history pair). */
  alignStart?: boolean;
  /** Keep the title on a single line, scaling down to fit the panel. */
  oneLine?: boolean;
  /** Single line on PC (lg up, scaled to the panel); wraps on mobile. */
  oneLineDesktop?: boolean;
  /** Single line for a long title: smaller steps so it fits at every width. */
  longOneLine?: boolean;
  subClassName?: string;
  /** Control shown beside the title (e.g. the wildcard switch). */
  action?: ReactNode;
  icon?: SectionIconName;
}) {
  return (
    <div className={tight ? "mb-3" : "mb-5"}>
      <div className="flex items-center justify-between gap-3">
        <div className={`flex min-w-0 gap-3 ${alignStart ? "items-start" : "items-center"}`} data-section-title={alignStart ? "align-start" : undefined}>
        {icon ? <SectionIcon name={icon} /> : <span aria-hidden="true" className="w-1.5 shrink-0 -skew-x-12 pill bg-[var(--sky)]" />}
        <h2
          className={
            longOneLine
              ? "text-balance font-[family-name:var(--font-display)] text-xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-2xl lg:text-xl xl:text-2xl"
              : oneLine
                ? "whitespace-nowrap font-[family-name:var(--font-display)] text-base font-black uppercase leading-[1.1] tracking-[-0.02em] text-white min-[400px]:text-xl sm:text-2xl lg:text-xl xl:text-2xl"
                : oneLineDesktop
                  ? "text-balance font-[family-name:var(--font-display)] text-2xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white sm:text-3xl lg:whitespace-nowrap lg:text-xl lg:leading-[1.1] xl:text-2xl"
                  : "font-[family-name:var(--font-display)] text-2xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white sm:text-3xl"
          }
        >
          {children}
        </h2>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {sub ? <p className={`mt-2.5 ${subClassName ?? BODY}`}>{sub}</p> : null}
    </div>
  );
}

/**
 * Title + filter pebbles for the tile sections (Latest / Pundits): one shared row on PC, wrapping sensibly below that —
 * filters drop under the title, then pebbles wrap among themselves.
 */
function FilterSectionTitle({
  children,
  filters,
  icon,
}: {
  children: ReactNode;
  filters?: ReactNode;
  icon?: SectionIconName;
}) {
  // Feed de-emphasis (v1.4.1): Latest/Pundits are entertainment
  // after the analytical core, so their titles/icons step down a
  // size from core panels — hierarchy, not equal weight.
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3" data-filter-title-row data-feed-title>
      <div className="flex min-w-0 items-center gap-2.5">
        {icon ? <SectionIcon name={icon} small /> : <span aria-hidden="true" className="w-1.5 shrink-0 -skew-x-12 pill bg-[var(--sky)]" />}
        <h2 className="font-[family-name:var(--font-display)] text-xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white/90 sm:text-2xl lg:text-base">
          {children}
        </h2>
      </div>
      {filters}
    </div>
  );
}

/** The one card treatment used by every section. */
// Local press colour: pundit tile Local pill only (Kevin, 31 Dec
// 2026: Local/Club filters removed, impact-first taxonomy).
const LOCAL_COLOUR = survivalColour(65);
const TRANSFER_COLOUR = { text: "#c4b5fd", border: "rgba(196,181,253,.45)", borderStrong: "#c4b5fd", bg: "rgba(196,181,253,.12)", bgStrong: "rgba(196,181,253,.24)", glow: "rgba(196,181,253,.45)" };
const TEAM_NEWS_COLOUR = { text: "#fdba74", border: "rgba(253,186,116,.45)", borderStrong: "#fdba74", bg: "rgba(253,186,116,.12)", bgStrong: "rgba(253,186,116,.24)", glow: "rgba(253,186,116,.45)" };
const CARD = "relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[linear-gradient(155deg,#0e365c_0%,#0b2a4a_52%,#08223d_100%)] p-4 shadow-[var(--shadow-card)] sm:p-6";
/** The one inner-panel treatment used inside cards. */
const INNER = "rounded-xl border border-[var(--border)] bg-[var(--hero-chip)] p-4";

/** Stats tile with sortable numeric columns (Kevin, 2 Jan 2027).
 * Team stays fixed in league order by default; every other column
 * toggles direction. First tap goes high-to-low, except GA/xGA
 * where low-to-high puts the tightest defence first. GF/GA are
 * PC-only (lg and up) so the phone table stays readable. */
function StatsTile({ stats }: { stats: StatsTileModel }) {
  const [sort, setSort] = useState<{
    key: StatsSortKey;
    direction: StatsSortDirection;
  } | null>(null);
  const rows = sort ? sortStatsRows(stats.rows, sort.key, sort.direction) : stats.rows;
  const columns: {
    key: StatsSortKey;
    label: string;
    name: string;
    firstDirection: StatsSortDirection;
    className: string;
  }[] = [
    { key: "points", label: "Pts", name: "points", firstDirection: "descending", className: "px-0.5 sm:px-2" },
    { key: "xPts", label: "xPts", name: "expected points", firstDirection: "descending", className: "px-0.5 sm:px-2" },
    { key: "gf", label: "GF", name: "goals for", firstDirection: "descending", className: "hidden px-0.5 lg:table-cell lg:px-2" },
    { key: "xG", label: "xG", name: "expected goals", firstDirection: "descending", className: "hidden px-0.5 min-[480px]:table-cell sm:px-2" },
    { key: "ga", label: "GA", name: "goals against", firstDirection: "ascending", className: "hidden px-0.5 lg:table-cell lg:px-2" },
    { key: "xGA", label: "xGA", name: "expected goals against", firstDirection: "ascending", className: "hidden px-0.5 min-[480px]:table-cell sm:px-2" },
    { key: "diff", label: "Gap", name: "gap", firstDirection: "descending", className: "px-1 sm:px-3" },
  ];
  const toggleSort = (column: (typeof columns)[number]) => {
    setSort((current) => current?.key === column.key
      ? {
          key: column.key,
          direction: current.direction === "ascending" ? "descending" : "ascending",
        }
      : { key: column.key, direction: column.firstDirection });
  };

  return (
    <section id="stats" data-stats-tile className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
      <SectionTitle icon="pace" sub="Bottom half: points taken against chances' worth. Tap to sort.">
        Expected points
      </SectionTitle>
      <div className="overflow-hidden rounded-xl border border-[var(--border)]">
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr className="bg-[var(--surface-alt)] text-xs font-semibold uppercase tracking-[0.06em] text-[var(--dim)] sm:tracking-[0.12em]">
              <th scope="col" className="px-2 py-2.5 sm:px-4">Team</th>
              {columns.map((column) => {
                const active = sort?.key === column.key;
                const direction = active ? sort.direction : column.firstDirection;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? sort.direction : "none"}
                    className={`py-1 text-right ${column.className}`}
                  >
                    <button
                      type="button"
                      data-stats-sort={column.key}
                      aria-label={`${column.label}: sort by ${column.name}, ${direction}`}
                      title={`Sort by ${column.name}`}
                      onClick={() => toggleSort(column)}
                      className={`inline-flex min-h-10 items-center justify-end gap-0 rounded-md px-0.5 py-1.5 uppercase tracking-[0.06em] sm:gap-0.5 sm:px-1 sm:tracking-[0.12em] transition hover:text-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sky)] ${active ? "text-[var(--sky)]" : ""}`}
                    >
                      {column.label}
                      <span aria-hidden="true" className={`${active ? "" : "opacity-45"} [&_svg]:h-3 [&_svg]:w-3 sm:[&_svg]:h-3.5 sm:[&_svg]:w-3.5`}>
                        <InlineIcon name={active
                          ? sort.direction === "ascending" ? "chevron-up" : "chevron-down"
                          : "swap"} />
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const us = r.team === "Coventry City";
              const gapColour = r.diff <= -3 ? "#f0a35e" : r.diff < 0 ? "#f5c86b" : "#7ee2a0";
              return (
                <tr key={r.team} data-stats-row={r.team} className={`border-t border-[var(--border)] ${us ? "bg-[var(--sky-16)] font-semibold text-white" : "text-white/90"}`}>
                  <th scope="row" className="px-2 py-3 text-base font-semibold sm:px-4">
                    <span className="mr-2 text-sm text-[var(--dim)]">{r.pos}</span>{shortTeam(r.team)}
                  </th>
                  <td className="px-1.5 py-3 text-right text-base sm:px-2">{r.points}</td>
                  <td className="px-1.5 py-3 text-right font-[family-name:var(--font-display)] text-lg font-black tracking-tight sm:px-2 sm:text-xl">{r.xPts.toFixed(1)}</td>
                  <td className="hidden px-1.5 py-3 text-right text-base lg:table-cell lg:px-2">{r.gf}</td>
                  <td className="hidden px-1.5 py-3 text-right text-base text-[var(--dim)] min-[480px]:table-cell sm:px-2">{r.xG.toFixed(1)}</td>
                  <td className="hidden px-1.5 py-3 text-right text-base lg:table-cell lg:px-2">{r.ga}</td>
                  <td className="hidden px-1.5 py-3 text-right text-base text-[var(--dim)] min-[480px]:table-cell sm:px-2">{r.xGA.toFixed(1)}</td>
                  <td className="px-2 py-3 text-right text-base font-semibold sm:px-4" style={{ color: gapColour }}>
                    {r.diff > 0 ? "+" : ""}{r.diff.toFixed(1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {stats.lines.map((line) => (
        <p key={line} className={`mt-3 ${BODY}`}>{line}</p>
      ))}
      <p className="mt-3 text-sm font-medium leading-snug text-[var(--dim)]">
        xPts adds up what each match's chances were worth. Gap is points minus xPts.
        Figures: <a className="font-semibold text-[var(--sky)] underline decoration-[var(--sky)]/40 underline-offset-2" href={stats.sourceUrl} target="_blank" rel="noreferrer">{stats.source}</a>, {stats.asOf}.
        Providers differ. This does not change the survival figure.
      </p>
    </section>
  );
}


/** Transfer Window Latest (Kevin, 2 Jan 2027): prominent January
 * panel in the Latest teaser's slot while the window is open.
 * Bottom eight, done deals first, credible rumours only, per-team
 * expand/reduce (Sky Blues open by default), live deadline clock.
 * Model + strict-source rules live in lib.ts. */
function TransferWindowPanel({ model }: { model: TransferWindowModel }) {
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(["Coventry City"]),
  );
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const toggle = (team: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(team)) next.delete(team); else next.add(team);
    return next;
  });
  return (
    <section id="window" data-transfer-window className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-x-4">
        <div className="min-w-0">
          <h2 data-window-title className="whitespace-nowrap font-[family-name:var(--font-display)] text-[clamp(1.05rem,5.2vw,1.9rem)] font-black uppercase leading-[1.05] tracking-[-0.02em] text-white">
            Transfer Window Latest
          </h2>
          <p className={`mt-2 ${BODY}`}>
            Done deals first. Credible rumours only. No clickbait.
          </p>
        </div>
        <div data-window-clock className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3.5 py-2.5 lg:w-auto lg:flex-col lg:justify-center lg:gap-0 lg:px-4 lg:text-center">
          <p aria-hidden="true" data-window-countdown className="font-[family-name:var(--font-display)] text-xl font-black tabular-nums tracking-tight text-[#f0c06a] sm:text-2xl">
            {transferWindowCountdown(model.deadline, now)}
          </p>
          <p className="text-right text-xs font-semibold uppercase tracking-[0.08em] text-[var(--dim)] lg:text-center">
            until deadline · Mon 1 Feb, 11pm
          </p>
        </div>
      </div>
      <div className="mt-4 grid items-start gap-2 sm:grid-cols-2">
        {model.clubs.map((club) => {
          const us = club.team === "Coventry City";
          const expanded = open.has(club.team);
          const visible = expanded ? club.items : club.items.slice(0, 1);
          return (
            <article
              key={club.team}
              data-window-club={club.team}
              className={`rounded-xl border px-3.5 py-3 ${us ? "border-[var(--sky)] bg-[var(--sky-16)]" : "border-[var(--border)] bg-[var(--hero-chip)]"}`}
            >
              <div className="flex items-center gap-2.5">
                <ShirtIcon team={club.team} context="window" />
                <span className="text-sm font-black text-[var(--dim)]">{club.pos}</span>
                <h3 className="min-w-0 font-[family-name:var(--font-display)] text-lg font-black tracking-tight text-white">
                  {shortTeam(club.team)}
                </h3>
                <span className="ml-auto shrink-0 font-black tabular-nums text-white/90">{club.points} pts</span>
              </div>
              {club.items.length === 0 ? (
                <p data-window-empty className="mt-1 text-sm font-medium text-[var(--dim)]">
                  No credible move yet
                </p>
              ) : (
                <>
                  {visible.map((item) => {
                    const c = survivalColour(item.impact === "helps" ? 85 : item.impact === "hurts" ? 15 : 50);
                    return (
                      <div key={`${item.headline}-${item.date}`} data-window-item className="mt-2.5 border-t border-[var(--border)] pt-2.5">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span data-window-status className="inline-flex pill px-1.5 py-0.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide" style={item.status === "done"
                            ? { background: "rgba(28,125,82,.32)", color: "#6fd3a3", boxShadow: "inset 0 0 0 1px rgba(111,211,163,.45)" }
                            : { background: "rgba(154,101,8,.34)", color: "#f0c06a", boxShadow: "inset 0 0 0 1px rgba(240,192,106,.45)" }}>
                            {item.status === "done" ? "Done" : "Rumour"}
                          </span>
                          <span data-window-impact className="inline-flex pill px-1.5 py-0.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide" style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}>
                            {item.impact === "helps" ? "Helps" : item.impact === "hurts" ? "Hurts" : "Watch"}
                          </span>
                        </span>
                        <p className="mt-1.5 text-balance font-[family-name:var(--font-display)] text-base font-black leading-snug tracking-tight text-white">
                          {noOrphanHeadline(item.headline)}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--dim)]">
                          <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-[var(--sky)] underline decoration-[var(--sky)]/40 underline-offset-2">
                            {item.sourceLabel}
                          </a>
                          {" · "}{item.date}
                        </p>
                      </div>
                    );
                  })}
                  {club.items.length > 1 ? (
                    <button
                      type="button"
                      data-window-toggle={club.team}
                      aria-expanded={expanded}
                      onClick={() => toggle(club.team)}
                      className="mt-2.5 flex min-h-11 w-full items-center justify-center pill border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2 text-sm font-semibold text-white transition hover:border-[var(--sky)] focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                    >
                      {expanded ? "Show less" : `Show ${club.items.length - 1} more`}
                    </button>
                  ) : null}
                </>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-3 text-sm font-medium leading-snug text-[var(--dim)]">
        Rumours drop off after seven days. Helps / Hurts / Watch is from a Sky Blues point of view.
      </p>
    </section>
  );
}

interface DistributionChartProps {
  sim: SimResult | null;
  points: number;
  played: number;
  predicted: number | null;
  optaSurvival: number;
}

/**
 * Likely final total (Kevin, 24 Dec 2026): replaces the points-pace
 * chart, which was hard to read on PC and mobile. One bar per final
 * points total from the site model's 6,000 seasons; bar height is
 * how often we finish there, bar colour is what that total would
 * mean — red likely down, amber coin flip, green likely safe, dark
 * green very likely safe (conditional survival at that total,
 * smoothed ±1 point in lib.ts). Orange line: model average. White
 * line: Opta's predicted total. Benchmarked against football-md /
 * Opta-style distribution charts; position strips were trialled in
 * preview and dropped as mobile clutter.
 */
function DistributionChart({ sim, points, played, predicted, optaSurvival }: DistributionChartProps) {
  const bins = sim
    ? distributionWindow(sim.distribution, [sim.meanPoints, ...(predicted != null ? [predicted] : [])])
    : [];
  const maxPct = Math.max(1, ...bins.map((bin) => bin.pct));
  const lo = bins[0]?.points ?? 0;
  const hi = bins[bins.length - 1]?.points ?? 1;
  const at = (value: number) => `${(((value - lo + 0.5) / Math.max(1, hi - lo + 1)) * 100).toFixed(2)}%`;
  const coinFlip = sim ? distributionThreshold(sim.distribution, 50) : null;
  const likelySafe = sim ? distributionThreshold(sim.distribution, 75) : null;
  const peak = bins.reduce((best, bin) => (bin.pct > (best?.pct ?? -1) ? bin : best), bins[0]);
  const likelyRange = peak
    ? (() => {
        const near = bins.filter((bin) => Math.abs(bin.points - peak.points) <= 1);
        return `${near[0]?.points ?? peak.points}–${near[near.length - 1]?.points ?? peak.points}`;
      })()
    : "––";
  const ticks = bins.filter((bin) => bin.points % 5 === 0);

  return (
    <div className="flex flex-1 flex-col" data-distribution-chart>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className={MICRO}>{points} pts from {played} · {Math.max(0, 38 - played)} games left</p>
        <p className="text-sm font-semibold text-[var(--dim)]">
          <span className="font-black text-[#f0a35e]">Model avg {sim ? sim.meanPoints.toFixed(1) : "––.–"} pts</span>
          {predicted != null ? <> · <span className="font-black text-white">Opta {predicted.toFixed(1)}</span></> : null}
        </p>
      </div>

      {/* Even grid, not a wrapping flex row (Kevin, 24 Dec 2026:
          legend key alignment looked ragged on PC and mobile —
          unequal label lengths put the keys at uneven intervals).
          2x2 on mobile, four equal columns on PC. */}
      <div className="mb-4 grid grid-cols-2 gap-x-3 gap-y-2 xl:grid-cols-4" role="group" aria-label="Bar colour legend">
        {DISTRIBUTION_BANDS.map((band) => (
          <span key={band.key} data-distribution-legend={band.key} className="flex min-w-0 items-center gap-2 text-sm font-semibold text-white/90">
            <span aria-hidden="true" className="h-3 w-5 shrink-0 rounded" style={{ background: band.colour }} />
            <span className="whitespace-nowrap">{band.label}</span>
          </span>
        ))}
      </div>

      {/* Plot stretches to fill the card (Kevin, 24 Dec 2026: on PC
          the fixed-height chart + mt-auto tiles left a huge empty
          gap under the bars, because the "What we need" card beside
          it is taller). Min-height keeps the mobile size. */}
      <div
        data-distribution-plot
        className="relative flex min-h-44 flex-1 items-end gap-[2px] border-b-2 border-[var(--white-14)] sm:min-h-52"
        role="img"
        aria-label={sim
          ? `Likely final total distribution from 6,000 simulated seasons. We average ${sim.meanPoints.toFixed(1)} points; most likely totals are ${likelyRange} points.${coinFlip != null ? ` ${coinFlip} points is a coin flip to stay up.` : ""}${likelySafe != null ? ` ${likelySafe} points makes staying up likely.` : ""} Bars are coloured by survival chance at each total: red likely down, amber coin flip, green likely safe, dark green very likely safe.`
          : "Likely final total distribution is loading from 6,000 simulated seasons."}
      >
        {sim ? bins.map((bin) => {
          const band = distributionBand(bin.survivalPct);
          return (
            <span
              key={bin.points}
              data-distribution-bar
              data-points={bin.points}
              data-band={band.key}
              data-survival-pct={bin.survivalPct.toFixed(1)}
              title={`${bin.points} pts: ${bin.pct.toFixed(1)}% of seasons · ${Math.round(bin.survivalPct)}% stay up`}
              className="min-w-[2px] flex-1 rounded-t"
              style={{ height: `${Math.max(1.5, (bin.pct / maxPct) * 100)}%`, background: band.colour }}
            />
          );
        }) : (
          <span className="flex h-full w-full items-center justify-center text-base font-semibold text-[var(--dim)]">
            Running 6,000 seasons…
          </span>
        )}
        {sim ? (
          <span aria-hidden="true" data-distribution-mean className="absolute -top-1 -bottom-1 w-[3px] -translate-x-1/2 rounded bg-[#f08c3c]" style={{ left: at(sim.meanPoints) }} />
        ) : null}
        {sim && predicted != null ? (
          <span aria-hidden="true" data-distribution-opta className="absolute -top-1 -bottom-1 w-[3px] -translate-x-1/2 rounded bg-white" style={{ left: at(predicted) }} />
        ) : null}
      </div>
      <div className="relative h-7" aria-hidden="true">
        {ticks.map((bin) => (
          <span key={bin.points} className="absolute top-1.5 -translate-x-1/2 text-xs font-semibold text-[var(--dim)]" style={{ left: at(bin.points) }}>
            {bin.points}
          </span>
        ))}
      </div>

      <div data-distribution-tiles className="grid grid-cols-3 gap-2.5 pt-3">
        {[
          { label: "Most likely", value: likelyRange, note: "final points", colour: survivalColour(sim?.survivalPct ?? 50) },
          { label: "Coin flip", value: coinFlip != null ? `${coinFlip}` : "––", note: "points to stay up", colour: { text: distributionBand(50).colour, border: "rgba(240,192,106,.45)", bg: "rgba(240,192,106,.12)" } },
          { label: "Likely safe", value: likelySafe != null ? `${likelySafe}` : "––", note: "points to stay up", colour: { text: distributionBand(75).colour, border: "rgba(74,222,128,.45)", bg: "rgba(74,222,128,.12)" } },
        ].map((tile) => (
          <div key={tile.label} data-distribution-tile={tile.label} className="flex min-h-28 flex-col items-center justify-center rounded-xl border px-1.5 py-3.5 text-center sm:min-h-32 sm:px-3" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
            <p className="flex min-h-8 items-center justify-center text-xs font-semibold uppercase leading-tight tracking-[0.14em] text-[var(--dim)] sm:text-xs">{tile.label}</p>
            <p className="mt-1.5 whitespace-nowrap font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight sm:text-4xl" style={{ color: tile.colour.text }}>{tile.value}</p>
            <p className="mt-1.5 text-xs font-semibold leading-tight text-[var(--dim)] sm:text-sm">{tile.note}</p>
          </div>
        ))}
      </div>
      <p className={`mt-3 ${BODY}`}>
        Site model only — Opta are kinder to us ({predicted != null ? `${predicted.toFixed(1)} predicted points, ` : ""}~{Math.round(optaSurvival)}% to stay up
        {sim ? `; our model averages ${sim.meanPoints.toFixed(1)} and says ~${Math.round(sim.survivalPct)}%` : ""}).
        Read this as the pessimistic end.
      </p>
    </div>
  );
}

interface SimState {
  noCity: SimResult | null;
  city: SimResult | null;
  win: SimResult | null;
  scenario: SimResult | null;
  /** Identity (snapshot fingerprint + picks + wildcard) the scenario
   * result belongs to, so a stale result is never shown as current. */
  scenarioFor: string | null;
}
const EMPTY_SIMS: SimState = { noCity: null, city: null, win: null, scenario: null, scenarioFor: null };

/** Everything simulate() reads; a refetch with identical inputs must
 * not reset the figures to placeholders and re-run 18,000 seasons. */
function simFingerprint(snap: Snapshot): string {
  return JSON.stringify([snap.asOf, snap.table, snap.opta, snap.fixtures]);
}
function scenarioIdentity(fingerprint: string, scenario: Record<number, Result>, cityDeducted: boolean): string {
  const picks = Object.entries(scenario).sort(([a], [b]) => Number(a) - Number(b));
  return JSON.stringify([fingerprint, picks, cityDeducted]);
}

const yieldToMain = (): Promise<void> => {
  const scheduler = (window as unknown as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise((resolve) => setTimeout(resolve, 0));
};

/**
 * Fixed-seed Monte Carlo (6,000 seasons per figure, see lib.ts) run
 * off the critical path: in a Web Worker when it loads, otherwise in
 * small main-thread chunks between frames. Either way the results are
 * the identical fixed-seed numbers the old synchronous runs produced;
 * until each lands its panel shows a same-width placeholder. Only the
 * figures the page actually displays are run — base, win-next-game
 * swing and the Man City wildcard on load, scenario on demand.
 */
function useSimulations(
  snap: Snapshot | undefined,
  scenario: Record<number, Result>,
  cityDeducted: boolean,
): SimState {
  const [sims, setSims] = useState<SimState>(EMPTY_SIMS);
  const workerRef = useRef<Worker | null>(null);
  const workerBrokenRef = useRef(false);
  const nextIdRef = useRef(0);
  const latestIdRef = useRef<Partial<Record<SimKey, number>>>({});
  const pendingRef = useRef(new Map<number, {
    snap: Snapshot;
    remaining: SimJob[];
    scenarioFor: string | null;
    responded: boolean;
  }>());
  const snapSentRef = useRef<Snapshot | null>(null);
  const fingerprintRef = useRef<string | null>(null);
  const requestedScenarioRef = useRef<string | null>(null);
  // Latest picks for the snapshot effect, which must not re-run (and
  // re-simulate everything) just because a result was picked.
  const picksRef = useRef({ scenario, cityDeducted });
  picksRef.current = { scenario, cityDeducted };

  // Below-fold results from the same request are coalesced into one
  // state update: every delivery re-renders this long page, so three
  // arrivals must not mean three full-page renders. The hero figure
  // (noCity) and scenario picks always land immediately.
  const bufferedRef = useRef<{ key: SimKey; result: SimResult; scenarioFor: string | null }[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const applyResults = (items: { key: SimKey; result: SimResult; scenarioFor: string | null }[]) => {
    if (items.length === 0) return;
    setSims((prev) => {
      let next = prev;
      for (const item of items) {
        next = item.key === "scenario"
          ? { ...next, scenario: item.result, scenarioFor: item.scenarioFor ?? next.scenarioFor }
          : { ...next, [item.key]: item.result };
      }
      return next;
    });
  };
  const flushBuffered = () => {
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
    const items = bufferedRef.current;
    bufferedRef.current = [];
    applyResults(items);
  };

  const deliver = (id: number, key: SimKey, result: SimResult, scenarioFor: string | null) => {
    const entry = pendingRef.current.get(id);
    if (entry) {
      entry.responded = true;
      entry.remaining = entry.remaining.filter((job) => job.key !== key);
      if (entry.remaining.length === 0) pendingRef.current.delete(id);
    }
    if (latestIdRef.current[key] !== id) return; // superseded request
    const item = { key, result, scenarioFor: scenarioFor ?? entry?.scenarioFor ?? null };
    const moreComing = entry !== undefined && entry.remaining.length > 0;
    if (key !== "noCity" && key !== "scenario" && moreComing) {
      bufferedRef.current.push(item);
      if (!flushTimerRef.current) flushTimerRef.current = setTimeout(flushBuffered, 600);
      return;
    }
    const items = [...bufferedRef.current, item];
    bufferedRef.current = [];
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
    applyResults(items);
  };

  const runOnMainThread = async (
    id: number,
    jobSnap: Snapshot,
    jobs: SimJob[],
    scenarioFor: string | null,
  ) => {
    for (const job of jobs) {
      if (latestIdRef.current[job.key] !== id) continue;
      // ~200 seasons a slice keeps each task well under a frame even
      // on a slow phone; the previous figure stays up meanwhile.
      const steps = simulateSteps(jobSnap, job.scenario, job.cityDeducted, 6000, 200);
      let step = steps.next();
      while (!step.done) {
        await yieldToMain();
        if (latestIdRef.current[job.key] !== id) break;
        step = steps.next();
      }
      if (step.done) deliver(id, job.key, step.value, scenarioFor);
    }
  };

  const postJobs = (jobSnap: Snapshot, jobs: SimJob[], scenarioFor: string | null = null) => {
    const id = ++nextIdRef.current;
    for (const job of jobs) latestIdRef.current[job.key] = id;
    if (workerBrokenRef.current || typeof Worker === "undefined") {
      void runOnMainThread(id, jobSnap, jobs, scenarioFor);
      return;
    }
    try {
      if (!workerRef.current) {
        const worker = new Worker(SIM_WORKER_PATH, { type: "module" });
        worker.onmessage = (event: MessageEvent<SimResponse>) => {
          const { id: responseId, key, result } = event.data;
          deliver(responseId, key, result, pendingRef.current.get(responseId)?.scenarioFor ?? null);
        };
        worker.onerror = () => {
          // Worker file missing/blocked (single-file preview, partial
          // publish): finish everything outstanding on the main thread
          // in chunks rather than leaving placeholders up forever.
          workerBrokenRef.current = true;
          workerRef.current?.terminate();
          workerRef.current = null;
          snapSentRef.current = null;
          const outstanding = [...pendingRef.current.entries()];
          pendingRef.current.clear();
          for (const [pendingId, entry] of outstanding) {
            void runOnMainThread(pendingId, entry.snap, entry.remaining, entry.scenarioFor);
          }
        };
        workerRef.current = worker;
      }
      pendingRef.current.set(id, { snap: jobSnap, remaining: [...jobs], scenarioFor, responded: false });
      const request: SimRequest = {
        id,
        snap: snapSentRef.current === jobSnap ? undefined : jobSnap,
        jobs,
      };
      snapSentRef.current = jobSnap;
      workerRef.current.postMessage(request);
      // Watchdog: a worker that neither replies nor errors (hung load)
      // gets one chance, then the main thread takes over.
      setTimeout(() => {
        const entry = pendingRef.current.get(id);
        if (!entry || entry.responded) return;
        pendingRef.current.delete(id);
        workerBrokenRef.current = true;
        workerRef.current?.terminate();
        workerRef.current = null;
        snapSentRef.current = null;
        void runOnMainThread(id, entry.snap, entry.remaining, entry.scenarioFor);
      }, 12_000);
    } catch {
      workerBrokenRef.current = true;
      pendingRef.current.delete(id);
      void runOnMainThread(id, jobSnap, jobs, scenarioFor);
    }
  };

  const postJobsRef = useRef(postJobs);
  postJobsRef.current = postJobs;

  // Base figures when the snapshot's sim inputs change. Order is
  // display priority: hero site-model first, then the simulator (if
  // picks are already made), the weekend swing, the wildcard last.
  useEffect(() => {
    if (!snap) return;
    const fingerprint = simFingerprint(snap);
    if (fingerprintRef.current === fingerprint) return;
    fingerprintRef.current = fingerprint;
    setSims(EMPTY_SIMS);
    const { scenario: picks, cityDeducted: wildcard } = picksRef.current;
    const jobs: SimJob[] = [{ key: "noCity", scenario: {}, cityDeducted: false }];
    let scenarioFor: string | null = null;
    if (Object.keys(picks).length > 0) {
      scenarioFor = scenarioIdentity(fingerprint, picks, wildcard);
      requestedScenarioRef.current = scenarioFor;
      jobs.push({ key: "scenario", scenario: picks, cityDeducted: wildcard });
    }
    const nextMw = snap.fixtures[0]?.matchweek;
    const deferred: SimJob[] = [];
    if (nextMw) deferred.push({ key: "win", scenario: { [nextMw]: "W" }, cityDeducted: false });
    deferred.push({ key: "city", scenario: {}, cityDeducted: true });
    // Hero model now; simulator/wildcard/swing deferred to idle so
    // first paint + LCP never compete with 18,000 extra seasons
    // (v1.18.18 mobile perf). Scenario picks stay on demand.
    postJobsRef.current(snap, jobs, scenarioFor);
    const runDeferred = () => {
      if (fingerprintRef.current === fingerprint) postJobsRef.current(snap, deferred);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(runDeferred, { timeout: 6000 });
    else setTimeout(runDeferred, 3000);
  }, [snap]);

  // Scenario picks: one job per distinct set of picks; the previous
  // result stays displayed until the new one lands.
  useEffect(() => {
    if (!snap || Object.keys(scenario).length === 0) return;
    const identity = scenarioIdentity(simFingerprint(snap), scenario, cityDeducted);
    if (requestedScenarioRef.current === identity) return;
    requestedScenarioRef.current = identity;
    postJobsRef.current(snap, [{ key: "scenario", scenario, cityDeducted }], identity);
  }, [snap, scenario, cityDeducted]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  return sims;
}

export function App() {
  // Refetch data.json every 5 minutes while the page is open (and on
  // focus, react-query default) so hero, Weekend and the share card
  // pick up each hourly data publish without a manual reload
  // (Kevin, 26 Dec 2026: dynamic each update). Background tabs do
  // not refetch (refetchIntervalInBackground defaults false).
  const query = useQuery({
    queryKey: ["snapshot"],
    queryFn: () => api.getSnapshot({}),
    refetchInterval: 5 * 60_000,
  });
  const [scenario, setScenario] = useState<Record<number, Result>>({});
  const [cityDeducted, setCityDeducted] = useState(false);
  const [fixtureFilter, setFixtureFilter] = useState<"all" | "six" | "home" | "away">("all");
  // Difficulty facet (1 Banker … 5 Free hit), combinable with the
  // All / Six-pointers / Home / Away facet above; null = any difficulty.
  const [difficultyFilter, setDifficultyFilter] = useState<number | null>(null);
  // UI17 #7 + Kevin 26 Dec 2026: every filter combination defaults
  // to its first five matches; show-all expands that filter, and
  // switching filter resets to five so the collapse pill never
  // strands the reader in a fully expanded list.
  const [fixturesExpanded, setFixturesExpanded] = useState(false);
  const fixtureFilterBarRef = useRef<HTMLDivElement | null>(null);

  // Static footer Ko-fi link (index.html) has no React handler;
  // delegate its click for the same GoatCounter event as the modal.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest?.("a[data-kofi-link]")) track("kofi-click");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Static page footer (index.html) gets the same honest freshness
  // line as the hero footer once data loads.
  const status = query.data?.status;
  useEffect(() => {
    const text = [
      status?.checkedAt ? `Last checked ${freshnessLabel(status.checkedAt)}` : null,
      status?.asOf ? `Last change ${freshnessLabel(status.asOf)}` : null,
    ].filter(Boolean).join(" · ");
    const el = document.querySelector("[data-freshness]");
    if (el && text) el.textContent = text;
  }, [status]);

  const rawSnap = query.data?.snapshot;
  // Fixtures arrive rated by the server from bookmakers' odds / market
  // strength (absolute scale, no forced spread) — display as served.
  const snap = rawSnap;
  // Merged "Latest in the relegation battle" feed (23 Dec 2026):
  // What's Changed + January Window were duplicating each other, so
  // there is one list now — results, rumours, injuries, managers,
  // fan unrest, boardroom, deductions, odds moves, the lot.
  // Pundits stay separate: opinion is not news.
  const latestItems = useMemo(() => (snap ? latestBattleItems(snap) : []), [snap]);
  // Transfer Window Latest (Kevin, 2 Jan 2027) takes the teaser
  // slot while the January window is open; null outside it.
  const windowModel = useMemo(() => (snap ? transferWindowModel(snap) : null), [snap]);
  const [latestFilter, setLatestFilter] = useState<"all" | "helps" | "hurts" | "watch" | "transfers" | "team-news">("all");
  const [latestExpanded, setLatestExpanded] = useState(false);
  const [moodSelected, setMoodSelected] = useState<number | null>(null);
  const [rivalLens, setRivalLens] = useState<RivalLens>("risk");
  const filteredLatest = useMemo(
    () => (latestFilter === "all" ? latestItems
      : latestFilter === "transfers" ? latestItems.filter((u) => latestKicker(u) === "Transfer")
      : latestFilter === "team-news" ? latestItems.filter((u) => latestKicker(u) === "Team news")
      : latestItems.filter((u) => u.impact === latestFilter)),
    [latestItems, latestFilter],
  );
  // Pundit sentiment is reading material only: sorted newest first and
  // never fed into any estimate, simulation or projection on the page.
  const pundits = useMemo(
    () => {
      const sorted = [...(snap?.pundits ?? [])].sort((a, b) => (punditTime(b) ?? 0) - (punditTime(a) ?? 0));
      const seen = new Set<string>();
      return sorted.filter((p) => {
        const key = p.pundit.trim().toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    },
    [snap],
  );
  const [punditFilter, setPunditFilter] = useState<"all" | Pundit["sentiment"]>("all");
  // Pundit and Latest tiles share one format and paging:
  // four by default on single-column mobile (nine single-column
  // tiles would bury everything below), nine on wider screens; the
  // rest sit behind Show more. Changing a filter collapses again.
  // The 768px cut matches the grid's md two-column breakpoint.
  const [tilePage, setTilePage] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? 4 : 9,
  );
  const [punditExpanded, setPunditExpanded] = useState(false);
  // Scroll-spy for the sticky mini-nav (23 Dec 2026): the section
  // currently under the sticky bar gets the highlighted pill, and
  // the nav row auto-scrolls sideways to keep it in view on mobile.
  const [activeNav, setActiveNav] = useState("#weekend");
  const navRef = useRef<HTMLElement | null>(null);
  const hasSnap = Boolean(snap);
  useEffect(() => {
    if (!hasSnap) return;
    const ids = ["window", "weekend", "rivals", "table", "pace", "stats", "fixtures", "simulator", "latest", "pundits", "wildcard", "method"];
    let raf = 0;
    const update = () => {
      raf = 0;
      // Sticky bar sits ~84px tall incl. offset; a section counts as
      // current once its top passes just under the bar. Last match
      // wins, so Table (nested beside Rivals) takes over correctly.
      let current = document.getElementById("window") ? "#window" : "#weekend";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= 110) current = `#${id}`;
      }
      // Bottom of page: Method/History may never reach the line on
      // tall screens, so pin the last item when fully scrolled.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = "#method";
      }
      setActiveNav((prev) => (prev === current ? prev : current));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [hasSnap]);
  useEffect(() => {
    const nav = navRef.current;
    const link = nav?.querySelector<HTMLElement>(`a[data-nav="${activeNav}"]`);
    if (!nav || !link) return;
    const left = link.offsetLeft - nav.clientWidth / 2 + link.clientWidth / 2;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    nav.scrollTo({ left: Math.max(0, left), behavior: reduced ? "auto" : "smooth" });
  }, [activeNav]);
  // Latest-viewed (Kevin, 29 Dec 2026): once per page view when the
  // Latest panel actually enters the viewport — proves the teaser /
  // nav are landing people there. track() respects skipgc opt-out.
  const latestViewedRef = useRef(false);
  useEffect(() => {
    if (!hasSnap || latestViewedRef.current) return;
    const el = document.getElementById("latest");
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !latestViewedRef.current) {
        latestViewedRef.current = true;
        track("latest-viewed");
        io.disconnect();
      }
    }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, [hasSnap]);
  // Receipts: which pundit cards have their earlier takes open.
  const [openReceipts, setOpenReceipts] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => setTilePage(mq.matches ? 4 : 9);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const filteredPundits = useMemo(
    () => (punditFilter === "all" ? pundits : pundits.filter((p) => p.sentiment === punditFilter)),
    [pundits, punditFilter],
  );
  const visiblePundits = punditExpanded ? filteredPundits : filteredPundits.slice(0, tilePage);
  const visibleLatest = latestExpanded ? filteredLatest : filteredLatest.slice(0, tilePage);

  // Fixed-seed Monte Carlo, 6,000 seasons (see lib.ts), run in a Web
  // Worker (chunked main-thread fallback) so first paint never waits
  // on it. Figures are null until they land; panels show same-width
  // placeholders meanwhile. Base is whichever of city/no-city is
  // toggled, and an empty scenario is the base. (The draw/lose-next-
  // game runs the old code computed were never displayed — dropped.)
  // Halfway rollover flips client-side (Kevin, 27 Dec 2026): tick
  // once a minute so hero/verdict/share switch without a publish.
  const [heroNow, setHeroNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setHeroNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const sims = useSimulations(snap, scenario, cityDeducted);
  const noCitySim = sims.noCity;
  const citySim = sims.city;
  const baseSim = cityDeducted ? citySim : noCitySim;
  const scenarioEmpty = Object.keys(scenario).length === 0;
  const scenarioSim = scenarioEmpty ? baseSim : sims.scenario;
  const winSim = sims.win;

  if (query.isPending) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center font-medium text-[var(--dim)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        Loading the survival numbers…
      </div>
    );
  }
  if (query.error || !snap) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p className="font-medium text-[var(--text)]">Couldn&apos;t load the tracker data.</p>
        <button
          type="button"
          onClick={() => query.refetch()}
          className="mt-4 min-h-11 pill bg-[var(--sky)] px-5 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-[var(--on-accent)]"
        >
          Try again
        </button>
      </div>
    );
  }

  const cov = snap.table.find((t) => t.team === "Coventry City") ?? snap.table[14]!;
  // Matchweek panel faces: rooting guide before/during the round,
  // results verdicts after it, next round's guide from halfway there.
  const realPhase = matchweekPhase(snap.weekend, Date.now());
  const panelWeekend: WeekendRound | undefined =
    realPhase === "next" ? snap.weekend?.next : snap.weekend;
  const panelTable = snap.table;
  const panelCov = cov;
  const panelPhase = realPhase === "next" ? "upcoming" : realPhase;
  const panelProgress = weekendProgress(panelWeekend?.fixtures, snap.table);
  // Weekend/midweek/matchweek wording follows the round's fixture dates.
  const timing = matchweekTiming(panelWeekend?.fixtures ?? null);
  const eighteenth = snap.table.find((t) => t.pos === 18);
  const cushion = eighteenth ? cov.points - eighteenth.points : 0;
  const gamesLeft = 38 - cov.played;
  const gamesLeftTile = gamesLeftTileModel({ points: cov.points, gamesLeft });
  const cushionTile = cushionTileModel({
    cushion, pos: cov.pos, gamesLeft,
    eighteenthTeam: eighteenth?.team, eighteenthPoints: eighteenth?.points,
  });
  const above = snap.table.find((t) => t.pos === cov.pos - 1);
  const positionTile = positionTileModel({
    pos: cov.pos, points: cov.points, form: cov.form,
    aboveTeam: above?.team, abovePoints: above?.points,
  });
  const optaCov = snap.opta.find((o) => o.team === "Coventry City");
  const optaSurvival = optaCov?.relegationPct != null ? 100 - optaCov.relegationPct : 0;
  const fair = bookiesFair(snap);
  const _bookiesRelegation = fair.fairRelegation;
  const bookiesSurvival = fair.fairSurvival;

  // Display only the last three snapshots (full history stays stored),
  // so this panel carries the same amount of content as Survival Chance.
  // Single source of truth: the latest mood point IS the current Opta
  // figure (same rounding everywhere), so panels can never disagree.
  const moodPoints: MoodPoint[] = snap.optaTrend.slice(-3).map((p, i, arr) =>
    i === arr.length - 1 && optaCov
      ? { label: p.label, survival: optaSurvival, predictedPoints: optaCov.predictedPoints }
      : {
          label: p.label,
          survival: Math.round((100 - p.relegationPct) * 10) / 10,
          predictedPoints: p.predictedPoints,
        },
  );
  const moodLatest = moodPoints[moodPoints.length - 1];
  const moodPrevious = moodPoints[moodPoints.length - 2];
  const moodSelectedIndex = Math.min(moodSelected ?? moodPoints.length - 1, moodPoints.length - 1);
  const moodPoint = moodPoints[moodSelectedIndex];

  // Hero gameweek focus (Kevin, 27 Dec 2026): current round owns
  // hero tile, verdict and share card until every stored round
  // fixture is full-time or postponed; then next opponent takes
  // over. Simulator/fixtures still start at next unplayed game.
  const focus = heroGameweekFocus({ fixtures: snap.fixtures, weekend: snap.weekend, gamesLeft, nowMs: heroNow });
  const nextFixture = focus.fixture;
  const unplayedFixture = effectiveNextFixture(snap.fixtures, snap.weekend);
  // Extra Games Left fill only while hero shows the FT result tile;
  // null once it flips to next fixture (Kevin, 31 Dec 2026).
  const gamesLeftExtra = gamesLeftExtraModel({
    phase: focus.phase, nextFixture: unplayedFixture,
    points: cov.points, gamesLeft,
  });
  const unplayedIndex = unplayedFixture ? snap.fixtures.indexOf(unplayedFixture) : snap.fixtures.length;
  const remainingFixtures = snap.fixtures.slice(Math.max(0, unplayedIndex));
  const verdict = computedVerdict({
      pos: cov.pos,
      points: cov.points,
      cushion,
      gamesLeft,
      optaSurvival,
      bookiesSurvival,
      bookiesOdds: snap.odds.coventry,
      nextOpponent: nextFixture?.opponent,
      nextVenue: nextFixture?.venue,
      nextDate: nextFixture?.date,
      lastResult: cov.form?.[cov.form.length - 1],
      recentForm: cov.form,
      daysToNext: daysUntilFixture(nextFixture?.date, snap.asOf),
      focus,
    });

  const shareCard = shareCardModel({
    season: snap.season,
    lead: verdict.lead.replace(/^MW\d+:\s*/, ""),
    optaSurvival,
    modelSurvival: baseSim?.survivalPct ?? null,
    bookiesSurvival,
    bookiesOdds: snap.odds.coventry,
    pos: cov.pos,
    points: cov.points,
    cushion,
    gamesLeft,
    nextOpponent: nextFixture?.opponent,
    nextVenue: nextFixture?.venue,
    nextDate: nextFixture?.date,
    nextKickoff: nextFixture?.kickoff,
    asOf: snap.asOf,
    focus,
  });
  // Split "Sun 27 Dec" so the kick-off can bind to "27 Dec" with
  // non-breaking spaces: the time never orphans onto its own line
  // ("· 14:00" alone) at widths where the hero label wraps.
  const nextDateParts = (nextFixture?.date ?? "").split(" ");
  const nextDateHead = nextDateParts.slice(0, -2).join(" ");
  const nextDateTail = nextDateParts.slice(-2).join("\u00a0");

  const nextFive = remainingFixtures.slice(0, 5);
  const scenarioPoints = nextFive.reduce((sum, f) => {
    const r = scenario[f.matchweek];
    return sum + (r === "W" ? 3 : r === "D" ? 1 : 0);
  }, 0);
  const scenarioSet = Object.keys(scenario).length;
  const scenarioDelta =
    scenarioSim && baseSim ? scenarioSim.survivalPct - baseSim.survivalPct : null;
  const scenarioUpdating =
    !scenarioEmpty &&
    sims.scenarioFor !== scenarioIdentity(simFingerprint(snap), scenario, cityDeducted);

  // Hero footer on one line: as-of, matchweek, updated time, refresh cadence.
  // The status line only takes over inline while refreshing or after a failure.
  const refreshStatus = query.data.status;
  const updatedDate = refreshStatus?.asOf ? new Date(refreshStatus.asOf) : null;
  const updatedLabel = freshnessLabel(refreshStatus?.asOf);
  const checkedLabel = freshnessLabel(refreshStatus?.checkedAt);
  const showRefreshLine = Boolean(refreshStatus?.running || refreshStatus?.error || refreshStatus?.late);
  const asOfMs = parseDateLabel(snap.asOf);
  const staleDays = asOfMs !== null ? Math.floor((Date.now() - asOfMs) / 86_400_000) : 0;
  // Stale if refresh failed/late, snapshot is 2+ days old, refresh status
  // is 12h+ old, or played counts differ (a completed round may be missing).
  const playedCounts = snap.table.map((r) => r.played);
  const playedSpread = Math.max(...playedCounts) - Math.min(...playedCounts);
  const checkedDate = refreshStatus?.checkedAt ? new Date(refreshStatus.checkedAt) : updatedDate;
  const statusAgeHrs = checkedDate && !Number.isNaN(checkedDate.getTime()) ? (Date.now() - checkedDate.getTime()) / 3_600_000 : 0;
  // Partial-editorial error on a successful publish (31 Dec 2026):
  // checkedAt advanced, so data is fresh — error alone must not
  // brand it stale or hide hero freshness. Genuine failure stops
  // checkedAt advancing and age/staleDays catch it.
  const isStale =
    Boolean(refreshStatus?.late) ||
    staleDays >= 2 || statusAgeHrs > 12 || playedSpread > 1;

  return (
    <div
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      style={{
        background:
          "radial-gradient(900px 480px at 90% -5%, var(--sky-28), transparent 65%), radial-gradient(700px 420px at -10% 30%, var(--sky-16), transparent 65%), repeating-linear-gradient(115deg, var(--sky-08) 0 2px, transparent 2px 30px), #05182b",
      }}
    >
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-6">
        {/* Hero: badge, title, verdict, survival %, four key stats.
            Styled to match the hero percentage: Archivo black, tight
            tracking, sky blue on navy with a soft glow. */}
        <header className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--hero-bg)] text-[var(--hero-text)] shadow-[var(--shadow-card)]">
          {/* Sky glow behind the percentage + faint diagonal energy lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(560px 320px at 88% 0%, var(--sky-45), transparent 65%), radial-gradient(420px 260px at 0% 110%, var(--sky-16), transparent 65%)",
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              background:
                "repeating-linear-gradient(115deg, #6cb4e4 0 2px, transparent 2px 26px)",
              maskImage: "linear-gradient(to left, black, transparent 55%)",
              WebkitMaskImage: "linear-gradient(to left, black, transparent 55%)",
            }}
          />
          <div className="relative p-4 sm:p-8">
            {/* Phone: badge on top, title, then all three survival
                metrics stacked full-width below the verdict.
                Desktop: badge | title | three metrics top-right. */}
            <img
              src={badge160}
              srcSet={badgeSrcSet}
              sizes="(min-width: 640px) 62px, 44px"
              width={160}
              height={205}
              alt="Sky Blues fan badge: a sky-blue elephant facing right with trunk raised and a football under its front foot, a white castle turret and star above, inside a sky-blue shield outline"
              className="absolute right-4 top-4 h-14 w-auto sm:right-8 sm:top-8 sm:h-20 lg:hidden"
            />
            <div className="lg:flex lg:items-center lg:gap-6">
              <img
                src={badge352}
                srcSet={badgeSrcSet}
                sizes="137px"
                width={352}
                height={451}
                alt=""
                aria-hidden="true"
                className="hidden h-44 w-auto shrink-0 lg:block"
              />
              <div className="min-w-0 flex-1">
                <p className="mr-16 inline-block pill sm:mr-24 lg:mr-0 border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--sky)]">
                  {snap.season}
                </p>
                {/* Two lines exactly: white club name, sky-blue tracker.
                    Sizes are set so "Survival Tracker" (the longer line)
                    fits its column beside badge + metrics without wrapping. */}
                <h1 className="mt-3 font-[family-name:var(--font-display)] text-[6.6vw] font-black uppercase leading-[0.95] tracking-[-0.02em] sm:text-5xl lg:text-4xl xl:text-5xl">
                  <span className="block whitespace-nowrap pr-16 sm:pr-24 lg:pr-0">Coventry City</span>
                  <span className="block whitespace-nowrap text-[var(--sky)] [text-shadow:0_0_30px_var(--sky-45)]">
                    Survival Tracker
                  </span>
                </h1>
                <p data-hero-verdict className="mt-3 max-w-2xl text-balance border-l-4 sm:mt-4 border-[var(--sky)] pl-4 text-lg font-semibold leading-snug text-white sm:text-xl sm:leading-snug">
                  <HighlightedVerdict text={verdict.lead} />{" "}
                  <span className="font-medium text-[var(--hero-dim)]">
                    <HighlightedVerdict text={verdict.rest} />
                  </span>
                </p>
                {/* Phone/tablet: the three metrics stack below the title,
                    full width — no squeezing beside the badge. */}
                <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--hero-chip)] px-3.5 py-2.5 lg:hidden">
                  <HeroMetrics
                    opta={optaSurvival}
                    model={baseSim?.survivalPct ?? null}
                    bookies={bookiesSurvival}
                    variant="mobile"
                    deltaPp={moodPrevious && moodLatest ? moodLatest.survival - moodPrevious.survival : null}
                    deltaLabel={moodPrevious?.label}
                  />
                </div>
              </div>
              <div className="hidden w-[285px] shrink-0 border-l border-[var(--border)] pl-6 lg:block xl:w-[315px]">
                <HeroMetrics
                  opta={optaSurvival}
                  model={baseSim?.survivalPct ?? null}
                  bookies={bookiesSurvival}
                  variant="desktop"
                  deltaPp={moodPrevious && moodLatest ? moodLatest.survival - moodPrevious.survival : null}
                  deltaLabel={moodPrevious?.label}
                />
              </div>
            </div>

            {/* Key stats as mini versions of the percentage block.
                On PC (xl+) the next-fixture tile gets a wider column and
                tighter label tracking so "Next · home · Sun 27 Dec ·
                14:00" sits on one line; below that it wraps with the
                kick-off bound to the date, never orphaned. */}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-6 sm:gap-2.5 lg:grid-cols-4 xl:grid-cols-[0.92fr_0.92fr_0.92fr_1.24fr]" aria-label="Key stats">
              {[
                { id: "position", value: ordinal(cov.pos), label: `${cov.points} points`, positionFill: true },
                { id: "cushion", value: `${cushion >= 0 ? "+" : ""}${cushion}`, label: focus.phase === "round-live" ? "Clear for now" : focus.phase === "round-complete" ? "Clear of the drop"  : cushion >= 0 ? "Clear of the drop" : "Points from safety", cushionFill: true, tone: survivalColour(Math.min(95, Math.max(5, 50 + cushion * 7))).text },
                { id: "games-left", value: `${gamesLeft}`, label: "Games left", pace: true },
                {
                  id: "next-fixture",
                  value: focus.phase === "season-complete" ? ordinal(cov.pos)
                    : nextFixture ? shortTeam(nextFixture.opponent) : "—",
                  label: focus.phase === "round-live" || focus.phase === "round-complete" || focus.phase === "season-complete"
                    ? focus.tileLabel
                    : (
                    <>
                      {focus.tileLabel}
                      {nextDateHead ? ` · ${nextDateHead}` : ""}{" "}
                      <span className="whitespace-nowrap">
                        {nextDateTail}
                        {nextFixture?.kickoff ? `\u00a0·\u00a0${nextFixture.kickoff}` : ""}
                      </span>
                    </>
                  ),
                  labelClass: "xl:whitespace-nowrap xl:tracking-[0.06em]",
                  countdown: true,
                  shirtTeam: focus.phase === "season-complete" ? undefined : nextFixture?.opponent,
                },
              ].map((stat) => (
                <div
                  key={stat.id}
                  data-hero-stat={stat.id}
                  className="flex h-full min-w-0 flex-col rounded-xl border border-[var(--border)] bg-[var(--hero-chip)] px-2.5 py-2.5 sm:px-4 sm:py-3"
                >
                  <p style={"tone" in stat && stat.tone ? { color: stat.tone } : undefined} className={`flex min-h-9 items-center gap-2 break-words font-[family-name:var(--font-display)] font-black leading-[0.95] tracking-tight text-[var(--sky)] sm:min-h-0 ${stat.value.length > 10 ? "text-xl sm:text-3xl" : "shirtTeam" in stat && stat.shirtTeam ? stat.value.length >= 9 ? "whitespace-nowrap text-base min-[430px]:text-xl sm:text-2xl xl:text-3xl" : "whitespace-nowrap text-xl min-[430px]:text-2xl sm:text-4xl" : "text-3xl sm:text-4xl"}`}>
                    {"shirtTeam" in stat && stat.shirtTeam ? <ShirtIcon team={stat.shirtTeam} context="next-fixture" /> : null}
                    <span className="min-w-0">{stat.value}</span>
                  </p>
                  <p className={`mt-1.5 min-h-8 text-xs font-semibold uppercase leading-snug tracking-[0.12em] text-[var(--hero-dim)] sm:min-h-0 ${"labelClass" in stat ? stat.labelClass : ""}`}>
                    {stat.label}
                  </p>
                  {/* Compact mobile one-liner (v1.4.1): kills dead
                      navy in tiles stretched by neighbours without
                      re-lengthening the hero; full fills stay lg+. */}
                  {"positionFill" in stat && stat.positionFill && (
                    <p data-hero-oneliner className="mt-auto border-t border-[var(--border)] pt-2 text-sm font-semibold leading-snug text-white lg:hidden">{positionTile.headline}</p>
                  )}
                  {"cushionFill" in stat && stat.cushionFill && (
                    <p data-hero-oneliner className="mt-auto border-t border-[var(--border)] pt-2 text-sm font-semibold leading-snug text-white lg:hidden">{cushionTile.headline}</p>
                  )}
                  {"pace" in stat && stat.pace && (
                    <div data-hero-oneliner className="mt-auto border-t border-[var(--border)] pt-2 lg:hidden">
                      {gamesLeftExtra && (
                        <div data-games-left-extra className="mb-1.5 space-y-0.5">
                          <p className="text-sm font-semibold leading-snug text-white">{gamesLeftExtra.nextTeamLine}</p>
                          <p className="text-xs font-semibold leading-snug text-[var(--hero-dim)]">{gamesLeftExtra.nextDateLine}</p>
                          <p className="text-xs font-semibold leading-snug text-[var(--hero-dim)]">{gamesLeftExtra.paceLine}</p>
                        </div>
                      )}
                      <p className="text-sm font-semibold leading-snug text-white">{gamesLeftTile.headline}</p>
                    </div>
                  )}
                  {"positionFill" in stat && stat.positionFill && (
                    /* Balances the cushion fill
                       beside it so neither top tile ends in dead space. */
                    <div data-hero-fill className="mt-auto hidden border-t border-[var(--border)] pt-2.5 lg:block">
                      {positionTile.form.length > 0 && (
                        <span
                          className="flex gap-1"
                          role="img"
                          aria-label={`Form, last ${positionTile.form.length}, oldest to newest: ${positionTile.form.join(", ")}`}
                        >
                          {positionTile.form.map((r, i) => {
                            const c = survivalColour(r === "W" ? 82 : r === "D" ? 50 : 14);
                            return (
                              <span
                                key={i}
                                aria-hidden="true"
                                className="flex h-6 w-6 items-center justify-center rounded-md font-[family-name:var(--font-display)] text-xs font-black"
                                style={{ background: c.bgStrong, color: "#ffffff", boxShadow: `inset 0 0 0 1.5px ${c.borderStrong}` }}
                              >
                                {r}
                              </span>
                            );
                          })}
                        </span>
                      )}
                      <p className="mt-2 text-sm font-semibold leading-snug text-white">
                        {positionTile.headline}
                      </p>
                      {positionTile.sub && (
                        <p className="mt-0.5 text-xs font-semibold leading-snug text-[var(--hero-dim)]">
                          {positionTile.sub}
                        </p>
                      )}
                    </div>
                  )}
                  {"cushionFill" in stat && stat.cushionFill && (
                    /* Mini cushion bar (same scale
                       and zones as Rival Risk) fills the dead space
                       beside the two-line Position label. */
                    <div data-hero-fill className="mt-auto hidden border-t border-[var(--border)] pt-2.5 lg:block">
                      <div
                        className="relative"
                        role="img"
                        aria-label={`Cushion: ${cushionTile.headline} ${cushionTile.sub.replaceAll("\n", ". ")}. Scale minus 6 to plus 10 points clear of 18th.`}
                      >
                        <div className="flex h-2 overflow-hidden pill" aria-hidden="true">
                          <div style={{ width: "37.5%", background: "hsla(4, 65%, 52%, 0.55)" }} />
                          <div style={{ width: "18.75%", background: "hsla(40, 85%, 52%, 0.55)" }} />
                          <div style={{ width: "18.75%", background: "var(--sky-45)" }} />
                          <div style={{ width: "25%", background: "hsla(150, 60%, 45%, 0.55)" }} />
                        </div>
                        <div aria-hidden="true" className="absolute -top-0.5 h-3 w-[2px] -translate-x-1/2 rounded bg-white" style={{ left: "37.5%" }} />
                        <div
                          aria-hidden="true"
                          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 pill border-2 border-white"
                          style={{
                            left: `${cushionTile.markerPct}%`,
                            background: cushionTile.zone === "danger" || cushionTile.zone === "relegated" ? "var(--danger)"
                              : cushionTile.zone === "tight" ? "var(--amber)"
                              : cushionTile.zone === "clear" ? "var(--sky)" : "hsl(150 68% 70%)",
                          }}
                        />
                      </div>
                      <p className="mt-2 text-sm font-semibold leading-snug text-white">
                        {cushionTile.headline}
                      </p>
                      <p className="mt-0.5 whitespace-pre-line text-xs font-semibold leading-snug text-[var(--hero-dim)]">
                        {cushionTile.sub}
                      </p>
                    </div>
                  )}
                  {"pace" in stat && stat.pace && (
                    /* This tile is stretched by the countdown tile
                       beside it, so fill the dead space with points
                       pace to 36 at every width. */
                    <div data-hero-fill className="mt-auto hidden border-t border-[var(--border)] pt-2.5 lg:block">
                      <div
                        className="h-2 overflow-hidden pill bg-[var(--white-08)]"
                        role="img"
                        aria-label={`${cov.points} of ${gamesLeftTile.target} points banked, ${gamesLeftTile.needed} still needed`}
                      >
                        <div
                          className="h-full pill bg-[var(--sky)]"
                          style={{ width: `${gamesLeftTile.progressPct}%` }}
                        />
                      </div>
                      <p className="mt-2 text-sm font-semibold leading-snug text-white">
                        {gamesLeftTile.headline}
                      </p>
                      <p className="mt-0.5 whitespace-pre-line text-xs font-semibold leading-snug text-[var(--hero-dim)]">
                        {gamesLeftTile.sub}
                      </p>
                      {gamesLeftExtra && (
                        <p data-games-left-extra className="mt-1.5 text-sm font-semibold leading-snug text-white"><span className="whitespace-nowrap">{gamesLeftExtra.nextTeamLine}</span>{" · "}<span className="whitespace-nowrap">{gamesLeftExtra.nextDateLine}</span></p>
                      )}
                    </div>
                  )}
                  {"countdown" in stat && stat.countdown && (
                    <div className="mt-auto w-full" data-hero-focus-phase={focus.phase}>
                      {focus.phase === "round-live" || focus.phase === "round-complete" || focus.phase === "season-complete" ? (
                        focus.result ? <p data-countdown-phase={focus.phase} className="mt-2.5 text-center leading-none tracking-tight"><span data-hero-result-score className="block font-[family-name:var(--font-display)] text-4xl font-black text-white sm:text-5xl">{focus.result.coventryGoals}–{focus.result.opponentGoals}</span>{focus.result.statsLine ? <span data-hero-match-stats className="mt-1.5 block whitespace-pre-line text-xs font-semibold leading-snug tracking-normal text-[var(--hero-dim)]">{focus.result.statsLine}</span> : null}</p> : null
                      ) : (
                        <NextFixtureCountdown date={nextFixture?.date} kickoff={nextFixture?.kickoff} />
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>


            {/* Mood strip (Batch C): the old Mood panel compressed to
                one selectable strip inside the hero. */}
            <div data-mood-strip className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--hero-chip)] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--hero-dim)]">Mood</span>
                {moodPoint ? <span aria-live="polite" className="whitespace-nowrap text-sm font-semibold text-white sm:text-sm">{Math.round(moodPoint.survival)}% safe{moodPoint.predictedPoints != null ? ` · predicted ${moodPoint.predictedPoints.toFixed(1)} pts` : ""}</span> : null}
              </div>
              <span className="mt-2 grid w-full grid-cols-3 gap-1.5" role="group" aria-label="Opta mood snapshots">
                {moodPoints.map((pt, i) => (
                  <button key={`${pt.label}-${i}`} type="button" aria-pressed={i === moodSelectedIndex}
                    onClick={() => { setMoodSelected(i); track("mood-snapshot-select"); }}
                    className={`flex min-h-11 flex-col items-center justify-center whitespace-nowrap rounded-2xl border px-1 py-1.5 leading-tight transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] sm:px-3 ${i === moodSelectedIndex ? "border-[var(--sky)] bg-[var(--sky-28)] text-white" : "border-[var(--border)] text-[var(--hero-dim)] hover:text-white"}`}>
                    <span className="text-xs font-semibold uppercase tracking-wide opacity-80">{pt.label.replace(/^After /, "")}</span>
                    <span className="text-base font-semibold">{Math.round(pt.survival)}%</span>
                    <span data-mood-predicted className="text-xs font-semibold opacity-80">{pt.predictedPoints != null ? `${pt.predictedPoints.toFixed(1)} pts` : "— pts"}</span>
                  </button>
                ))}
              </span>
              {(() => { const vals = snap.optaTrend.map((t) => 100 - t.relegationPct); const sp = sparklineModel(vals, 100, 100); return vals.length >= 2 ? (
                <div data-survival-sparkline className="mt-7 pt-1" role="img" aria-label={`Survival chance over time, scale ${sp.domainMin} to ${sp.domainMax} percent: ${snap.optaTrend.map((t,i)=>`${t.label} ${Math.round(vals[i]!)} percent${t.predictedPoints != null ? `, predicted ${t.predictedPoints.toFixed(1)} points` : ""}`).join(", ")}`}>
                  <div className="flex items-stretch gap-2">
                    <div aria-hidden="true" className="relative w-9 shrink-0 text-xs font-semibold text-[var(--hero-dim)]">
                      <span data-sparkline-axis-max className="absolute right-0 top-0 -translate-y-1/2">{sp.domainMax}%</span>
                      {sp.fiftyY != null ? <span data-sparkline-axis-fifty className="absolute right-0 -translate-y-1/2" style={{ top: `${sp.fiftyY}%` }}>50%</span> : null}
                      <span data-sparkline-axis-min className="absolute bottom-0 right-0 translate-y-1/2">{sp.domainMin}%</span>
                    </div>
                    <div className="relative h-20 flex-1">
                      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
                        <polygon data-sparkline-area points={`${sp.points} 100,100 0,100`} fill="var(--sky-28)" stroke="none" />
                        {sp.fiftyY != null ? <line x1="0" x2="100" y1={sp.fiftyY} y2={sp.fiftyY} stroke="var(--hero-dim)" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" opacity="0.7" /> : null}
                        <polyline points={sp.points} fill="none" stroke="#a8dcff" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                      </svg>
                      {sp.markers.map((m,i)=>(
                        <span key={i} aria-hidden="true">
                          <span data-sparkline-marker className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 pill border-[3px] ${i === sp.markers.length - 1 ? "border-white bg-[var(--sky)]" : "border-[var(--sky)] bg-[var(--hero-chip)]"}`} style={{ left: `${m.x}%`, top: `${m.y}%` }} />
                          <span data-sparkline-value className="absolute -translate-y-[160%] text-xs font-semibold text-white" style={{ left: `${m.x}%`, top: `max(${m.y}%, 30px)`, transform: `translate(${i === 0 ? "-10%" : i === sp.markers.length - 1 ? "-90%" : "-50%"}, -160%)` }}>{Math.round(m.value)}%</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>) : null; })()}
              <details className="w-full text-sm font-medium leading-relaxed text-[var(--hero-dim)]">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold uppercase tracking-[0.12em] text-[var(--sky)]">Why three numbers?</summary>
                <p>Opta trust the numbers ({optaCov?.predictedPoints?.toFixed(1)} predicted points). Our model trusts current form most{baseSim ? ` (median ${baseSim.medianPoints} points, 6,000 seasons)` : ""}. Bookies price us at {snap.odds.coventry} to go down, margin included — they still price the badge, not the table. Truth's somewhere in there.</p>
              </details>
            </div>

            <div className="mt-4 flex flex-col items-center gap-1.5">
              <ShareCardButton card={shareCard} />
              <p data-share-cta className="text-center text-sm font-semibold text-[var(--hero-dim)]">
                One tap — drop it in the group chat.
              </p>
            </div>

            <div className="mt-5 border-t border-[var(--border)] pt-4 text-center text-xs font-medium leading-relaxed text-[var(--hero-dim)] sm:text-xs">
              <p className="inline">
                <span className="whitespace-nowrap">As of {snap.asOf}</span> · <span className="whitespace-nowrap">after matchweek {cov.played}</span>
                {checkedLabel ? <> · <span data-freshness-hero className="whitespace-nowrap font-semibold text-white">Last checked {checkedLabel}</span></> : ""}
                {updatedLabel ? <> · <span className="whitespace-nowrap">Last change {updatedLabel}</span></> : ""}
              </p>
              {showRefreshLine && (
                <>
                  <span aria-hidden="true">·</span>
                  <RefreshStatusLine
                    status={refreshStatus}
                    text={{ updated: "updated {time}", lastUpdated: "last updated {time}" }}
                  />
                </>
              )}
            </div>
          </div>
        </header>

        {/* Latest teaser (Kevin, 29 Dec 2026, hype v1.17.2; shirts
            v1.17.3; list-row redesign item 69, v1.18.3; orphan fix
            v1.18.4; chip-above-headline v1.18.5): BBC/Sky list rows —
            impact chip + owner shirt on their own top row, headline
            full width underneath (inline chip squeezed it into silly
            wraps like "Everton / chase Fernandez"), source+date
            under. Compact rows, natural height (items-start) so PC
            cards are no longer tall/empty; mobile shows 2 rows, PC
            3 columns of rows. Whole strip clickable, explicit CTA.
            Shirt hidden when story club ambiguous
            (latestStoryShirtTeam in lib.ts). */}
        {windowModel ? <TransferWindowPanel model={windowModel} /> : latestItems.length > 0 ? (
          // biome-ignore lint/a11y/useValidAnchor: in-page jump to #latest is navigation
          <a
            href="#latest"
            data-latest-teaser
            onClick={() => track("latest-teaser-click")}
            className="group mt-4 block overflow-hidden rounded-3xl border border-[var(--sky)]/60 bg-[var(--sky-16)] px-4 py-4 text-white transition duration-200 hover:-translate-y-0.5 hover:border-[var(--sky)] focus-visible:outline-2 focus-visible:outline-[var(--sky)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:px-5 sm:py-5"
          >
            <span className="flex flex-wrap items-center justify-between gap-3">
              <span className="min-w-0 font-[family-name:var(--font-display)] text-base font-black uppercase leading-tight tracking-[0.08em] text-[var(--sky)] sm:text-xl">Latest in the scrap — who&apos;s helping, who&apos;s hurting?</span>
              <span data-teaser-cta className="inline-flex min-h-11 shrink-0 items-center pill bg-[var(--sky)] px-4 py-2 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-[#06263f] transition group-hover:bg-white">See every twist →</span>
            </span>
            <span data-teaser-list className="mt-3 grid items-start gap-2 sm:grid-cols-3 sm:gap-2.5">
              {latestItems.slice(0, 3).map((u, i) => {
                const c = survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50);
                const rawSource = cleanSourceLabel(u.sourceLabel); const source = rawSource === "BBC Coventry & Warwickshire" ? "BBC C&W" : rawSource;
                const shirtTeam = latestStoryShirtTeam(u);
                return (
                <span key={u.headline} data-teaser-item className={`block min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 ${i === 2 ? "hidden sm:block" : ""}`}>
                  <span data-teaser-top className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5">
                    <span data-teaser-chip className="inline-flex w-fit shrink-0 whitespace-nowrap pill px-1.5 py-0.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide" style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}>
                      <span className="inline-flex items-center gap-1"><InlineIcon name={u.impact === "helps" ? "up" : u.impact === "hurts" ? "down" : "eye"} />{u.impact === "helps" ? "Helps us" : u.impact === "hurts" ? "Hurts us" : "Watch"}</span>
                    </span>
                    {isRumourStory(u) ? <span data-rumour-tag className="inline-flex w-fit shrink-0 whitespace-nowrap pill border border-dashed border-[var(--sky)] px-1.5 py-0.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-[var(--sky)]">{latestKickerLabel(u)}</span> : null}
                    </span>
                    {shirtTeam ? <ShirtIcon team={shirtTeam} context="latest-teaser" /> : null}
                  </span>
                  <span data-teaser-headline className="mt-1.5 block text-balance font-[family-name:var(--font-display)] text-base font-black leading-snug tracking-tight">{noOrphanHeadline(fanHeadline(u.headline))}</span>
                  <span data-teaser-source className="mt-1 block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--sky)]">{source} · {u.date}</span>
                </span>
                );
              })}
            </span>
          </a>
        ) : null}

        {/* Sticky mini-nav. Outer pill clips; inner row scrolls. Never
            justify-center an overflowing flex row — centred overflow
            clips both ends beyond scroll reach. Auto margins on the
            first/last links centre the row when it fits and collapse
            to zero when it scrolls, so every item stays reachable. */}
        <div className="sticky top-2 z-20 mt-4 overflow-hidden pill border border-[var(--border)] bg-[rgba(8,34,61,0.92)] shadow-[var(--shadow-pop)] backdrop-blur">
          <nav
            ref={navRef}
            aria-label="Jump to a section"
            className="sticky-nav flex flex-nowrap justify-start gap-1 overflow-x-auto p-1.5"
          >
            <span aria-hidden="true" className="w-2 shrink-0" />
            {[
              ...(windowModel ? [["Window", "#window"]] : []),
              [timing.nav, "#weekend"],
              ["Rivals", "#rivals"],
              ["Table", "#table"],
              ["Outlook", "#pace"],
              ["Stats", "#stats"],
              ["Fixtures", "#fixtures"],
              ["Simulator", "#simulator"],
              ["Latest", "#latest"],
              ["Pundits", "#pundits"],
              ["Wildcard", "#wildcard"],
              ["Method", "#method"],
            ].map(([label, href]) => {
              const active = activeNav === href;
              return (
                <a
                  key={href}
                  href={href}
                  data-nav={href}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setActiveNav(href)}
                  className={`flex min-h-11 shrink-0 items-center whitespace-nowrap pill px-2.5 py-2.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.06em] transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] ${active
                    ? "bg-[var(--sky)] text-[#06263f]"
                    : "text-[var(--dim)] hover:bg-[var(--sky-28)] hover:text-white"}`}
                >
                  {label}
                </a>
              );
            })}
            <span aria-hidden="true" className="w-2 shrink-0" />
          </nav>
        </div>

        {isStale ? (
          <p role="alert" className="mt-4 text-balance rounded-xl border px-4 py-3 text-base font-semibold leading-relaxed text-white" style={{ borderColor: survivalColour(32).borderStrong, background: survivalColour(32).bgStrong }}>
            Heads up: this data may be stale — last verified as of {snap.asOf}
            {refreshStatus?.error ? ", and the latest automatic refresh didn't complete" : ""}. Treat the
            percentages as the last confirmed picture, not live.
          </p>
        ) : null}

        {/* What matters (weekend/midweek/matchweek) + magic number / safe by Easter */}
        <section id="weekend" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div data-weekend-panel className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="calendar" oneLineDesktop={panelPhase === "results" && !!panelWeekend}
              sub={
                panelPhase === "results" && panelWeekend
                  ? `Matchweek ${panelWeekend.matchweek}: how the round treated us.`
                  : panelWeekend && panelProgress.partial
                    ? `Matchweek ${panelWeekend.matchweek}: results so far, plus who we still need to do us a favour.`
                    : panelWeekend
                      ? `Matchweek ${panelWeekend.matchweek}: who we need to lose, who we need to do us a favour.`
                    : "The next matchweek's rival fixtures will appear here after the next refresh."
              }
            >
              {panelPhase === "results" && panelWeekend
                ? `Matchweek ${panelWeekend.matchweek} — The Verdict`
                : timing.title}
            </SectionTitle>
            {panelPhase === "results" && panelWeekend ? (() => {
              // Same frozen importance order as the rooting guide
              // (Kevin, 26 Dec 2026): the Verdict must not reshuffle
              // the ranks the round was set with.
              const verdictFixtures = sortRootingFixtures(panelWeekend.fixtures, panelTable);
              const impacts = verdictFixtures.map((f) => resultImpact(f, panelTable, panelWeekend.fixtures));
              const count = (k: string) => impacts.filter((i) => i === k).length;
              return (
                <>
                  <div className="mb-3 text-white">
                    <p className="text-pretty text-base font-semibold leading-snug sm:text-lg">
                      {roundVerdictHeadline({ fixtures: panelWeekend.fixtures, cushionBefore: panelWeekend.cushionBefore, cushionAfter: panelWeekend.cushionAfter, table: panelTable })}
                      {panelWeekend.cushionAfter != null ? <span data-weekend-cushion-line className="text-[var(--sky)]">{" "}{weekendCushionLine(panelWeekend.cushionAfter, 0)}</span> : null}
                    </p>
                    <div data-verdict-counts className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-xs font-black uppercase leading-tight tracking-[0.03em] sm:text-base">
                      <span data-verdict-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(85).text, background: survivalColour(85).bg }}>{count("helps")} helped us</span>
                      <span data-verdict-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(50).text, background: survivalColour(50).bg }}>{count("neutral")} could&apos;ve been worse</span>
                      <span data-verdict-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(15).text, background: survivalColour(15).bg }}>{count("hurts")} hurt us</span>
                    </div>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {verdictFixtures.map((f, fi) => {
                      const impact = resultImpact(f, panelTable, panelWeekend.fixtures) ?? "neutral";
                      const outcomeOccurrence = impacts.slice(0, fi).filter((i) => (i ?? "neutral") === impact).length;
                      const c = survivalColour(impact === "helps" ? 85 : impact === "hurts" ? 15 : 50);
                      const ours = f.home === "Coventry City" || f.away === "Coventry City";
                      const wanted = effectiveWanted(f, panelTable, panelWeekend.fixtures);
                      const wantedLabel = ours
                        ? "Wanted: us to win"
                        : wanted === "draw" ? "Wanted: a draw"
                        : wanted === "home" ? `Wanted: ${fanTeamName(f.home)}`
                        : wanted === "away" ? `Wanted: ${fanTeamName(f.away)}`
                        : "No dog in this fight";
                      const gotLabel = resultOutcomeLabel(impact, outcomeOccurrence, panelWeekend.matchweek);
                      return (
                        <li key={`${f.home}-${f.away}`} data-weekend-home={f.home} data-weekend-card className="flex flex-wrap items-start gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2 sm:flex-nowrap" style={{ borderColor: c.border, background: c.bg }}>
                          <span data-weekend-rank aria-label={`Rank ${fi + 1}`} className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center self-start pill border border-[var(--border)] font-[family-name:var(--font-display)] text-sm font-black text-[var(--sky)]">#{fi + 1}</span>
                          <span className="min-w-[min(100%,12rem)] flex-1 sm:min-w-0">
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              <span className={`${CLUB_NAME} text-white`}>
                                {fanTeamName(f.home)} {f.homeGoals}–{f.awayGoals} {fanTeamName(f.away)}
                              </span>
                              <span className="whitespace-nowrap text-sm font-medium text-[var(--dim)]">{f.date}</span>
                            </span>
                            <span className={`mt-0.5 block text-pretty text-sm leading-snug ${ours ? "font-semibold text-white" : "font-medium text-[var(--dim)]"}`}>{weekendResultVerdict(f, panelTable, panelWeekend.cushionAfter, panelWeekend.fixtures, panelWeekend.cushionBefore)}</span>
                          </span>
                          {/* Label, not a button (v1.5.8): plain text with
                              a rule, no pill fill / tap-target height. */}
                          <span data-weekend-label className="w-full shrink-0 self-center border-t-2 px-2 pb-0.5 pt-1.5 text-center leading-tight sm:w-40 sm:border-l-4 sm:border-t-0 sm:py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.05em]" style={{ borderColor: c.border, color: c.text }}>
                            {wantedLabel} · {gotLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              );
            })() : panelWeekend && panelWeekend.fixtures.length ? (() => {
              const sortedFixtures = sortRootingFixtures(panelWeekend.fixtures, panelTable);
              const sortedImpacts = sortedFixtures.map((f) => resultImpact(f, panelTable, panelWeekend.fixtures));
              return (
              <>
              {panelProgress.partial ? (
                // Each count is an unbreakable segment (Kevin, 26 Dec
                // 2026): the summary used to wrap leaving "hurt us"
                // orphaned on its own line on mobile. Segments wrap
                // whole, counts carry the helped/neutral/hurt colours.
                <div data-weekend-partial-summary className="mb-4 text-white">
                  {/* Three equal coloured segments (Kevin, 26 Dec 2026):
                      the inline version orphaned "2 hurt us" alone. */}
                  <p className="text-sm font-semibold uppercase tracking-[0.12em] text-[var(--dim)]">So far</p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-center text-xs font-black uppercase leading-tight tracking-[0.03em] sm:text-base">
                    <span data-partial-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(85).text, background: survivalColour(85).bg }}>{panelProgress.helps} helped us</span>
                    <span data-partial-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(50).text, background: survivalColour(50).bg }}>{panelProgress.neutral} could&apos;ve been worse</span>
                    <span data-partial-segment className="rounded-lg px-1 py-1.5" style={{ color: survivalColour(15).text, background: survivalColour(15).bg }}>{panelProgress.hurts} hurt us</span>
                  </div>
                  <p data-weekend-cushion-line className="mt-2 text-sm font-semibold text-[var(--dim)]">
                    {panelWeekend.cushionAfter != null ? weekendCushionLine(panelWeekend.cushionAfter, panelProgress.pending) : `${panelProgress.pending} still to play.`}{" "}
                    <span data-all-to-play className="text-[var(--sky)]">All to play for.</span>
                  </p>
                </div>
              ) : null}
              <ul className="flex flex-col gap-2" data-rooting-order="frozen-rank">
                {sortedFixtures.map((f, fi) => {
                  const ours = f.home === "Coventry City" || f.away === "Coventry City";
                  const rowOf = (team: string) => panelTable.find((t) => t.team === team);
                  // Rooting follows the table (Kevin, 31 Dec 2026): a
                  // rival is below us, or above within six points. A
                  // club further above is no threat — back them
                  // against a club below us, never a draw. One rule
                  // in lib.ts (rootingWanted) drives BACK labels,
                  // wanted labels and verdict grades alike.
                  const sideOf = (team: string) => rootingSide(rowOf(team), panelCov);
                  let root = "No dog in this fight";
                  let why = "Neither club can hurt us here. No strong feelings.";
                  // Rotation index within each wording branch, not the raw
                  // fixture index: branch members can land 5 apart (fi % 5
                  // repeats), so count prior fixtures in the same branch.
                  const branchOf = (g: typeof f) => {
                    if (g.home === "Coventry City" || g.away === "Coventry City") return "ours";
                    const w = rootingWanted(g.home, g.away, panelTable);
                    if (w === "draw") return "draw";
                    if (w === "none") return "none";
                    const loser = w === "home" ? g.away : g.home;
                    return sideOf(loser) === "below" ? "keep-below" : "rival-above";
                  };
                  const variant = sortedFixtures
                    .slice(0, fi).filter((g) => g.homeGoals == null && branchOf(g) === branchOf(f)).length;
                  const pendingWanted = rootingWanted(f.home, f.away, panelTable);
                  if (ours) {
                    root = "PUSB!!!";
                    const posWith = (pts: number) => 1 + panelTable.filter((t) => t.team !== "Coventry City" && (t.points > pts || (t.points === pts && t.gd > panelCov.gd))).length;
                    const swing = (sim: typeof winSim) => (sim && noCitySim ? sim.survivalPct - noCitySim.survivalPct : null);
                    const fmt = (n: number | null) => (n == null ? "+––.–%" : `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`);
                    why = `Win and we could be ${ordinal(posWith(panelCov.points + 3))}. Survival up ~${fmt(swing(winSim))}. Get behind the lads.`;
                  } else if (pendingWanted === "draw") {
                    root = "Back a draw";
                    const drawBelow = [
                      "Both below us. A draw and both drop two points. Lovely.",
                      "Both below us — a draw stalls the pair of them.",
                      "Two rivals below us, one point each. Perfect.",
                    ];
                    const drawAbove = [
                      "Both above us. A draw keeps both within reach.",
                      "Both ahead of us. A draw keeps the gap as it is.",
                      "Both above us. Let them cancel each other out.",
                    ];
                    const drawLines = sideOf(f.home) === "below" ? drawBelow : drawAbove;
                    why = drawLines[variant % drawLines.length] ?? drawLines[0]!;
                  } else if (pendingWanted === "home" || pendingWanted === "away") {
                    const above = pendingWanted === "home" ? f.home : f.away;
                    const below = pendingWanted === "home" ? f.away : f.home;
                    const belowRow = rowOf(below);
                    root = `Back ${shortTeam(above)}`;
                    if (sideOf(below) === "below" && belowRow) {
                      // Rotate the wording so consecutive cards don't repeat.
                      const keepBelow = [
                        `${shortTeam(below)} stay below us where they belong. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. ${shortTeam(above)} win, please.`,
                        `${shortTeam(above)} keep ${shortTeam(below)} down there. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. No points for ${shortTeam(below)}.`,
                        `${shortTeam(below)} are below us, as it should be. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. ${shortTeam(above)} keep it that way.`,
                        `${shortTeam(below)} beneath us, ${ordinal(belowRow.pos)} on ${belowRow.points} pts. They stay down, we breathe easier.`,
                        `Keep ${shortTeam(below)} below us. ${ordinal(belowRow.pos)} on ${belowRow.points} pts — no favours, no points.`,
                      ];
                      why = keepBelow[variant % keepBelow.length] ?? keepBelow[0]!;
                    } else if (belowRow) {
                      // Threat above us v no-threat: back the no-threat
                      // side and drag the threat back into reach.
                      const rival = below;
                      const other = above;
                      const rivalRow = belowRow;
                      const gapPts = Math.abs(panelCov.points - rivalRow.points);
                      const gap = gapPts === 0 ? "level with us" : `${gapPts} point${gapPts === 1 ? "" : "s"} ${rivalRow.points > panelCov.points ? "ahead of" : "behind"} us`;
                      const closings = [`${shortTeam(other)} beat them and they stay in reach.`, `${shortTeam(rival)} lose and we hunt them down.`, `${shortTeam(rival)} drop points. Gap shrinks. We close in.`, `${shortTeam(other)} drag them back into the scrap.`];
                      why = `${shortTeam(rival)}: ${ordinal(rivalRow.pos)}, ${rivalRow.points} pts, ${gap}. ${closings[variant % closings.length] ?? closings[0]}`;
                    } else {
                      why = "Keep a rival in check. No favours.";
                    }
                  }
                  // Partial round: a played fixture flips to score +
                  // verdict straight away; BACK is only for pending.
                  const played = f.homeGoals != null && f.awayGoals != null;
                  const impact = played ? (resultImpact(f, panelTable, panelWeekend.fixtures) ?? "neutral") : null;
                  if (played && impact) {
                    const outcomeOccurrence = sortedImpacts.slice(0, fi).filter((i) => i === impact).length;
                    const wanted = effectiveWanted(f, panelTable, panelWeekend.fixtures);
                    const wantedLabel = ours
                      ? "Wanted: us to win"
                      : wanted === "draw" ? "Wanted: a draw"
                      : wanted === "home" ? `Wanted: ${fanTeamName(f.home)}`
                      : wanted === "away" ? `Wanted: ${fanTeamName(f.away)}`
                      : "No dog in this fight";
                    root = `${wantedLabel} · ${resultOutcomeLabel(impact, outcomeOccurrence, panelWeekend.matchweek)}`;
                    why = weekendResultVerdict(f, panelTable, panelWeekend.cushionAfter, panelWeekend.fixtures, panelWeekend.cushionBefore);
                  }
                  const c = played && impact
                    ? survivalColour(impact === "helps" ? 85 : impact === "hurts" ? 15 : 50)
                    : survivalColour(ours ? 72 : root === "Back a draw" ? 55 : 82);
                  return (
                    <li key={`${f.home}-${f.away}`} data-weekend-home={f.home} data-weekend-played={played || undefined} data-weekend-pending={!played || undefined} data-weekend-card className={`flex flex-wrap items-start gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2 sm:flex-nowrap ${played ? "" : ours ? "border-[var(--sky)]/70 bg-[var(--sky-16)]" : "border-[var(--border)] bg-[var(--white-04)]"}`} style={played ? { borderColor: c.border, background: c.bg } : undefined}>
                      <span data-weekend-rank aria-label={`Rank ${fi + 1}`} className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center self-start pill border border-[var(--border)] font-[family-name:var(--font-display)] text-sm font-black text-[var(--sky)]">#{fi + 1}</span>
                      <span className="min-w-[min(100%,12rem)] flex-1 sm:min-w-0">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={`${CLUB_NAME} text-white`}>
                            {played ? `${fanTeamName(f.home)} ${f.homeGoals}–${f.awayGoals} ${fanTeamName(f.away)}` : `${fanTeamName(f.home)} v ${fanTeamName(f.away)}`}
                          </span>
                          <span className="whitespace-nowrap text-sm font-medium text-[var(--dim)]">{f.date}{!played && f.kickoff ? ` · ${f.kickoff}` : ""}</span>
                        </span>
                        <span className={`mt-0.5 block text-pretty text-sm leading-snug ${ours ? "font-semibold text-white" : "font-medium text-[var(--dim)]"}`}>{why}</span>
                      </span>
                      {/* Label, not a button (v1.5.8): BACK… reads as
                          an instruction, so no pill fill or 44px height
                          inviting a tap that does nothing. Centred in
                          its column on PC and mobile (Kevin, v1.8.2). */}
                      <span
                        data-weekend-label
                        className="w-full shrink-0 self-center border-t-2 px-2 pb-0.5 pt-1.5 text-center leading-tight sm:w-40 sm:border-l-4 sm:border-t-0 sm:py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.05em]"
                        style={!played && ours ? { borderColor: "var(--sky)", color: "var(--sky)" } : { borderColor: c.border, color: c.text }}
                      >
                        {root}
                      </span>
                    </li>
                  );
                })}
              </ul>
              </>
              );
            })() : (
              <p className={BODY}>No rival fixtures yet. The next refresh will fill this in.</p>
            )}
          </div>

          <div data-magic-panel className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col lg:sticky lg:top-20 lg:h-auto lg:self-start`}>
            <SectionTitle icon="target" sub="Opta's projected safety line, and what safe by Easter takes.">
              Magic number
            </SectionTitle>
            {(() => {
              const predicted = snap.opta
                .map((o) => o.predictedPoints)
                .filter((v): v is number => v != null)
                .sort((a, b) => a - b);
              // Projected 18th = third-lowest Opta total among the contenders;
              // if Opta totals are missing, project 18th at their current pace.
              const eighteenthRow = snap.table.find((t) => t.pos === 18);
              const eighteenthAtPace = eighteenthRow
                ? eighteenthRow.points + (eighteenthRow.points / Math.max(1, eighteenthRow.played)) * (38 - eighteenthRow.played)
                : cov.points;
              const eighteenthProjected = predicted.length >= 3 ? (predicted[2] ?? eighteenthAtPace) : eighteenthAtPace;
              const safetyTarget = Math.floor(eighteenthProjected) + 1;
              const magicNeeded = Math.max(0, safetyTarget - cov.points);
              const maxes = snap.table
                .filter((t) => t.team !== "Coventry City")
                .map((t) => t.points + 3 * (38 - t.played))
                .sort((a, b) => a - b);
              const guaranteeTarget = (maxes[2] ?? cov.points) + 1;
              const monthIdx = (date: string) => {
                const word = date.split(/\s+/).find((w) => MONTHS[w.toLowerCase()] !== undefined);
                return word ? (MONTHS[word.toLowerCase()] ?? 0) : 0;
              };
              const dayNum = (date: string) => Number(date.match(/(\d{1,2})/)?.[1] ?? 1);
              // Easter Sunday in the season's closing spring (2027: 28 March);
              // fixtures on/before it count.
              const beforeEaster = snap.fixtures.filter((f) => {
                const m = monthIdx(f.date);
                const seasonMonth = m >= 7 ? m - 12 : m; // Dec = -1, Jan = 0 ... Mar = 2
                return seasonMonth < 2 || (seasonMonth === 2 && dayNum(f.date) <= 28);
              });
              const easterXPts = beforeEaster.reduce((sum, f) => sum + marketXPts(f), 0);
              const easterProjected = cov.points + easterXPts;
              const to36ByEaster = Math.max(0, 36 - cov.points);
              const easterPpg = beforeEaster.length > 0 ? to36ByEaster / beforeEaster.length : 0;
              const route = (needed: number) => {
                const wins = Math.floor(needed / 3);
                const draws = needed - wins * 3;
                return needed === 0 ? "Already there" : `${wins} win${wins === 1 ? "" : "s"}${draws ? ` + ${draws} draw${draws === 1 ? "" : "s"}` : ""}`;
              };
              const tiles = [
                {
                  label: "Points to the safety line",
                  value: `${magicNeeded}`,
                  note: `to reach ${safetyTarget} pts — one above the projected 18th (${eighteenthProjected.toFixed(1)}${predicted.length >= 3 ? ", Opta" : ", at their current pace"})`,
                  colour: survivalColour(50 + (gamesLeft - magicNeeded) * 1.2),
                  bar: { pct: safetyTarget > 0 ? (cov.points / safetyTarget) * 100 : 100,
                    left: `${cov.points} banked`, right: `${safetyTarget} target`,
                    aria: `${cov.points} of ${safetyTarget} points banked` },
                  rows: [
                    ["Cheapest route", route(magicNeeded)],
                    ["Pace needed", gamesLeft > 0 ? `${(magicNeeded / gamesLeft).toFixed(2)}/game` : "—"],
                    ["Our current pace", `${(cov.points / Math.max(1, cov.played)).toFixed(2)}/game`],
                    ["Games left", `${gamesLeft}`],
                  ] as [string, string][],
                },
                {
                  label: "Safe by Easter?",
                  value: `${beforeEaster.length} games`,
                  note: `to Easter Sunday (28 Mar): ${to36ByEaster} pts for 36 by then is ${easterPpg.toFixed(2)}/game; the market view expects ≈${easterXPts.toFixed(1)}, landing us on ≈${easterProjected.toFixed(0)}`,
                  colour: survivalColour(50 + (easterProjected - 34) * 7),
                  bar: { pct: Math.min(100, (easterProjected / 36) * 100),
                    left: `≈${easterProjected.toFixed(0)} projected`, right: "36 by Easter",
                    aria: `Market view projects about ${easterProjected.toFixed(0)} points by Easter, against 36 for safety` },
                  rows: [
                    ["Needed for 36", `${to36ByEaster} pts`],
                    ["Cheapest route", route(to36ByEaster)],
                    ["Market expects", `≈${easterXPts.toFixed(1)} pts`],
                    ["Shortfall on market view", easterProjected >= 36 ? "None — safe" : `≈${(36 - easterProjected).toFixed(0)} pts`],
                  ] as [string, string][],
                },
              ];
              return (
                <>
                  <div data-magic-tiles className="grid flex-1 gap-2.5 lg:flex-none lg:gap-2">
                    {tiles.map((tile) => (
                      <div key={tile.label} data-magic-tile className="flex flex-col rounded-xl border px-4 py-3.5 lg:px-3.5 lg:py-2.5" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                        <p className={MICRO}>{tile.label}</p>
                        <p className="mt-1 font-[family-name:var(--font-display)] text-4xl font-black leading-none tracking-tight" style={{ color: tile.colour.text }}>
                          {tile.value}
                        </p>
                        <p className="mt-1.5 text-sm font-medium leading-snug text-[var(--dim)]">{tile.note}</p>
                        <div className="mt-3.5 lg:mt-2.5">
                          <div className="h-3 overflow-hidden pill bg-[var(--white-08)]" role="img" aria-label={tile.bar.aria}>
                            <div className="h-full pill" style={{ width: `${Math.min(100, Math.max(0, tile.bar.pct))}%`, background: tile.colour.text }} />
                          </div>
                          <p className="mt-1.5 flex justify-between text-xs font-semibold uppercase tracking-[0.08em] text-[var(--dim)]">
                            <span>{tile.bar.left}</span><span>{tile.bar.right}</span>
                          </p>
                        </div>
                        <dl className="mt-2 grid flex-1 grid-cols-2 content-evenly gap-x-4 gap-y-2.5 pt-2 lg:flex-none lg:content-start lg:gap-y-1.5 lg:pt-1.5">
                          {tile.rows.map(([k, v]) => (
                            <div key={k} className="border-t border-[var(--border)] pt-2">
                              <dt className={MICRO}>{k}</dt>
                              <dd className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-black leading-tight tracking-tight text-white">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-sm font-medium leading-relaxed text-[var(--dim)]">
                    Mathematical guarantee is a different beast: {guaranteeTarget} points, because even the
                    bottom club could theoretically win every game left. The practical line above is the one
                    to chase.
                  </p>
                </>
              );
            })()}
          </div>
        </section>

        {/* Rival risk + table: matched panels, content spread to fill
            the shared height so neither ends in dead space. */}
        <section id="rivals" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-2">
          <div data-rival-panel className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="shield" sub="The clubs who can drag us down — or go down with us.">
              Rival risk
            </SectionTitle>
            {(() => {
              const bar = cushionBarModel({ cushion, pos: cov.pos, gamesLeft });
              const zoneColour = bar.zone === "danger" || bar.zone === "relegated" ? "var(--danger)"
                : bar.zone === "tight" ? "var(--amber)"
                : bar.zone === "clear" ? "var(--sky)" : "hsl(150 68% 70%)";
              return (
                <div className="mb-5 rounded-2xl border border-[var(--border)] bg-[var(--white-04)] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--sky)]">The cushion</span>
                    <span className="font-[family-name:var(--font-display)] text-xl font-black uppercase tracking-tight" style={{ color: zoneColour }}>{bar.headline}</span>
                  </div>
                  <div className="relative mt-3" role="img" aria-label={`Cushion bar: ${bar.headline}. ${bar.verdict} Scale minus 6 to plus 10 points clear of 18th.`}>
                    <div className="flex h-5 overflow-hidden pill" aria-hidden="true">
                      <div style={{ width: "37.5%", background: "hsla(4, 65%, 52%, 0.55)" }} />
                      <div style={{ width: "18.75%", background: "hsla(40, 85%, 52%, 0.55)" }} />
                      <div style={{ width: "18.75%", background: "var(--sky-45)" }} />
                      <div style={{ width: "25%", background: "hsla(150, 60%, 45%, 0.55)" }} />
                    </div>
                    <div aria-hidden="true" className="absolute -top-1 h-7 w-[3px] -translate-x-1/2 rounded bg-white" style={{ left: "37.5%" }} />
                    <div aria-hidden="true" className="absolute top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 pill border-[3px] border-white" style={{ left: `${bar.markerPct}%`, background: zoneColour }} />
                  </div>
                  <div aria-hidden="true" className="relative mt-2 h-4 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--dim)]">
                    <span className="absolute left-0">−6</span>
                    <span className="absolute -translate-x-1/2" style={{ left: "37.5%" }}>Drop line</span>
                    <span className="absolute right-0">+10</span>
                  </div>
                  <p className="mt-1 text-base font-semibold text-white">{bar.verdict}</p>
                </div>
              );
            })()}
            <div data-rival-lens className="mb-4 grid grid-cols-3 gap-1.5" role="group" aria-label="Rival risk lens">
              {(["risk","table","form"] as RivalLens[]).map((lens) => (
                <button key={lens} type="button" aria-pressed={rivalLens===lens} onClick={() => { setRivalLens(lens); track("rival-lens-select"); }}
                  className={`min-h-11 pill border px-2 text-xs font-semibold uppercase tracking-[0.12em] transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] ${rivalLens===lens ? "border-[var(--sky)] bg-[var(--sky)] text-[#07182c]" : "border-[var(--border)] text-[var(--dim)] hover:text-white"}`}>{lens}</button>
              ))}
            </div>
            {(() => {
              const rivalRows = sortRivals(scrapTeams(snap)
                .map((team) => {
                  const opta = snap.opta.find((o) => o.team === team);
                  // New scrap teams (Bournemouth, 26 Dec 2026) may have an
                  // Opta predicted total but no published Opta relegation
                  // %: show the total, and label the % as site model.
                  if (opta && opta.relegationPct == null)
                    return { ...opta, relegationPct: baseSim?.relegatedPctByTeam[team] ?? null, siteModelPct: true };
                  return opta ?? { team, predictedPoints: null, relegationPct: baseSim?.relegatedPctByTeam[team] ?? null, siteModelOnly: true };
                })
                // UI17 #12 lens ordering (risk/table/form).
                , rivalLens, (o) => ({ ...(snap.table.find((t) => t.team === o.team) ?? {}), risk: snap.odds.rivals?.[o.team] ? impliedPct(snap.odds.rivals[o.team]!) : 0 }));
              // Risk is ordered by relegation probability, so its red
              // line sits below the three predicted down (Kevin,
              // 24 Dec); Table keeps it above 18th. Form has no
              // line: form order is not table order, so a line
              // above 18th lands mid-list and reads as a cut-off
              // that is not there (Kevin, 24 Dec).
              const redIdx = rivalLens === "risk"
                ? Math.min(3, rivalRows.length)
                : rivalLens === "table"
                  ? rivalRows.findIndex((o) => snap.table.find((t) => t.team === o.team)?.pos === 18)
                  : -1;
              return (
            <div data-rival-rows className="relative grid flex-1 gap-4 [grid-auto-rows:1fr]">
              {/* Red line overlays the gap above 18th (v1.5.5): as a
                  flow slot it moved with the lens order and made the
                  gap before 18th bigger than every other gap. Overlay
                  = zero layout height. Label bold (v1.5.6, Kevin):
                  Risk below the top three predicted down, Table
                  above 18th, Form no line at all (v1.5.7). */}
              {redIdx > 0 ? (
                <div className="pointer-events-none absolute left-0 right-0 z-10 border-t-[3px] border-t-[var(--danger)]"
                  style={{ top: `calc(${redIdx} * ((100% - ${(rivalRows.length - 1) * 16}px) / ${rivalRows.length} + 16px) - 8px)` }}>
                  <span data-red-line className="absolute right-0 top-0 -translate-y-1/2 whitespace-nowrap bg-[#0b2a4a] pl-2 text-xs font-black uppercase leading-none tracking-[0.12em] text-[var(--danger)]">{rivalLens === "risk" ? "Predicted down — above line" : "Red line — drop below"}</span>
                </div>
              ) : null}
              {rivalRows.map((o) => {
                  const row = snap.table.find((t) => t.team === o.team);
                  const isCov = o.team === "Coventry City";
                  const c = survivalColour(100 - (o.relegationPct ?? 50));
                  const fp = formPoints(row?.form);
                  const metric = rivalLens === "table" ? `${row?.points ?? "—"}` : rivalLens === "form" ? `${fp}/15` : pctWhole(o.relegationPct);
                  // Form lens colour (Kevin, 24 Dec): coloured by
                  // survival pace. 5 pts from five is 1.0 pts/game —
                  // exactly the ~38-pt survival pace — so 5-7 is
                  // amber, 8+ (pulling clear) green, 4 or fewer
                  // (below survival pace) red. Metric + bar. The metric
                  // label ("down" / "pts") takes the
                  // same colour in every lens (Kevin, 24 Dec:
                  // "4/15 PTS same colour", then DOWN and Table
                  // PTS too — labels stayed grey).
                  const formColour = fp >= 8 ? "#4ade80" : fp >= 5 ? "#fbbf24" : "var(--danger)";
                  const formZone = fp >= 8 ? "strong" : fp >= 5 ? "mixed" : "poor";
                  // Table lens colour (Kevin, 24 Dec): position,
                  // points metric AND bar all coloured by table
                  // zone — red 18th-20th, amber 15th-17th, green
                  // 14th or above. v1.5.9 coloured only the position
                  // label; the metric/bar kept the Opta survival
                  // colour, so bottom-placed Man Utd (Opta 38%
                  // down) showed yellow. Risk lens keeps the Opta
                  // colour: there, probability is the meaning.
                  const tableZone = !row ? "clear" : row.pos >= 18 ? "drop" : row.pos >= 15 ? "danger" : "clear";
                  const tableColour = tableZone === "drop" ? "var(--danger)" : tableZone === "danger" ? "#fbbf24" : "#4ade80";
                  const lensColour = rivalLens === "form" ? formColour
                    : rivalLens === "table" ? tableColour
                    : o.relegationPct == null ? "var(--dim)" : c.text;
                  // "pts" in Table and Form alike (Kevin, v1.8.2: drop the
                  // word FORM, the lens tab already says it).
                  const metricLabel = rivalLens === "risk" ? "down" : "pts";
                  const barPct = rivalLens === "table" ? Math.min(100, ((row?.points ?? 0) / 40) * 100) : rivalLens === "form" ? (fp / 15) * 100 : rivalBarFill(o.relegationPct).widthPct;
                  return (
                    <div key={o.team} data-rival-row={o.team}>
                      <div data-rival-header className="flex items-center justify-between gap-1.5 sm:gap-2">
                        <span className="flex min-w-0 flex-nowrap items-center gap-x-1.5 sm:gap-x-2">
                          <ShirtIcon team={o.team} />
                          <span data-rival-name className={`${CLUB_NAME} max-[430px]:text-sm ${isCov ? "text-[var(--sky)]" : "text-white"}`}>
                            {shortTeam(o.team)}
                          </span>
                          {row ? <span data-rival-meta className="whitespace-nowrap font-sans text-xs font-medium normal-case tracking-normal text-[var(--dim)] max-[430px]:tracking-[-0.02em] sm:text-sm">{rivalLens !== "table" ? <>{ordinal(row.pos)} · {row.points} pts</> : <span data-table-pos data-pos-zone={tableZone} className="font-black" style={{ color: tableColour }}>{ordinal(row.pos)}</span>}</span> : null}
                        </span>
                        <span className="min-w-[5.2rem] shrink-0 whitespace-nowrap text-right sm:min-w-[7.5rem] font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" data-form-zone={rivalLens === "form" ? formZone : undefined} data-table-zone={rivalLens === "table" ? tableZone : undefined} style={{ color: lensColour }}>{metric}<span data-metric-label className="ml-1 font-sans text-xs font-semibold uppercase tracking-[0.04em] sm:tracking-[0.12em]" style={{ color: lensColour }}>{metricLabel}</span></span>
                      </div>
                      <div className="mt-1.5 h-4 overflow-hidden pill bg-[var(--white-08)]" role="img" aria-label={rivalLens === "table" && row ? `${o.team} ${ordinal(row.pos)} on ${row.points} points` : rivalLens === "form" ? `${o.team} ${fp} form points from their last five` : o.relegationPct == null ? `${o.team} relegation probability calculating` : `${o.team} relegation probability ${o.relegationPct.toFixed(1)} percent`}>
                        <div
                          className="h-full pill"
                          data-rival-bar
                          data-bar-zone={rivalLens === "table" ? tableZone : rivalLens === "form" ? formZone : undefined}
                          style={{
                            width: `${barPct}%`,
                            minWidth: barPct > 0 ? rivalBarFill(barPct).minWidthPx || undefined : undefined,
                            background: lensColour,
                            boxShadow: isCov ? "0 0 0 1.5px #ffffff" : undefined,
                          }}
                        />
                      </div>
                      {/* One line always (v1.5.5): the long unpublished
                          note wrapped to two lines for Spurs/Everton,
                          making their row taller and the gaps uneven.
                          Ahead/form/bookies detail lives in Table/Form
                          lenses and the table panel. */}
                      <p data-rival-note className="mt-1 whitespace-nowrap text-sm font-medium text-[var(--dim)]">
                        {o.predictedPoints != null
                          ? (o as { siteModelPct?: boolean }).siteModelPct
                            ? rivalLens === "risk"
                              ? `Opta final total: ${o.predictedPoints.toFixed(1)} pts · ${pctWhole(o.relegationPct)} down is our model`
                              : `Opta final total: ${o.predictedPoints.toFixed(1)} pts`
                            : `Opta final total: ${o.predictedPoints.toFixed(1)} pts`
                          : (o as { siteModelOnly?: boolean }).siteModelOnly ? `${pctWhole(o.relegationPct)} down is our model · no Opta total yet` : "Opta final total unavailable"}
                      </p>
                    </div>
                  );
                })}
            </div>
              );
            })()}
            {(() => {
              const odd = snap.opta
                .filter((o) => o.team !== "Coventry City" && o.relegationPct != null && o.relegationPct < (optaCov?.relegationPct ?? 100))
                .map((o) => ({ o, row: snap.table.find((t) => t.team === o.team) }))
                .filter((x) => x.row && x.row.pos > cov.pos)
                .sort((a, b) => (b.row?.pos ?? 0) - (a.row?.pos ?? 0))[0];
              if (!odd?.row) return null;
              return (
                <p className={`mt-4 ${BODY}`}>
                  The oddity: {shortTeam(odd.o.team)} are {ordinal(odd.row.pos)} on {odd.row.points} points yet Opta rates
                  them safer than us ({pctWhole(odd.o.relegationPct)} down vs our {pctWhole(optaCov?.relegationPct ?? 0)}),
                  because the model credits their squad and underlying numbers. If they don&apos;t start winning
                  soon, that assumption is the first thing that breaks — in our favour.
                </p>
              );
            })()}
          </div>

          <div id="table" className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full scroll-mt-20 flex-col`}>
            <SectionTitle icon="table" sub="Bottom half. Red line: the drop. Form: last five.">
              The table
            </SectionTitle>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable table region must be keyboard-focusable */}
            <div className="flex-1 overflow-x-auto" tabIndex={0} role="region" aria-label="League table, bottom half">
              <table className="h-full w-full text-sm font-medium sm:text-base">
                <thead>
                  <tr className="border-b-2 border-[var(--sky)]/50 text-left text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)]">
                    <th className="py-2.5 pl-2.5 pr-2 sm:pl-3.5 sm:pr-2.5">#</th>
                    <th className="py-2.5 pr-2 sm:pr-2.5">Team</th>
                    <th className="py-2.5 pr-2 text-right sm:pr-2.5">P</th>
                    <th className="py-2.5 pr-2 text-right sm:pr-2.5">GD</th>
                    <th className="py-2.5 pr-2.5 text-right sm:pr-3.5">Pts</th>
                    <th className="py-2.5 pr-2.5 text-right sm:pr-3.5">Form</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.table.slice(10).map((t) => {
                    const isCov = t.team === "Coventry City";
                    const shortName = shortTeam(t.team);
                    return (
                    <tr
                      key={t.team}
                      style={isCov ? undefined : t.pos >= 18 ? { background: survivalColour(12).bg } : t.pos >= 16 ? { background: survivalColour(45).bg } : undefined}
                      className={`border-b border-[var(--border)] last:border-0 ${
                        isCov
                          ? "bg-[var(--sky)] font-[family-name:var(--font-display)] font-black uppercase tracking-tight text-[#07182c]"
                          : "font-medium text-white/90"
                      } ${t.pos === 18 ? "border-t-[3px] border-t-[var(--danger)]" : ""}`}
                    >
                      <td className="py-3.5 pl-2.5 pr-2 sm:pl-3.5 sm:pr-2.5">{t.pos}</td>
                      <td className="py-3.5 pr-2 sm:pr-2.5">
                        <span className="sm:hidden">{shortName}</span>
                        <span className="hidden sm:inline">{t.team}</span>
                      </td>
                      <td className="py-3.5 pr-2 text-right sm:pr-2.5">{t.played}</td>
                      <td className="py-3.5 pr-2 text-right sm:pr-2.5">{t.gd > 0 ? `+${t.gd}` : t.gd}</td>
                      <td className="py-3.5 pr-2.5 text-right font-[family-name:var(--font-display)] text-lg font-black sm:pr-3.5" style={isCov ? undefined : { color: survivalColour(t.pos >= 18 ? 18 : t.pos >= 16 ? 45 : 78).text }}>{t.points}</td>
                      <td className="py-3.5 pr-2.5 sm:pr-3.5">
                        {t.form && t.form.length > 0 ? (
                          <span
                            className="flex justify-end gap-px sm:gap-1"
                            role="img"
                            aria-label={`${t.team} form, last ${t.form.length}, oldest to newest: ${t.form.join(", ")}`}
                          >
                            {t.form.map((r, i) => {
                              const c = survivalColour(r === "W" ? 82 : r === "D" ? 50 : 14);
                              return (
                                <span
                                  key={i}
                                  aria-hidden="true"
                                  className="flex h-5 w-4 items-center justify-center rounded-md font-[family-name:var(--font-display)] text-xs font-black sm:h-6 sm:w-6 sm:text-xs"
                                  style={
                                    isCov
                                      ? { background: "rgba(7,24,44,0.88)", color: c.text, boxShadow: `inset 0 0 0 1.5px ${c.borderStrong}` }
                                      : { background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1.5px ${c.borderStrong}` }
                                  }
                                >
                                  {r}
                                </span>
                              );
                            })}
                          </span>
                        ) : (
                          <span className="block text-right text-[var(--dim)]" aria-label={`${t.team} form not available`}>—</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {/* The gaps that matter */}
            <div className="pt-4">
              <div className="grid grid-cols-3 gap-2.5">
                {(() => {
                  const above = snap.table.find((t) => t.pos === cov.pos - 1);
                  const _eighteenth = snap.table.find((t) => t.pos === 18);
                  const tiles = [
                    {
                      label: "Points from last five",
                      value: cov.form ? `${cov.form.reduce((sum, r) => sum + (r === "W" ? 3 : r === "D" ? 1 : 0), 0)}` : "—",
                      note: cov.form ?? "form unavailable",
                      colour: survivalColour(cov.form ? 30 + cov.form.reduce((sum, r) => sum + (r === "W" ? 3 : r === "D" ? 1 : 0), 0) * 5 : 50),
                    },
                    {
                      label: above ? `Behind ${ordinal(above.pos)}` : "Top of the table",
                      value: above ? `${above.points - cov.points}` : "—",
                      note: above ? `${shortTeam(above.team)} are next above us` : "",
                      colour: survivalColour(above ? 62 - (above.points - cov.points) * 6 : 80),
                    },
                    {
                      label: "Our goal difference",
                      value: `${cov.gd > 0 ? "+" : ""}${cov.gd}`,
                      note: `${cov.gf} scored · ${cov.ga} conceded`,
                      colour: survivalColour(cov.gd >= 0 ? 75 : Math.max(8, 55 + cov.gd * 2)),
                    },
                  ];
                  return tiles.map((tile) => (
                    <div key={tile.label} data-table-stat-tile className="flex flex-col items-center rounded-xl border px-2 py-3 text-center sm:px-3" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                      <p className={`${MICRO} flex h-12 items-start justify-center leading-tight`}>{tile.label}</p>
                      <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black leading-none tracking-tight sm:text-4xl" style={{ color: tile.colour.text }}>
                        {tile.value}
                      </p>
                      {Array.isArray(tile.note) ? (
                        <p data-form-letters className="mt-1.5 flex items-center justify-center gap-1 text-xs font-black" role="img" aria-label={`Form, oldest to newest: ${tile.note.join(", ")}`}>
                          {tile.note.map((r, i) => (
                            <span key={i} aria-hidden="true" data-form-letter={r} style={{ color: survivalColour(r === "W" ? 82 : r === "D" ? 50 : 14).text }}>
                              {r}{i < tile.note.length - 1 ? <span className="ml-1 font-semibold text-[var(--dim)]">·</span> : null}
                            </span>
                          ))}
                        </p>
                      ) : (
                        <p className="mt-1 break-words text-xs font-semibold text-[var(--dim)]">{tile.note}</p>
                      )}
                    </div>
                  ));
                })()}
              </div>
              <p className={`mt-3 ${BODY}`}>
                {(() => {
                  const maxPlayed = Math.max(...snap.table.map((t) => t.played));
                  const inHand = snap.table.filter((t) => t.pos > 10 && t.played < maxPlayed);
                  return inHand.length > 0
                    ? `Game in hand: ${inHand.map((t) => shortTeam(t.team)).join(", ")} (${inHand[0]?.played} played) — the table flatters nobody until those are played. `
                    : "";
                })()}
                {cov.gd <= Math.min(...snap.table.map((t) => t.gd))
                  ? "Our goal difference is the joint-worst in the division — worth a point against us if it comes down to a tie-break."
                  : "Goal difference could yet matter if it comes down to a tie-break."}
              </p>
            </div>
          </div>
        </section>

        {/* Likely final total distribution + points needed. Anchor stays #pace so old links keep working. */}
        <section id="pace" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="pace"
              longOneLine
              sub="6,000 simulated seasons. Taller bar, likelier finish; colour is what that total would mean."
            >
              Likely final total
            </SectionTitle>
            <DistributionChart
              sim={baseSim}
              points={cov.points}
              played={cov.played}
              predicted={optaCov?.predictedPoints ?? null}
              optaSurvival={optaSurvival}
            />
          </div>

          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex flex-col`}>
            <SectionTitle icon="checklist" sub={`${gamesLeft} games left. Current rate: ${(cov.points / cov.played).toFixed(2)} points per\u00a0game.`}>
              What we need
            </SectionTitle>
            <div className="flex flex-1 flex-col gap-2.5">
              {[36, 38, 40].map((target) => {
                const needed = Math.max(0, target - cov.points);
                const ppg = gamesLeft > 0 ? needed / gamesLeft : 0;
                // Colour by how the required pace compares with our current pace.
                const c = survivalColour(55 + (cov.points / cov.played - ppg) * 110);
                // Cheapest exact route to the target, and the defeats it allows.
                const wins = Math.floor(needed / 3);
                const draws = needed - wins * 3;
                const lossesAllowed = Math.max(0, gamesLeft - wins - draws);
                const route =
                  needed === 0
                    ? "Already there. Feet up."
                    : target === 36
                      ? "the quickest way to usual safety."
                      : target === 38
                        ? "the route to breathing room."
                        : "the route to the old 40-point myth.";
                return (
                  <div key={target} className={`${INNER} flex flex-1 flex-col justify-center`} style={{ borderColor: c.border, background: c.bg }}>
                    <div className="flex items-baseline justify-between">
                      <span className="font-[family-name:var(--font-display)] text-4xl font-black leading-none tracking-tight sm:text-5xl" style={{ color: c.text }}>{target}<span className="ml-2 font-sans text-sm font-semibold uppercase tracking-[0.12em] text-[var(--dim)]">points</span></span>
                      <span className="whitespace-nowrap text-sm font-semibold text-white/90 sm:text-base">
                        {needed} more · {ppg.toFixed(2)}/game
                      </span>
                    </div>
                    <div
                      className="relative mt-2.5 h-5 overflow-hidden pill bg-[var(--white-08)]"
                      role="img"
                      aria-label={`${cov.points} of ${target} points banked, ${needed} still needed`}
                    >
                      <div
                        className="h-full pill"
                        style={{
                          width: `${Math.min(100, (cov.points / target) * 100)}%`,
                          background: c.text,
                        }}
                      />
                      <span className="absolute inset-0 flex items-center justify-between px-2.5 text-xs font-semibold uppercase tracking-[0.1em] text-white">
                        <span className="pill bg-[#07182c]/85 px-1.5 py-0.5">{cov.points} banked</span>
                        <span className="pill bg-[#07182c]/85 px-1.5 py-0.5">{needed} to go</span>
                      </span>
                    </div>
                    <p className="mt-2.5 text-base font-semibold leading-snug text-white/95 sm:text-base">
                      <span className="font-[family-name:var(--font-display)] font-black tracking-tight" style={{ color: c.text }}>
                        {needed === 0 ? "Done" : `${wins}W${draws > 0 ? ` · ${draws}D` : ""}${lossesAllowed > 0 ? ` · ${lossesAllowed}L allowed` : ""}`}
                      </span>{" "}
                      — {route}
                    </p>
                    <p className={`mt-1.5 ${BODY}`}>
                      {target === 36
                        ? "18th has averaged 35.2 in the 20-team era — usually enough."
                        : target === 38
                          ? "Breathing room in most seasons."
                          : "The old safety mark: down on 40+ only three times, none since 2002/03."}
                    </p>
                  </div>
                );
              })}
            </div>
            {/* Where the current pace and the models say we land */}
            <div className="pt-3">
              <div className="grid grid-cols-3 gap-2.5">
                {(() => {
                  const atCurrentRate = cov.points + (cov.points / cov.played) * gamesLeft;
                  const marketTotal = cov.points + remainingFixtures.reduce((sum, f) => sum + marketXPts(f), 0);
                  const tiles = [
                    { label: "At our current rate", value: atCurrentRate, note: `${(cov.points / cov.played).toFixed(2)}/game held` },
                    ...(optaCov?.predictedPoints != null
                      ? [{ label: "Opta's prediction", value: optaCov.predictedPoints, note: "supercomputer" }]
                      : []),
                    { label: "Bookies' expected", value: marketTotal, note: "odds-implied run-in" },
                  ];
                  return tiles.map((tile) => {
                    const c = survivalColour(50 + (tile.value - 38) * 9);
                    return (
                      <div key={tile.label} data-outlook-tile className="flex min-h-28 flex-col items-center justify-center rounded-xl border px-1.5 py-3.5 text-center sm:min-h-32 sm:px-3" style={{ borderColor: c.border, background: c.bg }}>
                        <p className="flex min-h-8 items-center justify-center text-xs font-semibold uppercase leading-tight tracking-[0.14em] text-[var(--dim)] sm:text-xs">{tile.label}</p>
                        <p className="mt-1.5 font-[family-name:var(--font-display)] text-3xl font-black leading-none tracking-tight sm:text-4xl" style={{ color: c.text }}>
                          {tile.value.toFixed(1)}
                        </p>
                        <p className="mt-1.5 text-xs font-semibold leading-tight text-[var(--dim)] sm:text-sm">{tile.note}</p>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </section>


        {/* Stats: expected points, bottom half (Kevin, 2 Jan 2027).
            Between the model tiles and Remaining fixtures, where he
            pointed. Hides itself when figures lag the table. */}
        {(() => {
          const stats = statsTileModel(snap);
          return stats ? <StatsTile stats={stats} /> : null;
        })()}

        {/* Fixtures: run-in summary first, filters, next five by default,
            grouped by matchweek (UI17 #7).
            Bookmaker prices stay listed wherever we have them. */}
        <section id="fixtures" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle icon="fixtures" sub={`${remainingFixtures.length} games left. Five will define us. Difficulty and swing: see Method.`}>
            Remaining fixtures ({remainingFixtures.length})
          </SectionTitle>
          {(() => {
            const fixtures = remainingFixtures;
            const totalXPts = fixtures.reduce((sum, f) => sum + blendedXPts(f), 0);
            const marketTotalXPts = fixtures.reduce((sum, f) => sum + marketXPts(f), 0);
            const formValues = fixtures.map(formXPts).filter((v): v is number => v != null);
            const formTotalXPts = formValues.length ? formValues.reduce((sum, v) => sum + v, 0) : null;
            const sixPointers = fixtures.filter((f) => isSixPointer(snap, f.opponent));
            const leverageRanked = fixtures
              .filter((f) => f.leverage != null)
              .sort((a, b) => (a.leverage?.rank ?? 99) - (b.leverage?.rank ?? 99));
            const biggestSwing = leverageRanked[0];
            const smallestSwing = leverageRanked[leverageRanked.length - 1];
            const homeXPts = fixtures.filter((f) => f.venue === "H").reduce((sum, f) => sum + blendedXPts(f), 0);
            const awayXPts = totalXPts - homeXPts;
            const windowSize = Math.min(5, fixtures.length);
            let hardest: { from: Fixture; to: Fixture; avg: number } | null = null;
            let easiest: { from: Fixture; to: Fixture; avg: number } | null = null;
            for (let i = 0; i + windowSize <= fixtures.length; i++) {
              const slice = fixtures.slice(i, i + windowSize);
              const avg = slice.reduce((sum, f) => sum + blendedXPts(f), 0) / windowSize;
              const first = slice[0];
              const last = slice[slice.length - 1];
              if (!first || !last) continue;
              if (!hardest || avg < hardest.avg) hardest = { from: first, to: last, avg };
              if (!easiest || avg > easiest.avg) easiest = { from: first, to: last, avg };
            }
            const stats = [
              {
                label: "Blended expected points",
                value: `≈${totalXPts.toFixed(1)}`,
                note: `finish ≈${Math.round(cov.points + totalXPts)} pts`,
                colour: survivalColour(50 + (cov.points + totalXPts - 38) * 9),
              },
              {
                label: "Six-pointers left",
                value: `${sixPointers.length}`,
                note: sixPointers.map((f) => `${shortTeam(f.opponent)} (${f.venue})`).join(" · ") || "none",
                colour: survivalColour(68),
              },
              ...(hardest
                ? [{
                    label: `Hardest ${windowSize}-game stretch`,
                    value: `${hardest.avg.toFixed(2)}/game`,
                    note: `MW${hardest.from.matchweek}–${hardest.to.matchweek}: ${shortTeam(hardest.from.opponent)} (${hardest.from.venue}) to ${shortTeam(hardest.to.opponent)} (${hardest.to.venue})`,
                    colour: survivalColour(18),
                  }]
                : []),
              ...(easiest
                ? [{
                    label: `Kindest ${windowSize}-game stretch`,
                    value: `${easiest.avg.toFixed(2)}/game`,
                    note: `MW${easiest.from.matchweek}–${easiest.to.matchweek}: ${shortTeam(easiest.from.opponent)} (${easiest.from.venue}) to ${shortTeam(easiest.to.opponent)} (${easiest.to.venue})`,
                    colour: survivalColour(80),
                  }]
                : []),
            ];
            return (
              <div className="mb-4 rounded-xl border border-[var(--sky)]/60 bg-[linear-gradient(155deg,var(--sky-16),var(--sky-08))] px-4 py-3.5">
                <p className={MICRO}>The run-in at a glance</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
                  {stats.map((stat) => (
                    <div key={stat.label} className="min-w-0">
                      <p className="font-[family-name:var(--font-display)] text-xl min-[400px]:text-2xl font-black leading-none tracking-tight" style={{ color: stat.colour.text }}>
                        {stat.value}
                      </p>
                      <p className="mt-1 text-sm font-semibold uppercase tracking-[0.1em] text-white/90">{stat.label}</p>
                      <p className="mt-0.5 text-sm font-medium leading-snug text-[var(--dim)]">{stat.note}</p>
                    </div>
                  ))}
                </div>
                <details data-run-in-detail className="group mt-3 border-t border-[var(--border)] pt-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 pill border border-[var(--border)] bg-[var(--surface-alt)] px-4 text-sm font-semibold uppercase tracking-[0.12em] text-[var(--sky)] focus-visible:outline-2 focus-visible:outline-[var(--sky)] [&::-webkit-details-marker]:hidden">Run-in detail<span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center pill bg-[var(--sky)] text-[var(--on-accent)] transition-transform group-open:rotate-180"><InlineIcon name="chevron-down" /></span></summary>
                <p data-market-paragraph className="pb-2 text-base font-medium leading-relaxed text-[var(--dim)]">
                  Market ≈{marketTotalXPts.toFixed(1)} · Form {formTotalXPts != null ? `≈${formTotalXPts.toFixed(1)}` : "unavailable"} ·
                  Blend ≈{totalXPts.toFixed(1)}. The blended view expects ≈{homeXPts.toFixed(1)} of those points
                  at home and ≈{awayXPts.toFixed(1)} away — our home form has to carry us.
                  {biggestSwing?.leverage && smallestSwing?.leverage ? (
                    <>
                      {" "}Biggest swing of the {remainingFixtures.length} games left: {shortTeam(biggestSwing.opponent)} ({biggestSwing.venue}) moves our survival
                      chance by ≈{biggestSwing.leverage.swingPp.toFixed(1)} points between a win and a loss;
                      even the smallest swing, {shortTeam(smallestSwing.opponent)} ({smallestSwing.venue}), is
                      ≈{smallestSwing.leverage.swingPp.toFixed(1)} points. That narrow range is why the
                      card labels are relative — top five season-defining, next seven huge, the rest
                      big. Every game matters; the six-pointers matter most, because the rival&apos;s
                      points move too.
                    </>
                  ) : null}
                </p>
                </details>
              </div>
            );
          })()}
          {(() => {
            const matchesPrimary = (f: Fixture, key: typeof fixtureFilter) =>
              key === "all" ? true : key === "six" ? isSixPointer(snap, f.opponent) : key === "home" ? f.venue === "H" : f.venue === "A";
            // Stable counts: each button always shows its own total in
            // the run-in, whatever the other facet is set to. Faceted
            // counts collapsed to a row of zeroes when an empty
            // difficulty (Banker, currently 0) was selected, which
            // read as broken. A screen-reader-only live count below
            // carries the combined result instead.
            const primaryCount = (key: typeof fixtureFilter) =>
              remainingFixtures.filter((f) => matchesPrimary(f, key)).length;
            const difficultyCount = (n: number) =>
              remainingFixtures.filter((f) => f.fdr === n).length;
            const matched = remainingFixtures.filter(
              (f) => matchesPrimary(f, fixtureFilter) && (difficultyFilter == null || f.fdr === difficultyFilter),
            ).length;
            const showing = fixturesExpanded ? matched : Math.min(5, matched);
            const anyFilter = fixtureFilter !== "all" || difficultyFilter != null;
            const resetFilters = () => {
              setFixtureFilter("all");
              setDifficultyFilter(null);
              setFixturesExpanded(false);
              track("fixtures-filter-reset");
              // Kevin (24 Dec): Reset should also take the sideways
              // filter bar back to the start, so "All" is visible and
              // selected — not left scrolled over at Winnable/Scrap.
              // Focus follows to All (Reset unmounts, focus would
              // otherwise drop to the page body).
              const bar = fixtureFilterBarRef.current;
              const allBtn = bar?.querySelector<HTMLButtonElement>('[data-fixture-filter="all"]');
              requestAnimationFrame(() => {
                const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                bar?.scrollTo({ left: 0, behavior: reduced ? "auto" : "smooth" });
                allBtn?.focus({ preventScroll: true });
              });
            };
            return (
              <div className="mb-3.5">
              <div className="flex items-center gap-2">
              <div ref={fixtureFilterBarRef} data-fixtures-filter-bar className="filter-scroll flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:gap-1" role="group" aria-label="Filter remaining fixtures">
                {(
                  [
                    ["all", "All"],
                    ["six", "Six-pointers"],
                    ["home", "Home"],
                    ["away", "Away"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    data-fixture-filter={key}
                    aria-pressed={fixtureFilter === key}
                    onClick={() => { setFixtureFilter(key); setFixturesExpanded(false); track(`fixtures-filter-${key}`); }}
                    className="min-h-11 shrink-0 whitespace-nowrap pill px-2 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-normal transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] lg:px-1.5"
                    style={
                      fixtureFilter === key
                        ? { background: "var(--sky-28)", color: "#ffffff", boxShadow: "inset 0 0 0 2px var(--sky)" }
                        : { background: "var(--sky-16)", color: "var(--dim)", boxShadow: "inset 0 0 0 1px var(--border)" }
                    }
                  >
                    <span>{label} · {primaryCount(key)}</span>
                  </button>
                ))}
                <span aria-hidden="true" className="h-6 w-px shrink-0 bg-[var(--white-14)]" />
                {(
                  [
                    [1, "Banker"],
                    [2, "Winnable"],
                    [3, "Scrap"],
                    [4, "Underdogs"],
                    [5, "Free hit"],
                  ] as const
                ).map(([n, label]) => {
                  const c = survivalColour(85 - (n - 1) * 17.5);
                  const active = difficultyFilter === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      aria-label={`${n} ${label} · ${difficultyCount(n)} — filter by difficulty`}
                      onClick={() => {
                        setDifficultyFilter(active ? null : n);
                        setFixturesExpanded(false);
                        track(active ? "fixtures-difficulty-off" : `fixtures-difficulty-${n}`);
                      }}
                      className="min-h-11 shrink-0 whitespace-nowrap pill px-2 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-normal transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] lg:px-1.5"
                      style={{
                        background: active ? c.bgStrong : c.bg,
                        color: c.text,
                        boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? c.borderStrong : c.border}`,
                        opacity: active || difficultyFilter == null ? 1 : 0.82,
                      }}
                    >
                      {n} {label} · {difficultyCount(n)}
                    </button>
                  );
                })}
              </div>
              {anyFilter ? (
                <button
                  type="button"
                  aria-label="Reset — clear fixture filters"
                  onClick={resetFilters}
                  className="min-h-11 shrink-0 whitespace-nowrap pill px-2.5 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-normal text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                  style={{ background: "var(--sky-28)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                >
                  Reset
                </button>
              ) : null}
              </div>
              {/* Count kept for screen readers only — no visible line. */}
              <p aria-live="polite" className="sr-only">
                Showing {showing} of {matched} fixtures
              </p>
              </div>
            );
          })()}
          {(() => {
            const visible = remainingFixtures.filter(
              (f) =>
                (fixtureFilter === "all"
                  ? true
                  : fixtureFilter === "six"
                    ? isSixPointer(snap, f.opponent)
                    : fixtureFilter === "home"
                      ? f.venue === "H"
                      : f.venue === "A") &&
                (difficultyFilter == null || f.fdr === difficultyFilter),
            );
            const displayed = fixturesExpanded ? visible : visible.slice(0, 5);
            const groups: { matchweek: number; items: Fixture[] }[] = [];
            for (const f of displayed) {
              const last = groups[groups.length - 1];
              if (last && last.matchweek === f.matchweek) last.items.push(f);
              else groups.push({ matchweek: f.matchweek, items: [f] });
            }
            if (visible.length === 0)
              // No second Reset here: the filter bar above already shows
              // its Reset whenever a filter is active (Kevin spotted both
              // at once, 23 Dec 2026). One reset, in one place.
              return <p className={BODY}>No fixtures match that combination.</p>;
            return (<>
              {/* PC: matchweek groups flow 3-across (v1.5.3). Each group
                  is one Coventry fixture, so a per-group 3-col grid left
                  every card at 1/3 width with 2/3 dead space beside it. */}
              <div data-fixtures-grid className="grid lg:grid-cols-3 lg:gap-x-2 lg:gap-y-4">
              {groups.map((group) => (
              <div key={group.matchweek} data-fixture-matchweek={group.matchweek} className="mb-4 flex flex-col last:mb-0 lg:mb-0">
                <h3 className="mb-2.5 font-[family-name:var(--font-display)] text-lg font-black uppercase tracking-[0.12em] text-[#8fd0ff]">
                  Matchweek {group.matchweek}
                </h3>
                <div className="grid flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
                  {group.items.map((f) => {
                    const sixPointer = isSixPointer(snap, f.opponent);
                    return (
                      <div
                        key={f.matchweek}
                        data-fixture-card
                        // One background shade for every fixture card
                        // (v1.5.6, Kevin): six-pointers keep the sky
                        // border + star label, not a different fill.
                        className={`flex h-full min-h-[16rem] flex-col rounded-xl border bg-[var(--white-04)] px-4 py-3.5 lg:h-[17rem] ${
                          sixPointer ? "border-[var(--sky)]/70" : "border-[var(--border)]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`flex flex-nowrap items-center gap-2 whitespace-nowrap ${CLUB_NAME} text-white`}>
                              <ShirtIcon team={f.opponent} context="fixture" />
                              <span className="min-w-0">{shortTeam(f.opponent)} <span className="whitespace-nowrap font-sans text-sm font-semibold normal-case tracking-normal text-[var(--sky)]">({f.venue})</span></span>
                            </p>
                            <p data-fixture-date className="mt-1.5 min-h-11 text-base font-semibold leading-snug text-[#eaf5fd]">
                              {f.date}{f.kickoff ? ` · ${f.kickoff}` : ""} · MW{f.matchweek}
                              {sixPointer ? <>{" "}<span data-fixture-six-pointer className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#8fd0ff]"><InlineIcon name="star" />Six-pointer<InlineIcon name="star" /></span></> : null}
                            </p>
                          </div>
                          <span className="flex shrink-0 flex-col items-center gap-1">
                            <span
                              className="rounded-md px-2.5 py-1 font-[family-name:var(--font-display)] text-lg font-black leading-none"
                              style={(() => { const c = survivalColour(85 - (f.fdr - 1) * 17.5); return { background: c.bg, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }; })()}
                              aria-label={`Difficulty ${f.fdr} of 5`}
                            >
                              {f.fdr}
                            </span>
                            <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-white/90">
                              {["", "Banker", "Winnable", "Scrap", "Underdogs", "Free hit"][f.fdr] ?? ""}
                            </span>
                          </span>
                        </div>
                        <div data-fixture-details className="mt-2.5 h-[4.5rem] space-y-1.5 text-base font-medium leading-snug tracking-[-0.05em] text-white/95">
                          {formatFixtureOdds(f) ? <p data-fixture-odds>{formatFixtureOdds(f)}</p> : null}
                          {f.leverage ? (
                            <p
                              data-fixture-swing
                              className="whitespace-nowrap tracking-[-0.08em]"
                              aria-label={`Swing approximately ${f.leverage.swingPp.toFixed(1)} percentage points, ${ordinal(f.leverage.rank)} biggest of ${remainingFixtures.length}, ${f.leverage.label.replace(/ swing$/, "")}`}
                              title={`${f.leverage.label}: model survival ${f.leverage.winSurvivalPct.toFixed(1)}% if we win, ${f.leverage.drawSurvivalPct.toFixed(1)}% if we draw, ${f.leverage.lossSurvivalPct.toFixed(1)}% if we lose`}
                            >
                              Swing <span className="font-semibold text-white">≈{f.leverage.swingPp.toFixed(1)}pp</span>
                              {" "}· #{f.leverage.rank}
                              {" "}·{" "}
                              <span
                                data-fixture-swing-label
                                className="font-black"
                                style={{ color: swingSignificance(f.leverage.label).colour }}
                              >
                                {swingSignificance(f.leverage.label).text}
                              </span>
                            </p>
                          ) : null}
                        </div>
                        <div aria-hidden="true" className="min-h-3 flex-1" />
                        <div className="grid grid-cols-3 gap-2 border-t border-[var(--border)] pt-3">
                          {([
                            ["Market", `≈${marketXPts(f).toFixed(2)}`, false],
                            ["Form", formXPts(f) != null ? `≈${formXPts(f)!.toFixed(2)}` : "—", false],
                            ["Blend", `≈${blendedXPts(f).toFixed(2)}`, true],
                          ] as const).map(([label, value, strong]) => (
                            <span key={label} className="flex flex-col">
                              <span data-fixture-xpts-label className="text-sm font-semibold uppercase tracking-[0.08em] text-[#d9edfb]">{label}</span>
                              <span data-fixture-xpts-value className={`font-[family-name:var(--font-display)] text-lg font-black tabular-nums leading-snug tracking-tight ${strong ? "text-white" : "text-white/90"}`}>{value}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              ))}
              </div>
              {visible.length > 5 ? (
                <button
                  type="button"
                  data-fixtures-expand
                  aria-expanded={fixturesExpanded}
                  onClick={() => { setFixturesExpanded(!fixturesExpanded); track(fixturesExpanded ? "fixtures-show-next-five" : "fixtures-show-all"); }}
                  className="mt-1 min-h-11 w-full pill px-4 py-2.5 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                  style={{ background: "var(--sky-16)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                >
                  {fixturesExpanded
                    ? fixturesCollapseLabel(fixtureFilter, difficultyFilter)
                    : fixturesExpandLabel(fixtureFilter, difficultyFilter, visible.length)}
                </button>
              ) : null}
              <FloatingShowFewer sectionId="fixtures" expanded={fixturesExpanded && visible.length > 5}
                label={`${fixturesCollapseLabel(fixtureFilter, difficultyFilter)} fixtures`}
                text={fixturesCollapseLabel(fixtureFilter, difficultyFilter)}
                onCollapse={() => { track("fixtures-show-next-five-floating"); setFixturesExpanded(false); }} />
            </>);
          })()}
          <p className={`mt-3.5 ${BODY}`}>
            {(() => {
              const ones = snap.fixtures.filter((f) => f.fdr === 1).length;
              const fives = snap.fixtures.filter((f) => f.fdr === 5);
              const totalXPts = snap.fixtures.reduce((sum, f) => sum + blendedXPts(f), 0);
              const marketTotalXPts = snap.fixtures.reduce((sum, f) => sum + marketXPts(f), 0);
              const formVals = snap.fixtures.map(formXPts).filter((v): v is number => v != null);
              const formTotalXPts = formVals.length ? formVals.reduce((sum, v) => sum + v, 0) : null;
              return (
                <>
                  {ones === 0 ? (
                    <>
                      There are <strong className="text-[var(--text)]">no 1s left</strong> in this run-in —
                      no remaining game is a banker. Even the kindest fixtures are only 2s:
                      winnable, not gimmes.{" "}
                    </>
                  ) : null}
                  {fives.length > 0 ? (
                    <>
                      The only 5s are {fives.map((f) => `${shortTeam(f.opponent)} (${f.venue})`).join(", ")}.{" "}
                    </>
                  ) : null}
                  Add them up and the market alone has us taking about {marketTotalXPts.toFixed(1)} more points
                  {formTotalXPts != null ? <>, form alone about {formTotalXPts.toFixed(1)}</> : null}; the blend shown
                  in this fixtures section is about <strong className="text-[var(--text)]">{totalXPts.toFixed(1)} more points</strong> — a
                  finish around <strong className="text-[var(--text)]">{Math.round(cov.points + totalXPts)} points</strong>.
                  That comparison lets our goals for and against have a say here, while the headline model stays
                  market-based for now.
                </>
              );
            })()}
          </p>
        </section>

        {/* Scenario simulator */}
        <section id="simulator" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle icon="sliders" sub="Pick the next five. See what it does to us.">
            Scenario simulator: the next five
          </SectionTitle>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-2">
              {nextFive.map((f) => (
                <div
                  key={f.matchweek}
                  data-simulator-row
                  /* Compact on mobile too (Kevin 23 Dec: dead space):
                     club/date left, W/D/L right on one row at every
                     width instead of stacked tall cards on phones. */
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--white-04)] px-3.5 py-2.5 sm:min-h-[5rem] sm:gap-3 sm:py-3"
                >
                  <div className="min-w-0">
                    <span data-simulator-name className="flex min-w-0 items-center gap-1.5 font-[family-name:var(--font-display)] text-sm font-black uppercase leading-tight tracking-[-0.03em] text-white sm:gap-2 sm:text-lg sm:tracking-[-0.02em]">
                      <ShirtIcon team={f.opponent} context="simulator" />
                      <span className="min-w-0 whitespace-nowrap">{shortTeam(f.opponent)} <span className="whitespace-nowrap font-sans text-sm font-semibold normal-case tracking-normal text-[var(--sky)]">({f.venue})</span></span>
                    </span>
                    <span className="mt-1 block text-pretty text-sm font-medium leading-snug text-[var(--dim)] sm:text-sm">
                      {f.date}{f.kickoff ? ` · ${f.kickoff}` : ""} · MW{f.matchweek}
                      {isSixPointer(snap, f.opponent) ? " · six-pointer" : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1" role="group" aria-label={`Result against ${shortTeam(f.opponent)}`}>
                    {(["W", "D", "L"] as Result[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={scenario[f.matchweek] === r}
                        aria-label={`${r} — ${r === "W" ? "Win" : r === "D" ? "Draw" : "Lose"} against ${shortTeam(f.opponent)}`}
                        onClick={() => {
                          track(`simulator-pick-${r.toLowerCase()}`);
                          setScenario((prev) => {
                            const next = { ...prev };
                            if (next[f.matchweek] === r) delete next[f.matchweek];
                            else next[f.matchweek] = r;
                            return next;
                          });
                        }}
                        className={`h-11 w-11 shrink-0 rounded-lg font-[family-name:var(--font-display)] text-lg font-black transition sm:w-12 ${
                          scenario[f.matchweek] === r
                            ? r === "W"
                              ? "bg-[var(--safe)] text-[#07182c]"
                              : r === "D"
                                ? "bg-[var(--amber)] text-[#07182c]"
                                : "bg-[var(--danger)] text-[#07182c]"
                            : "border border-[var(--border)] bg-[var(--white-08)] text-[var(--dim)]"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div data-simulator-presets className="flex flex-wrap justify-center gap-2 pt-1 lg:justify-start">
                {(
                  [
                    { result: "W" as Result, label: "Win all five", track: "simulator-win-all", activeClass: "border-[var(--safe)] bg-[var(--safe)] text-[#07182c]" },
                    { result: "D" as Result, label: "Draw all five", track: "simulator-draw-all", activeClass: "border-[var(--amber)] bg-[var(--amber)] text-[#07182c]" },
                    { result: "L" as Result, label: "Lose all five", track: "simulator-lose-all", activeClass: "border-[var(--danger)] bg-[var(--danger)] text-[#07182c]" },
                  ] as const
                ).map((preset) => {
                  // Active state is derived from the picks, so the
                  // highlight persists until a pick changes or Reset
                  // clears them (Kevin, 24 Dec) — no separate state
                  // to drift out of sync.
                  const active = nextFive.length > 0 && nextFive.every((f) => scenario[f.matchweek] === preset.result);
                  return (
                    <button
                      key={preset.result}
                      type="button"
                      data-simulator-preset={preset.result}
                      aria-pressed={active}
                      onClick={() => { setScenario(Object.fromEntries(nextFive.map((f) => [f.matchweek, preset.result]))); track(preset.track); }}
                      className={`min-h-11 pill border px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] transition ${active ? preset.activeClass : "border-[var(--sky)]/50 bg-[var(--hero-chip)] text-[var(--sky)]"}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => { setScenario({}); track("simulator-reset"); }}
                  className="min-h-11 pill border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] text-[var(--sky)]"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className={`${INNER} p-5 text-center [&_p]:text-pretty`} aria-busy={scenarioSim == null || scenarioUpdating} style={(() => { const c = survivalColour(scenarioSim?.survivalPct ?? 50); return { borderColor: c.borderStrong, background: c.bg }; })()}>
              <p className={`${MICRO} mx-auto max-w-[34ch] text-balance`}>
                {scenarioSet === 0 ? "Our survival chance, site model (no results fixed)" : `Our survival chance with ${scenarioPoints} pts from the next five`}
              </p>
              <p className="mt-2 font-[family-name:var(--font-display)] text-7xl font-black tracking-tighter" style={scenarioSim ? { color: survivalColour(scenarioSim.survivalPct).text } : { color: "var(--dim)" }}>
                {pct1(scenarioSim?.survivalPct)}
              </p>
              {scenarioSet > 0 ? (
                <p className="mx-auto mt-1.5 max-w-[36ch] text-balance text-base font-semibold" style={{ color: scenarioDelta == null ? "var(--dim)" : scenarioDelta >= 0 ? "var(--safe)" : "var(--danger)" }}>
                  {scenarioDelta == null
                    ? `––.– percentage points vs the ${pct1(baseSim?.survivalPct)} baseline`
                    : `${scenarioDelta >= 0 ? "+" : ""}${scenarioDelta.toFixed(1)} percentage points vs the ${pct1(baseSim?.survivalPct)} baseline`}
                  {scenarioUpdating && scenarioSim ? " · updating…" : ""}
                </p>
              ) : (
                <p className="mx-auto mt-1.5 max-w-[36ch] text-balance text-base font-semibold text-[var(--dim)]">
                  Baseline — pick results to move it
                </p>
              )}
              <p className="mx-auto mt-1 max-w-[38ch] text-balance text-sm font-semibold leading-relaxed text-[var(--dim)]">
                {scenarioSet === 0
                  ? `The market view expects ≈${nextFive.reduce((sum, f) => sum + marketXPts(f), 0).toFixed(1)} points from these five.`
                  : `${scenarioPoints} points taken from the ${scenarioSet} picked game${scenarioSet === 1 ? "" : "s"} (market view expected ≈${nextFive.filter((f) => scenario[f.matchweek]).reduce((sum, f) => sum + marketXPts(f), 0).toFixed(1)} from them).`}
              </p>
              <p className={`mx-auto mt-3 max-w-[38ch] text-balance ${BODY}`}>
                <strong className="text-[var(--text)]">Median final total: {scenarioSim?.medianPoints ?? "––"} points.</strong>{" "}
                80% of simulations land between {scenarioSim?.p10Points ?? "––"} and {scenarioSim?.p90Points ?? "––"}.
              </p>
              <p className="mx-auto mt-2 max-w-[42ch] text-sm font-medium leading-relaxed text-[var(--dim)]">
                Unpicked games are still simulated.
                {(() => {
                  const six = nextFive.filter((f) => isSixPointer(snap, f.opponent));
                  return six.length > 0
                    ? ` The six-pointer${six.length === 1 ? "" : "s"} in this run (${six.map((f) => `${shortTeam(f.opponent)} (${f.venue})`).join(", ")}) move${six.length === 1 ? "s" : ""} the number most.`
                    : " No six-pointers here. Just bank the points and move on.";
                })()}
              </p>
            </div>
          </div>
        </section>

        {/* Latest in the relegation battle — merged What's Changed +
            January Window (23 Dec 2026), same tile format as pundits.
            Old #changed/#window anchors kept as aliases so shared
            links still land here. */}
        <section id="latest" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <span id="changed" aria-hidden="true" className="absolute -top-20" />
          <FilterSectionTitle icon="flame"
            filters={
              <div data-filter-grid className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:w-auto xl:flex-wrap xl:gap-1" role="group" aria-label="Filter latest in the relegation battle">
              {(
                [
                  { key: "all", label: "All", icon: null, colour: null },
                  { key: "helps", label: "Helps us", icon: "up" as const, colour: survivalColour(85) },
                  { key: "hurts", label: "Hurts us", icon: "down" as const, colour: survivalColour(15) },
                  { key: "watch", label: "Watch", icon: "eye" as const, colour: survivalColour(50) },
                  { key: "transfers", label: "Transfers", icon: "swap" as const, colour: TRANSFER_COLOUR },
                  { key: "team-news", label: "Team news", icon: "injury" as const, colour: TEAM_NEWS_COLOUR },
                ] as const
              ).map((f) => {
                const count = f.key === "all" ? latestItems.length
                  : f.key === "transfers" ? latestItems.filter((u) => latestKicker(u) === "Transfer").length
                  : f.key === "team-news" ? latestItems.filter((u) => latestKicker(u) === "Team news").length
                  : latestItems.filter((u) => u.impact === f.key).length;
                const active = latestFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setLatestFilter(f.key); setLatestExpanded(false); track(`latest-filter-${f.key}`); }}
                    className="flex min-h-11 w-full items-center justify-center whitespace-nowrap pill px-1.5 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-normal transition xl:w-auto xl:px-2.5"
                    style={
                      f.colour
                        ? {
                            background: active ? f.colour.bgStrong : f.colour.bg,
                            color: f.colour.text,
                            boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                            opacity: active ? 1 : 0.88,
                          }
                        : {
                            background: active ? "var(--sky-28)" : "var(--sky-16)",
                            color: active ? "#ffffff" : "var(--dim)",
                            boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                          }
                    }
                  >
                    <span className="inline-flex items-center gap-1">{f.icon ? <InlineIcon name={f.icon} /> : null}{f.label} · {count}</span>
                  </button>
                );
              })}
              </div>
            }
          >
            Latest in the relegation battle
          </FilterSectionTitle>
          {filteredLatest.length === 0 ? (
            <p className={BODY}>
              {latestFilter === "transfers"
                ? "No transfer stories in the last fortnight. January will fix that."
                : latestFilter === "team-news"
                  ? "No team news in the last fortnight. Long may that last."
                  : "Quiet fortnight down there. Too quiet."}
            </p>
          ) : (
            <>
            <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {visibleLatest.map((u) => {
                const c = survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50);
                const source = cleanSourceLabel(u.sourceLabel);
                const category = latestKickerLabel(u);
                const headline = fanHeadline(u.headline);
                return (
                  <li
                    key={`${u.date}-${u.headline}`}
                    className="flex h-full min-w-0 flex-col rounded-xl border border-[var(--border)] bg-[var(--white-04)] px-4 py-3.5"
                  >
                    <p className="flex flex-wrap items-center gap-2">
                      <span
                        className="shrink-0 whitespace-nowrap pill px-2 py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide"
                        style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                      >
                        <span className="inline-flex items-center gap-1.5"><InlineIcon name={u.impact === "helps" ? "up" : u.impact === "hurts" ? "down" : "eye"} />{u.impact === "helps" ? "Helps us" : u.impact === "hurts" ? "Hurts us" : "Watch"}</span>
                      </span>
                    </p>
                    {/* One impact pill + one kicker (Kevin, 31 Dec
                        2026): seven story types incl. Contract, no topic/source
                        pills repeating the same thing. */}
                    <p className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        title={category}
                        data-tile-kicker
                        className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--dim)]"
                      >
                        {category}
                      </span>
                    </p>
                    <h3
                      data-latest-headline
                      className="mt-2.5 text-balance font-[family-name:var(--font-display)] font-black leading-tight tracking-tight text-white"
                      style={{ fontSize: headline.length > 44 ? 14 : headline.length > 28 ? 16 : 18 }}
                    >
                      {headline}
                    </h3>
                    <p data-outlet-line className="mt-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--sky)] sm:text-xs sm:tracking-[0.08em]">
                      {source.replaceAll("BBC Coventry & Warwickshire", "BBC C&W")} · {u.date}
                    </p>
                    <p className="mt-2 flex-1 text-pretty text-base font-medium leading-relaxed text-[var(--dim)]">
                      {shortTeamNamesInText(fanVoice(u.detail))}
                    </p>
                    <p className="mt-2">
                      <a
                        href={u.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => track("latest-source-click")}
                        className="inline-flex min-h-11 items-center text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                      >
                        Source: {source}
                      </a>
                    </p>
                  </li>
                );
              })}
            </ol>
            {filteredLatest.length > tilePage ? (
              <p className="mt-4 text-center">
                <button
                  type="button"
                  aria-expanded={latestExpanded}
                  onClick={() => {
                    track(latestExpanded ? "latest-show-fewer" : "latest-show-more");
                    setLatestExpanded((v) => !v);
                  }}
                  className="min-h-11 pill px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                  style={{ background: "var(--sky-28)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                >
                  {latestExpanded
                    ? "Show fewer"
                    : `Show ${filteredLatest.length - tilePage} more`}
                </button>
              </p>
            ) : null}
            </>
          )}
          <FloatingShowFewer sectionId="latest" expanded={latestExpanded}
            label="Show fewer latest stories"
            onCollapse={() => { track("latest-show-fewer-floating"); setLatestExpanded(false); }} />
        </section>

        {/* Pundit sentiment: opinion only, never a model input */}
        <section id="pundits" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <FilterSectionTitle icon="mic"
            filters={
              pundits.length === 0 ? null : (
                <div data-filter-grid className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:w-auto xl:flex-wrap xl:gap-1" role="group" aria-label="Filter pundit sentiment">
                {(
                  [
                    { key: "all", label: "All", icon: null, colour: null },
                    ...PUNDIT_SENTIMENTS.map((s) => ({ key: s.key, label: s.label, icon: PUNDIT_ICONS[s.key] ?? null, colour: survivalColour(s.colourPct) })),
                  ] as const
                ).map((f) => {
                  const count = f.key === "all" ? pundits.length
                    : pundits.filter((p) => p.sentiment === f.key).length;
                  const active = punditFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setPunditFilter(f.key); setPunditExpanded(false); track(`pundits-filter-${f.key}`); }}
                      className="flex min-h-11 w-full items-center justify-center whitespace-nowrap pill px-1.5 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-normal transition xl:w-auto xl:px-2.5 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                      style={
                        f.colour
                          ? {
                              background: active ? f.colour.bgStrong : f.colour.bg,
                              color: f.colour.text,
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                              opacity: active ? 1 : 0.88,
                            }
                          : {
                              background: active ? "var(--sky-28)" : "var(--sky-16)",
                              color: active ? "#ffffff" : "var(--dim)",
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                            }
                      }
                    >
                      <span className="inline-flex items-center gap-1">{f.icon ? <InlineIcon name={f.icon} /> : null}{f.label} · {count}</span>
                    </button>
                  );
                })}
                </div>
              )
            }
          >
            Doubters and believers
          </FilterSectionTitle>
          {pundits.length === 0 ? (
            <p className={BODY}>No pundit takes tracked yet — the next editorial refresh will start filling this in.</p>
          ) : (
            <>
              {filteredPundits.length === 0 ? (
                <p className={BODY}>No one's said it yet. Give them time.</p>
              ) : (
              <>
              <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {visiblePundits.map((p) => {
                  const meta = PUNDIT_SENTIMENTS.find((s) => s.key === p.sentiment) ?? PUNDIT_SENTIMENTS[1];
                  const c = survivalColour(meta.colourPct);
                  const arc = punditArc(snap?.pundits ?? [], p.pundit);
                  const earlier = arc.slice(0, -1);
                  const flip = punditFlip(arc);
                  const receiptsKey = p.pundit.trim().toLowerCase();
                  const receiptsOpen = openReceipts.has(receiptsKey);
                  return (
                    <li
                      key={`${p.pundit}-${p.date}-${p.sourceUrl}`}
                      className="flex h-full min-w-0 flex-col rounded-xl border border-[var(--border)] bg-[var(--white-04)] px-4 py-3.5"
                    >
                      <p className="flex flex-wrap items-center gap-2">
                        <span
                          className="shrink-0 whitespace-nowrap pill px-2 py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide"
                          style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                        >
                          <span className="inline-flex items-center gap-1.5">{PUNDIT_ICONS[p.sentiment] ? <InlineIcon name={PUNDIT_ICONS[p.sentiment]!} /> : null}{meta.label}</span>
                        </span>
                        {isLocalPundit(p.pundit, p.outlet, p.sourceUrl) ? (
                          <span
                            data-local-pill
                            className="shrink-0 whitespace-nowrap pill px-2 py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide"
                            style={{ background: LOCAL_COLOUR.bg, color: LOCAL_COLOUR.text, boxShadow: `inset 0 0 0 1px ${LOCAL_COLOUR.border}` }}
                          >
                            <span className="inline-flex items-center gap-1.5"><InlineIcon name="home" />Local</span>
                          </span>
                        ) : null}
                      </p>
                      {/* Kicker always on its own line under the
                          pills (Kevin, 23 Dec): with the ⌂ Local pill
                          it slid to the next line, without it sat
                          beside the sentiment pill — inconsistent
                          tile to tile, mobile and PC. */}
                      {p.kicker ? (
                        <p
                          title={p.kicker}
                          data-tile-kicker
                          className="mt-2 text-xs font-semibold uppercase tracking-[0.05em] text-[var(--dim)]"
                        >
                          {p.kicker}
                        </p>
                      ) : null}
                      <h3 className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-[family-name:var(--font-display)] text-lg font-black leading-tight tracking-tight text-white sm:text-lg">
                        <span className="shrink-0 whitespace-nowrap">{p.pundit}</span>
                        {p.background ? (
                          <span
                            title={p.background}
                            className="min-w-0 pill border border-[var(--border)] bg-[var(--white-08)] px-1.5 py-1 font-sans text-xs font-semibold leading-tight tracking-normal text-[var(--dim)]"
                          >
                            {capitaliseTag(p.background)}
                          </span>
                        ) : null}
                      </h3>
                      <p data-outlet-line className="mt-1.5 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--sky)] sm:text-xs sm:tracking-[0.08em]">
                        {punditOutletLabel(p.outlet).replaceAll("BBC Coventry & Warwickshire", "BBC C&W")} · {punditDateLabel(p)}
                      </p>
                      <p className="mt-2 flex-1 text-pretty text-base font-medium leading-relaxed text-[var(--dim)]">
                        {shortTeamNamesInText(p.paraphrase)}
                      </p>
                      {/* Footer stacked (source, then toggle) with the
                          toggle row reserved on multi-column layouts, so
                          source lines align across a row whether or not a
                          card has earlier takes (Kevin, 23 Dec). */}
                      <div className="mt-2">
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => track("pundit-source-click")}
                          className="flex min-h-11 w-fit items-center text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                        >
                          Source: {punditOutletLabel(p.outlet)}
                        </a>
                        {earlier.length > 0 ? (
                          <button
                            type="button"
                            aria-expanded={receiptsOpen}
                            aria-label={`Changed tune? · ${earlier.length} earlier — ${receiptsOpen ? "hide" : "show"} earlier takes from ${p.pundit}`}
                            onClick={() => {
                              track(receiptsOpen ? "pundit-receipts-close" : "pundit-receipts-open");
                              setOpenReceipts((prev) => {
                                const next = new Set(prev);
                                if (next.has(receiptsKey)) next.delete(receiptsKey); else next.add(receiptsKey);
                                return next;
                              });
                            }}
                            className="inline-flex min-h-11 items-center gap-1.5 pill px-3 py-1.5 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                            style={{ background: "var(--sky-28)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                          >
                            Changed tune? · {earlier.length} earlier <InlineIcon name={receiptsOpen ? "chevron-up" : "chevron-down"} />
                          </button>
                        ) : (
                          <div aria-hidden="true" className="hidden min-h-11 md:block" />
                        )}
                      </div>
                      {earlier.length > 0 && receiptsOpen ? (
                        <div className="mt-1 border-t border-dashed border-[var(--border)] pt-3">
                          <ol className="space-y-3">
                            {earlier.map((old) => {
                              const oldMeta = PUNDIT_SENTIMENTS.find((x) => x.key === old.sentiment) ?? PUNDIT_SENTIMENTS[1];
                              const oc = survivalColour(oldMeta.colourPct);
                              return (
                                <li key={`${old.pundit}-${old.date}-${old.sourceUrl}`} className="border-l-2 border-[var(--border)] pl-3">
                                  <p className="flex flex-wrap items-center gap-2">
                                    <span
                                      className="shrink-0 whitespace-nowrap pill px-2 py-1 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide"
                                      style={{ background: oc.bgStrong, color: oc.text, boxShadow: `inset 0 0 0 1px ${oc.border}` }}
                                    >
                                      <span className="inline-flex items-center gap-1.5">{PUNDIT_ICONS[old.sentiment] ? <InlineIcon name={PUNDIT_ICONS[old.sentiment]!} /> : null}Before: {oldMeta.label.charAt(0).toLowerCase() + oldMeta.label.slice(1)}</span>
                                    </span>
                                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--dim)]">
                                      {punditOutletLabel(old.outlet)} · {punditDateLabel(old)}
                                    </span>
                                  </p>
                                  <p className="mt-1.5 text-pretty text-base font-medium leading-relaxed text-[var(--dim)]">
                                    {shortTeamNamesInText(old.paraphrase)}
                                  </p>
                                  {/* Same "Source: Outlet" style as the
                                      main take, not a bare inline "Source"
                                      (Kevin, 23 Dec). */}
                                  <a
                                    href={old.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={() => track("pundit-receipt-source-click")}
                                    className="flex min-h-11 w-fit items-center text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                                  >
                                    Source: {punditOutletLabel(old.outlet)}
                                  </a>
                                </li>
                              );
                            })}
                          </ol>
                          {flip ? (
                            <p className="mt-3 text-base font-semibold leading-relaxed text-white">
                              {flip === "warmer"
                                ? "Changed tune — warming to us. Remember where they started."
                                : "Changed tune — cooling on us. Remember where they started."}
                            </p>
                          ) : (
                            <p className="mt-3 text-base font-semibold leading-relaxed text-white">Same tune all along. Fair play.</p>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
              {filteredPundits.length > tilePage ? (
                <p className="mt-4 text-center">
                  <button
                    type="button"
                    aria-expanded={punditExpanded}
                    onClick={() => {
                      track(punditExpanded ? "pundits-show-fewer" : "pundits-show-more");
                      setPunditExpanded((v) => !v);
                    }}
                    className="min-h-11 pill px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                    style={{ background: "var(--sky-28)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                  >
                    {punditExpanded
                      ? "Show fewer"
                      : `Show ${filteredPundits.length - tilePage} more`}
                  </button>
                </p>
              ) : null}
              </>
              )}
            </>
          )}
          <FloatingShowFewer sectionId="pundits" expanded={punditExpanded}
            label="Show fewer pundits"
            onCollapse={() => { track("pundits-show-fewer-floating"); setPunditExpanded(false); }} />
        </section>

        {/* Man City wildcard */}
        <section id="wildcard" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle icon="wildcard"
            sub="The Premier League's lawyers could save us before Lampard does."
            action={
            <div className="flex shrink-0 items-center gap-2.5">
              <span className={`font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.14em] ${cityDeducted ? "text-[var(--sky)]" : "text-[var(--dim)]"}`} aria-hidden="true">
                {cityDeducted ? "On" : "Off"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={cityDeducted}
                aria-label="Assume Man City are deducted into the relegation places"
                onClick={() => { setCityDeducted((v) => !v); track("city-deduction-toggle"); }}
                className={`relative h-11 w-[4.5rem] shrink-0 pill border border-[var(--border)] transition ${cityDeducted ? "bg-[var(--sky)]" : "bg-[var(--white-08)]"}`}
              >
                <span
                  className={`absolute top-1 h-8 w-8 pill bg-white shadow transition-all ${cityDeducted ? "left-9" : "left-1"}`}
                />
              </button>
            </div>
            }
          >
            The Man City wildcard
          </SectionTitle>

          {/* Plain-English readout of exactly what the switch does */}
          <div
            aria-live="polite"
            className="mb-4 rounded-xl border px-4 py-3.5 text-center"
            style={(() => { const c = survivalColour((cityDeducted ? citySim : noCitySim)?.survivalPct ?? 50); return { borderColor: c.borderStrong, background: c.bg }; })()}
          >
            {cityDeducted ? (
              <p className={PUNCHY}>
                Wildcard <strong className="font-black uppercase tracking-wide text-[var(--sky)]">on</strong>: City take one relegation place, so only{" "}
                <strong className="font-black">two</strong> other clubs go down. Our site-model survival chance jumps{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: noCitySim ? survivalColour(noCitySim.survivalPct).text : "var(--dim)" }}>
                  {pct1(noCitySim?.survivalPct)}
                </span>{" "}
                →{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: citySim ? survivalColour(citySim.survivalPct).text : "var(--dim)" }}>
                  {pct1(citySim?.survivalPct)}
                </span>{" "}
                (+{citySim && noCitySim ? (citySim.survivalPct - noCitySim.survivalPct).toFixed(1) : "––.–"} percentage points). Every site-model figure now uses that higher number — the hero “Our model”, the likely-final-total chart, the scenario simulator and the share card. Opta, the bookmakers, the table and fixture difficulty are unchanged.
              </p>
            ) : (
              <p className={PUNCHY}>
                Wildcard <strong className="font-black uppercase tracking-wide text-[var(--dim)]">off</strong>: three clubs go down on merit and our site-model survival chance is{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: noCitySim ? survivalColour(noCitySim.survivalPct).text : "var(--dim)" }}>
                  {pct1(noCitySim?.survivalPct)}
                </span>
                . Flip the switch to see it rise to{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: citySim ? survivalColour(citySim.survivalPct).text : "var(--dim)" }}>
                  {pct1(citySim?.survivalPct)}
                </span>{" "}
                if City&apos;s deduction lands this season — a what-if, not a prediction.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {([
              { title: "No deduction (site model)", pct: noCitySim?.survivalPct ?? null, note: "We stay up, three go down", active: !cityDeducted },
              { title: "City deducted into bottom three", pct: citySim?.survivalPct ?? null, note: "Only two other clubs go down", active: cityDeducted },
            ] as const).map((card) => {
              const c = survivalColour(card.pct ?? 50);
              return (
                <div
                  key={card.title}
                  className={`${INNER} text-center transition ${card.active ? "" : "opacity-55"}`}
                  style={card.active ? { borderColor: c.borderStrong, background: c.bgStrong, boxShadow: `inset 0 0 0 1px ${c.borderStrong}` } : undefined}
                >
                  <p className={MICRO}>
                    {card.title}
                    {card.active ? <span className="ml-2 font-semibold text-[var(--sky)]">· in use</span> : null}
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--font-display)] text-5xl font-black tracking-tighter" style={{ color: card.pct == null ? "var(--dim)" : c.text }}>
                    {pct1(card.pct)}
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--dim)]">{card.note}</p>
                </div>
              );
            })}
            <div className={`${INNER} text-center`}>
              <p className={MICRO}>Bookmakers on City</p>
              <p className="mt-1.5 font-[family-name:var(--font-display)] text-5xl font-black tracking-tighter" style={{ color: survivalColour(100 - impliedPct(snap.odds.manCity)).text }}>{snap.odds.manCity}</p>
              <p className="mt-1 text-base font-medium leading-relaxed text-[var(--dim)] sm:text-sm">
                ≈{impliedPct(snap.odds.manCity).toFixed(0)}% implied chance of relegation. That possibility
                helps us in the market: it takes a relegation place, so our price is longer than it would be
                on merit alone — the bookies are gloomier about us than {snap.odds.coventry} suggests.
              </p>
            </div>
          </div>
        </section>

        {/* Methodology + sources */}
        <section id="method" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-2">
          <div className={CARD}>
            <SectionTitle tight alignStart icon="method">How the site model works (and its limits)</SectionTitle>
            <p className="mb-3 inline-block pill border border-[var(--border)] bg-[var(--hero-chip)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)]">
              Data as of {snap.asOf}
            </p>
            <details data-method-accordion>
              <summary className="min-h-11 cursor-pointer py-2 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-[var(--sky)]">
                The model, in plain English
              </summary>
            <ul className={`mt-3 list-disc space-y-2.5 pl-5 marker:text-[var(--sky)] ${BODY}`}>
              <li>
                <strong className="text-[var(--text)]">6,000 simulated seasons.</strong> Our remaining fixtures are simulated
                fixture by fixture from market expected points. Market xPts are
                odds-implied — bookmakers&apos; match odds where a game is priced (the price stays listed),
                otherwise market-implied opponent strength from the title and relegation odds.
                The same 6,000 seasons drive the hero “Our model”, the likely-final-total
                distribution and the scenario simulator; the Man City wildcard re-runs them
                with only two other relegation places, so every site-model figure moves together.
              </li>
              <li>
                <strong className="text-[var(--text)]">Last checked, last change.</strong> We show
                both: when the data was last checked, and when it last actually changed.
                A quiet check never fakes a fresh change time.
              </li>
              <li>
                <strong className="text-[var(--text)]">Form xPts</strong> are our own Poisson estimate from goals
                scored and conceded this season. Each club gets an attack rating and a defence-leak rating,
                shrunk toward the league average with an eight-game prior, plus home advantage — <strong className="text-[var(--text)]">not xG</strong>.
                They answer the fair criticism that odds partly price reputation and punter sentiment, but they
                have their own limits: a small sample, no proper schedule-strength adjustment, and goals can be
                lucky or unlucky. For now, form and the 50/50 market/form blend are shown only as a comparison
                in the fixtures section; they do not feed the headline survival estimates, simulator, likely-final-total
                distribution or projections, which remain market-based.
              </li>
              <li>
                <strong className="text-[var(--text)]">Difficulty 1–5</strong> in the fixtures section is the blended expected-points figure banded:
                1 banker (1.7+ expected points), 2 winnable (1.15+), 3 scrap (0.85+), 4 underdogs
                (0.55+), 5 free hit (under 0.55). It is not spread to fill the scale — if no game left is a
                banker, there are no 1s, and that is the honest picture.
              </li>
              <li>
                <strong className="text-[var(--text)]">Match leverage (swing).</strong> Each fixture card
                shows how far our model survival chance moves between winning and losing that game —
                win% minus loss%, in percentage points — ranked across the run-in. It comes from the same
                model as the simulator, run offline over{" "}
                {snap.leverageModel?.available
                  ? `${snap.leverageModel.runs.toLocaleString("en-GB")} simulated seasons`
                  : "tens of thousands of simulated seasons"}{" "}
                with each result fixed in turn and every other result held identical, so the swing is the
                pure effect of that one game. The rank on each card is that swing ranked against the
                other remaining games — "2nd biggest of {snap.fixtures.length}" means only one game
                left matters more. Labels are relative to this run-in, not absolute: the five biggest
                swings are called season-defining, the next seven huge, and the rest big, because
                the swings currently sit in a narrow band and absolute labels would call everything
                season-defining. It is model-based and as of {snap.asOf}; it will move as the
                table moves, and the baseline can differ a touch from the headline model because it uses
                more simulated seasons. Two honest quirks: a hard game does not matter more just for being
                hard — difficulty changes how likely a win is, not what it is worth — and a draw can be
                worse than the baseline in a winnable game, yet better than baseline away at a giant.
                What really lifts a swing is the opponent being in the scrap with us, because their
                points move as well as ours.
              </li>
              <li>
                <strong className="text-[var(--text)]">Boom or bust.</strong> We have drawn {cov.drawn} of {cov.played}
                games, so the model gives us a low draw rate and wide variance — we win or lose, rarely
                anything between.
              </li>
              <li>
                <strong className="text-[var(--text)]">Rivals play each other.</strong> The scrap is one
                definition everywhere on this page: the bottom nine clubs (12th–20th) in the current table.
                They meet in the simulation — our real fixtures as scheduled, every other pair once — so
                points are conserved instead of every rival winning every week. Their other games use
                expected points per game; everyone above 12th is assumed safe.
              </li>
              <li>
                <strong className="text-[var(--text)]">Simplifications:</strong> non-Coventry pairings meet
                once rather than on their real dates, injuries, transfers, the latest relegation-battle news and pundit
                sentiment are tracked on the page but not fed into the model, and goal difference only breaks
                ties. Three estimates, one truth: nobody knows. Treat it as a range.
              </li>
              <li>
                <strong className="text-[var(--text)]">Bookmakers&apos; margin:</strong> one book&apos;s
                implied percentages sum to more than the three relegation places — that excess is the margin.
                We take a single book&apos;s full priced market where possible{fair.bookTotal != null ? ` (the priced clubs currently sum to ${fair.bookTotal.toFixed(0)}%)` : ""},
                then remove the margin by power de-vigging: every price is raised to one exponent so the
                book sums to the three places, less Opta&apos;s relegation percentage for clubs the book
                does not price ({fair.residual.toFixed(1)}% currently). That allocates more margin to
                longshots than simple proportional scaling, which flattered us. It is still a
                margin-adjusted estimate, and the market prices Man City legal risk that our headline
                model leaves out — so the figures are not perfectly like-for-like.
              </li>
              <li>
                <strong className="text-[var(--text)]">Match stats.</strong> Possession, shots
                and shots on target under our full-time score come from FotMob (Opta data),
                one named source every time — providers differ, so never compare our figure
                with another provider&apos;s. No sourced stats, no line: we would rather show
                nothing than invent a number.
              </li>
              <li>Same inputs always give the same answer (fixed random seed), so scenario comparisons are fair.</li>
            </ul>
            </details>
          </div>
          <div className={CARD}>
            <SectionTitle tight alignStart icon="history">History, briefly</SectionTitle>
            <p className="mb-3 inline-block pill border border-[var(--border)] bg-[var(--hero-chip)] px-3 py-1 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--sky)]">
              Odds as of {snap.odds.asOf}
            </p>
            <details data-method-accordion>
              <summary className="min-h-11 cursor-pointer py-2 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-[var(--sky)]">
                Survival totals through history
              </summary>
            <ul className={`mt-3 list-disc space-y-2.5 pl-5 marker:text-[var(--sky)] ${BODY}`}>
              <li>18th place has averaged <strong className="text-[var(--text)]">35.2 points</strong> across the 20-team era, so 36 has usually been enough.</li>
              <li>40 points has failed only three times — Sunderland (1996/97), Bolton (1997/98) and West Ham&apos;s 42 (2002/03). We ourselves survived with 41 in 1996/97.</li>
              <li>Recent seasons have been kinder still: the 18th-placed club averaged about 32 points over the last eight completed seasons.</li>
              <li>Promoted clubs historically survive their first season a little over 60% of the time.</li>
            </ul>
            <h3 className="mb-2.5 mt-6 font-[family-name:var(--font-display)] text-lg font-black uppercase tracking-tight text-white">Sources <span className="font-sans text-sm font-semibold normal-case tracking-normal text-[var(--dim)]">(snapshot as of {snap.asOf})</span></h3>
            <ul className="space-y-2 text-base font-medium sm:text-base">
              {snap.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" aria-label={s.label} className="flex min-h-11 items-center font-semibold text-[var(--sky)] underline decoration-dotted underline-offset-4">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3.5 text-sm font-medium leading-relaxed text-[var(--dim)]">
              Odds as quoted {snap.odds.asOf}; prices move and include bookmaker margin. Probabilities are
              model estimates, not guarantees. The page shows when data was last
              checked and when it last changed.
              Unofficial fan site — not affiliated with or endorsed by Coventry City Football Club, the Premier
              League, Opta or any bookmaker. The badge is original artwork drawn for this page; the official
              club crest is copyrighted, so it is not used here. Probabilities attributed to Opta and prices
              attributed to bookmakers are quoted for commentary with sources linked above; everything else
              is our own estimate. Nothing here is betting advice.
            </p>
            </details>
          </div>
        </section>
      </main>
    </div>
  );
}
