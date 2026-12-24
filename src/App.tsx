import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import {
  MONTHS, PUNDIT_SENTIMENTS, blendedXPts, bookiesFair,
  cleanSourceLabel, computedVerdict, isClubVoice, isLocalPundit, isLocalSource, countdownState, cushionBarModel, cushionTileModel, gamesLeftTileModel, positionTileModel, rivalBarFill, daysUntilFixture, fanVoice, formXPts,
  formatFixtureOdds, impliedPct, isSixPointer, marketXPts, matchweekTiming, ordinal,
  frequencyLine, latestBattleItems, matchweekPhase, pctWhole, sortRootingFixtures, parseDateLabel, punditArc, punditDateLabel, punditFlip, punditOutletLabel, punditTime, resultImpact, resultOutcomeLabel, scrapTeams, shareCardModel, shortTeam, shortTeamNamesInText, simulateSteps,
  survivalColour, swingSignificance, type Fixture, type Pundit, type Result,
  type ShareCardModel, type SimJob, type SimKey, type SimRequest, type SimResponse, type SimResult, type Snapshot, type WeekendRound,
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

const badgeUrl = typeof window !== "undefined" && window.location.pathname.includes("/staging/")
  ? "../assets/badge.png" // staging mirror shares the live badge; see build.mjs
  : "./assets/badge.png";

const SafeAreaTopScrim = (_: { backgroundColor?: string }) => null;
const RefreshStatusLine = ({ status }: { status: unknown; text?: unknown }) => {
  const st = status as { error?: string | null; late?: boolean } | null;
  return <span>{st?.error ? "last refresh failed — showing last good data" : st?.late ? "refresh overdue — showing last good data" : ""}</span>;
};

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
type InlineIconName = "up" | "down" | "dot" | "home" | "ball" | "star" | "chevron-down" | "chevron-up";
const INLINE_ICON_PATHS: Record<InlineIconName, ReactNode> = {
  up: <path d="M12 19V5M5 12l7-7 7 7" />,
  down: <path d="M12 5v14M19 12l-7 7-7-7" />,
  dot: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
  home: <path d="M3 11l9-8 9 8M5 10v10h14V10" />,
  ball: <><circle cx="12" cy="12" r="9" /><path d="M12 7l3 2.2-1.1 3.6h-3.8L9 9.2z" /></>,
  star: <path d="M12 3l2.2 5.3L20 9l-4.2 3.9 1.1 5.8L12 15.8l-4.9 2.9 1.1-5.8L4 9l5.8-.7z" />,
  "chevron-down": <path d="M5 9l7 7 7-7" />,
  "chevron-up": <path d="M5 15l7-7 7 7" />,
};
function InlineIcon({ name }: { name: InlineIconName }) {
  return (
    <svg aria-hidden="true" data-inline-icon={name} viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{INLINE_ICON_PATHS[name]}</svg>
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
            style={{ color: c.text, textShadow: `0 0 16px ${c.glow}` }}
          >
            {part}
          </strong>
        );
      })}
    </>
  );
}

function Gauge({ survivalPct, label }: { survivalPct: number | null; label: string }) {
  const pending = survivalPct == null;
  const clamped = Math.min(100, Math.max(0, survivalPct ?? 0));
  const angle = Math.PI * (1 - clamped / 100);
  const cx = 160;
  const cy = 150;
  const r = 118;
  const arc = (from: number, to: number) => {
    const a1 = Math.PI * (1 - from / 100);
    const a2 = Math.PI * (1 - to / 100);
    return `M ${cx + r * Math.cos(a1)} ${cy - r * Math.sin(a1)} A ${r} ${r} 0 0 1 ${cx + r * Math.cos(a2)} ${cy - r * Math.sin(a2)}`;
  };
  const needleX = cx + (r - 26) * Math.cos(angle);
  const needleY = cy - (r - 26) * Math.sin(angle);
  const colour = survivalColour(clamped);
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 320 185" className="w-full max-w-[360px]" role="img" aria-label={pending ? `${label}: calculating` : `${label}: ${clamped.toFixed(1)}% chance of survival`}>
        <path d={arc(0, 100)} fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="26" strokeLinecap="round" />
        {!pending && (
          <>
            <path d={arc(0, clamped)} fill="none" stroke={colour.text} strokeWidth="26" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 10px ${colour.glow})` }} />
            <line x1={cx} y1={cy} x2={needleX} y2={needleY} stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
          </>
        )}
        <circle cx={cx} cy={cy} r="9" fill={pending ? "var(--dim)" : colour.text} />
        <text x="34" y="178" fontSize="13" fontWeight="800" fill="var(--dim)">0%</text>
        <text x="262" y="178" fontSize="13" fontWeight="800" fill="var(--dim)">100%</text>
      </svg>
      <div className="-mt-10 text-center">
        <div
          className="font-[family-name:var(--font-display)] text-6xl font-black tracking-tighter"
          style={pending ? { color: "var(--dim)" } : { color: colour.text, textShadow: `0 0 30px ${colour.glow}` }}
        >
          {pending ? PENDING_PCT : `${clamped.toFixed(1)}%`}
        </div>
        <div className="mt-1.5 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">{pending ? `${label} — calculating` : label}</div>
      </div>
    </div>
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
            : "border-[var(--sky)]/60 bg-[rgba(108,180,228,0.12)] text-[var(--sky)]"
        }`}
      >
        {state.text}
      </p>
    );
  }
  return (
    <div aria-hidden="true" data-countdown-phase={state.phase} className="mt-2.5 border-t border-white/10 pt-2.5">
      {state.phase === "matchday" && (
        <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--sky)]">
          <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--sky)] shadow-[0_0_10px_rgba(108,180,228,0.9)] motion-safe:animate-pulse" />
          Matchday
        </p>
      )}
      <div className="grid grid-cols-4 gap-0.5 sm:gap-1.5">
        {state.units.map((unit) => (
          <div
            key={unit.label}
            className="min-w-0 overflow-hidden rounded-xl border border-[var(--sky)]/70 bg-[linear-gradient(180deg,rgba(108,180,228,0.16),rgba(3,18,36,0.55)_55%)] px-0 py-1.5 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_12px_rgba(108,180,228,0.22)] sm:px-0.5"
          >
            <p className="font-[family-name:var(--font-display)] text-lg font-black leading-none tracking-tighter tabular-nums text-white [text-shadow:0_0_14px_rgba(108,180,228,0.65)] sm:text-2xl">
              {unit.value}
            </p>
            <p className="mt-1 border-t border-white/10 pt-1 text-[11px] font-extrabold uppercase leading-none tracking-[0.14em] text-[var(--hero-dim)]">
              {unit.label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Hero survival metrics: all three estimates stacked, Opta hero-sized as
 * the headline, Site model and Bookmakers smaller beneath. Each is
 * colour-coded on the red-amber-green survival scale with its own bar.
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
      <p className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--hero-dim)]">
        Our survival chance
      </p>
      <div className={variant === "desktop" ? "mt-2 space-y-3.5" : "mt-1.5 space-y-2"}>
        {rows.map((row) => {
          const pending = row.value == null;
          const colour = survivalColour(row.value ?? 50);
          return (
            <div key={row.name}>
              <div className="flex items-baseline justify-between gap-3">
                <span
                  className={`font-extrabold uppercase text-[var(--hero-dim)] ${
                    row.headline
                      ? "text-xs tracking-[0.22em]"
                      : "text-[12px] tracking-[0.12em]"
                  }`}
                >
                  {row.name}
                </span>
                <span
                  className={`font-[family-name:var(--font-display)] font-black leading-none tracking-tighter ${
                    row.headline
                      ? variant === "desktop"
                        ? "text-7xl xl:text-8xl"
                        : "text-5xl"
                      : variant === "desktop"
                        ? "text-3xl"
                        : "text-2xl"
                  }`}
                  style={pending
                    ? { color: "var(--dim)" }
                    : {
                        color: colour.text,
                        textShadow: row.headline ? `0 0 40px ${colour.glow}` : `0 0 18px ${colour.glow}`,
                      }}
                >
                  {pending ? "––" : Math.round(row.value!)}
                  <span className={row.headline ? "text-[0.55em]" : "text-[0.65em]"}>%</span>
                </span>
              </div>
              <div
                className={`mt-1.5 overflow-hidden rounded-full bg-white/15 ${row.headline ? "h-2" : "h-1.5"}`}
                role="img"
                aria-label={pending ? `${row.name} survival chance: calculating` : `${row.name} survival chance: ${Math.round(row.value!)} percent`}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(0, row.value ?? 0))}%`,
                    background: colour.text,
                    boxShadow: `0 0 12px ${colour.glow}`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <p data-hero-frequency className="mt-2.5 text-sm font-bold leading-snug text-white">
        {frequencyLine(opta)}
        {deltaPp != null && Math.abs(deltaPp) >= 0.05 ? (
          <span data-hero-delta className="ml-2 inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/[0.07] px-2 py-0.5 align-middle text-[12px] font-extrabold uppercase tracking-wide text-[var(--sky)]">
            <InlineIcon name={deltaPp > 0 ? "up" : "down"} />
            {deltaPp > 0 ? "Up" : "Down"} {Math.abs(deltaPp).toFixed(1)} pts{deltaLabel ? ` since ${deltaLabel}` : ""}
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
  glow.addColorStop(0, "rgba(108,180,228,0.42)");
  glow.addColorStop(1, "rgba(108,180,228,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.strokeStyle = "rgba(108,180,228,0.07)";
  ctx.lineWidth = 3;
  for (let x = -H; x < W; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, H);
    ctx.lineTo(x + H * 0.45, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "rgba(108,180,228,0.4)";
  ctx.lineWidth = 2;
  roundRect(28, 28, W - 56, H - 56, 36);
  ctx.stroke();

  // Header: badge + season eyebrow + two-line title.
  if (badge) ctx.drawImage(badge, PAD, 62, 131, 168);
  const titleX = badge ? PAD + 164 : PAD;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#6cb4e4";
  ctx.font = sans(27, 800);
  spaced("4px");
  ctx.fillText(`${card.season} · the scrap`.toUpperCase(), titleX, 108);
  spaced("0px");
  ctx.font = display(63);
  ctx.fillStyle = "#ffffff";
  ctx.fillText("COVENTRY CITY", titleX, 178);
  ctx.fillStyle = "#6cb4e4";
  ctx.shadowColor = "rgba(108,180,228,0.5)";
  ctx.shadowBlur = 26;
  ctx.fillText("SURVIVAL TRACKER", titleX, 246);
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
    ctx.fillText(line, PAD, 348 + i * (verdictPx + 12));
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
  ctx.fillText(card.strap, PAD, strapY);

  // Metrics panel: Opta headline with bar, model + bookies beneath.
  const panelY = 540;
  const panelH = 396;
  ctx.fillStyle = "rgba(108,180,228,0.13)";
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
  ctx.fillText(card.chanceHeading.toUpperCase(), innerX, panelY + 58);
  spaced("0px");
  const optaColour = survivalColour(card.optaValue);
  // No "Opta's call" label: the heading above already says Opta back
  // us (or say we're in trouble), so it just duplicated. Headline
  // moved up to close the gap the label left.
  ctx.font = display(148);
  ctx.fillStyle = optaColour.text;
  ctx.shadowColor = optaColour.glow;
  ctx.shadowBlur = 38;
  ctx.fillText(card.optaPct, innerX - 4, panelY + 232);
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
    ["THE BOOKIES", card.bookiesPct],
  ];
  halves.forEach(([name, value], i) => {
    const x = innerX + i * (innerW / 2);
    ctx.fillStyle = "#c4def2";
    ctx.font = sans(24, 800);
    spaced("3px");
    ctx.fillText(name, x, rowY - 52);
    spaced("0px");
    ctx.font = display(52);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(value, x, rowY);
  });
  ctx.fillStyle = "#c4def2";
  ctx.font = sans(25, 600);
  const oddsNote = `still ${card.bookiesOdds} to drop`;
  ctx.fillText(oddsNote, innerX + innerW - ctx.measureText(oddsNote).width, rowY);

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
  stats.forEach(([value, label], i) => {
    const x = PAD + i * (boxW + gap);
    ctx.fillStyle = "rgba(108,180,228,0.13)";
    roundRect(x, boxY, boxW, boxH, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.stroke();
    ctx.fillStyle = "#6cb4e4";
    // Shrink to fit the tile: CHELSEA at 66px Archivo black is wider
    // than the box and spilled past its right edge.
    let valuePx = value.length > 7 ? 46 : 66;
    ctx.font = display(valuePx);
    while (ctx.measureText(value.toUpperCase()).width > boxW - 48 && valuePx > 30) {
      valuePx -= 4;
      ctx.font = display(valuePx);
    }
    ctx.fillText(value.toUpperCase(), x + 26, boxY + 76);
    ctx.fillStyle = "#c4def2";
    spaced("2px");
    // Never orphan a single word ("CLEAR OF THE / DROP"): shrink a
    // step until the label fits one line or wraps with company.
    let labelPx = 23;
    ctx.font = sans(labelPx, 800);
    let labelLines = wrap(label.toUpperCase(), boxW - 48);
    while (labelLines.length > 1 && labelLines[1].split(" ").length === 1 && labelPx > 18) {
      labelPx -= 1;
      ctx.font = sans(labelPx, 800);
      labelLines = wrap(label.toUpperCase(), boxW - 48);
    }
    labelLines.slice(0, 2).forEach((line, j) => {
      ctx.fillText(line, x + 26, boxY + 116 + j * 30);
    });
    spaced("0px");
  });

  // Footer: centred stack under a divider. The old left-URL /
  // right-small-print split looked staggered at PC size — the date
  // floated above the URL with empty space top-left. Centring the
  // address over one small-print line aligns at every display size.
  ctx.strokeStyle = "rgba(108,180,228,0.3)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, H - 182);
  ctx.lineTo(W - PAD, H - 182);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#6cb4e4";
  ctx.font = display(48);
  ctx.fillText("skybluesurvival.co.uk", W / 2, H - 114);
  ctx.fillStyle = "#c4def2";
  const small = `Updated hourly · ${card.asOf} · Unofficial fan site · PUSB!!!`;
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
  const cardKey = [card.lead, card.optaPct, card.modelPct, card.bookiesPct, card.position, card.cushion, card.nextValue].join("|");
  useEffect(() => {
    if (!open) {
      setImageUrl(null);
      setFile(null);
      return;
    }
    setFailed(false);
    let cancelled = false;
    drawShareCard(card)
      .then((blob) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        setImageUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        setFile(new File([blob], card.filename, { type: "image/png" }));
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // cardKey covers every figure drawn; card identity changes per render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      setStatus("Shared. Let them squirm. PUSB!!!");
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
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--sky)] px-5 py-2.5 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--on-accent)] shadow-[0_0_22px_rgba(108,180,228,0.45)]"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3v12" />
          <path d="m7 8 5-5 5 5" />
          <path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
        </svg>
        {card.buttonLabel}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share the survival card"
            className="max-h-[94dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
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
                className="flex h-11 w-11 shrink-0 items-center justify-center justify-self-end rounded-full border border-white/15 text-white"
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
                  className="max-h-[58dvh] w-auto max-w-full rounded-2xl border border-white/10"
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
                className="min-h-12 rounded-full bg-[var(--sky)] px-4 py-3 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--on-accent)] disabled:opacity-50"
              >
                Share it
              </button>
              <button
                type="button"
                onClick={download}
                disabled={!imageUrl}
                className="min-h-12 rounded-full border border-[var(--sky)]/60 px-4 py-3 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.08em] text-[var(--sky)] disabled:opacity-50"
              >
                Save it
              </button>
            </div>
            <p aria-live="polite" className="mt-2 min-h-5 text-center text-sm font-medium text-[var(--dim)]">
              {status}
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

/**
 * Survival trend over the last three Opta snapshots. The full season
 * history stays stored server-side; this panel only ever displays the
 * three most recent metrics, sized to balance the Survival Chance panel
 * beside it — no scrolling.
 */
function MoodChart({ points, selectedIndex }: { points: MoodPoint[]; selectedIndex?: number }) {
  const height = 184;
  const top = 30;
  const bottom = 34;
  const plotHeight = height - top - bottom;
  const width = 520;
  // Full 0–100% axis: a truncated axis exaggerates small swings.
  const domainMin = 0;
  const domainMax = 100;
  const y = (value: number) => top + (1 - (value - domainMin) / (domainMax - domainMin)) * plotHeight;
  const x = (i: number) =>
    points.length <= 1 ? width / 2 : 96 + (i * (width - 158)) / (points.length - 1);
  const coords = points.map((p, i) => ({ ...p, cx: x(i), cy: y(p.survival) }));

  // Smooth curve through the snapshots (Catmull-Rom → cubic Bézier).
  const linePath = coords
    .map((c, i) => {
      if (i === 0) return `M ${c.cx} ${c.cy}`;
      const prev = coords[i - 1]!;
      const before = coords[i - 2] ?? prev;
      const after = coords[i + 1] ?? c;
      const c1x = prev.cx + (c.cx - before.cx) / 6;
      const c1y = prev.cy + (c.cy - before.cy) / 6;
      const c2x = c.cx - (after.cx - prev.cx) / 6;
      const c2y = c.cy - (after.cy - prev.cy) / 6;
      return `C ${c1x} ${c1y}, ${c2x} ${c2y}, ${c.cx} ${c.cy}`;
    })
    .join(" ");
  const gridValues: number[] = [];
  for (let v = domainMin; v <= domainMax; v += 25) gridValues.push(v);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="block h-auto w-full"
      role="img"
      aria-label={points.map((p) => `${p.label}: ${p.survival.toFixed(1)}% safe`).join(", ")}
    >
      {gridValues.map((v) => (
        <g key={v}>
          <line
            x1={46}
            x2={width}
            y1={y(v)}
            y2={y(v)}
            stroke="var(--border)"
            strokeWidth={1}
            strokeDasharray="3 4"
            opacity={0.65}
          />
          <text
            x={38}
            y={y(v)}
            textAnchor="end"
            dominantBaseline="middle"
            fontSize={12}
            fontWeight={800}
            fill={v === 50 ? "var(--danger)" : "var(--dim)"}
          >
            {v}%
          </text>
        </g>
      ))}
      {domainMin <= 50 && domainMax >= 50 ? (
        <>
          <line x1={46} x2={width} y1={y(50)} y2={y(50)} stroke="var(--danger)" strokeWidth={1.5} strokeDasharray="5 4" />
              <text
                x={width - 128}
                y={y(50) - 8}
                textAnchor="end"
                fontSize={12}
                fontWeight={800}
                letterSpacing="0.14em"
                fill="var(--danger)"
              >
                COIN FLIP
              </text>
            </>
          ) : null}
          {coords.length > 1 ? (
            <path
              d={`${linePath} L ${coords[coords.length - 1]!.cx} ${top + plotHeight} L ${coords[0]!.cx} ${top + plotHeight} Z`}
              fill="rgba(108,180,228,0.10)"
            />
          ) : null}
          <path d={linePath} fill="none" stroke="var(--sky)" strokeWidth={4} strokeLinecap="round" />
          {coords.map((c, i) => {
            const colour = survivalColour(c.survival);
            const isLatest = i === coords.length - 1;
            const isSelected = i === (selectedIndex ?? coords.length - 1);
            return (
              <g key={`${c.label}-${i}`}>
                <title>{`${c.label}: ${c.survival.toFixed(1)}% safe`}</title>
                <circle
                  cx={c.cx}
                  cy={c.cy}
                  r={isSelected ? 9 : isLatest ? 7.5 : 6}
                  fill={colour.text}
                  stroke={isSelected ? "#ffffff" : "#08223d"}
                  strokeWidth={isSelected ? 3.5 : 2.5}
                  style={{ filter: `drop-shadow(0 0 7px ${colour.glow})` }}
                />
                <text
                  x={c.cx}
                  y={c.cy - 15}
                  textAnchor="middle"
                  fontSize={16}
                  fontWeight={900}
                  letterSpacing="-0.02em"
                  fill={colour.text}
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {c.survival.toFixed(1)}%
                </text>
                <text
                  x={c.cx}
                  y={height - 14}
                  textAnchor="middle"
                  fontSize={13}
                  fontWeight={800}
                  letterSpacing="0.1em"
                  fill="var(--dim)"
                >
                  {c.label.toUpperCase()}
                </text>
              </g>
            );
          })}
    </svg>
  );
}

/**
 * One type scale for every panel:
 * - section titles: Archivo black uppercase, 24px phone / 30px up
 * - intros (SectionTitle sub): 16px medium dim, full panel width,
 *   flush left with panel content (never indented under the icon)
 * - punchy lines (verdicts, readouts): 16px / 18px semibold white
 * - body copy: 16px medium dim; small notes 13-14px medium
 * - club names: Archivo black uppercase, 17px everywhere
 * - card titles (Latest/Pundits): Archivo black, 17px / 18px
 * - micro-labels: 12px system-sans extrabold uppercase, wide tracking
 * - numerals: Archivo black, colour-coded where they carry meaning
 * - nested meta inside display type resets to system sans (font-sans),
 *   never inherits Archivo at a lighter weight
 */
const PUNCHY = "text-base font-semibold leading-snug text-white/95 sm:text-lg";
const BODY = "text-base font-medium leading-relaxed text-[var(--dim)] sm:text-base";
const MICRO = "break-words text-[12px] font-extrabold uppercase tracking-[0.05em] text-[var(--dim)] sm:tracking-[0.12em]";
const CLUB_NAME = "font-[family-name:var(--font-display)] text-[17px] font-black uppercase leading-tight tracking-[-0.02em]";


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
function SectionIcon({ name }: { name: SectionIconName }) {
  return (
    <span aria-hidden="true" className="flex h-9 w-9 shrink-0 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-[var(--sky)]/50 bg-[rgba(108,180,228,0.14)] text-[var(--sky)] shadow-[0_0_14px_rgba(108,180,228,0.25)]">
      <svg viewBox="0 0 24 24" className="h-5 w-5 sm:h-[22px] sm:w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{SECTION_ICON_PATHS[name]}</svg>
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
        {icon ? <SectionIcon name={icon} /> : <span aria-hidden="true" className="w-1.5 shrink-0 -skew-x-12 rounded-full bg-[var(--sky)] shadow-[0_0_14px_rgba(108,180,228,0.8)]" />}
        <h2
          className={
            longOneLine
              ? "text-balance font-[family-name:var(--font-display)] text-xl font-black uppercase leading-[1.05] tracking-tight text-white sm:text-[26px] lg:text-[22px] xl:text-[26px]"
              : oneLine
                ? "whitespace-nowrap font-[family-name:var(--font-display)] text-[16px] font-black uppercase leading-[1.1] tracking-[-0.02em] text-white min-[400px]:text-[21px] sm:text-2xl lg:text-[21px] xl:text-2xl"
                : oneLineDesktop
                  ? "text-balance font-[family-name:var(--font-display)] text-2xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white sm:text-3xl lg:whitespace-nowrap lg:text-[21px] lg:leading-[1.1] xl:text-2xl"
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
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3" data-filter-title-row>
      <div className="flex min-w-0 items-center gap-3">
        {icon ? <SectionIcon name={icon} /> : <span aria-hidden="true" className="w-1.5 shrink-0 -skew-x-12 rounded-full bg-[var(--sky)] shadow-[0_0_14px_rgba(108,180,228,0.8)]" />}
        <h2 className="font-[family-name:var(--font-display)] text-2xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white sm:text-3xl lg:text-[17px] xl:text-[19px]">
          {children}
        </h2>
      </div>
      {filters}
    </div>
  );
}

/** The one card treatment used by every section. */
// Local press colour: ONE definition shared by the ⌂ Local filter
// buttons and the ⌂ Local tile pills in Latest + Pundits, so they
// can never drift apart (Kevin, 23 Dec 2026).
const LOCAL_COLOUR = survivalColour(65);
// Club voices (Latest only): sky-blue, one definition shared by the
// Club filter button and the Club tile pill, same anti-drift rule
// as LOCAL_COLOUR above.
const CLUB_COLOUR = {
  text: "#8fd0f5", border: "rgba(108,180,228,0.55)",
  borderStrong: "#6cb4e4", bg: "rgba(108,180,228,0.13)",
  bgStrong: "rgba(108,180,228,0.26)", glow: "rgba(108,180,228,0.45)",
};
const CARD = "relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[linear-gradient(155deg,#0e365c_0%,#0b2a4a_52%,#08223d_100%)] p-4 shadow-[0_18px_44px_rgba(0,0,0,0.38)] sm:p-6";
/** The one inner-panel treatment used inside cards. */
const INNER = "rounded-xl border border-white/10 bg-[var(--hero-chip)] p-4";

interface PaceChartProps {
  cumulative: { matchweek: number; points: number }[];
  played: number;
  points: number;
  predicted: number;
  optaSurvival: number;
}

/**
 * Points pace, built for legibility: our line bold with a labelled current
 * point, the 36/38/40 pace lines and Opta projection labelled at their right
 * ends (no legend-hunting), and a zoom toggle — "where we are" tightens both
 * axes around the current matchweek so the gaps between lines actually read,
 * "full season" shows the whole run-in. Tap, drag or use the slider to scrub
 * a matchweek; the readout below spells out the numbers.
 */
function PaceChart({ cumulative, played, points, predicted, optaSurvival }: PaceChartProps) {
  const [view, setView] = useState<"zoom" | "full">("zoom");
  const [selected, setSelected] = useState(played);
  useEffect(() => setSelected(played), [played]);

  const gamesLeft = Math.max(1, 38 - played);
  const pace = (target: number, mw: number) => (target * mw) / 38;
  const projectedAt = (mw: number) =>
    points + ((predicted - points) * Math.max(0, mw - played)) / gamesLeft;
  const actualAt = (mw: number): number | null => {
    if (mw === 0) return 0;
    return cumulative.find((c) => c.matchweek === mw)?.points ?? null;
  };

  const xMin = view === "full" ? 0 : Math.max(0, Math.min(played - 6, 38 - 12));
  const xMax = view === "full" ? 38 : Math.min(38, xMin + 12);
  const yMax =
    view === "full"
      ? 42
      : Math.ceil((Math.max(pace(40, xMax), projectedAt(xMax), points) + 1.5) / 5) * 5;
  const yMin =
    view === "full"
      ? 0
      : Math.max(0, Math.floor((Math.min(pace(36, xMin), actualAt(xMin) ?? points) - 3) / 5) * 5);

  const W = 600;
  const H = 452;
  const left = 48;
  const right = 136;
  const top = 24;
  const bottom = 48;
  const plotW = W - left - right;
  const plotH = H - top - bottom;
  const x = (mw: number) => left + ((mw - xMin) / (xMax - xMin)) * plotW;
  const y = (pts: number) => top + (1 - (pts - yMin) / (yMax - yMin)) * plotH;

  const line = (fn: (mw: number) => number | null) => {
    const pts: string[] = [];
    for (let mw = xMin; mw <= xMax; mw += 1) {
      const v = fn(mw);
      if (v !== null) pts.push(`${pts.length === 0 ? "M" : "L"} ${x(mw).toFixed(1)} ${y(v).toFixed(1)}`);
    }
    return pts.join(" ");
  };

  const paceLines = [
    { target: 40, colour: survivalColour(32).text, label: "40-PT PACE" },
    { target: 38, colour: survivalColour(50).text, label: "38-PT PACE" },
    { target: 36, colour: survivalColour(72).text, label: "36-PT PACE" },
  ];
  const optaColour = survivalColour(optaSurvival).text;

  // Right-end labels, spread apart so they never collide.
  const endLabels = [
    ...paceLines.map((p) => ({ text: p.label, colour: p.colour, y: y(pace(p.target, xMax)) })),
    { text: xMax >= 38 ? `OPTA → ${predicted.toFixed(1)}` : `OPTA MW${xMax} · ${projectedAt(xMax).toFixed(1)}`, colour: optaColour, y: y(projectedAt(xMax)) },
  ].sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i += 1) {
    const prev = endLabels[i - 1]!;
    const cur = endLabels[i]!;
    if (cur.y - prev.y < 27) cur.y = prev.y + 27;
  }
  const overflow = (endLabels[endLabels.length - 1]?.y ?? 0) - (top + plotH);
  if (overflow > 0) for (const l of endLabels) l.y -= overflow;

  const yTicks: number[] = [];
  for (let v = Math.ceil(yMin / 5) * 5; v <= yMax; v += view === "full" ? 10 : 5) yTicks.push(v);
  const xTicks: number[] = [];
  for (let mw = xMin; mw <= xMax; mw += view === "full" ? 5 : 2) xTicks.push(mw);
  if (xTicks[xTicks.length - 1] !== xMax) xTicks.push(xMax);

  const sel = Math.min(xMax, Math.max(xMin, selected));
  const selActual = sel <= played ? actualAt(sel) : null;
  const selProjected = sel >= played ? projectedAt(sel) : null;
  const selUs = selActual ?? selProjected;
  const gap38 = selUs !== null ? selUs - pace(38, sel) : null;

  const scrub = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const vx = ((event.clientX - rect.left) / rect.width) * W;
    const mw = xMin + ((vx - left) / plotW) * (xMax - xMin);
    setSelected(Math.min(xMax, Math.max(xMin, Math.round(mw))));
  };

  const usLabelX = Math.min(Math.max(x(played), left + 62), left + plotW - 62);
  const usLabelY = Math.max(top + 14, y(points) - 30);

  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="group" aria-label="Pace chart zoom">
          {(
            [
              ["zoom", "Zoom: where we are"],
              ["full", "Full season"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className="min-h-11 rounded-full border px-4 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide transition"
              style={
                view === key
                  ? { borderColor: "var(--sky)", background: "rgba(108,180,228,0.22)", color: "#ffffff", boxShadow: "0 0 14px rgba(108,180,228,0.35)" }
                  : { borderColor: "rgba(255,255,255,0.18)", background: "transparent", color: "var(--dim)" }
              }
            >
              {label}
            </button>
          ))}
        </div>
        <p className={MICRO}>Tap or drag the chart</p>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y select-none"
        role="img"
        aria-label={`Points pace chart, ${view === "zoom" ? `zoomed to matchweeks ${xMin} to ${xMax}` : "full season"}. We have ${points} points after ${played} matchweeks; Opta projects ${predicted.toFixed(1)}. Matchweek ${sel} selected.`}
        onPointerDown={scrub}
        onPointerMove={(event) => {
          if (event.buttons > 0 || event.pointerType === "mouse") scrub(event);
        }}
      >
        {/* Grid + axes */}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={left} x2={left + plotW} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth={1} strokeDasharray="3 4" opacity={0.7} />
            <text x={left - 9} y={y(v)} textAnchor="end" dominantBaseline="middle" fontSize={16} fontWeight={800} fill="var(--dim)">
              {v}
            </text>
          </g>
        ))}
        <text x={left} y={top - 8} fontSize={12.5} fontWeight={800} letterSpacing="0.16em" fill="var(--dim)">
          POINTS
        </text>
        {xTicks.map((mw) => (
          <text key={mw} x={x(mw)} y={top + plotH + 26} textAnchor="middle" fontSize={15} fontWeight={800} fill={mw === played ? "#ffffff" : "var(--dim)"}>
            {mw}
          </text>
        ))}
        <text x={left + plotW} y={H - 4} textAnchor="end" fontSize={12.5} fontWeight={800} letterSpacing="0.16em" fill="var(--dim)">
          MATCHWEEK
        </text>
        <line x1={left} x2={left} y1={top} y2={top + plotH} stroke="rgba(255,255,255,0.25)" strokeWidth={1.5} />
        <line x1={left} x2={left + plotW} y1={top + plotH} y2={top + plotH} stroke="rgba(255,255,255,0.25)" strokeWidth={1.5} />

        {/* Selected matchweek guide */}
        <line x1={x(sel)} x2={x(sel)} y1={top} y2={top + plotH} stroke="rgba(255,255,255,0.45)" strokeWidth={1.5} strokeDasharray="4 4" />

        {/* Pace + projection lines */}
        {paceLines.map((p) => (
          <path key={p.target} d={line((mw) => pace(p.target, mw))} fill="none" stroke={p.colour} strokeWidth={2.5} strokeDasharray="7 5" strokeLinecap="round" />
        ))}
        <path
          d={line((mw) => (mw >= Math.max(played, xMin) ? projectedAt(mw) : null))}
          fill="none"
          stroke={optaColour}
          strokeWidth={3}
          strokeDasharray="2 5"
          strokeLinecap="round"
        />

        {/* Our line: bold sky, a dot per matchweek */}
        <path d={line((mw) => (mw <= played ? actualAt(mw) : null))} fill="none" stroke="var(--sky)" strokeWidth={5.5} strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 7px rgba(108,180,228,0.55))" }} />
        {Array.from({ length: xMax - xMin + 1 }, (_, i) => xMin + i)
          .filter((mw) => mw <= played && actualAt(mw) !== null)
          .map((mw) => (
            <circle key={mw} cx={x(mw)} cy={y(actualAt(mw)!)} r={mw === played ? 8 : 4} fill="var(--sky)" stroke={mw === played ? "#ffffff" : "#08223d"} strokeWidth={mw === played ? 3 : 1.5} />
          ))}

        {/* Selected-point markers */}
        {paceLines.map((p) => (
          <circle key={p.target} cx={x(sel)} cy={y(pace(p.target, sel))} r={5} fill={p.colour} stroke="#08223d" strokeWidth={1.5} />
        ))}
        {selProjected !== null && sel > played ? (
          <circle cx={x(sel)} cy={y(selProjected)} r={5.5} fill={optaColour} stroke="#08223d" strokeWidth={1.5} />
        ) : null}

        {/* Our current point, labelled */}
        <g>
          <rect x={usLabelX - 62} y={usLabelY - 17} width={124} height={30} rx={15} fill="var(--sky)" style={{ filter: "drop-shadow(0 0 10px rgba(108,180,228,0.6))" }} />
          <text x={usLabelX} y={usLabelY + 2} textAnchor="middle" dominantBaseline="middle" fontSize={16} fontWeight={900} letterSpacing="0.04em" fill="#07182c" style={{ fontFamily: "var(--font-display)" }}>
            US · {points} PTS
          </text>
        </g>

        {/* Right-end line labels */}
        {endLabels.map((l) => (
          <text
            key={l.text}
            x={left + plotW + 12}
            y={l.y}
            dominantBaseline="middle"
            fontSize={16.5}
            fontWeight={900}
            letterSpacing="0.02em"
            textLength={Math.min(118, 9 + l.text.length * 9.5)}
            lengthAdjust="spacingAndGlyphs"
            fill={l.colour}
            style={{ fontFamily: "var(--font-display)" }}
          >
            {l.text}
          </text>
        ))}
      </svg>

      <input
        type="range"
        min={xMin}
        max={xMax}
        step={1}
        value={sel}
        onChange={(event) => setSelected(Number(event.target.value))}
        aria-label="Matchweek shown on the pace chart"
        className="mb-3 mt-1 h-11 w-full accent-[#6cb4e4]"
      />

      {/* Readout for the selected matchweek */}
      <div className={`${INNER} mt-auto`} aria-live="polite">
        <p className={PUNCHY}>
          Matchweek {sel}:{" "}
          {selActual !== null ? (
            <>
              we had{" "}
              <strong className="font-[family-name:var(--font-display)] text-xl font-black text-[var(--sky)]">{selActual} pts</strong>
            </>
          ) : (
            <>
              Opta projects us on{" "}
              <strong className="font-[family-name:var(--font-display)] text-xl font-black" style={{ color: optaColour }}>
                {selProjected?.toFixed(1)} pts
              </strong>
            </>
          )}
          {gap38 !== null ? (
            <>
              {" "}— {Math.abs(gap38) < 0.05 ? "bang on" : `${Math.abs(gap38).toFixed(1)} ${gap38 > 0 ? "ahead of" : "behind"}`} the 38-point pace
              ({pace(38, sel).toFixed(1)}).
            </>
          ) : null}
        </p>
        <p className={`mt-1.5 ${BODY}`}>
          Pace needed by then: 36-pt line {pace(36, sel).toFixed(1)} · 38-pt line {pace(38, sel).toFixed(1)} · 40-pt line{" "}
          {pace(40, sel).toFixed(1)}. The 36 line is the total that has usually been enough; 40 is the old
          safety mark almost nobody goes down on.
        </p>
      </div>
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
    if (nextMw) jobs.push({ key: "win", scenario: { [nextMw]: "W" }, cityDeducted: false });
    jobs.push({ key: "city", scenario: {}, cityDeducted: true });
    postJobs(snap, jobs, scenarioFor);
    // postJobs is stable enough for this: it only touches refs/setState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap]);

  // Scenario picks: one job per distinct set of picks; the previous
  // result stays displayed until the new one lands.
  useEffect(() => {
    if (!snap || Object.keys(scenario).length === 0) return;
    const identity = scenarioIdentity(simFingerprint(snap), scenario, cityDeducted);
    if (requestedScenarioRef.current === identity) return;
    requestedScenarioRef.current = identity;
    postJobs(snap, [{ key: "scenario", scenario, cityDeducted }], identity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, scenario, cityDeducted]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  return sims;
}

export function App() {
  const query = useQuery({ queryKey: ["snapshot"], queryFn: () => api.getSnapshot({}) });
  const [estimate, setEstimate] = useState<"opta" | "model" | "bookies">("opta");
  const [scenario, setScenario] = useState<Record<number, Result>>({});
  const [cityDeducted, setCityDeducted] = useState(false);
  const [fixtureFilter, setFixtureFilter] = useState<"all" | "six" | "home" | "away">("all");
  // Difficulty facet (1 Banker … 5 Free hit), combinable with the
  // All / Six-pointers / Home / Away facet above; null = any difficulty.
  const [difficultyFilter, setDifficultyFilter] = useState<number | null>(null);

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
  const [latestFilter, setLatestFilter] = useState<"all" | "helps" | "hurts" | "watch" | "local" | "club">("all");
  const [latestExpanded, setLatestExpanded] = useState(false);
  const [moodSelected, setMoodSelected] = useState<number | null>(null);
  const filteredLatest = useMemo(
    () => (latestFilter === "all" ? latestItems
      : latestFilter === "local" ? latestItems.filter((u) => isLocalSource(u.sourceLabel, u.sourceUrl))
      : latestFilter === "club" ? latestItems.filter((u) => isClubVoice(u.category))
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
  const [punditFilter, setPunditFilter] = useState<"all" | Pundit["sentiment"] | "local">("all");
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
  const [activeNav, setActiveNav] = useState("#chance");
  const navRef = useRef<HTMLElement | null>(null);
  const hasSnap = Boolean(snap);
  useEffect(() => {
    if (!hasSnap) return;
    const ids = ["chance", "weekend", "rivals", "table", "pace", "fixtures", "simulator", "latest", "pundits", "wildcard", "method"];
    let raf = 0;
    const update = () => {
      raf = 0;
      // Sticky bar sits ~84px tall incl. offset; a section counts as
      // current once its top passes just under the bar. Last match
      // wins, so Table (nested beside Rivals) takes over correctly.
      let current = "#chance";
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
    () => (punditFilter === "all" ? pundits
      : punditFilter === "local" ? pundits.filter((p) => isLocalPundit(p.pundit, p.outlet, p.sourceUrl))
      : pundits.filter((p) => p.sentiment === punditFilter)),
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
          className="mt-4 min-h-11 rounded-full bg-[var(--accent)] px-5 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide text-[var(--on-accent)]"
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
  const optaSurvival = optaCov ? 100 - optaCov.relegationPct : 0;
  const fair = bookiesFair(snap);
  const bookiesRelegation = fair.fairRelegation;
  const bookiesSurvival = fair.fairSurvival;

  const estimates = {
    opta: { survival: optaSurvival, label: "Opta: our survival chance" },
    model: { survival: baseSim?.survivalPct ?? null, label: "Site model: our survival chance" },
    bookies: { survival: bookiesSurvival, label: "Bookmakers: our survival chance" },
  } as const;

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
  const moodLow = moodPoints.reduce<MoodPoint | undefined>(
    (low, p) => (!low || p.survival < low.survival ? p : low),
    undefined,
  );
  const moodSelectedIndex = Math.min(moodSelected ?? moodPoints.length - 1, moodPoints.length - 1);
  const moodPoint = moodPoints[moodSelectedIndex];
  const moodPointPrevious = moodPoints[moodSelectedIndex - 1];

  // Hero verdict: generated from live data on every render, so it
  // updates hourly and straight after a result (never stale copy).
  const verdict = computedVerdict({
      pos: cov.pos,
      points: cov.points,
      cushion,
      gamesLeft,
      optaSurvival,
      bookiesSurvival,
      bookiesOdds: snap.odds.coventry,
      nextOpponent: snap.fixtures[0]?.opponent,
      nextVenue: snap.fixtures[0]?.venue,
      nextDate: snap.fixtures[0]?.date,
      lastResult: cov.form?.[cov.form.length - 1],
      daysToNext: daysUntilFixture(snap.fixtures[0]?.date, snap.asOf),
    });

  const shareCard = shareCardModel({
    season: snap.season,
    lead: verdict.lead,
    optaSurvival,
    modelSurvival: baseSim?.survivalPct ?? null,
    bookiesSurvival,
    bookiesOdds: snap.odds.coventry,
    pos: cov.pos,
    points: cov.points,
    cushion,
    gamesLeft,
    nextOpponent: snap.fixtures[0]?.opponent,
    nextVenue: snap.fixtures[0]?.venue,
    nextDate: snap.fixtures[0]?.date,
    nextKickoff: snap.fixtures[0]?.kickoff,
    asOf: snap.asOf,
  });

  const nextFixture = snap.fixtures[0];
  // Split "Sun 27 Dec" so the kick-off can bind to "27 Dec" with
  // non-breaking spaces: the time never orphans onto its own line
  // ("· 14:00" alone) at widths where the hero label wraps.
  const nextDateParts = (nextFixture?.date ?? "").split(" ");
  const nextDateHead = nextDateParts.slice(0, -2).join(" ");
  const nextDateTail = nextDateParts.slice(-2).join("\u00a0");

  const nextFive = snap.fixtures.slice(0, 5);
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
  const updatedLabel =
    updatedDate && !Number.isNaN(updatedDate.getTime())
      ? updatedDate.toDateString() === new Date().toDateString()
        ? `today ${updatedDate.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
        : `${updatedDate.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${updatedDate.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
      : null;
  const showRefreshLine = Boolean(refreshStatus?.running || refreshStatus?.error || refreshStatus?.late);
  const asOfMs = parseDateLabel(snap.asOf);
  const staleDays = asOfMs !== null ? Math.floor((Date.now() - asOfMs) / 86_400_000) : 0;
  // Stale if refresh failed/late, snapshot is 2+ days old, refresh status
  // is 12h+ old, or played counts differ (a completed round may be missing).
  const playedCounts = snap.table.map((r) => r.played);
  const playedSpread = Math.max(...playedCounts) - Math.min(...playedCounts);
  const statusAgeHrs = updatedDate ? (Date.now() - updatedDate.getTime()) / 3_600_000 : 0;
  const isStale =
    Boolean(refreshStatus?.error || refreshStatus?.late) ||
    staleDays >= 2 || statusAgeHrs > 12 || playedSpread > 1;

  return (
    <div
      className="min-h-screen bg-[var(--bg)] text-[var(--text)]"
      style={{
        background:
          "radial-gradient(900px 480px at 90% -5%, rgba(108,180,228,0.22), transparent 65%), radial-gradient(700px 420px at -10% 30%, rgba(108,180,228,0.12), transparent 65%), repeating-linear-gradient(115deg, rgba(108,180,228,0.045) 0 2px, transparent 2px 30px), #05182b",
      }}
    >
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-6xl px-4 pb-14 pt-4 sm:px-6 sm:pt-6">
        {/* Hero: badge, title, verdict, survival %, four key stats.
            Styled to match the hero percentage: Archivo black, tight
            tracking, sky blue on navy with a soft glow. */}
        <header className="relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--hero-bg)] text-[var(--hero-text)] shadow-[0_18px_44px_rgba(0,0,0,0.38)]">
          {/* Sky glow behind the percentage + faint diagonal energy lines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(560px 320px at 88% 0%, rgba(108,180,228,0.38), transparent 65%), radial-gradient(420px 260px at 0% 110%, rgba(108,180,228,0.16), transparent 65%)",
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
              src={badgeUrl}
              alt="Sky Blues fan badge: a sky-blue elephant facing right with trunk raised and a football under its front foot, a white castle turret and star above, inside a sky-blue shield outline"
              className="absolute right-4 top-4 h-14 w-auto sm:right-8 sm:top-8 sm:h-20 lg:hidden drop-shadow-[0_0_22px_rgba(108,180,228,0.55)]"
            />
            <div className="lg:flex lg:items-center lg:gap-6">
              <img
                src={badgeUrl}
                alt=""
                aria-hidden="true"
                className="hidden h-44 w-auto shrink-0 drop-shadow-[0_0_28px_rgba(108,180,228,0.55)] lg:block"
              />
              <div className="min-w-0 flex-1">
                <p className="mr-16 inline-block rounded-full sm:mr-24 lg:mr-0 border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-3 py-1 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--sky)]">
                  {snap.season}
                </p>
                {/* Two lines exactly: white club name, sky-blue tracker.
                    Sizes are set so "Survival Tracker" (the longer line)
                    fits its column beside badge + metrics without wrapping. */}
                <h1 className="mt-3 font-[family-name:var(--font-display)] text-[6.6vw] font-black uppercase leading-[0.95] tracking-[-0.02em] sm:text-[3.2rem] lg:text-[2.55rem] xl:text-[3.1rem]">
                  <span className="block whitespace-nowrap pr-16 sm:pr-24 lg:pr-0">Coventry City</span>
                  <span className="block whitespace-nowrap text-[var(--sky)] [text-shadow:0_0_30px_rgba(108,180,228,0.45)]">
                    Survival Tracker
                  </span>
                </h1>
                <p className="mt-3 max-w-2xl text-balance border-l-4 sm:mt-4 border-[var(--sky)] pl-4 text-lg font-bold leading-snug text-white sm:text-xl sm:leading-snug">
                  <HighlightedVerdict text={verdict.lead} />{" "}
                  <span className="font-medium text-[var(--hero-dim)]">
                    <HighlightedVerdict text={verdict.rest} />
                  </span>
                </p>
                {/* Phone/tablet: the three metrics stack below the title,
                    full width — no squeezing beside the badge. */}
                <div className="mt-3 rounded-xl border border-white/10 bg-[var(--hero-chip)] px-3.5 py-2.5 lg:hidden">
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
              <div className="hidden w-[285px] shrink-0 border-l border-white/15 pl-6 lg:block xl:w-[315px]">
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
                { id: "position", value: ordinal(cov.pos), label: `Position · ${cov.points} points`, positionFill: true },
                { id: "cushion", value: `${cushion >= 0 ? "+" : ""}${cushion}`, label: cushion >= 0 ? "Clear of the drop" : "Points from safety", cushionFill: true, tone: survivalColour(Math.min(95, Math.max(5, 50 + cushion * 7))).text },
                { id: "games-left", value: `${gamesLeft}`, label: "Games left", pace: true },
                {
                  id: "next-fixture",
                  value: nextFixture ? shortTeam(nextFixture.opponent) : "—",
                  label: (
                    <>
                      Next · {nextFixture?.venue === "H" ? "home" : "away"}
                      {nextDateHead ? ` · ${nextDateHead}` : ""}{" "}
                      <span className="whitespace-nowrap">
                        {nextDateTail}
                        {nextFixture?.kickoff ? `\u00a0·\u00a0${nextFixture.kickoff}` : ""}
                      </span>
                    </>
                  ),
                  labelClass: "xl:whitespace-nowrap xl:tracking-[0.06em]",
                  countdown: true,
                },
              ].map((stat) => (
                <div
                  key={stat.id}
                  className="h-full min-w-0 rounded-xl border border-white/10 bg-[var(--hero-chip)] px-2.5 py-2.5 sm:px-4 sm:py-3"
                >
                  <p style={"tone" in stat && stat.tone ? { color: stat.tone } : undefined} className={`break-words font-[family-name:var(--font-display)] font-black leading-[0.95] tracking-tight text-[var(--sky)] ${stat.value.length > 10 ? "text-xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}>
                    {stat.value}
                  </p>
                  <p className={`mt-1.5 text-[12px] font-extrabold uppercase leading-snug tracking-[0.12em] text-[var(--hero-dim)] ${"labelClass" in stat ? stat.labelClass : ""}`}>
                    {stat.label}
                  </p>
                  {"positionFill" in stat && stat.positionFill && (
                    /* Balances the cushion fill
                       beside it so neither top tile ends in dead space. */
                    <div className="mt-3 border-t border-white/10 pt-2.5">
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
                      <p className="mt-2 text-sm font-bold leading-snug text-white">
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
                    <div className="mt-3 border-t border-white/10 pt-2.5">
                      <div
                        className="relative"
                        role="img"
                        aria-label={`Cushion: ${cushionTile.headline} ${cushionTile.sub.replace("\n", ". ")}. Scale minus 6 to plus 10 points clear of 18th.`}
                      >
                        <div className="flex h-2 overflow-hidden rounded-full" aria-hidden="true">
                          <div style={{ width: "37.5%", background: "hsla(4, 65%, 52%, 0.55)" }} />
                          <div style={{ width: "18.75%", background: "hsla(40, 85%, 52%, 0.55)" }} />
                          <div style={{ width: "18.75%", background: "rgba(108,180,228,0.65)" }} />
                          <div style={{ width: "25%", background: "hsla(150, 60%, 45%, 0.55)" }} />
                        </div>
                        <div aria-hidden="true" className="absolute -top-0.5 h-3 w-[2px] -translate-x-1/2 rounded bg-white" style={{ left: "37.5%" }} />
                        <div
                          aria-hidden="true"
                          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_10px_rgba(108,180,228,0.8)]"
                          style={{
                            left: `${cushionTile.markerPct}%`,
                            background: cushionTile.zone === "danger" || cushionTile.zone === "relegated" ? "var(--danger)"
                              : cushionTile.zone === "tight" ? "var(--amber)"
                              : cushionTile.zone === "clear" ? "var(--sky)" : "hsl(150 68% 70%)",
                          }}
                        />
                      </div>
                      <p className="mt-2 text-sm font-bold leading-snug text-white">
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
                    <div className="mt-3 border-t border-white/10 pt-2.5">
                      <div
                        className="h-2 overflow-hidden rounded-full bg-white/12"
                        role="img"
                        aria-label={`${cov.points} of ${gamesLeftTile.target} points banked, ${gamesLeftTile.needed} still needed`}
                      >
                        <div
                          className="h-full rounded-full bg-[var(--sky)] shadow-[0_0_10px_rgba(108,180,228,0.65)]"
                          style={{ width: `${gamesLeftTile.progressPct}%` }}
                        />
                      </div>
                      <p className="mt-2 text-sm font-bold leading-snug text-white">
                        {gamesLeftTile.headline}
                      </p>
                      <p className="mt-0.5 whitespace-pre-line text-xs font-semibold leading-snug text-[var(--hero-dim)]">
                        {gamesLeftTile.sub}
                      </p>
                    </div>
                  )}
                  {"countdown" in stat && stat.countdown && (
                    <NextFixtureCountdown date={nextFixture?.date} kickoff={nextFixture?.kickoff} />
                  )}
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-col items-center gap-1.5">
              <ShareCardButton card={shareCard} />
              <p className="text-center text-[12px] font-medium text-[var(--hero-dim)]">
                One tap — drop it in the group chat, watch them squirm.
              </p>
            </div>

            <div className="mt-5 border-t border-white/10 pt-4 text-center text-[12px] font-medium leading-relaxed text-[var(--hero-dim)] sm:text-xs">
              <p className="inline">
                As of {snap.asOf} · after matchweek {cov.played}
                {updatedLabel && !showRefreshLine ? <> · <span className="font-bold text-white">updated {updatedLabel}</span></> : ""}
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
              <span> · refreshes every hour</span>
            </div>
          </div>
        </header>

        {/* Sticky mini-nav. Outer pill clips; inner row scrolls. Never
            justify-center an overflowing flex row — centred overflow
            clips both ends beyond scroll reach. Auto margins on the
            first/last links centre the row when it fits and collapse
            to zero when it scrolls, so every item stays reachable. */}
        <div className="sticky top-2 z-20 mt-4 overflow-hidden rounded-full border border-[var(--border)] bg-[rgba(8,34,61,0.92)] shadow-[0_10px_28px_rgba(0,0,0,0.45)] backdrop-blur">
          <nav
            ref={navRef}
            aria-label="Jump to a section"
            className="sticky-nav flex flex-nowrap justify-start gap-1 overflow-x-auto p-1.5"
          >
            <span aria-hidden="true" className="w-2 shrink-0" />
            {[
              ["Chance", "#chance"],
              [timing.nav, "#weekend"],
              ["Rivals", "#rivals"],
              ["Table", "#table"],
              ["Pace", "#pace"],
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
                  className={`flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-2.5 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-[0.06em] transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] ${active
                    ? "bg-[var(--sky)] text-[#06263f] shadow-[0_0_16px_rgba(108,180,228,0.55)]"
                    : "text-[var(--dim)] hover:bg-[rgba(108,180,228,0.22)] hover:text-white"}`}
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
            {refreshStatus?.error ? ", and the latest automatic refresh didn't complete" : ""}. It retries
            every hour; treat the percentages as the last confirmed picture, not live.
          </p>
        ) : null}

        {/* Gauge + three estimates */}
        <section id="chance" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.1fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle tight icon="gauge">Survival chance</SectionTitle>
            <Gauge survivalPct={estimates[estimate].survival} label={estimates[estimate].label} />
            <p className="mt-6 flex items-center justify-center gap-2 text-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
              <span aria-hidden="true" className="inline-block h-px w-6 bg-[var(--sky)]/60" />
              Tap an estimate to compare
              <span aria-hidden="true" className="inline-block h-px w-6 bg-[var(--sky)]/60" />
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:gap-2" role="group" aria-label="Choose survival estimate">
              {(
                [
                  ["opta", "Opta", optaSurvival],
                  ["model", "Site model", baseSim?.survivalPct ?? null],
                  ["bookies", "Bookmakers", bookiesSurvival],
                ] as const
              ).map(([key, name, value]) => {
                const c = survivalColour(value ?? 50);
                const selected = estimate === key;
                return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => { setEstimate(key); track(`estimate-${key}`); }}
                  className="min-h-11 cursor-pointer rounded-xl border-2 px-0 py-3 text-center sm:px-2 transition duration-150 hover:-translate-y-0.5 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sky)] active:translate-y-0 active:scale-[0.97]"
                  style={{
                    borderColor: selected ? c.borderStrong : c.border,
                    background: selected ? c.bgStrong : c.bg,
                    boxShadow: selected
                      ? `0 0 20px ${c.glow}, inset 0 0 0 1.5px ${c.borderStrong}, 0 8px 20px rgba(0,0,0,0.4)`
                      : "0 6px 16px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.14)",
                    opacity: selected ? 1 : 0.82,
                  }}
                >
                  <span className="block whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[-0.06em] text-[var(--dim)] sm:tracking-[0.14em]">{name}</span>
                  <span
                    className="block whitespace-nowrap font-[family-name:var(--font-display)] text-2xl font-black tracking-tight sm:text-3xl"
                    style={value == null
                      ? { color: "var(--dim)" }
                      : { color: c.text, textShadow: selected ? `0 0 18px ${c.glow}` : undefined }}
                  >
                    {pct1(value)}
                  </span>
                  <span
                    className="mt-1 block whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[-0.03em] sm:tracking-[0.12em]"
                    style={{ color: selected ? c.text : "var(--sky)" }}
                  >
                    {selected ? <span className="inline-flex items-center gap-1.5"><InlineIcon name="dot" />Viewing</span> : "Tap to view ›"}
                  </span>
                </button>
                );
              })}
            </div>
            {/* Selected estimate's line, bigger and punchier. All three
                lines share one grid cell (unselected ones invisible), so
                the area always reserves the tallest line's height and
                switching estimates never resizes this panel — or the
                How the mood panel beside it. */}
            <div aria-live="polite" className="mt-auto grid justify-items-center pt-5">
              {(["opta", "model", "bookies"] as const).map((key) => (
              <p
                key={key}
                aria-hidden={key !== estimate}
                className={`col-start-1 row-start-1 max-w-md self-center text-center ${PUNCHY} ${key === estimate ? "visible" : "invisible"}`}
              >
                {key === "opta" ? (
                  <>
                    Opta has us finishing on{" "}
                    <strong
                      className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl"
                      style={{ color: survivalColour(optaSurvival).text }}
                    >
                      {optaCov?.predictedPoints?.toFixed(1)} points
                    </strong>
                    . That&apos;s a {optaCov?.relegationPct.toFixed(1)}% chance of going down —{" "}
                    {optaSurvival >= 60
                      ? "favourites to stay up. Not safe. Not yet."
                      : optaSurvival >= 40
                        ? "basically a coin flip."
                        : "we need a turnaround, fast."}
                  </>
                ) : key === "model" ? (
                  baseSim ? (
                    <>
                      {baseSim.survivalPct >= optaSurvival && baseSim.survivalPct >= bookiesSurvival
                        ? "The rosiest of the three. "
                        : baseSim.survivalPct <= optaSurvival && baseSim.survivalPct <= bookiesSurvival
                          ? "The gloomiest of the three. "
                          : "Between Opta and the bookies. "}
                      It trusts our current form most, with a median finish of{" "}
                      <strong
                        className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl"
                        style={{ color: survivalColour(baseSim.survivalPct).text }}
                      >
                        {baseSim.medianPoints} points
                      </strong>{" "}
                      across 6,000 simulated seasons.
                    </>
                  ) : (
                    <>Crunching 6,000 simulated seasons — the site model lands in a moment.</>
                  )
                ) : (
                  <>
                    The bookies price us at{" "}
                    <strong
                      className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl"
                      style={{ color: survivalColour(bookiesSurvival).text }}
                    >
                      {snap.odds.coventry}
                    </strong>{" "}
                    to go down — {fair.rawRelegation.toFixed(1)}% raw
                    {fair.bookTotal != null
                      ? `, ${bookiesRelegation.toFixed(1)}% after scaling the priced book (which sums to ${fair.bookTotal.toFixed(0)}% across ${Object.keys(snap.odds.rivals ?? {}).length} clubs, best prices from several books) to the three places, less Opta's ${fair.residual.toFixed(1)}% for unpriced clubs`
                      : ""}.{" "}
                    {bookiesSurvival >= 60
                      ? "They make us favourites to stay up"
                      : bookiesSurvival >= 40
                        ? "Basically a coin flip"
                        : "They make us underdogs to survive"}
                    , and their prices include a margin.
                  </>
                )}
              </p>
              ))}
            </div>
            <p className="mt-3 border-t border-white/10 pt-3 text-center text-[13px] font-medium leading-relaxed text-[var(--dim)]">
              Why the gap? Bookies still price the badge, not the table. A possible Man City deduction
              actually helps us in their prices — it would take a relegation place and make our price longer —
              so on merit alone they are gloomier still. Opta trust the numbers. We trust the lads.
              Truth&apos;s somewhere in there.
            </p>
          </div>

          {/* Trend: last three Opta snapshots only, no scrolling */}
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle tight oneLine icon="trend">How the mood has swung</SectionTitle>
            <MoodChart points={moodPoints} selectedIndex={moodSelectedIndex} />
            {moodPoint ? (
              <p className={`mt-3 text-center ${PUNCHY}`} aria-live="polite">
                {moodSelectedIndex === moodPoints.length - 1 ? "Latest" : moodPoint.label}:{" "}
                <strong
                  className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl"
                  style={{
                    color: survivalColour(moodPoint.survival).text,
                    textShadow: `0 0 18px ${survivalColour(moodPoint.survival).glow}`,
                  }}
                >
                  {moodPoint.survival.toFixed(1)}% safe
                </strong>
                .{" "}
                {moodPointPrevious
                  ? Math.abs(moodPoint.survival - moodPointPrevious.survival) < 0.05
                    ? `Level with the previous snapshot (${moodPointPrevious.label}) — `
                    : `${moodPoint.survival > moodPointPrevious.survival ? "Up" : "Down"} ${Math.abs(moodPoint.survival - moodPointPrevious.survival).toFixed(1)} points on the previous snapshot (${moodPointPrevious.label}) — `
                  : "Earliest of the three snapshots — "}
                {moodPoint.survival >= 60
                  ? "favourites to stay up. Not safe. Not yet."
                  : moodPoint.survival >= 40
                    ? "coin-flip territory. Every point is a punch."
                    : "backs to the wall. We need wins, fast."}
                {moodLow && moodLow.label !== moodPoint.label
                  ? ` Lowest of the three: ${moodLow.survival.toFixed(1)}% (${moodLow.label}).`
                  : ""}
              </p>
            ) : null}
            {/* The same three snapshots as rows, newest first. Rows grow
                to fill the panel height (matching Survival chance) so
                there is never a dead gap above them. */}
            <ul aria-label="Last three Opta snapshots, newest first" className="flex flex-1 flex-col gap-2 pt-4">
              {[...moodPoints].reverse().map((p, i) => {
                const colour = survivalColour(p.survival);
                const isLatest = i === 0;
                const pointIndex = moodPoints.length - 1 - i;
                const isSelected = pointIndex === moodSelectedIndex;
                return (
                  <li key={`${p.label}-${i}`} className="flex flex-1">
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => { setMoodSelected(pointIndex); track("mood-snapshot-select"); }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition hover:border-white/30 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                    style={{
                      borderColor: isSelected ? colour.borderStrong : "rgba(255,255,255,0.1)",
                      background: isSelected ? colour.bgStrong : "var(--hero-chip)",
                      boxShadow: isSelected ? `0 0 16px ${colour.glow}` : undefined,
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-white">
                        {p.label}
                        {isLatest ? (
                          <span className="ml-2 align-middle font-sans text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
                            Latest
                          </span>
                        ) : null}
                      </span>
                      <span className={`mt-0.5 block ${MICRO}`}>
                        {p.predictedPoints != null
                          ? `Predicted ${p.predictedPoints.toFixed(1)} pts`
                          : "No points prediction"}
                      </span>
                      <span className="mt-2 block h-2 w-40 max-w-full overflow-hidden rounded-full bg-white/12" role="img" aria-label={`${p.label}: ${p.survival.toFixed(1)} percent safe`}>
                        <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, p.survival))}%`, background: colour.text }} />
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span
                        className="block font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight"
                        style={{ color: colour.text, textShadow: isLatest ? `0 0 16px ${colour.glow}` : undefined }}
                      >
                        {p.survival.toFixed(1)}%
                      </span>
                      <span className="mt-1 block text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">
                        safe
                      </span>
                    </span>
                  </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* What matters (weekend/midweek/matchweek) + magic number / safe by Easter */}
        <section id="weekend" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="calendar" oneLineDesktop={panelPhase === "results" && !!panelWeekend}
              sub={
                panelPhase === "results" && panelWeekend
                  ? `Matchweek ${panelWeekend.matchweek}: what we wanted, what we got.`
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
              const impacts = panelWeekend.fixtures.map((f) => resultImpact(f));
              const count = (k: string) => impacts.filter((i) => i === k).length;
              return (
                <>
                  <p className="mb-4 text-pretty text-base font-bold leading-relaxed text-white sm:text-lg">
                    {count("helps") > count("hurts") ? "Good round for us." : count("hurts") > count("helps") ? "Rough round for us." : "Mixed round for us."} What we wanted, what we got.
                    <span className="mt-1 block text-sm font-semibold text-[var(--dim)]">
                      {count("helps")} helped us · {count("neutral")} could've been worse · {count("hurts")} hurt us
                      {panelWeekend.cushionBefore != null && panelWeekend.cushionAfter != null
                        ? ` · cushion +${panelWeekend.cushionBefore} → +${panelWeekend.cushionAfter}`
                        : ""}
                      {panelWeekend.next ? ` · flips to Matchweek ${panelWeekend.next.matchweek} halfway there` : ""}
                    </span>
                  </p>
                  <ul className="flex flex-1 flex-col justify-between gap-2">
                    {panelWeekend.fixtures.map((f, fi) => {
                      const impact = resultImpact(f) ?? "neutral";
                      const outcomeOccurrence = impacts.slice(0, fi).filter((i) => (i ?? "neutral") === impact).length;
                      const c = survivalColour(impact === "helps" ? 85 : impact === "hurts" ? 15 : 50);
                      const ours = f.home === "Coventry City" || f.away === "Coventry City";
                      const wantedLabel = ours
                        ? "Wanted: us to win"
                        : f.wanted === "draw" ? "Wanted: a draw"
                        : f.wanted === "home" ? `Wanted: ${shortTeam(f.home)}`
                        : f.wanted === "away" ? `Wanted: ${shortTeam(f.away)}`
                        : "No dog in this fight";
                      const gotLabel = resultOutcomeLabel(impact, outcomeOccurrence);
                      return (
                        <li key={`${f.home}-${f.away}`} className="flex min-h-[5.25rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5" style={{ borderColor: c.border, background: c.bg }}>
                          <span className="min-w-[min(100%,12rem)] flex-1">
                            <span className="flex flex-wrap items-baseline gap-x-2">
                              <span className={`${CLUB_NAME} text-white`}>
                                {shortTeam(f.home)} {f.homeGoals}–{f.awayGoals} {shortTeam(f.away)}
                              </span>
                              <span className="whitespace-nowrap text-sm font-medium text-[var(--dim)]">{f.date}</span>
                            </span>
                            <span className={`mt-0.5 block text-pretty text-base leading-relaxed sm:text-sm ${ours ? "font-bold text-white" : "font-medium text-[var(--dim)]"}`}>{f.verdict}</span>
                          </span>
                          <span className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-full px-2.5 py-1.5 text-center leading-tight sm:w-[15rem] font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-[0.05em]" style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}>
                            {wantedLabel} · {gotLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </>
              );
            })() : panelWeekend && panelWeekend.fixtures.length ? (
              <ul className="flex flex-1 flex-col justify-between gap-2" data-rooting-order="swing">
                {sortRootingFixtures(panelWeekend.fixtures, panelTable).map((f, fi) => {
                  const scrap = scrapTeams({ ...snap, table: panelTable }).filter((t) => t !== "Coventry City");
                  const homeScrap = scrap.includes(f.home);
                  const awayScrap = scrap.includes(f.away);
                  const ours = f.home === "Coventry City" || f.away === "Coventry City";
                  const rowOf = (team: string) => panelTable.find((t) => t.team === team);
                  const homeRow = rowOf(f.home);
                  const awayRow = rowOf(f.away);
                  // Rooting follows the table: keep clubs below us below us.
                  // Scrap v scrap: back the side above us against the side
                  // below us; a draw only when both are on the same side.
                  let root = "No dog in this fight";
                  let why = "Neither club is in the scrap. Watch and shrug.";
                  // Rotation index within each wording branch, not the raw
                  // fixture index: branch members can land 5 apart (fi % 5
                  // repeats), so count prior fixtures in the same branch.
                  const branchOf = (g: typeof f) => {
                    if (g.home === "Coventry City" || g.away === "Coventry City") return "ours";
                    const hs = scrap.includes(g.home), as = scrap.includes(g.away);
                    const hr = rowOf(g.home), ar = rowOf(g.away);
                    if (hs && as && hr && ar)
                      return (hr.pos > panelCov.pos) !== (ar.pos > panelCov.pos) ? "keep-below" : "draw";
                    if (hs || as) {
                      const rr = rowOf(hs ? g.home : g.away);
                      return rr && rr.pos > panelCov.pos ? "rival-below" : "rival-above";
                    }
                    return "none";
                  };
                  const variant = sortRootingFixtures(panelWeekend.fixtures, panelTable)
                    .slice(0, fi).filter((g) => branchOf(g) === branchOf(f)).length;
                  if (ours) {
                    root = "PUSB!!!";
                    const posWith = (pts: number) => 1 + panelTable.filter((t) => t.team !== "Coventry City" && (t.points > pts || (t.points === pts && t.gd > panelCov.gd))).length;
                    const swing = (sim: typeof winSim) => (sim && noCitySim ? sim.survivalPct - noCitySim.survivalPct : null);
                    const fmt = (n: number | null) => (n == null ? "+––.–%" : `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`);
                    why = `Win and we could be ${ordinal(posWith(panelCov.points + 3))}. Survival up ~${fmt(swing(winSim))}. Get behind the lads.`;
                  } else if (homeScrap && awayScrap && homeRow && awayRow) {
                    const homeBelow = homeRow.pos > panelCov.pos;
                    const awayBelow = awayRow.pos > panelCov.pos;
                    if (homeBelow !== awayBelow) {
                      const above = homeBelow ? f.away : f.home;
                      const below = homeBelow ? f.home : f.away;
                      const belowRow = homeBelow ? homeRow : awayRow;
                      root = `Back ${shortTeam(above)}`;
                      // Rotate the wording so consecutive cards don't repeat.
                      const keepBelow = [
                        `${shortTeam(below)} stay below us where they belong. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. No draw, no lifeline.`,
                        `${shortTeam(above)} keep ${shortTeam(below)} down there. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. Starve them of points.`,
                        `${shortTeam(below)} below us. As it should be. ${ordinal(belowRow.pos)}, ${belowRow.points} pts. ${shortTeam(above)} keep it that way.`,
                        `${shortTeam(below)} beneath us, ${ordinal(belowRow.pos)} on ${belowRow.points} pts. They stay down. We breathe.`,
                        `No lifeline for ${shortTeam(below)}. ${ordinal(belowRow.pos)}, ${belowRow.points} pts, below us and staying there.`,
                      ];
                      why = keepBelow[variant % keepBelow.length] ?? keepBelow[0]!;
                    } else {
                      root = "Back a draw";
                      const drawBelow = [
                        "Both below us. A draw, both drop two. Lovely.",
                        "Both beneath us. Stall the pair of them.",
                        "Two rivals, one point each. Perfect.",
                      ];
                      const drawAbove = [
                        "Both above us. A draw keeps both in reach.",
                        "Both ahead of us. Keep them catchable.",
                        "Let them cancel each other out.",
                      ];
                      const drawLines = homeBelow ? drawBelow : drawAbove;
                      why = drawLines[variant % drawLines.length] ?? drawLines[0]!;
                    }
                  } else if (homeScrap || awayScrap) {
                    const rival = homeScrap ? f.home : f.away;
                    const other = homeScrap ? f.away : f.home;
                    const rivalRow = rowOf(rival);
                    root = `Back ${shortTeam(other)}`;
                    if (rivalRow) {
                      const gap = `${Math.abs(panelCov.points - rivalRow.points)} ${rivalRow.points >= panelCov.points ? "ahead of" : "behind"} us`;
                      const closings = rivalRow.pos > panelCov.pos
                        ? [`${shortTeam(other)} beat them and they stay buried below us.`, `${shortTeam(rival)} lose and they stay down there. Good.`, `${shortTeam(rival)} get no points. No panic for us.`, `${shortTeam(other)} keep them staring up at us.`]
                        : [`${shortTeam(other)} beat them and they stay in reach.`, `${shortTeam(rival)} lose and we hunt them down.`, `${shortTeam(rival)} drop points. Gap shrinks. We close in.`, `${shortTeam(other)} drag them back into the scrap.`];
                      why = `${shortTeam(rival)}: ${ordinal(rivalRow.pos)}, ${rivalRow.points} pts, ${gap}. ${closings[variant % closings.length] ?? closings[0]}`;
                    } else {
                      why = "Keep a rival in check. No favours.";
                    }
                  }
                  const c = survivalColour(ours ? 72 : root === "Back a draw" ? 55 : 82);
                  return (
                    <li key={`${f.home}-${f.away}`} className={`flex min-h-[5.25rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 ${ours ? "border-[var(--sky)]/70 bg-[rgba(108,180,228,0.16)] shadow-[0_0_18px_rgba(108,180,228,0.25)]" : "border-white/12 bg-white/[0.04]"}`}>
                      <span className="min-w-[min(100%,12rem)] flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className={`${CLUB_NAME} text-white`}>
                            {shortTeam(f.home)} v {shortTeam(f.away)}
                          </span>
                          <span className="whitespace-nowrap text-sm font-medium text-[var(--dim)]">{f.date}{f.kickoff ? ` · ${f.kickoff}` : ""}</span>
                        </span>
                        <span className={`mt-0.5 block text-pretty text-base leading-relaxed sm:text-sm ${ours ? "font-bold text-white" : "font-medium text-[var(--dim)]"}`}>{why}</span>
                      </span>
                      <span
                        className="inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-full px-2.5 py-1.5 text-center leading-tight sm:w-[15rem] font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-[0.05em]"
                        style={ours ? { background: "var(--sky)", color: "#05182b", boxShadow: "0 0 14px rgba(108,180,228,0.55)" } : { background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                      >
                        {root}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={BODY}>No rival fixtures yet. The hourly refresh will fill this in.</p>
            )}
          </div>

          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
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
                  <div className="grid flex-1 gap-2.5">
                    {tiles.map((tile) => (
                      <div key={tile.label} className="flex flex-col rounded-xl border px-4 py-3.5" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                        <p className={MICRO}>{tile.label}</p>
                        <p className="mt-1 font-[family-name:var(--font-display)] text-4xl font-black leading-none tracking-tight" style={{ color: tile.colour.text, textShadow: `0 0 20px ${tile.colour.glow}` }}>
                          {tile.value}
                        </p>
                        <p className="mt-1.5 text-sm font-medium leading-snug text-[var(--dim)]">{tile.note}</p>
                        <div className="mt-3.5">
                          <div className="h-3 overflow-hidden rounded-full bg-white/12" role="img" aria-label={tile.bar.aria}>
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, tile.bar.pct))}%`, background: tile.colour.text, boxShadow: `0 0 12px ${tile.colour.glow}` }} />
                          </div>
                          <p className="mt-1.5 flex justify-between text-[12px] font-extrabold uppercase tracking-[0.08em] text-[var(--dim)]">
                            <span>{tile.bar.left}</span><span>{tile.bar.right}</span>
                          </p>
                        </div>
                        <dl className="mt-2 grid flex-1 grid-cols-2 content-evenly gap-x-4 gap-y-2.5 pt-2">
                          {tile.rows.map(([k, v]) => (
                            <div key={k} className="border-t border-white/10 pt-2">
                              <dt className={MICRO}>{k}</dt>
                              <dd className="mt-0.5 font-[family-name:var(--font-display)] text-lg font-black leading-tight tracking-tight text-white">{v}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[13px] font-medium leading-relaxed text-[var(--dim)]">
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
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="shield" sub="The clubs who can drag us down — or down with us.">
              Rival risk
            </SectionTitle>
            {(() => {
              const bar = cushionBarModel({ cushion, pos: cov.pos, gamesLeft });
              const zoneColour = bar.zone === "danger" || bar.zone === "relegated" ? "var(--danger)"
                : bar.zone === "tight" ? "var(--amber)"
                : bar.zone === "clear" ? "var(--sky)" : "hsl(150 68% 70%)";
              return (
                <div className="mb-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <span className="text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--sky)]">The cushion</span>
                    <span className="font-[family-name:var(--font-display)] text-xl font-black uppercase tracking-tight" style={{ color: zoneColour }}>{bar.headline}</span>
                  </div>
                  <div className="relative mt-3" role="img" aria-label={`Cushion bar: ${bar.headline}. ${bar.verdict} Scale minus 6 to plus 10 points clear of 18th.`}>
                    <div className="flex h-5 overflow-hidden rounded-full" aria-hidden="true">
                      <div style={{ width: "37.5%", background: "hsla(4, 65%, 52%, 0.55)" }} />
                      <div style={{ width: "18.75%", background: "hsla(40, 85%, 52%, 0.55)" }} />
                      <div style={{ width: "18.75%", background: "rgba(108,180,228,0.65)" }} />
                      <div style={{ width: "25%", background: "hsla(150, 60%, 45%, 0.55)" }} />
                    </div>
                    <div aria-hidden="true" className="absolute -top-1 h-7 w-[3px] -translate-x-1/2 rounded bg-white" style={{ left: "37.5%" }} />
                    <div aria-hidden="true" className="absolute top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_0_16px_rgba(108,180,228,0.8)]" style={{ left: `${bar.markerPct}%`, background: zoneColour }} />
                  </div>
                  <div aria-hidden="true" className="relative mt-2 h-4 text-[12px] font-extrabold uppercase tracking-[0.1em] text-[var(--dim)]">
                    <span className="absolute left-0">−6</span>
                    <span className="absolute -translate-x-1/2" style={{ left: "37.5%" }}>Drop line</span>
                    <span className="absolute right-0">+10</span>
                  </div>
                  <p className="mt-1 text-[15px] font-semibold text-white">{bar.verdict}</p>
                </div>
              );
            })()}
            <div className="flex flex-1 flex-col justify-between gap-3">
              {scrapTeams(snap)
                .map((team) => snap.opta.find((o) => o.team === team) ?? { team, predictedPoints: null, relegationPct: baseSim?.relegatedPctByTeam[team] ?? null, siteModelOnly: true })
                // Pending site-model rows sort by their bookmakers' price
                // meanwhile, so the list barely moves when figures land.
                .sort((a, b) =>
                  (b.relegationPct ?? (snap.odds.rivals?.[b.team] ? impliedPct(snap.odds.rivals[b.team]!) : 0)) -
                  (a.relegationPct ?? (snap.odds.rivals?.[a.team] ? impliedPct(snap.odds.rivals[a.team]!) : 0)))
                .map((o) => {
                  const row = snap.table.find((t) => t.team === o.team);
                  const isCov = o.team === "Coventry City";
                  const c = survivalColour(100 - (o.relegationPct ?? 50));
                  return (
                    <div key={o.team}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className={`${CLUB_NAME} ${isCov ? "text-[var(--sky)]" : "text-white"}`}>
                            {isCov ? "Us" : shortTeam(o.team)}
                          </span>
                          {row ? <span className="whitespace-nowrap font-sans text-sm font-medium normal-case tracking-normal text-[var(--dim)]">{ordinal(row.pos)} · {row.points} pts</span> : null}
                        </span>
                        <span className="font-[family-name:var(--font-display)] text-2xl font-black tracking-tight" style={{ color: o.relegationPct == null ? "var(--dim)" : c.text }}>{pctWhole(o.relegationPct)}<span className="ml-1 font-sans text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">down</span></span>
                      </div>
                      <div className="mt-1.5 h-4 overflow-hidden rounded-full bg-white/10" role="img" aria-label={o.relegationPct == null ? `${o.team} relegation probability calculating` : `${o.team} relegation probability ${o.relegationPct.toFixed(1)} percent`}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${rivalBarFill(o.relegationPct).widthPct}%`,
                            minWidth: rivalBarFill(o.relegationPct).minWidthPx || undefined,
                            background: c.text,
                            boxShadow: isCov ? `0 0 0 1.5px #ffffff, 0 0 14px ${c.glow}` : `0 0 10px ${c.glow}`,
                          }}
                        />
                      </div>
                      <p className="mt-1 text-[13px] font-medium text-[var(--dim)]">
                        {o.predictedPoints != null
                          ? `Opta predicted final total: ${o.predictedPoints.toFixed(1)} pts`
                          : `Opta predicted total not published${"siteModelOnly" in o && o.siteModelOnly ? " — % shown is the site model" : ""}${row ? ` · ${Math.abs(row.points - cov.points)} pt${Math.abs(row.points - cov.points) === 1 ? "" : "s"} ${row.points >= cov.points ? "ahead of" : "behind"} us` : ""}${row?.form?.length ? ` · form ${row.form.join("-")}` : ""}${snap.odds.rivals?.[o.team] ? ` · bookies ${snap.odds.rivals[o.team]} to go down` : ""}`}
                      </p>
                    </div>
                  );
                })}
            </div>
            {(() => {
              const odd = snap.opta
                .filter((o) => o.team !== "Coventry City" && o.relegationPct < (optaCov?.relegationPct ?? 100))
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
            <div className="flex-1 overflow-x-auto" tabIndex={0} role="region" aria-label="League table, bottom half">
              <table className="h-full w-full text-[13px] font-medium sm:text-[15px]">
                <thead>
                  <tr className="border-b-2 border-[var(--sky)]/50 text-left text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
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
                      className={`border-b border-white/10 last:border-0 ${
                        isCov
                          ? "bg-[var(--sky)] font-[family-name:var(--font-display)] font-black uppercase tracking-tight text-[#07182c] shadow-[0_0_18px_rgba(108,180,228,0.45)]"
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
                                  className="flex h-5 w-[18px] items-center justify-center rounded-md font-[family-name:var(--font-display)] text-[11px] font-black sm:h-6 sm:w-6 sm:text-xs"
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
                  const eighteenth = snap.table.find((t) => t.pos === 18);
                  const tiles = [
                    {
                      label: "Points from last five",
                      value: cov.form ? `${cov.form.reduce((sum, r) => sum + (r === "W" ? 3 : r === "D" ? 1 : 0), 0)}` : "—",
                      note: cov.form ? cov.form.join(" · ") : "form unavailable",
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
                    <div key={tile.label} className="rounded-xl border px-2 py-3 text-center sm:px-3" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                      <p className={MICRO}>{tile.label}</p>
                      <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black leading-none tracking-tight sm:text-4xl" style={{ color: tile.colour.text, textShadow: `0 0 18px ${tile.colour.glow}` }}>
                        {tile.value}
                      </p>
                      <p className="mt-1 break-words text-xs font-semibold text-[var(--dim)]">{tile.note}</p>
                    </div>
                  ));
                })()}
              </div>
              <p className={`mt-3 ${BODY}`}>
                {(() => {
                  const maxPlayed = Math.max(...snap.table.map((t) => t.played));
                  const inHand = snap.table.filter((t) => t.pos > 10 && t.played < maxPlayed);
                  return inHand.length > 0
                    ? `${inHand.map((t) => `${shortTeam(t.team)} have a game in hand (${t.played} played)`).join("; ")} — the table flatters nobody until that is played. `
                    : "";
                })()}
                {cov.gd <= Math.min(...snap.table.map((t) => t.gd))
                  ? "Our goal difference is the joint-worst in the division — worth a point against us if it comes down to a tie-break."
                  : "Goal difference could yet matter if it comes down to a tie-break."}
              </p>
            </div>
          </div>
        </section>

        {/* Pace chart + points needed */}
        <section id="pace" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle icon="pace"
              longOneLine
              sub={`Our points against the pace needed for 36, 38 and 40. Dotted: Opta's projected path for us to ${(optaCov?.predictedPoints ?? 39).toFixed(1)}.`}
            >
              Points pace vs the survival lines
            </SectionTitle>
            <PaceChart
              cumulative={snap.cumulativePoints}
              played={cov.played}
              points={cov.points}
              predicted={optaCov?.predictedPoints ?? 39}
              optaSurvival={optaSurvival}
            />
          </div>

          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex flex-col`}>
            <SectionTitle icon="checklist" sub={`${gamesLeft} games left. Current rate: ${(cov.points / cov.played).toFixed(2)} points per game.`}>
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
                      <span className="font-[family-name:var(--font-display)] text-4xl font-black leading-none tracking-tight sm:text-5xl" style={{ color: c.text }}>{target}<span className="ml-2 font-sans text-sm font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">points</span></span>
                      <span className="whitespace-nowrap text-sm font-bold text-white/90 sm:text-base">
                        {needed} more · {ppg.toFixed(2)}/game
                      </span>
                    </div>
                    <div
                      className="relative mt-2.5 h-5 overflow-hidden rounded-full bg-white/12"
                      role="img"
                      aria-label={`${cov.points} of ${target} points banked, ${needed} still needed`}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, (cov.points / target) * 100)}%`,
                          background: c.text,
                          boxShadow: `0 0 12px ${c.glow}`,
                        }}
                      />
                      <span className="absolute inset-0 flex items-center justify-between px-2.5 text-[12px] font-extrabold uppercase tracking-[0.1em] text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]">
                        <span className="rounded-full bg-[#07182c]/85 px-1.5 py-0.5">{cov.points} banked</span>
                        <span className="rounded-full bg-[#07182c]/85 px-1.5 py-0.5">{needed} to go</span>
                      </span>
                    </div>
                    <p className="mt-2.5 text-[15px] font-semibold leading-snug text-white/95 sm:text-base">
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
                  const marketTotal = cov.points + snap.fixtures.reduce((sum, f) => sum + marketXPts(f), 0);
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
                      <div key={tile.label} className="rounded-xl border px-1.5 py-2.5 text-center sm:px-2" style={{ borderColor: c.border, background: c.bg }}>
                        <p className={MICRO}>{tile.label}</p>
                        <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight sm:text-3xl" style={{ color: c.text, textShadow: `0 0 18px ${c.glow}` }}>
                          {tile.value.toFixed(1)}
                        </p>
                        <p className="mt-1 break-words text-xs font-semibold text-[var(--dim)]">{tile.note}</p>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </section>

        {/* Fixtures: run-in summary first, filters, grouped by month.
            Bookmaker prices stay listed wherever we have them. */}
        <section id="fixtures" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle icon="fixtures" sub={`${snap.fixtures.length} games left. Five will define us. Difficulty and swing: see Method.`}>
            Remaining fixtures ({snap.fixtures.length})
          </SectionTitle>
          {(() => {
            const fixtures = snap.fixtures;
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
                note: sixPointers.map((f) => shortTeam(f.opponent)).join(" · ") || "none",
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
              <div className="mb-4 rounded-xl border border-[var(--sky)]/60 bg-[linear-gradient(155deg,rgba(108,180,228,0.18),rgba(108,180,228,0.05))] px-4 py-3.5 shadow-[0_0_18px_rgba(108,180,228,0.25)]">
                <p className={MICRO}>The run-in at a glance</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
                  {stats.map((stat) => (
                    <div key={stat.label} className="min-w-0">
                      <p className="font-[family-name:var(--font-display)] text-[21px] min-[400px]:text-2xl font-black leading-none tracking-tight" style={{ color: stat.colour.text, textShadow: `0 0 16px ${stat.colour.glow}` }}>
                        {stat.value}
                      </p>
                      <p className="mt-1 text-[13px] font-extrabold uppercase tracking-[0.1em] text-white/90">{stat.label}</p>
                      <p className="mt-0.5 text-sm font-medium leading-snug text-[var(--dim)]">{stat.note}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2.5 text-[15px] font-medium leading-relaxed text-[var(--dim)] sm:text-base">
                  Market ≈{marketTotalXPts.toFixed(1)} · Form {formTotalXPts != null ? `≈${formTotalXPts.toFixed(1)}` : "unavailable"} ·
                  Blend ≈{totalXPts.toFixed(1)}. The blended view expects ≈{homeXPts.toFixed(1)} of those points
                  at home and ≈{awayXPts.toFixed(1)} away — our home form has to carry us.
                  {biggestSwing?.leverage && smallestSwing?.leverage ? (
                    <>
                      {" "}Biggest swing of the {snap.fixtures.length} games left: {shortTeam(biggestSwing.opponent)} ({biggestSwing.venue}) moves our survival
                      chance by ≈{biggestSwing.leverage.swingPp.toFixed(1)} points between a win and a loss;
                      even the smallest swing, {shortTeam(smallestSwing.opponent)} ({smallestSwing.venue}), is
                      ≈{smallestSwing.leverage.swingPp.toFixed(1)} points. That narrow range is why the
                      card labels are relative — top five season-defining, next seven huge, the rest
                      big. Every game matters; the six-pointers matter most, because the rival&apos;s
                      points move too.
                    </>
                  ) : null}
                </p>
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
              snap.fixtures.filter((f) => matchesPrimary(f, key)).length;
            const difficultyCount = (n: number) =>
              snap.fixtures.filter((f) => f.fdr === n).length;
            const showing = snap.fixtures.filter(
              (f) => matchesPrimary(f, fixtureFilter) && (difficultyFilter == null || f.fdr === difficultyFilter),
            ).length;
            const anyFilter = fixtureFilter !== "all" || difficultyFilter != null;
            const resetFilters = () => {
              setFixtureFilter("all");
              setDifficultyFilter(null);
              track("fixtures-filter-reset");
            };
            return (
              <div className="mb-3.5">
              <div className="flex items-center gap-2">
              <div className="filter-scroll flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 lg:gap-1" role="group" aria-label="Filter remaining fixtures">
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
                    aria-pressed={fixtureFilter === key}
                    onClick={() => { setFixtureFilter(key); track(`fixtures-filter-${key}`); }}
                    className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-2 py-2 font-[family-name:var(--font-display)] text-[13px] font-black uppercase tracking-normal transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] lg:px-1.5 lg:text-[12px]"
                    style={
                      fixtureFilter === key
                        ? { background: "rgba(108,180,228,0.30)", color: "#ffffff", boxShadow: "inset 0 0 0 2px var(--sky)" }
                        : { background: "rgba(108,180,228,0.12)", color: "var(--dim)", boxShadow: "inset 0 0 0 1px var(--border)" }
                    }
                  >
                    <span className="inline-flex items-center gap-1.5">{key === "six" ? <InlineIcon name="star" /> : null}{label} · {primaryCount(key)}</span>
                  </button>
                ))}
                <span aria-hidden="true" className="h-6 w-px shrink-0 bg-white/15" />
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
                        track(active ? "fixtures-difficulty-off" : `fixtures-difficulty-${n}`);
                      }}
                      className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-2 py-2 font-[family-name:var(--font-display)] text-[13px] font-black uppercase tracking-normal transition focus-visible:outline-2 focus-visible:outline-[var(--sky)] lg:px-1.5 lg:text-[12px]"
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
                  className="min-h-11 shrink-0 whitespace-nowrap rounded-full px-2.5 py-2 font-[family-name:var(--font-display)] text-[11px] font-black uppercase tracking-normal text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                  style={{ background: "rgba(108,180,228,0.22)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                >
                  Reset
                </button>
              ) : null}
              </div>
              {/* Count kept for screen readers only — no visible line. */}
              <p aria-live="polite" className="sr-only">
                Showing {showing} of {snap.fixtures.length} fixtures
              </p>
              </div>
            );
          })()}
          {(() => {
            const visible = snap.fixtures.filter(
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
            const monthName = (date: string) => {
              const word = date.split(/\s+/).find((w) => MONTHS[w.toLowerCase()] !== undefined);
              const idx = word ? MONTHS[word.toLowerCase()] : undefined;
              const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
              return idx !== undefined ? (names[idx] ?? "Fixtures") : "Fixtures";
            };
            const groups: { month: string; items: Fixture[] }[] = [];
            for (const f of visible) {
              const month = monthName(f.date);
              const last = groups[groups.length - 1];
              if (last && last.month === month) last.items.push(f);
              else groups.push({ month, items: [f] });
            }
            if (visible.length === 0)
              // No second Reset here: the filter bar above already shows
              // its Reset whenever a filter is active (Kevin spotted both
              // at once, 23 Dec 2026). One reset, in one place.
              return <p className={BODY}>No fixtures match that combination.</p>;
            return groups.map((group) => (
              <div key={group.month} className="mb-4 last:mb-0">
                <h3 className="mb-2.5 font-[family-name:var(--font-display)] text-[17px] font-black uppercase tracking-[0.12em] text-[#8fd0ff]">
                  {group.month}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((f) => {
                    const sixPointer = isSixPointer(snap, f.opponent);
                    return (
                      <div
                        key={f.matchweek}
                        className={`flex h-full flex-col rounded-xl border px-4 py-3.5 ${
                          sixPointer
                            ? "border-[var(--sky)]/70 bg-[var(--hero-chip)]"
                            : "border-white/10 bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className={`${CLUB_NAME} text-white [text-wrap:balance]`}>
                              {shortTeam(f.opponent)} <span className="whitespace-nowrap font-sans text-sm font-bold normal-case tracking-normal text-[var(--sky)]">({f.venue})</span>
                            </p>
                            <p data-fixture-date className="mt-1.5 text-[15px] font-semibold leading-snug text-[#eaf5fd] sm:text-base">
                              {f.date}{f.kickoff ? ` · ${f.kickoff}` : ""} · MW{f.matchweek}
                              {sixPointer ? <>{" "}<span data-fixture-six-pointer className="inline-flex items-center gap-1 whitespace-nowrap font-extrabold text-[#8fd0ff]"><InlineIcon name="star" />Six-pointer<InlineIcon name="star" /></span></> : null}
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
                            <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-[13px] font-black uppercase tracking-wide text-white/90">
                              {["", "Banker", "Winnable", "Scrap", "Underdogs", "Free hit"][f.fdr] ?? ""}
                            </span>
                          </span>
                        </div>
                        <div className="mt-2.5 space-y-1.5 text-[15px] font-medium leading-snug text-white/95 sm:text-base lg:text-sm xl:text-[15px]">
                          {formatFixtureOdds(f) ? <p data-fixture-odds>{formatFixtureOdds(f)}</p> : null}
                          {f.leverage ? (
                            <p
                              data-fixture-swing
                              className="lg:whitespace-nowrap lg:tracking-[-0.065em]"
                              aria-label={`Swing approximately ${f.leverage.swingPp.toFixed(1)} percentage points, ${ordinal(f.leverage.rank)} biggest of ${snap.fixtures.length}, ${f.leverage.label.replace(/ swing$/, "")}`}
                              title={`${f.leverage.label}: model survival ${f.leverage.winSurvivalPct.toFixed(1)}% if we win, ${f.leverage.drawSurvivalPct.toFixed(1)}% if we draw, ${f.leverage.lossSurvivalPct.toFixed(1)}% if we lose`}
                            >
                              Swing <span className="font-extrabold text-white">≈{f.leverage.swingPp.toFixed(1)}pp</span>
                              {" "}· #{f.leverage.rank}/{snap.fixtures.length}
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
                        <div className="grid grid-cols-3 gap-2 border-t border-white/20 pt-3">
                          {([
                            ["Market", `≈${marketXPts(f).toFixed(2)}`, false],
                            ["Form", formXPts(f) != null ? `≈${formXPts(f)!.toFixed(2)}` : "—", false],
                            ["Blend", `≈${blendedXPts(f).toFixed(2)}`, true],
                          ] as const).map(([label, value, strong]) => (
                            <span key={label} className="flex flex-col">
                              <span data-fixture-xpts-label className="text-sm font-extrabold uppercase tracking-[0.08em] text-[#d9edfb]">{label}</span>
                              <span data-fixture-xpts-value className={`font-[family-name:var(--font-display)] text-lg font-black tabular-nums leading-snug tracking-tight ${strong ? "text-white" : "text-white/90"}`}>{value}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ));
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
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 sm:min-h-[5rem] sm:gap-3 sm:py-3"
                >
                  <div className="min-w-0">
                    <span className={`block text-pretty ${CLUB_NAME} text-white`}>
                      {shortTeam(f.opponent)} <span className="whitespace-nowrap font-sans text-sm font-bold normal-case tracking-normal text-[var(--sky)]">({f.venue === "H" ? "home" : "away"})</span>
                    </span>
                    <span className="mt-1 block text-pretty text-[13px] font-medium leading-snug text-[var(--dim)] sm:text-sm">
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
                              ? "bg-[var(--safe)] text-[#07182c] shadow-[0_0_14px_rgba(111,211,163,0.5)]"
                              : r === "D"
                                ? "bg-[var(--amber)] text-[#07182c] shadow-[0_0_14px_rgba(240,192,106,0.5)]"
                                : "bg-[var(--danger)] text-[#07182c] shadow-[0_0_14px_rgba(240,147,141,0.5)]"
                            : "border border-white/15 bg-white/[0.06] text-[var(--dim)]"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => { setScenario(Object.fromEntries(nextFive.map((f) => [f.matchweek, "W" as Result]))); track("simulator-win-all"); }}
                  className="min-h-11 rounded-full border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] text-[var(--sky)]"
                >
                  Win all five
                </button>
                <button
                  type="button"
                  onClick={() => { setScenario(Object.fromEntries(nextFive.map((f) => [f.matchweek, "D" as Result]))); track("simulator-draw-all"); }}
                  className="min-h-11 rounded-full border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] text-[var(--sky)]"
                >
                  Draw all five
                </button>
                <button
                  type="button"
                  onClick={() => { setScenario(Object.fromEntries(nextFive.map((f) => [f.matchweek, "L" as Result]))); track("simulator-lose-all"); }}
                  className="min-h-11 rounded-full border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] text-[var(--sky)]"
                >
                  Lose all five
                </button>
                <button
                  type="button"
                  onClick={() => { setScenario({}); track("simulator-reset"); }}
                  className="min-h-11 rounded-full border border-[var(--sky)]/50 bg-[var(--hero-chip)] px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.14em] text-[var(--sky)]"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className={`${INNER} p-5 text-center [&_p]:text-pretty`} aria-busy={scenarioSim == null || scenarioUpdating} style={(() => { const c = survivalColour(scenarioSim?.survivalPct ?? 50); return { borderColor: c.borderStrong, background: c.bg, boxShadow: `0 0 22px ${c.glow}` }; })()}>
              <p className={`${MICRO} mx-auto max-w-[34ch] text-balance`}>
                {scenarioSet === 0 ? "Our survival chance, site model (no results fixed)" : `Our survival chance with ${scenarioPoints} pts from the next five`}
              </p>
              <p className="mt-2 font-[family-name:var(--font-display)] text-7xl font-black tracking-tighter" style={scenarioSim ? { color: survivalColour(scenarioSim.survivalPct).text, textShadow: `0 0 34px ${survivalColour(scenarioSim.survivalPct).glow}` } : { color: "var(--dim)" }}>
                {pct1(scenarioSim?.survivalPct)}
              </p>
              {scenarioSet > 0 ? (
                <p className="mx-auto mt-1.5 max-w-[36ch] text-balance text-base font-bold" style={{ color: scenarioDelta == null ? "var(--dim)" : scenarioDelta >= 0 ? "var(--safe)" : "var(--danger)" }}>
                  {scenarioDelta == null
                    ? `––.– percentage points vs the ${pct1(baseSim?.survivalPct)} baseline`
                    : `${scenarioDelta >= 0 ? "+" : ""}${scenarioDelta.toFixed(1)} percentage points vs the ${pct1(baseSim?.survivalPct)} baseline`}
                  {scenarioUpdating && scenarioSim ? " · updating…" : ""}
                </p>
              ) : (
                <p className="mx-auto mt-1.5 max-w-[36ch] text-balance text-base font-bold text-[var(--dim)]">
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
                    ? ` The six-pointer${six.length === 1 ? "" : "s"} in this run (${six.map((f) => `${shortTeam(f.opponent)} ${f.venue === "H" ? "home" : "away"}`).join(", ")}) move${six.length === 1 ? "s" : ""} the number most.`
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
          <span id="window" aria-hidden="true" className="absolute -top-20" />
          <FilterSectionTitle icon="flame"
            filters={
              <div className="flex flex-wrap gap-2 lg:gap-1" role="group" aria-label="Filter latest in the relegation battle">
              {(
                [
                  { key: "all", label: "All", icon: null, colour: null },
                  { key: "helps", label: "Helps us", icon: "up" as const, colour: survivalColour(85) },
                  { key: "hurts", label: "Hurts us", icon: "down" as const, colour: survivalColour(15) },
                  { key: "watch", label: "Watch", icon: "dot" as const, colour: survivalColour(50) },
                  { key: "local", label: "Local", icon: "home" as const, colour: LOCAL_COLOUR },
                  { key: "club", label: "Club", icon: "ball" as const, colour: CLUB_COLOUR },
                ] as const
              ).map((f) => {
                const count = f.key === "all" ? latestItems.length
                  : f.key === "local" ? latestItems.filter((u) => isLocalSource(u.sourceLabel, u.sourceUrl)).length
                  : f.key === "club" ? latestItems.filter((u) => isClubVoice(u.category)).length
                  : latestItems.filter((u) => u.impact === f.key).length;
                const active = latestFilter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setLatestFilter(f.key); setLatestExpanded(false); track(`latest-filter-${f.key}`); }}
                    className="min-h-11 whitespace-nowrap rounded-full px-3.5 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide transition lg:px-1.5 lg:text-[11px] lg:tracking-normal xl:px-2.5"
                    style={
                      f.colour
                        ? {
                            background: active ? f.colour.bgStrong : f.colour.bg,
                            color: f.colour.text,
                            boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                            opacity: active ? 1 : 0.88,
                          }
                        : {
                            background: active ? "rgba(108,180,228,0.30)" : "rgba(108,180,228,0.12)",
                            color: active ? "#ffffff" : "var(--dim)",
                            boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                          }
                    }
                  >
                    <span className="inline-flex items-center gap-1.5">{f.icon ? <InlineIcon name={f.icon} /> : null}{f.label} · {count}</span>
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
              {latestFilter === "local"
                ? "No local angle in the last fortnight. The Telegraph and BBC C&W will fill this."
                : latestFilter === "club"
                  ? "No word from the club in the last fortnight. Lampard will have plenty to say soon enough."
                  : "Quiet fortnight down there. Too quiet."}
            </p>
          ) : (
            <>
            <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {visibleLatest.map((u) => {
                const c = survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50);
                const source = cleanSourceLabel(u.sourceLabel);
                const category = u.category === "Coventry result" ? "Our result" : u.category;
                const headline = shortTeamNamesInText(u.headline);
                return (
                  <li
                    key={`${u.date}-${u.headline}`}
                    className="flex h-full min-w-0 flex-col rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3.5"
                  >
                    <p className="flex flex-wrap items-center gap-2">
                      <span
                        className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
                        style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                      >
                        <span className="inline-flex items-center gap-1.5"><InlineIcon name={u.impact === "helps" ? "up" : u.impact === "hurts" ? "down" : "dot"} />{u.impact === "helps" ? "Helps us" : u.impact === "hurts" ? "Hurts us" : "Watch"}</span>
                      </span>
                      {isClubVoice(u.category) ? (
                        <span
                          data-club-pill
                          className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
                          style={{ background: CLUB_COLOUR.bg, color: CLUB_COLOUR.text, boxShadow: `inset 0 0 0 1px ${CLUB_COLOUR.border}` }}
                        >
                          <span className="inline-flex items-center gap-1.5"><InlineIcon name="ball" />Club</span>
                        </span>
                      ) : null}
                      {isLocalSource(u.sourceLabel, u.sourceUrl) ? (
                        <span
                          data-local-pill
                          className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
                          style={{ background: LOCAL_COLOUR.bg, color: LOCAL_COLOUR.text, boxShadow: `inset 0 0 0 1px ${LOCAL_COLOUR.border}` }}
                        >
                          <span className="inline-flex items-center gap-1.5"><InlineIcon name="home" />Local</span>
                        </span>
                      ) : null}
                    </p>
                    {/* Kicker always on its own line under the pills
                        (Kevin, 23 Dec): beside Club/Local pills it
                        slid to the next line only sometimes, so
                        tiles looked inconsistent. Same in Pundits. */}
                    <p
                      title={category}
                      data-tile-kicker
                      className="mt-2 whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[0.05em] text-[var(--dim)]"
                    >
                      {category}
                    </p>
                    <h3
                      data-latest-headline
                      className="mt-2.5 text-balance font-[family-name:var(--font-display)] font-black leading-tight tracking-tight text-white"
                      style={{ fontSize: headline.length > 44 ? 14.5 : headline.length > 36 ? 15 : headline.length > 28 ? 16 : 17 }}
                    >
                      {headline}
                    </h3>
                    <p data-outlet-line className="mt-1.5 text-[11px] font-extrabold uppercase tracking-[0.04em] text-[var(--sky)] sm:text-[12px] sm:tracking-[0.08em]">
                      {source.replace("BBC Coventry & Warwickshire", "BBC C&W")} · {u.date}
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
                        className="inline-flex min-h-11 items-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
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
                  className="min-h-11 rounded-full px-4 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                  style={{ background: "rgba(108,180,228,0.22)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                >
                  {latestExpanded
                    ? "Show fewer"
                    : `Show ${filteredLatest.length - tilePage} more`}
                </button>
              </p>
            ) : null}
            </>
          )}
        </section>

        {/* Pundit sentiment: opinion only, never a model input */}
        <section id="pundits" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <FilterSectionTitle icon="mic"
            filters={
              pundits.length === 0 ? null : (
                <div className="flex flex-wrap gap-2 lg:gap-1" role="group" aria-label="Filter pundit sentiment">
                {(
                  [
                    { key: "all", label: "All", icon: null, colour: null },
                    ...PUNDIT_SENTIMENTS.map((s) => ({ key: s.key, label: s.label, icon: null, colour: survivalColour(s.colourPct) })),
                    { key: "local", label: "Local", icon: "home" as const, colour: LOCAL_COLOUR },
                  ] as const
                ).map((f) => {
                  const count = f.key === "all" ? pundits.length
                    : f.key === "local" ? pundits.filter((p) => isLocalPundit(p.pundit, p.outlet, p.sourceUrl)).length
                    : pundits.filter((p) => p.sentiment === f.key).length;
                  const active = punditFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => { setPunditFilter(f.key); setPunditExpanded(false); track(`pundits-filter-${f.key}`); }}
                      className="min-h-11 whitespace-nowrap rounded-full px-3.5 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide transition lg:px-1.5 lg:text-[11px] lg:tracking-normal xl:px-2.5 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                      style={
                        f.colour
                          ? {
                              background: active ? f.colour.bgStrong : f.colour.bg,
                              color: f.colour.text,
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                              opacity: active ? 1 : 0.88,
                            }
                          : {
                              background: active ? "rgba(108,180,228,0.30)" : "rgba(108,180,228,0.12)",
                              color: active ? "#ffffff" : "var(--dim)",
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                            }
                      }
                    >
                      <span className="inline-flex items-center gap-1.5">{f.icon ? <InlineIcon name={f.icon} /> : null}{f.label} · {count}</span>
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
                <p className={BODY}>{punditFilter === "local" ? "No local voices yet. Give the Telegraph and BBC C&W time." : "No one's said it yet. Give them time."}</p>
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
                      className="flex h-full min-w-0 flex-col rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3.5"
                    >
                      <p className="flex flex-wrap items-center gap-2">
                        <span
                          className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
                          style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                        >
                          {meta.label}
                        </span>
                        {isLocalPundit(p.pundit, p.outlet, p.sourceUrl) ? (
                          <span
                            data-local-pill
                            className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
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
                          className="mt-2 whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[0.05em] text-[var(--dim)]"
                        >
                          {p.kicker}
                        </p>
                      ) : null}
                      <h3 className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-[family-name:var(--font-display)] text-[17px] font-black leading-tight tracking-tight text-white sm:text-lg">
                        <span className="shrink-0 whitespace-nowrap">{p.pundit}</span>
                        {p.background ? (
                          <span
                            title={p.background}
                            className="min-w-0 rounded-full border border-white/15 bg-white/[0.06] px-1.5 py-1 font-sans text-[12px] font-bold leading-tight tracking-normal text-[var(--dim)]"
                          >
                            {p.background}
                          </span>
                        ) : null}
                      </h3>
                      <p data-outlet-line className="mt-1.5 text-[11px] font-extrabold uppercase tracking-[0.04em] text-[var(--sky)] sm:text-[12px] sm:tracking-[0.08em]">
                        {punditOutletLabel(p.outlet).replace("BBC Coventry & Warwickshire", "BBC C&W")} · {punditDateLabel(p)}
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
                          className="flex min-h-11 w-fit items-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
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
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                            style={{ background: "rgba(108,180,228,0.22)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
                          >
                            Changed tune? · {earlier.length} earlier <InlineIcon name={receiptsOpen ? "chevron-up" : "chevron-down"} />
                          </button>
                        ) : (
                          <div aria-hidden="true" className="hidden min-h-11 md:block" />
                        )}
                      </div>
                      {earlier.length > 0 && receiptsOpen ? (
                        <div className="mt-1 border-t border-dashed border-white/20 pt-3">
                          <ol className="space-y-3">
                            {earlier.map((old) => {
                              const oldMeta = PUNDIT_SENTIMENTS.find((x) => x.key === old.sentiment) ?? PUNDIT_SENTIMENTS[1];
                              const oc = survivalColour(oldMeta.colourPct);
                              return (
                                <li key={`${old.pundit}-${old.date}-${old.sourceUrl}`} className="border-l-2 border-white/20 pl-3">
                                  <p className="flex flex-wrap items-center gap-2">
                                    <span
                                      className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide"
                                      style={{ background: oc.bgStrong, color: oc.text, boxShadow: `inset 0 0 0 1px ${oc.border}` }}
                                    >
                                      Before: {oldMeta.label.charAt(0).toLowerCase() + oldMeta.label.slice(1)}
                                    </span>
                                    <span className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">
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
                                    className="flex min-h-11 w-fit items-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                                  >
                                    Source: {punditOutletLabel(old.outlet)}
                                  </a>
                                </li>
                              );
                            })}
                          </ol>
                          {flip ? (
                            <p className="mt-3 text-base font-bold leading-relaxed text-white">
                              {flip === "warmer"
                                ? "Changed tune — warming to us. Remember where they started."
                                : "Changed tune — cooling on us. Remember where they started."}
                            </p>
                          ) : (
                            <p className="mt-3 text-base font-bold leading-relaxed text-white">Same tune all along. Fair play.</p>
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
                    className="min-h-11 rounded-full px-4 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide text-white transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                    style={{ background: "rgba(108,180,228,0.22)", boxShadow: "inset 0 0 0 1px var(--sky)" }}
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
                className={`relative h-11 w-[4.5rem] shrink-0 rounded-full border border-white/20 transition ${cityDeducted ? "bg-[var(--sky)] shadow-[0_0_16px_rgba(108,180,228,0.6)]" : "bg-white/12"}`}
              >
                <span
                  className={`absolute top-1 h-8 w-8 rounded-full bg-white shadow transition-all ${cityDeducted ? "left-9" : "left-1"}`}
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
            style={(() => { const c = survivalColour((cityDeducted ? citySim : noCitySim)?.survivalPct ?? 50); return { borderColor: c.borderStrong, background: c.bg, boxShadow: `0 0 18px ${c.glow}` }; })()}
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
                (+{citySim && noCitySim ? (citySim.survivalPct - noCitySim.survivalPct).toFixed(1) : "––.–"} percentage points). The gauge&apos;s “Site model” figure and the scenario simulator above now use the higher number; Opta and the bookmakers are unchanged.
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
                  style={card.active ? { borderColor: c.borderStrong, background: c.bgStrong, boxShadow: `0 0 20px ${c.glow}, inset 0 0 0 1px ${c.borderStrong}` } : undefined}
                >
                  <p className={MICRO}>
                    {card.title}
                    {card.active ? <span className="ml-2 font-extrabold text-[var(--sky)]">· in use</span> : null}
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--font-display)] text-5xl font-black tracking-tighter" style={{ color: card.pct == null ? "var(--dim)" : c.text, textShadow: card.active && card.pct != null ? `0 0 26px ${c.glow}` : undefined }}>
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
            <p className="mb-3 inline-block rounded-full border border-[var(--border)] bg-[var(--hero-chip)] px-3 py-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
              Data as of {snap.asOf}
            </p>
            <h3 className="font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-[var(--sky)]">
              The model, in plain English
            </h3>
            <ul className={`mt-3 list-disc space-y-2.5 pl-5 marker:text-[var(--sky)] ${BODY}`}>
              <li>
                <strong className="text-[var(--text)]">6,000 simulated seasons.</strong> Our remaining fixtures are simulated
                fixture by fixture from market expected points. Market xPts are
                odds-implied — bookmakers&apos; match odds where a game is priced (the price stays listed),
                otherwise market-implied opponent strength from the title and relegation odds.
              </li>
              <li>
                <strong className="text-[var(--text)]">Form xPts</strong> are our own Poisson estimate from goals
                scored and conceded this season. Each club gets an attack rating and a defence-leak rating,
                shrunk toward the league average with an eight-game prior, plus home advantage. Form xPts are
                goals scored/conceded this season, shrunk toward the average — <strong className="text-[var(--text)]">not xG</strong>.
                They answer the fair criticism that odds partly price reputation and punter sentiment, but they
                have their own limits: a small sample, no proper schedule-strength adjustment, and goals can be
                lucky or unlucky. For now, form and the 50/50 market/form blend are shown only as a comparison
                in the fixtures section; they do not feed the headline survival estimates, simulator, pace or
                projections, which remain market-based.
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
                <strong className="text-[var(--text)]">Bookmakers&apos; margin:</strong> a single book&apos;s
                implied percentages sum to more than the three relegation places — that excess is the margin.
                We use best prices across books{fair.bookTotal != null ? ` (the priced clubs currently sum to ${fair.bookTotal.toFixed(0)}%)` : ""},
                then scale the priced book to the three relegation places, less Opta&apos;s relegation
                percentage for the clubs the book does not price ({fair.residual.toFixed(1)}% currently) —
                no arbitrary allowance. Best-price shopping flatters us, so the fair figure can land
                gloomier than the raw price.
              </li>
              <li>Same inputs always give the same answer (fixed random seed), so scenario comparisons are fair.</li>
            </ul>
          </div>
          <div className={CARD}>
            <SectionTitle tight alignStart icon="history">History, briefly</SectionTitle>
            <p className="mb-3 inline-block rounded-full border border-[var(--border)] bg-[var(--hero-chip)] px-3 py-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
              Odds as of {snap.odds.asOf}
            </p>
            <h3 className="font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-[var(--sky)]">
              Survival totals through history
            </h3>
            <ul className={`mt-3 list-disc space-y-2.5 pl-5 marker:text-[var(--sky)] ${BODY}`}>
              <li>18th place has averaged <strong className="text-[var(--text)]">35.2 points</strong> across the 20-team era, so 36 has usually been enough.</li>
              <li>40 points has failed only three times — Sunderland (1996/97), Bolton (1997/98) and West Ham&apos;s 42 (2002/03). We ourselves survived with 41 in 1996/97.</li>
              <li>Recent seasons have been kinder still: the 18th-placed club averaged about 32 points over the last eight completed seasons.</li>
              <li>Promoted clubs historically survive their first season a little over 60% of the time.</li>
            </ul>
            <h3 className="mb-2.5 mt-6 font-[family-name:var(--font-display)] text-lg font-black uppercase tracking-tight text-white">Sources <span className="font-sans text-sm font-bold normal-case tracking-normal text-[var(--dim)]">(snapshot as of {snap.asOf})</span></h3>
            <ul className="space-y-2 text-[15px] font-medium sm:text-base">
              {snap.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center font-bold text-[var(--sky)] underline decoration-dotted underline-offset-4">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3.5 text-[13px] font-medium leading-relaxed text-[var(--dim)]">
              Odds as quoted {snap.odds.asOf}; prices move and include bookmaker margin. Probabilities are
              model estimates, not guarantees. Data refreshes automatically every hour.
              Unofficial fan site — not affiliated with or endorsed by Coventry City Football Club, the Premier
              League, Opta or any bookmaker. The badge is original artwork drawn for this page; the official
              club crest is copyrighted, so it is not used here. Probabilities attributed to Opta and prices
              attributed to bookmakers are quoted for commentary with sources linked above; everything else
              is our own estimate. Nothing here is betting advice.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
