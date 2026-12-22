import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
const badgeUrl = "./assets/badge.png"; // served alongside the bundle; see build.mjs

type Snapshot = ApiResponse<typeof api, "getSnapshot">["snapshot"];
const SafeAreaTopScrim = (_: { backgroundColor?: string }) => null;
const RefreshStatusLine = ({ status }: { status: unknown; text?: unknown }) => {
  const st = status as { error?: string | null; late?: boolean } | null;
  return <span>{st?.error ? "last refresh failed — showing last good data" : st?.late ? "refresh overdue — showing last good data" : ""}</span>;
};

// Privacy-friendly GoatCounter events: no cookies, no personal data.
// Guarded so the site works if analytics is blocked/absent.
function track(event: string) {
  try {
    const gc = (window as unknown as { goatcounter?: { count?: (o: { path: string; event: boolean }) => void } }).goatcounter;
    gc?.count?.({ path: event, event: true });
  } catch { /* analytics must never break the page */ }
}

type TeamRow = Snapshot["table"][number];
type Fixture = Snapshot["fixtures"][number];
type Result = "W" | "D" | "L";

/**
 * One definition of "the scrap" everywhere — simulator, rooting guide,
 * six-pointers and rival risk: the bottom nine clubs (12th–20th) in the
 * current table. Derived from the live table, never a frozen name list,
 * so it follows the season as clubs move in and out.
 */
function scrapTeams(snap: Snapshot): string[] {
  return snap.table.filter((t) => t.pos >= 12).map((t) => t.team);
}
function isSixPointer(snap: Snapshot, opponent: string): boolean {
  return opponent !== "Coventry City" && scrapTeams(snap).includes(opponent);
}
/**
 * Blended expected points (50% market + 50% form) are a fixtures-section
 * comparison/difficulty display only. They must not feed the headline
 * site model, simulator, pace or projections.
 */
function blendedXPts(f: Fixture): number {
  if (f.blendedXPts != null) return f.blendedXPts;
  return f.formXPts != null ? (marketXPts(f) + f.formXPts) / 2 : marketXPts(f);
}
/** Market expected points: the model-facing figure (xPts aliases this). */
function marketXPts(f: Fixture): number {
  return f.marketXPts ?? f.xPts ?? 0;
}
function formXPts(f: Fixture): number | null {
  return f.formXPts ?? null;
}

/**
 * Fixture bookmaker prices are always shown fractional (UK convention),
 * whatever format the refresh stored. Decimal prices in an odds note
 * (e.g. "Bookies: us 4.82, Chelsea 1.75") are converted at display time
 * to the nearest standard fractional price; the stored data is untouched.
 * Already-fractional prices ("17/2") pass through unchanged.
 */
const FRACTIONAL_LADDER: [number, number][] = [
  [1, 10], [1, 9], [1, 8], [1, 7], [1, 6], [1, 5], [2, 9], [1, 4], [2, 7],
  [3, 10], [1, 3], [4, 11], [2, 5], [4, 9], [1, 2], [8, 15], [4, 7],
  [8, 13], [2, 3], [7, 10], [3, 4], [4, 5], [5, 6], [10, 11], [1, 1],
  [11, 10], [6, 5], [5, 4], [11, 8], [7, 5], [3, 2], [13, 8], [7, 4],
  [15, 8], [2, 1], [21, 10], [11, 5], [9, 4], [12, 5], [5, 2], [13, 5],
  [11, 4], [14, 5], [3, 1], [16, 5], [10, 3], [7, 2], [18, 5], [15, 4],
  [4, 1], [9, 2], [5, 1], [11, 2], [6, 1], [13, 2], [7, 1], [15, 2],
  [8, 1], [17, 2], [9, 1], [10, 1], [11, 1], [12, 1], [14, 1], [16, 1],
  [20, 1], [25, 1], [33, 1], [40, 1], [50, 1], [66, 1], [100, 1],
];
function decimalToFractional(decimal: number): string {
  const profit = decimal - 1;
  if (!Number.isFinite(profit) || profit <= 0) return String(decimal);
  let best = FRACTIONAL_LADDER[0]!;
  for (const candidate of FRACTIONAL_LADDER) {
    if (Math.abs(candidate[0] / candidate[1] - profit) < Math.abs(best[0] / best[1] - profit)) {
      best = candidate;
    }
  }
  return `${best[0]}/${best[1]}`;
}
function formatOddsNote(note: string): string {
  return note.replace(/\b\d+\.\d+\b/g, (token) => decimalToFractional(Number(token)));
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
};

/** Parses '20 Dec 2026' / '21 December 2026' (month-only dates count as the 1st). */
function parseDateLabel(label: string): number | null {
  const full = label.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (full) {
    const month = MONTHS[(full[2] ?? "").toLowerCase()];
    if (month === undefined) return null;
    return Date.UTC(Number(full[3]), month, Number(full[1]));
  }
  const monthOnly = label.match(/([A-Za-z]+)\s+(\d{4})/);
  if (monthOnly) {
    const month = MONTHS[(monthOnly[1] ?? "").toLowerCase()];
    if (month === undefined) return null;
    return Date.UTC(Number(monthOnly[2]), month, 1);
  }
  return null;
}

const UPDATE_STOPWORDS = new Set(["the","a","an","and","or","of","to","in","on","at","after","before","with","from","into","over","under","for","as","is","are","was","were","be","by","it","its","this","that","win","wins","won","defeat","loss","draw","game","match","league","premier"]);
function updateTokens(headline: string): Set<string> {
  const canonical = headline.toLowerCase()
    .replace(/\bman utd\b|\bman united\b/g, "manchester united")
    .replace(/\bman city\b/g, "manchester city")
    .replace(/\bspurs\b/g, "tottenham")
    .replace(/\bsacked\b|\bsacking\b/g, "sack")
    .replace(/\blose\b|\blost\b|\bloses\b|\bbeaten\b/g, "defeat")
    .replace(/\bsnatch\w*\b|\bseal\w*\b/g, "earn");
  return new Set(canonical.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !UPDATE_STOPWORDS.has(w)));
}

const TEAM_ALIASES: [string, string[]][] = [
  ["arsenal", ["arsenal"]], ["aston villa", ["aston villa", "villa"]],
  ["bournemouth", ["bournemouth"]], ["brentford", ["brentford"]],
  ["brighton", ["brighton"]], ["chelsea", ["chelsea"]],
  ["coventry", ["coventry"]], ["crystal palace", ["crystal palace", "palace"]],
  ["everton", ["everton"]], ["fulham", ["fulham"]], ["hull", ["hull"]],
  ["ipswich", ["ipswich"]], ["leeds", ["leeds"]], ["liverpool", ["liverpool"]],
  ["manchester city", ["manchester city", "man city"]],
  ["manchester united", ["manchester united", "man utd", "man united", "united"]],
  ["newcastle", ["newcastle"]], ["nottingham forest", ["nottingham forest", "forest"]],
  ["sunderland", ["sunderland"]], ["tottenham", ["tottenham", "spurs"]],
];
function teamsIn(headline: string): Set<string> {
  const text = ` ${headline.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  return new Set(TEAM_ALIASES.filter(([, aliases]) => aliases.some((a) => text.includes(` ${a} `) || text.includes(` ${a}s `))).map(([team]) => team));
}
/** Same event told twice (refresh merge / multiple outlets) counts once. */
function isSameStory(a: Snapshot["updates"][number], b: Snapshot["updates"][number]): boolean {
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (norm(a.headline) === norm(b.headline)) return true;
  const ta = updateTokens(a.headline); const tb = updateTokens(b.headline);
  if (ta.size === 0 || tb.size === 0) return false;
  const shared = [...ta].filter((w) => tb.has(w)).length;
  const jaccard = shared / new Set([...ta, ...tb]).size;
  if (jaccard >= 0.45 || (a.date === b.date && shared >= 3 && jaccard >= 0.3)) return true;
  // Same two teams in two result stories within two days is the same match,
  // however differently the headlines are worded ("Man Utd lose at Arsenal"
  // vs "Arsenal 3-2 Man Utd").
  const resultish = (c: string) => /result/i.test(c);
  if (resultish(a.category) && resultish(b.category)) {
    const ta2 = teamsIn(a.headline);
    const tb2 = teamsIn(b.headline);
    const sharedTeams = [...ta2].filter((t) => tb2.has(t)).length;
    const whenA = parseDateLabel(a.date);
    const whenB = parseDateLabel(b.date);
    if (sharedTeams >= 2 && whenA !== null && whenB !== null && Math.abs(whenA - whenB) <= 2 * 86_400_000) return true;
  }
  return false;
}
function dedupeUpdates(updates: Snapshot["updates"]): Snapshot["updates"] {
  const kept: Snapshot["updates"] = [];
  for (const u of updates) {
    const i = kept.findIndex((k) => isSameStory(k, u));
    if (i === -1) kept.push(u);
    else if ((kept[i]?.detail.length ?? 0) < u.detail.length) kept[i] = u;
  }
  return kept;
}

/**
 * Impact tagging rules (mirrors the server): Helps/Hurts only for results,
 * confirmed signings/sales, confirmed injuries/suspensions and points
 * deductions. Manager changes and transfer rumours are always Watch, and
 * rumours are labelled as rumours in the headline.
 */
function applyImpactRules(updates: Snapshot["updates"]): Snapshot["updates"] {
  return updates.map((u) => {
    const category = u.category.toLowerCase();
    const headline = u.headline.toLowerCase();
    const isRumour =
      /rumour|rumor/.test(category) ||
      /\(rumour\)|\(rumor\)|\brumours?\b|\brumors?\b/.test(headline) ||
      (/\btransfer\b/.test(category) && !/confirmed|signing|sale|done deal/.test(category));
    if (isRumour) {
      return {
        ...u,
        impact: "watch" as const,
        headline: /rumour|rumor/i.test(u.headline) ? u.headline : `${u.headline} (rumour)`,
      };
    }
    const isManagerChange =
      /manager|head coach/.test(category) ||
      (!/result/.test(category) &&
        /\b(sack|sacked|sacking|appoint|appointed|appointment|resign|resigned|departure|parts company|interim manager|new manager|managerial)\b/.test(headline));
    if (isManagerChange) return { ...u, impact: "watch" as const };
    return u;
  });
}

/** Only developments from the last week relative to the latest data date, deduped, capped at 50. */
function recentUpdates(snap: Snapshot): Snapshot["updates"] {
  const latest = parseDateLabel(snap.asOf);
  const sorted = [...snap.updates].sort((a, b) => (parseDateLabel(b.date) ?? 0) - (parseDateLabel(a.date) ?? 0));
  if (latest === null) return applyImpactRules(dedupeUpdates(sorted).slice(0, 50));
  const DAY = 86_400_000;
  return applyImpactRules(dedupeUpdates(sorted.filter((u) => {
    const when = parseDateLabel(u.date);
    return when !== null && latest - when <= 7 * DAY && when - latest <= DAY;
  })).slice(0, 50));
}

type Pundit = NonNullable<Snapshot["pundits"]>[number];

/** Sort time for a pundit take; ranges carry an ISO sortDate. */
function punditTime(p: Pundit): number | null {
  if (p.sortDate) {
    const t = Date.parse(p.sortDate);
    if (!Number.isNaN(t)) return t;
  }
  return parseDateLabel(p.date);
}

const PUNDIT_SENTIMENTS = [
  { key: "backing", label: "Backing us", colourPct: 85 },
  { key: "worried", label: "Worried", colourPct: 50 },
  { key: "writing-off", label: "Writing us off", colourPct: 15 },
] as const;

function impliedPct(fractional: string): number {
  const [n = 1, d = 1] = fractional.split("/").map(Number);
  return (d / (n + d)) * 100;
}

/**
 * Margin-adjusted bookmaker probability. Raw implied percentages across a
 * relegation book sum to more than the three places available (the
 * bookmakers' margin) — or slightly less when best prices from several
 * books are combined. Scaling every club so the book sums to exactly
 * three relegations gives the market's fair read on us.
 */
function bookiesFair(snap: Snapshot): { rawRelegation: number; fairRelegation: number; fairSurvival: number; bookTotal: number | null; residual: number } {
  const rawRelegation = impliedPct(snap.odds.coventry);
  const rivals = snap.odds.rivals;
  if (!rivals || Object.keys(rivals).length < 5) {
    return { rawRelegation, fairRelegation: rawRelegation, fairSurvival: 100 - rawRelegation, bookTotal: null, residual: 0 };
  }
  const bookTotal = Object.values(rivals).reduce((sum, price) => sum + impliedPct(price), 0);
  // Residual chance for clubs the book does not price, taken from Opta's
  // relegation % for those clubs (not an arbitrary allowance), so the
  // priced book is scaled to the places it actually contests.
  const residual = snap.opta
    .filter((o) => !(o.team in rivals))
    .reduce((sum, o) => sum + o.relegationPct, 0);
  const fairRelegation = Math.min(97, Math.max(3, (rawRelegation * (300 - residual)) / bookTotal));
  return { rawRelegation, fairRelegation, fairSurvival: 100 - fairRelegation, bookTotal, residual };
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimResult {
  survivalPct: number;
  medianPoints: number;
  p10Points: number;
  p90Points: number;
  relegatedPctByTeam: Record<string, number>;
}

/**
 * Joint Monte Carlo. The nine clubs in the scrap play each other (our real
 * fixtures as scheduled, every other pair once), so points are conserved
 * in those games. Coventry's fixtures use odds-implied market xPts
 * (form/blend are fixtures-section display only); rivals' other games use
 * an expected points-per-game that
 * blends current pace (regressed to the league mean) with Opta's predicted
 * final total where available. Deterministic seed: same inputs, same answer.
 */
function simulate(
  snap: Snapshot,
  scenario: Record<number, Result>,
  cityDeducted: boolean,
  runs = 6000,
): SimResult {
  const rand = mulberry32(20261221);
  const byTeam = new Map(snap.table.map((t) => [t.team, t]));
  const optaByTeam = new Map(snap.opta.map((o) => [o.team, o]));
  const cov = byTeam.get("Coventry City");
  if (!cov) return { survivalPct: 0, medianPoints: 0, p10Points: 0, p90Points: 0, relegatedPctByTeam: {} };

  const regressedPpg = (t: TeamRow) => 0.6 * (t.points / Math.max(1, t.played)) + 0.4 * 1.22;
  const expectedPpg = (t: TeamRow) => {
    const base = regressedPpg(t);
    const opta = optaByTeam.get(t.team);
    if (opta?.predictedPoints != null) {
      const remaining = Math.max(1, 38 - t.played);
      const optaPpg = (opta.predictedPoints - t.points) / remaining;
      return (base + optaPpg) / 2;
    }
    return base;
  };
  const outcomePoints = (ppg: number, drawProb: number) => {
    const winProb = Math.min(0.78, Math.max(0.04, (ppg - drawProb) / 3));
    const r = rand();
    if (r < winProb) return 3;
    if (r < winProb + drawProb) return 1;
    return 0;
  };
  const fdrAdj = (fdr: number) => (fdr <= 1 ? 0.36 : fdr === 2 ? 0.18 : fdr === 3 ? 0 : fdr === 4 ? -0.2 : -0.4);
  // Expected points per fixture are market xPts only: bookmakers' odds
  // where priced, else market-implied opponent strength. Form/blend are
  // shown in the fixtures section and deliberately excluded here.

  const slots = cityDeducted ? 2 : 3;
  let survived = 0;
  const covTotals: number[] = [];
  const relegatedCount: Record<string, number> = {};

  // Joint simulation: the nine clubs in the scrap actually play each other,
  // so points are conserved in those games instead of every rival being
  // free to win every week. Our real remaining fixtures against the other
  // eight are used as scheduled (scenario results fixed); every other pair
  // meets once in the run-in (the average remaining meetings between two
  // clubs is just over one), with win/draw chances from each side's
  // expected points per game and home advantage split evenly. Games
  // against clubs outside the scrap are simulated from expected PPG.
  const strength = new Map<string, number>();
  for (const name of scrapTeams(snap)) {
    const t = byTeam.get(name);
    if (t) strength.set(name, expectedPpg(t));
  }
  const pairOutcome = (home: string, away: string): [number, number] => {
    const diff = (strength.get(home) ?? 1.1) - (strength.get(away) ?? 1.1) + 0.22;
    const drawProb = Math.max(0.18, 0.27 - Math.abs(diff) * 0.05);
    const homeWin = Math.min(0.78, Math.max(0.06, 0.38 + diff * 0.28));
    const r = rand();
    if (r < homeWin) return [3, 0];
    if (r < homeWin + drawProb) return [1, 1];
    return [0, 3];
  };
  const scrap = scrapTeams(snap);
  const ourJointFixtures = snap.fixtures.filter((f) => scrap.includes(f.opponent));
  const otherPairs: [string, string][] = [];
  const others = scrap.filter((n) => n !== "Coventry City");
  for (let i = 0; i < others.length; i++) {
    for (let j = i + 1; j < others.length; j++) {
      const a = others[i]!;
      const b = others[j]!;
      // Alternate home advantage deterministically across pairs.
      otherPairs.push((i + j) % 2 === 0 ? [a, b] : [b, a]);
    }
  }

  for (let run = 0; run < runs; run++) {
    const totals = new Map<string, number>();
    const gamesPlayed = new Map<string, number>();
    for (const name of scrapTeams(snap)) {
      const t = byTeam.get(name);
      if (!t) continue;
      totals.set(name, t.points);
      gamesPlayed.set(name, 0);
    }
    const add = (team: string, pts: number) => {
      totals.set(team, (totals.get(team) ?? 0) + pts);
      gamesPlayed.set(team, (gamesPlayed.get(team) ?? 0) + 1);
    };
    // Our games against the scrap, as scheduled.
    for (const f of ourJointFixtures) {
      const fixed =
        scenario[f.matchweek] && f.matchweek <= (snap.fixtures[4]?.matchweek ?? 0)
          ? scenario[f.matchweek]
          : undefined;
      if (fixed) {
        add("Coventry City", fixed === "W" ? 3 : fixed === "D" ? 1 : 0);
        add(f.opponent, fixed === "W" ? 0 : fixed === "D" ? 1 : 3);
      } else {
        const ppg = Math.min(2.3, Math.max(0.2, marketXPts(f) || 1));
        const ourPts = outcomePoints(ppg, 0.16);
        add("Coventry City", ourPts);
        add(f.opponent, ourPts === 3 ? 0 : ourPts === 1 ? 1 : 3);
      }
    }
    // Rivals against each other: points conserved.
    for (const [home, away] of otherPairs) {
      if (!totals.has(home) || !totals.has(away)) continue;
      const [hp, ap] = pairOutcome(home, away);
      add(home, hp);
      add(away, ap);
    }
    // Everything else: our remaining fixtures fixture-by-fixture, rivals
    // game by game from expected PPG.
    const ourOtherFixtures = snap.fixtures.filter((f) => !scrap.includes(f.opponent));
    for (const f of ourOtherFixtures) {
      const fixed =
        scenario[f.matchweek] && f.matchweek <= (snap.fixtures[4]?.matchweek ?? 0)
          ? scenario[f.matchweek]
          : undefined;
      if (fixed) {
        add("Coventry City", fixed === "W" ? 3 : fixed === "D" ? 1 : 0);
      } else {
        const base = expectedPpg(cov);
        const ppg = Math.min(
          2.3,
          Math.max(0.2, (f.marketXPts ?? f.xPts) ?? base + fdrAdj(f.fdr) + (f.venue === "H" ? 0.07 : -0.07)),
        );
        add("Coventry City", outcomePoints(ppg, 0.16));
      }
    }
    for (const name of others) {
      const t = byTeam.get(name);
      if (!t || !totals.has(name)) continue;
      const remaining = Math.max(0, 38 - t.played - (gamesPlayed.get(name) ?? 0));
      const ppg = expectedPpg(t);
      for (let g = 0; g < remaining; g++) {
        totals.set(name, (totals.get(name) ?? 0) + outcomePoints(ppg, 0.24));
      }
    }
    const finals = [...totals.entries()].map(([team, total]) => ({
      team,
      score: total + (byTeam.get(team)?.gd ?? 0) / 1000 + rand() / 10000,
    }));
    covTotals.push(totals.get("Coventry City") ?? cov.points);
    finals.sort((a, b) => a.score - b.score);
    const down = finals.slice(0, slots).map((f) => f.team);
    if (!down.includes("Coventry City")) survived++;
    for (const team of down) relegatedCount[team] = (relegatedCount[team] ?? 0) + 1;
  }

  covTotals.sort((a, b) => a - b);
  const pct = (p: number) => covTotals[Math.min(covTotals.length - 1, Math.floor(p * covTotals.length))] ?? 0;
  const relegatedPctByTeam: Record<string, number> = {};
  for (const [team, count] of Object.entries(relegatedCount)) {
    relegatedPctByTeam[team] = (count / runs) * 100;
  }
  return {
    survivalPct: (survived / runs) * 100,
    medianPoints: pct(0.5),
    p10Points: pct(0.1),
    p90Points: pct(0.9),
    relegatedPctByTeam,
  };
}

/**
 * Fan voice for update details: this site is for Coventry fans, so stored or
 * freshly extracted copy that names Coventry in prose reads as us/we/our.
 * Headlines keep the club name where a scoreline needs identifying.
 */
function fanVoice(text: string): string {
  return text
    .replace(/(\d+)(st|nd|rd|th)-placed Coventry(?: City)?\b/g, "us in $1$2")
    .replace(/^Coventry(?: City)?'s\b/, "Our")
    .replace(/\bCoventry(?: City)?'s\b/g, "our")
    .replace(/\bCoventry(?: City)? are\b/g, "We are")
    .replace(/\bCoventry(?: City)? have\b/g, "We have")
    .replace(/\bCoventry(?: City)?\b/g, "us");
}

/**
 * Continuous survival-likelihood colour scale, muted to sit on navy:
 * near 0% red, ~50% amber, near 100% green. Computed from the value, so
 * refreshed estimates recolour automatically. Numbers stay the primary
 * signal — colour is the at-a-glance read.
 */
function survivalColour(pct: number) {
  const clamped = Math.min(100, Math.max(0, pct));
  // Piecewise hue: 4° (red) → 40° (amber) at 50% → 150° (green) at 100%.
  const hue = clamped <= 50 ? 4 + (clamped / 50) * 36 : 40 + ((clamped - 50) / 50) * 110;
  return {
    /** Numerals / gauge arc: light enough for strong contrast on navy. */
    text: `hsl(${hue.toFixed(0)} 68% 70%)`,
    /** Pane border, unselected. */
    border: `hsla(${hue.toFixed(0)}, 58%, 58%, 0.55)`,
    /** Pane border / ring when selected. */
    borderStrong: `hsl(${hue.toFixed(0)} 68% 66%)`,
    /** Subtle tinted pane background. */
    bg: `hsla(${hue.toFixed(0)}, 55%, 45%, 0.13)`,
    bgStrong: `hsla(${hue.toFixed(0)}, 55%, 45%, 0.22)`,
    glow: `hsla(${hue.toFixed(0)}, 70%, 60%, 0.45)`,
  };
}

/**
 * Hero verdict with its probabilities highlighted on the same
 * red-amber-green survival scale: a survival % colours by its own value,
 * a relegation % or relegation odds (10/11) by the survival chance they
 * imply — so 60.8% glows yellow-green and 10/11 to go down glows amber.
 */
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

function Gauge({ survivalPct, label }: { survivalPct: number; label: string }) {
  const clamped = Math.min(100, Math.max(0, survivalPct));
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
      <svg viewBox="0 0 320 185" className="w-full max-w-[360px]" role="img" aria-label={`${label}: ${clamped.toFixed(1)}% chance of survival`}>
        <path d={arc(0, 100)} fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="26" strokeLinecap="round" />
        <path d={arc(0, clamped)} fill="none" stroke={colour.text} strokeWidth="26" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 10px ${colour.glow})` }} />
        <line x1={cx} y1={cy} x2={needleX} y2={needleY} stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
        <circle cx={cx} cy={cy} r="9" fill={colour.text} />
        <text x="34" y="178" fontSize="13" fill="var(--dim)">0%</text>
        <text x="262" y="178" fontSize="13" fill="var(--dim)">100%</text>
      </svg>
      <div className="-mt-10 text-center">
        <div
          className="font-[family-name:var(--font-display)] text-6xl font-black tracking-tighter"
          style={{ color: colour.text, textShadow: `0 0 30px ${colour.glow}` }}
        >
          {clamped.toFixed(1)}%
        </div>
        <div className="mt-1.5 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]">{label}</div>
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
}: {
  opta: number;
  model: number;
  bookies: number;
  variant: "desktop" | "mobile";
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
          const colour = survivalColour(row.value);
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
                  style={{
                    color: colour.text,
                    textShadow: row.headline ? `0 0 40px ${colour.glow}` : `0 0 18px ${colour.glow}`,
                  }}
                >
                  {row.value.toFixed(1)}
                  <span className={row.headline ? "text-[0.55em]" : "text-[0.65em]"}>%</span>
                </span>
              </div>
              <div
                className={`mt-1.5 overflow-hidden rounded-full bg-white/15 ${row.headline ? "h-2" : "h-1.5"}`}
                role="img"
                aria-label={`${row.name} survival chance: ${row.value.toFixed(1)} percent`}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(0, row.value))}%`,
                    background: colour.text,
                    boxShadow: `0 0 12px ${colour.glow}`,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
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
function MoodChart({ points }: { points: MoodPoint[] }) {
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
                x={width - 6}
                y={y(50) - 7}
                textAnchor="end"
                fontSize={10}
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
            return (
              <g key={`${c.label}-${i}`}>
                <title>{`${c.label}: ${c.survival.toFixed(1)}% safe`}</title>
                <circle
                  cx={c.cx}
                  cy={c.cy}
                  r={isLatest ? 7.5 : 6}
                  fill={colour.text}
                  stroke={isLatest ? "#ffffff" : "#08223d"}
                  strokeWidth={2.5}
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
                  fontSize={10.5}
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
 * - intros (SectionTitle sub): 15px / 16px, full panel width
 * - punchy lines (verdicts, readouts): 16px / 18px semibold white
 * - body copy: 15px / 16px medium dim
 * - micro-labels: 11px extrabold uppercase, wide tracking
 * - big numerals: Archivo black, colour-coded where they carry meaning
 */
const PUNCHY = "text-base font-semibold leading-snug text-white/95 sm:text-lg";
const BODY = "text-base font-medium leading-relaxed text-[var(--dim)] sm:text-base";
const MICRO = "text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--dim)]";

function SectionTitle({
  children,
  sub,
  tight,
  oneLine,
  longOneLine,
  action,
}: {
  children: ReactNode;
  sub?: string;
  tight?: boolean;
  /** Keep the title on a single line, scaling down to fit the panel. */
  oneLine?: boolean;
  /** Single line for a long title: smaller steps so it fits at every width. */
  longOneLine?: boolean;
  /** Control shown beside the title (e.g. the wildcard switch). */
  action?: ReactNode;
}) {
  return (
    <div className={tight ? "mb-3" : "mb-5"}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-stretch gap-3">
        <span aria-hidden="true" className="w-1.5 shrink-0 -skew-x-12 rounded-full bg-[var(--sky)] shadow-[0_0_14px_rgba(108,180,228,0.8)]" />
        <h2
          className={
            longOneLine
              ? "whitespace-nowrap font-[family-name:var(--font-display)] text-[13px] font-black uppercase leading-[1.1] tracking-[-0.03em] text-white min-[400px]:text-[15px] sm:text-[26px] lg:text-[22px] xl:text-[26px]"
              : oneLine
                ? "whitespace-nowrap font-[family-name:var(--font-display)] text-[17px] font-black uppercase leading-[1.1] tracking-[-0.03em] text-white min-[400px]:text-[19px] sm:text-3xl lg:text-[25px] xl:text-3xl"
                : "font-[family-name:var(--font-display)] text-2xl font-black uppercase leading-[0.95] tracking-tight text-white sm:text-3xl"
          }
        >
          {children}
        </h2>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {sub ? <p className={`mt-2.5 pl-[18px] ${BODY}`}>{sub}</p> : null}
    </div>
  );
}

/** The one card treatment used by every section. */
const CARD = "relative overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[linear-gradient(155deg,#0e365c_0%,#0b2a4a_52%,#08223d_100%)] p-5 shadow-[0_18px_44px_rgba(0,0,0,0.38)] sm:p-6";
/** The one inner-panel treatment used inside cards. */
const INNER = "rounded-xl border border-white/10 bg-[var(--hero-chip)] p-4";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0] ?? "th");
}

/**
 * Fallback hero verdict, computed from the live numbers. The refresh writes
 * a fresh provocative verdict into the snapshot every six hours; this only
 * shows for snapshots stored before that existed, or if a refresh could not
 * ground one — either way it is built from current data, never stale copy.
 */
function computedVerdict(args: {
  pos: number;
  points: number;
  cushion: number;
  gamesLeft: number;
  optaSurvival: number;
  bookiesSurvival: number;
  bookiesOdds: string;
  nextOpponent?: string;
  nextVenue?: "H" | "A";
  nextDate?: string;
}): { lead: string; rest: string } {
  const { pos, cushion, gamesLeft, optaSurvival, bookiesSurvival, bookiesOdds } = args;
  const next = args.nextOpponent
    ? ` ${args.nextOpponent} ${args.nextVenue === "H" ? "at home" : "away"} next — prove them wrong.`
    : "";
  const opta = `${optaSurvival.toFixed(1)}%`;
  if (pos >= 18) {
    return {
      lead: `${ordinal(pos)}, in the drop — written off already. Good.`,
      rest: `Opta gives us ${opta} to climb out; the bookies make it ${bookiesOdds} we go down. ${Math.abs(cushion)} point${Math.abs(cushion) === 1 ? "" : "s"} from safety, ${gamesLeft} games left. Nobody fancies us — exactly when we're dangerous.${next}`,
    };
  }
  if (cushion >= 7) {
    return {
      lead: `${ordinal(pos)}, ${cushion} points clear — and still getting doubted.`,
      rest: `Opta has us at ${opta} to stay up; the bookies still want ${bookiesOdds} on us going down. Let them keep waiting for the collapse.${next}`,
    };
  }
  if (optaSurvival >= 55 && bookiesSurvival < 52) {
    return {
      lead: `${ordinal(pos)}, ${cushion} point${cushion === 1 ? "" : "s"} clear — and still nobody believes in us.`,
      rest: `Opta makes us ${opta} to stay up; the bookies price us at ${bookiesOdds} to go down. ${20 - pos} clubs below us, still written off. Fine — let them doubt us.`,
    };
  }
  if (optaSurvival < 45 && bookiesSurvival < 45) {
    return {
      lead: `${ordinal(pos)} and nobody gives us a prayer. Perfect.`,
      rest: `Opta says ${opta}, the bookies ${bookiesOdds} to go down, ${gamesLeft} games to survive. Underdogs is where we live — now fight like it.${next}`,
    };
  }
  return {
    lead: `${ordinal(pos)}, ${cushion} point${cushion === 1 ? "" : "s"} clear — safe? Not yet.`,
    rest: `Opta puts us at ${opta} to stay up, the bookies at ${bookiesOdds} to go down. Above the line, in the fight, enjoying every doubter.${next}`,
  };
}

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
        className="mb-3 mt-1 w-full accent-[#6cb4e4]"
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

export function App() {
  const query = useQuery({ queryKey: ["snapshot"], queryFn: () => api.getSnapshot({}) });
  const [estimate, setEstimate] = useState<"opta" | "model" | "bookies">("opta");
  const [scenario, setScenario] = useState<Record<number, Result>>({});
  const [cityDeducted, setCityDeducted] = useState(false);
  const [fixtureFilter, setFixtureFilter] = useState<"all" | "six" | "home" | "away">("all");

  const rawSnap = query.data?.snapshot;
  // Fixtures arrive rated by the server from bookmakers' odds / market
  // strength (absolute scale, no forced spread) — display as served.
  const snap = rawSnap;
  const updates = useMemo(() => (snap ? recentUpdates(snap) : []), [snap]);
  const [updateFilter, setUpdateFilter] = useState<"all" | "helps" | "hurts" | "watch">("all");
  const [trackerFilter, setTrackerFilter] = useState<"all" | "helps" | "hurts" | "watch">("all");
  const trackerItems = useMemo(
    () =>
      applyImpactRules(dedupeUpdates([...(snap?.tracker ?? [])].sort((a, b) => (parseDateLabel(b.date) ?? 0) - (parseDateLabel(a.date) ?? 0)))).slice(0, 30),
    [snap],
  );
  const filteredTracker = useMemo(
    () => (trackerFilter === "all" ? trackerItems : trackerItems.filter((u) => u.impact === trackerFilter)),
    [trackerItems, trackerFilter],
  );
  const filteredUpdates = useMemo(
    () => (updateFilter === "all" ? updates : updates.filter((u) => u.impact === updateFilter)),
    [updates, updateFilter],
  );
  // Pundit sentiment is reading material only: sorted newest first and
  // never fed into any estimate, simulation or projection on the page.
  const pundits = useMemo(
    () => [...(snap?.pundits ?? [])].sort((a, b) => (punditTime(b) ?? 0) - (punditTime(a) ?? 0)),
    [snap],
  );
  const [punditFilter, setPunditFilter] = useState<"all" | Pundit["sentiment"]>("all");
  // Four tiles by default on single-column mobile (nine single-column
  // tiles would bury everything below), nine on wider screens; the
  // rest sit behind Show more. Changing the filter collapses again.
  // The 768px cut matches the grid's md two-column breakpoint.
  const [punditPage, setPunditPage] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? 4 : 9,
  );
  const [punditExpanded, setPunditExpanded] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => setPunditPage(mq.matches ? 4 : 9);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);
  const filteredPundits = useMemo(
    () => (punditFilter === "all" ? pundits : pundits.filter((p) => p.sentiment === punditFilter)),
    [pundits, punditFilter],
  );
  const visiblePundits = punditExpanded ? filteredPundits : filteredPundits.slice(0, punditPage);

  // Visible scroll track for the compact updates panel (native overlay
  // scrollbars paint invisibly on some platforms).
  const updatesScrollRef = useRef<HTMLDivElement>(null);
  const [scrollThumb, setScrollThumb] = useState<{ heightPct: number; topPct: number } | null>(null);
  const measureUpdatesScroll = () => {
    const el = updatesScrollRef.current;
    if (!el || el.scrollHeight <= el.clientHeight + 4) {
      setScrollThumb(null);
      return;
    }
    setScrollThumb({
      heightPct: Math.max(14, (el.clientHeight / el.scrollHeight) * 100),
      topPct: (el.scrollTop / el.scrollHeight) * 100,
    });
  };
  useEffect(() => {
    if (updatesScrollRef.current) updatesScrollRef.current.scrollTop = 0;
    measureUpdatesScroll();
  }, [filteredUpdates.length, updateFilter]);
  useEffect(() => {
    window.addEventListener("resize", measureUpdatesScroll);
    return () => window.removeEventListener("resize", measureUpdatesScroll);
  }, []);
  const dragUpdatesScroll = (event: ReactPointerEvent<HTMLDivElement>) => {
    const el = updatesScrollRef.current;
    if (!el) return;
    const track = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientY - track.top) / track.height));
    el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
  };

  const baseSim = useMemo(() => (snap ? simulate(snap, {}, cityDeducted) : null), [snap, cityDeducted]);
  const scenarioSim = useMemo(
    () => (snap ? simulate(snap, scenario, cityDeducted) : null),
    [snap, scenario, cityDeducted],
  );
  const citySim = useMemo(() => (snap ? simulate(snap, {}, true) : null), [snap]);
  const nextMw = snap?.fixtures[0]?.matchweek;
  const winSim = useMemo(() => (snap && nextMw ? simulate(snap, { [nextMw]: "W" }, false) : null), [snap, nextMw]);
  const drawSim = useMemo(() => (snap && nextMw ? simulate(snap, { [nextMw]: "D" }, false) : null), [snap, nextMw]);
  const loseSim = useMemo(() => (snap && nextMw ? simulate(snap, { [nextMw]: "L" }, false) : null), [snap, nextMw]);
  const noCitySim = useMemo(() => (snap ? simulate(snap, {}, false) : null), [snap]);

  if (query.isPending) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center text-[var(--dim)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        Loading the survival numbers…
      </div>
    );
  }
  if (query.error || !snap || !baseSim || !scenarioSim || !citySim || !noCitySim) {
    return (
      <div className="min-h-screen bg-[var(--bg)] px-4 py-16 text-center">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p className="text-[var(--text)]">Couldn&apos;t load the tracker data.</p>
        <button
          type="button"
          onClick={() => query.refetch()}
          className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 font-semibold text-[var(--on-accent)]"
        >
          Try again
        </button>
      </div>
    );
  }

  const cov = snap.table.find((t) => t.team === "Coventry City") ?? snap.table[14]!;
  const eighteenth = snap.table.find((t) => t.pos === 18);
  const cushion = eighteenth ? cov.points - eighteenth.points : 0;
  const gamesLeft = 38 - cov.played;
  const optaCov = snap.opta.find((o) => o.team === "Coventry City");
  const optaSurvival = optaCov ? 100 - optaCov.relegationPct : 0;
  const fair = bookiesFair(snap);
  const bookiesRelegation = fair.fairRelegation;
  const bookiesSurvival = fair.fairSurvival;

  const estimates = {
    opta: { survival: optaSurvival, label: "Opta: our survival chance" },
    model: { survival: baseSim.survivalPct, label: "Site model: our survival chance" },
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

  // Hero verdict: written fresh by every refresh; computed from the live
  // numbers when the stored snapshot predates that (never stale copy).
  const verdict =
    snap.heroVerdict ??
    computedVerdict({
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
    });

  const nextFive = snap.fixtures.slice(0, 5);
  const scenarioPoints = nextFive.reduce((sum, f) => {
    const r = scenario[f.matchweek];
    return sum + (r === "W" ? 3 : r === "D" ? 1 : 0);
  }, 0);
  const scenarioSet = Object.keys(scenario).length;
  const scenarioDelta = scenarioSim.survivalPct - baseSim.survivalPct;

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
                <h1 className="mt-3 pr-16 sm:pr-24 lg:pr-0 font-[family-name:var(--font-display)] text-[7.9vw] font-black uppercase leading-[0.95] tracking-tighter sm:text-[3.2rem] lg:text-[2.55rem] xl:text-[3.1rem]">
                  <span className="block whitespace-nowrap">Coventry City</span>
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
                    model={baseSim.survivalPct}
                    bookies={bookiesSurvival}
                    variant="mobile"
                  />
                </div>
              </div>
              <div className="hidden w-[285px] shrink-0 border-l border-white/15 pl-6 lg:block xl:w-[315px]">
                <HeroMetrics
                  opta={optaSurvival}
                  model={baseSim.survivalPct}
                  bookies={bookiesSurvival}
                  variant="desktop"
                />
              </div>
            </div>

            {/* Key stats as mini versions of the percentage block */}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-6 sm:gap-2.5 lg:grid-cols-4" aria-label="Key stats">
              {[
                { value: ordinal(cov.pos), label: `Position · ${cov.points} points` },
                { value: `${cushion >= 0 ? "+" : ""}${cushion}`, label: cushion >= 0 ? "Clear of the drop" : "Points from safety", tone: survivalColour(Math.min(95, Math.max(5, 50 + cushion * 7))).text },
                { value: `${gamesLeft}`, label: "Games left" },
                {
                  value: snap.fixtures[0]?.opponent ?? "—",
                  label: `Next · ${snap.fixtures[0]?.venue === "H" ? "home" : "away"} · ${snap.fixtures[0]?.date ?? ""}${snap.fixtures[0]?.kickoff ? ` · ${snap.fixtures[0].kickoff}` : ""}`,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="min-w-0 rounded-xl border border-white/10 bg-[var(--hero-chip)] px-2.5 py-2.5 sm:px-4 sm:py-3"
                >
                  <p style={"tone" in stat && stat.tone ? { color: stat.tone } : undefined} className={`truncate font-[family-name:var(--font-display)] font-black leading-none tracking-tight text-[var(--sky)] ${stat.value.length > 10 ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl"}`}>
                    {stat.value}
                  </p>
                  <p className="mt-1.5 text-[12px] font-extrabold uppercase leading-snug tracking-[0.12em] text-[var(--hero-dim)] sm:tracking-[0.12em]">
                    {stat.label}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t border-white/10 pt-4 text-center text-[12px] font-medium leading-relaxed text-[var(--hero-dim)] sm:text-left sm:text-xs">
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
              <span> · refreshes every 6 hours</span>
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
            aria-label="Jump to a section"
            className="sticky-nav flex flex-nowrap justify-start gap-1 overflow-x-auto p-1.5"
          >
            <span aria-hidden="true" className="w-2 shrink-0" />
            {[
              ["Chance", "#chance"],
              ["Changed", "#changed"],
              ["Weekend", "#weekend"],
              ["Rivals", "#rivals"],
              ["Table", "#table"],
              ["Pundits", "#pundits"],
              ["Window", "#window"],
              ["Simulator", "#simulator"],
              ["Pace", "#pace"],
              ["Fixtures", "#fixtures"],
              ["Wildcard", "#wildcard"],
              ["Method", "#method"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-2.5 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-[0.06em] text-[var(--dim)] transition hover:bg-[rgba(108,180,228,0.22)] hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
              >
                {label}
              </a>
            ))}
            <span aria-hidden="true" className="w-2 shrink-0" />
          </nav>
        </div>

        {isStale ? (
          <p role="alert" className="mt-4 text-balance rounded-xl border px-4 py-3 text-base font-semibold leading-relaxed text-white" style={{ borderColor: survivalColour(32).borderStrong, background: survivalColour(32).bgStrong }}>
            Heads up: this data may be stale — last verified as of {snap.asOf}
            {refreshStatus?.error ? ", and the latest automatic refresh didn't complete" : ""}. It retries
            every 6 hours; treat the percentages as the last confirmed picture, not live.
          </p>
        ) : null}

        {/* Gauge + three estimates */}
        <section id="chance" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.1fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle tight>Survival chance</SectionTitle>
            <Gauge survivalPct={estimates[estimate].survival} label={estimates[estimate].label} />
            <p className="mt-6 flex items-center justify-center gap-2 text-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
              <span aria-hidden="true" className="inline-block h-px w-6 bg-[var(--sky)]/60" />
              Tap an estimate to compare
              <span aria-hidden="true" className="inline-block h-px w-6 bg-[var(--sky)]/60" />
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2" role="group" aria-label="Choose survival estimate">
              {(
                [
                  ["opta", "Opta", optaSurvival],
                  ["model", "Site model", baseSim.survivalPct],
                  ["bookies", "Bookmakers", bookiesSurvival],
                ] as const
              ).map(([key, name, value]) => {
                const c = survivalColour(value);
                const selected = estimate === key;
                return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => { setEstimate(key); track(`estimate-${key}`); }}
                  aria-label={`Show the ${name} estimate: ${value.toFixed(1)} percent to stay up`}
                  className="cursor-pointer rounded-xl border-2 px-2 py-3 text-center transition duration-150 hover:-translate-y-0.5 hover:brightness-125 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sky)] active:translate-y-0 active:scale-[0.97]"
                  style={{
                    borderColor: selected ? c.borderStrong : c.border,
                    background: selected ? c.bgStrong : c.bg,
                    boxShadow: selected
                      ? `0 0 20px ${c.glow}, inset 0 0 0 1.5px ${c.borderStrong}, 0 8px 20px rgba(0,0,0,0.4)`
                      : "0 6px 16px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.14)",
                    opacity: selected ? 1 : 0.82,
                  }}
                >
                  <span className="block whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[0.06em] text-[var(--dim)] sm:text-[12px] sm:tracking-[0.14em]">{name}</span>
                  <span
                    className="block whitespace-nowrap font-[family-name:var(--font-display)] text-2xl font-black tracking-tight sm:text-3xl"
                    style={{ color: c.text, textShadow: selected ? `0 0 18px ${c.glow}` : undefined }}
                  >
                    {value.toFixed(1)}%
                  </span>
                  <span
                    className="mt-1 block whitespace-nowrap text-[12px] font-extrabold uppercase tracking-[0.06em] min-[400px]:text-[12px] sm:text-[12px] sm:tracking-[0.12em]"
                    style={{ color: selected ? c.text : "var(--sky)" }}
                  >
                    {selected ? "● Viewing" : "Tap to view ›"}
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
                      ? "favourites to stay up, not safe yet."
                      : optaSurvival >= 40
                        ? "basically a coin flip."
                        : "we need a turnaround, fast."}
                  </>
                ) : key === "model" ? (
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
              Why the gap? The bookies rate our rivals stronger than the table does. A possible Man City
              deduction actually helps us in their prices — it would take a relegation place and make our
              price longer — so on merit alone they are gloomier still. Opta trusts the underlying numbers
              more, and the site model trusts our form most. The truth is probably in the range.
            </p>
          </div>

          {/* Trend: last three Opta snapshots only, no scrolling */}
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle tight oneLine>How the mood has swung</SectionTitle>
            <MoodChart points={moodPoints} />
            {moodLatest ? (
              <p className={`mt-3 text-center ${PUNCHY}`}>
                Latest:{" "}
                <strong
                  className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl"
                  style={{
                    color: survivalColour(moodLatest.survival).text,
                    textShadow: `0 0 18px ${survivalColour(moodLatest.survival).glow}`,
                  }}
                >
                  {moodLatest.survival.toFixed(1)}% safe
                </strong>
                .{" "}
                {moodPrevious
                  ? Math.abs(moodLatest.survival - moodPrevious.survival) < 0.05
                    ? `Level with the previous snapshot (${moodPrevious.label}) — `
                    : `${moodLatest.survival > moodPrevious.survival ? "Up" : "Down"} ${Math.abs(moodLatest.survival - moodPrevious.survival).toFixed(1)} points on the previous snapshot (${moodPrevious.label}) — `
                  : ""}
                {moodLatest.survival >= 60
                  ? "favourites to stay up, not safe yet."
                  : moodLatest.survival >= 40
                    ? "coin-flip territory. Every point counts."
                    : "backs to the wall. We need wins, fast."}
                {moodLow && moodLow.label !== moodLatest.label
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
                return (
                  <li
                    key={`${p.label}-${i}`}
                    className="flex flex-1 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
                    style={{
                      borderColor: isLatest ? colour.borderStrong : "rgba(255,255,255,0.1)",
                      background: isLatest ? colour.bgStrong : "var(--hero-chip)",
                      boxShadow: isLatest ? `0 0 16px ${colour.glow}` : undefined,
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-wide text-white">
                        {p.label}
                        {isLatest ? (
                          <span className="ml-2 align-middle text-[12px] font-extrabold tracking-[0.12em] text-[var(--sky)]">
                            Latest
                          </span>
                        ) : null}
                      </span>
                      <span className={`mt-0.5 block ${MICRO}`}>
                        {p.predictedPoints != null
                          ? `Predicted ${p.predictedPoints.toFixed(1)} pts`
                          : "No points prediction"}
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
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* What changed — last week (compact, internally scrolling) */}
        <section id="changed" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle tight>What's changed in the last week</SectionTitle>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter what changed">
            {(
              [
                { key: "all", label: "All", colour: null },
                { key: "helps", label: "▲ Helps us", colour: survivalColour(85) },
                { key: "hurts", label: "▼ Hurts us", colour: survivalColour(15) },
                { key: "watch", label: "● Watch", colour: survivalColour(50) },
              ] as const
            ).map((f) => {
              const count = f.key === "all" ? updates.length : updates.filter((u) => u.impact === f.key).length;
              const active = updateFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Show ${f.label.replace(/^[▲▼●] /, "")} (${count})`}
                  onClick={() => { setUpdateFilter(f.key); track(`updates-filter-${f.key}`); }}
                  className="min-h-11 rounded-full px-3.5 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide transition"
                  style={
                    f.colour
                      ? {
                          background: active ? f.colour.bgStrong : f.colour.bg,
                          color: f.colour.text,
                          boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                          opacity: active ? 1 : 0.75,
                        }
                      : {
                          background: active ? "rgba(108,180,228,0.30)" : "rgba(108,180,228,0.12)",
                          color: active ? "#ffffff" : "var(--dim)",
                          boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                        }
                  }
                >
                  {f.label} · {count}
                </button>
              );
            })}
          </div>
          {filteredUpdates.length === 0 ? (
            <p className={BODY}>
              Nothing here in the last week.
            </p>
          ) : (
          <div className="relative">
          <div
            ref={updatesScrollRef}
            onScroll={measureUpdatesScroll}
            className="updates-scroll updates-fade max-h-[360px] overflow-x-hidden overflow-y-auto pr-5 sm:max-h-[330px]"
            tabIndex={0}
            role="region"
            aria-label="What changed in the last week — scroll for more"
          >
          <ol className="divide-y divide-white/10">
            {filteredUpdates.map((u) => (
              <li key={`${u.date}-${u.headline}`} className="flex gap-3 py-3 first:pt-0 last:pb-0 sm:gap-4">
                <span
                  className="mt-1 h-fit w-[76px] shrink-0 whitespace-nowrap rounded-full px-1 py-1 text-center font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide sm:w-[118px] sm:py-1.5 sm:text-xs"
                  style={(() => { const c = survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50); return { background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }; })()}
                >
                  {u.impact === "helps" ? "▲ Helps" : u.impact === "hurts" ? "▼ Hurts" : "● Watch"}
                </span>
                <div className="min-w-0">
                  <p className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
                    {u.date} · {u.category === "Coventry result" ? "Our result" : u.category}
                  </p>
                  <h3 className="mt-0.5 font-[family-name:var(--font-display)] text-[17px] font-black leading-tight tracking-tight text-white sm:text-[17px]">
                    {u.headline}
                  </h3>
                  <p className="mt-1 text-base font-medium leading-relaxed text-[var(--dim)] sm:text-sm">
                    {fanVoice(u.detail)}{" "}
                    <a
                      href={u.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4"
                    >
                      Source: {u.sourceLabel}
                    </a>
                  </p>
                </div>
              </li>
            ))}
          </ol>
          </div>
          {scrollThumb ? (
            <div
              aria-hidden="true"
              className="absolute bottom-0 right-0 top-0 w-[7px] cursor-pointer touch-none rounded-full bg-[rgba(108,180,228,0.22)]"
              onPointerDown={dragUpdatesScroll}
              onPointerMove={(event) => {
                if (event.buttons > 0) dragUpdatesScroll(event);
              }}
            >
              <div
                className="absolute left-0 w-full rounded-full bg-[var(--sky)] shadow-[0_0_8px_rgba(108,180,228,0.7)]"
                style={{ height: `${scrollThumb.heightPct}%`, top: `${scrollThumb.topPct}%` }}
              />
            </div>
          ) : null}
          </div>
          )}
        </section>

        {/* What matters this weekend + magic number / safe by Easter */}
        <section id="weekend" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle
              sub={
                snap.weekend && snap.weekend.matchweek > cov.played
                  ? `Matchweek ${snap.weekend.matchweek}: every game involving us or a club in the scrap, and who to root for.`
                  : "The next matchweek's rival fixtures will appear here after the next refresh."
              }
            >
              What matters this weekend
            </SectionTitle>
            {snap.weekend && snap.weekend.matchweek > cov.played ? (
              <ul className="flex flex-1 flex-col justify-between gap-2">
                {snap.weekend.fixtures.map((f) => {
                  const scrap = scrapTeams(snap).filter((t) => t !== "Coventry City");
                  const homeScrap = scrap.includes(f.home);
                  const awayScrap = scrap.includes(f.away);
                  const ours = f.home === "Coventry City" || f.away === "Coventry City";
                  const rowOf = (team: string) => snap.table.find((t) => t.team === team);
                  const homeRow = rowOf(f.home);
                  const awayRow = rowOf(f.away);
                  // Rooting follows the table: keep clubs below us below us.
                  // Scrap v scrap: back the side above us against the side
                  // below us; a draw only when both are on the same side.
                  let root = "No dog in this fight";
                  let why = "Neither club is in the scrap.";
                  if (ours) {
                    root = "PUSB!!!";
                    const posWith = (pts: number) => 1 + snap.table.filter((t) => t.team !== "Coventry City" && (t.points > pts || (t.points === pts && t.gd > cov.gd))).length;
                    const swing = (sim: typeof winSim) => (sim && noCitySim ? sim.survivalPct - noCitySim.survivalPct : 0);
                    const fmt = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;
                    why = `Win and we could be ${ordinal(posWith(cov.points + 3))} · Survival up ~${fmt(swing(winSim))} — get behind the lads, PUSB!`;
                  } else if (homeScrap && awayScrap && homeRow && awayRow) {
                    const homeBelow = homeRow.pos > cov.pos;
                    const awayBelow = awayRow.pos > cov.pos;
                    if (homeBelow !== awayBelow) {
                      const above = homeBelow ? f.away : f.home;
                      const below = homeBelow ? f.home : f.away;
                      const belowRow = homeBelow ? homeRow : awayRow;
                      root = `Root for ${above}`;
                      why = `${below} are ${ordinal(belowRow.pos)} on ${belowRow.points} pts, below us — a win for ${above} keeps them there. A draw only helps ${below}.`;
                    } else {
                      root = "Root for a draw";
                      why = homeBelow
                        ? "Both below us: a draw means both drop two points."
                        : "Both above us: a draw keeps both within reach.";
                    }
                  } else if (homeScrap || awayScrap) {
                    const rival = homeScrap ? f.home : f.away;
                    const other = homeScrap ? f.away : f.home;
                    const rivalRow = rowOf(rival);
                    root = `Root for ${other}`;
                    why = rivalRow
                      ? `${rival} are ${ordinal(rivalRow.pos)} on ${rivalRow.points} pts, ${Math.abs(cov.points - rivalRow.points)} ${rivalRow.points >= cov.points ? "ahead of" : "behind"} us. A defeat keeps them ${rivalRow.pos > cov.pos ? "below us" : "within reach"}.`
                      : "Keeps a rival in check.";
                  }
                  const c = survivalColour(ours ? 72 : root === "Root for a draw" ? 55 : 82);
                  return (
                    <li key={`${f.home}-${f.away}`} className={`flex min-h-[5.25rem] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-3.5 py-2.5 ${ours ? "border-[var(--sky)]/70 bg-[rgba(108,180,228,0.16)] shadow-[0_0_18px_rgba(108,180,228,0.25)]" : "border-white/12 bg-white/[0.04]"}`}>
                      <span className="min-w-[min(100%,12rem)] flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-[family-name:var(--font-display)] text-[17px] font-black uppercase leading-tight tracking-tight text-white sm:text-base">
                            {f.home} v {f.away}
                          </span>
                          <span className="whitespace-nowrap text-sm font-medium text-[var(--dim)]">{f.date}{f.kickoff ? ` · ${f.kickoff}` : ""}</span>
                        </span>
                        <span className={`mt-0.5 block text-pretty text-base leading-relaxed sm:text-sm ${ours ? "font-black text-white" : "font-medium text-[var(--dim)]"}`}>{why}</span>
                      </span>
                      <span
                        className="inline-flex min-h-11 w-[15rem] max-w-full shrink-0 items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1.5 text-center font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-[0.05em]"
                        style={ours ? { background: "var(--sky)", color: "#05182b", boxShadow: "0 0 14px rgba(108,180,228,0.55)" } : { background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                      >
                        {root}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={BODY}>No verified rival fixtures stored yet — the 6-hour refresh will fill this in.</p>
            )}
          </div>

          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle sub="The practical safety line from Opta's projected totals, and what 'safe by Easter' would take.">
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
              const tiles = [
                {
                  label: "Points to the safety line",
                  value: `${magicNeeded}`,
                  note: `to reach ${safetyTarget} pts — one above the projected 18th (${eighteenthProjected.toFixed(1)}${predicted.length >= 3 ? ", Opta" : ", at their current pace"})`,
                  colour: survivalColour(50 + (gamesLeft - magicNeeded) * 1.2),
                },
                {
                  label: "Safe by Easter?",
                  value: `${beforeEaster.length} games`,
                  note: `to Easter Sunday (28 Mar): ${to36ByEaster} pts for 36 by then is ${easterPpg.toFixed(2)}/game; the market view expects ≈${easterXPts.toFixed(1)}, landing us on ≈${easterProjected.toFixed(0)}`,
                  colour: survivalColour(50 + (easterProjected - 34) * 7),
                },
              ];
              return (
                <>
                  <div className="grid flex-1 gap-2.5">
                    {tiles.map((tile) => (
                      <div key={tile.label} className="flex flex-col justify-center rounded-xl border px-4 py-3" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                        <p className={MICRO}>{tile.label}</p>
                        <p className="mt-1 font-[family-name:var(--font-display)] text-4xl font-black leading-none tracking-tight" style={{ color: tile.colour.text, textShadow: `0 0 20px ${tile.colour.glow}` }}>
                          {tile.value}
                        </p>
                        <p className="mt-1.5 text-sm font-medium leading-snug text-[var(--dim)]">{tile.note}</p>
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
            <SectionTitle sub={`Relegation probability for the scrap — the bottom nine clubs (12th–20th) fighting over three places. Opta where published; site-model figures are labelled where Opta has not published a club.`}>
              Rival risk
            </SectionTitle>
            <div className="flex flex-1 flex-col justify-between gap-3">
              {scrapTeams(snap)
                .map((team) => snap.opta.find((o) => o.team === team) ?? { team, predictedPoints: null, relegationPct: baseSim.relegatedPctByTeam[team] ?? 0, siteModelOnly: true })
                .sort((a, b) => b.relegationPct - a.relegationPct)
                .map((o) => {
                  const row = snap.table.find((t) => t.team === o.team);
                  const isCov = o.team === "Coventry City";
                  const c = survivalColour(100 - o.relegationPct);
                  return (
                    <div key={o.team}>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`font-[family-name:var(--font-display)] uppercase tracking-tight ${isCov ? "text-lg font-black text-white" : "text-base font-extrabold text-white/90"}`}>
                          {isCov ? "Us (Coventry City)" : o.team}
                          {row ? <span className="ml-2 font-normal text-[var(--dim)]">{ordinal(row.pos)} · {row.points} pts</span> : null}
                        </span>
                        <span className="font-[family-name:var(--font-display)] text-2xl font-black tracking-tight" style={{ color: c.text }}>{o.relegationPct.toFixed(1)}%<span className="ml-1 text-[12px] font-extrabold uppercase tracking-[0.14em] text-[var(--dim)]">down</span></span>
                      </div>
                      <div className="mt-1.5 h-4 overflow-hidden rounded-full bg-white/10" role="img" aria-label={`${o.team} relegation probability ${o.relegationPct.toFixed(1)} percent`}>
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${o.relegationPct}%`,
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
                  The oddity: {odd.o.team} are {ordinal(odd.row.pos)} on {odd.row.points} points yet Opta rates
                  them safer than us ({odd.o.relegationPct.toFixed(1)}% down vs our {(optaCov?.relegationPct ?? 0).toFixed(1)}%),
                  because the model credits their squad and underlying numbers. If they don&apos;t start winning
                  soon, that assumption is the first thing that breaks — in our favour.
                </p>
              );
            })()}
          </div>

          <div id="table" className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full scroll-mt-20 flex-col`}>
            <SectionTitle sub="Bottom half of the table. Red line: the drop. Form is the last five, oldest to newest — latest on the right.">
              The table
            </SectionTitle>
            <div className="flex-1 overflow-x-auto">
              <table className="h-full w-full text-sm sm:text-[15px]">
                <thead>
                  <tr className="border-b-2 border-[var(--sky)]/50 text-left text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
                    <th className="py-2 pr-1.5 font-semibold sm:pr-2">#</th>
                    <th className="py-2 pr-1.5 font-semibold sm:pr-2">Team</th>
                    <th className="py-2 pr-1.5 text-right font-semibold sm:pr-2">P</th>
                    <th className="py-2 pr-1.5 text-right font-semibold sm:pr-2">GD</th>
                    <th className="py-2 pr-2 text-right font-semibold sm:pr-3">Pts</th>
                    <th className="py-2 text-right font-semibold">Form</th>
                  </tr>
                </thead>
                <tbody>
                  {snap.table.slice(10).map((t) => {
                    const isCov = t.team === "Coventry City";
                    const shortName =
                      t.team === "Nottingham Forest"
                        ? "Nottm Forest"
                        : t.team === "Manchester United"
                          ? "Man Utd"
                          : t.team === "Crystal Palace"
                            ? "C Palace"
                            : t.team === "Tottenham Hotspur"
                              ? "Tottenham"
                              : t.team;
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
                      <td className="py-3 pr-1.5 sm:pr-2">{t.pos}</td>
                      <td className="py-3 pr-1.5 sm:pr-2">
                        <span className="sm:hidden">{shortName}</span>
                        <span className="hidden sm:inline">{t.team}</span>
                      </td>
                      <td className="py-3 pr-1.5 text-right sm:pr-2">{t.played}</td>
                      <td className="py-3 pr-1.5 text-right sm:pr-2">{t.gd > 0 ? `+${t.gd}` : t.gd}</td>
                      <td className="py-3 pr-2 text-right font-[family-name:var(--font-display)] text-lg font-black sm:pr-3" style={isCov ? undefined : { color: survivalColour(t.pos >= 18 ? 18 : t.pos >= 16 ? 45 : 78).text }}>{t.points}</td>
                      <td className="py-3">
                        {t.form && t.form.length > 0 ? (
                          <span
                            className="flex justify-end gap-0.5 sm:gap-1"
                            role="img"
                            aria-label={`${t.team} form, last ${t.form.length}, oldest to newest: ${t.form.join(", ")}`}
                          >
                            {t.form.map((r, i) => {
                              const c = survivalColour(r === "W" ? 82 : r === "D" ? 50 : 14);
                              return (
                                <span
                                  key={i}
                                  aria-hidden="true"
                                  className="flex h-5 w-5 items-center justify-center rounded-md font-[family-name:var(--font-display)] text-[12px] font-black sm:h-6 sm:w-6 sm:text-xs"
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
                      note: above ? `${above.team} are next above us` : "",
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
                    <div key={tile.label} className="rounded-xl border px-3 py-3 text-center" style={{ borderColor: tile.colour.border, background: tile.colour.bg }}>
                      <p className={MICRO}>{tile.label}</p>
                      <p className="mt-1 font-[family-name:var(--font-display)] text-3xl font-black leading-none tracking-tight sm:text-4xl" style={{ color: tile.colour.text, textShadow: `0 0 18px ${tile.colour.glow}` }}>
                        {tile.value}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-[var(--dim)]">{tile.note}</p>
                    </div>
                  ));
                })()}
              </div>
              <p className={`mt-3 ${BODY}`}>
                {(() => {
                  const maxPlayed = Math.max(...snap.table.map((t) => t.played));
                  const inHand = snap.table.filter((t) => t.pos > 10 && t.played < maxPlayed);
                  return inHand.length > 0
                    ? `${inHand.map((t) => `${t.team} have a game in hand (${t.played} played)`).join("; ")} — the table flatters nobody until that is played. `
                    : "";
                })()}
                {cov.gd <= Math.min(...snap.table.map((t) => t.gd))
                  ? "Our goal difference is the joint-worst in the division — worth a point against us if it comes down to a tie-break."
                  : "Goal difference could yet matter if it comes down to a tie-break."}
              </p>
            </div>
          </div>
        </section>

        {/* Pundit sentiment: opinion only, never a model input */}
        <section id="pundits" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle>What they&apos;re saying</SectionTitle>
          {pundits.length === 0 ? (
            <p className={BODY}>No pundit takes tracked yet — the next editorial refresh will start filling this in.</p>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter pundit sentiment">
                {(
                  [
                    { key: "all", label: "All", colour: null },
                    ...PUNDIT_SENTIMENTS.map((s) => ({ key: s.key, label: s.label, colour: survivalColour(s.colourPct) })),
                  ] as const
                ).map((f) => {
                  const count = f.key === "all" ? pundits.length : pundits.filter((p) => p.sentiment === f.key).length;
                  const active = punditFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      aria-pressed={active}
                      aria-label={`Show ${f.label} (${count})`}
                      onClick={() => { setPunditFilter(f.key); setPunditExpanded(false); track(`pundits-filter-${f.key}`); }}
                      className="min-h-11 rounded-full px-3.5 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                      style={
                        f.colour
                          ? {
                              background: active ? f.colour.bgStrong : f.colour.bg,
                              color: f.colour.text,
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                              opacity: active ? 1 : 0.75,
                            }
                          : {
                              background: active ? "rgba(108,180,228,0.30)" : "rgba(108,180,228,0.12)",
                              color: active ? "#ffffff" : "var(--dim)",
                              boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                            }
                      }
                    >
                      {f.label} · {count}
                    </button>
                  );
                })}
              </div>
              {filteredPundits.length === 0 ? (
                <p className={BODY}>Nothing in this filter yet.</p>
              ) : (
              <>
              <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {visiblePundits.map((p) => {
                  const meta = PUNDIT_SENTIMENTS.find((s) => s.key === p.sentiment) ?? PUNDIT_SENTIMENTS[1];
                  const c = survivalColour(meta.colourPct);
                  return (
                    <li
                      key={`${p.pundit}-${p.date}-${p.sourceUrl}`}
                      className="flex h-full flex-col rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3.5"
                    >
                      <p className="flex flex-nowrap items-center gap-2">
                        <span
                          className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 font-[family-name:var(--font-display)] text-[11px] font-black uppercase tracking-wide"
                          style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                        >
                          {meta.label}
                        </span>
                        {p.kicker ? (
                          <span
                            title={p.kicker}
                            className="min-w-0 truncate text-[11px] font-extrabold uppercase tracking-[0.05em] text-[var(--dim)]"
                          >
                            {p.kicker}
                          </span>
                        ) : null}
                      </p>
                      <h3 className="mt-2.5 flex flex-nowrap items-center gap-x-2 font-[family-name:var(--font-display)] text-[17px] font-black leading-tight tracking-tight text-white sm:text-lg">
                        <span className="shrink-0 whitespace-nowrap">{p.pundit}</span>
                        {p.background ? (
                          <span
                            title={p.background}
                            className="min-w-0 truncate rounded-full border border-white/15 bg-white/[0.06] px-2 py-1 font-sans text-[11px] font-bold leading-tight tracking-normal text-[var(--dim)]"
                          >
                            {p.background}
                          </span>
                        ) : null}
                      </h3>
                      <p className="mt-1.5 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
                        {p.outlet} · {p.date}{p.note ? ` · ${p.note}` : ""}
                      </p>
                      <p className="mt-2 flex-1 text-pretty text-base font-medium leading-relaxed text-[var(--dim)]">
                        {p.paraphrase}
                      </p>
                      <p className="mt-2">
                        <a
                          href={p.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => track("pundit-source-click")}
                          className="inline-flex min-h-11 items-center text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                        >
                          Source: {p.outlet}
                        </a>
                      </p>
                    </li>
                  );
                })}
              </ol>
              {filteredPundits.length > punditPage ? (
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
                      : `Show ${filteredPundits.length - punditPage} more`}
                  </button>
                </p>
              ) : null}
              </>
              )}
            </>
          )}
        </section>

        {/* January window & injury tracker */}
        <section id="window" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle sub="Signings, sales, rumours and confirmed absences for us and our rivals">
            January window &amp; injury tracker
          </SectionTitle>
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filter January window and injury tracker">
            {(
              [
                { key: "all", label: "All", colour: null },
                { key: "helps", label: "▲ Helps us", colour: survivalColour(85) },
                { key: "hurts", label: "▼ Hurts us", colour: survivalColour(15) },
                { key: "watch", label: "● Watch", colour: survivalColour(50) },
              ] as const
            ).map((f) => {
              const count = f.key === "all" ? trackerItems.length : trackerItems.filter((u) => u.impact === f.key).length;
              const active = trackerFilter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  aria-label={`Show ${f.label.replace(/^[▲▼●] /, "")} (${count})`}
                  onClick={() => { setTrackerFilter(f.key); track(`window-filter-${f.key}`); }}
                  className="min-h-11 rounded-full px-3.5 py-2 font-[family-name:var(--font-display)] text-[12px] font-black uppercase tracking-wide transition"
                  style={
                    f.colour
                      ? {
                          background: active ? f.colour.bgStrong : f.colour.bg,
                          color: f.colour.text,
                          boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? f.colour.borderStrong : f.colour.border}`,
                          opacity: active ? 1 : 0.75,
                        }
                      : {
                          background: active ? "rgba(108,180,228,0.30)" : "rgba(108,180,228,0.12)",
                          color: active ? "#ffffff" : "var(--dim)",
                          boxShadow: `inset 0 0 0 ${active ? 2 : 1}px ${active ? "var(--sky)" : "var(--border)"}`,
                        }
                  }
                >
                  {f.label} · {count}
                </button>
              );
            })}
          </div>
          {trackerItems.length === 0 ? (
            <p className={BODY}>Nothing tracked yet — the next refresh will start filling this in.</p>
          ) : filteredTracker.length === 0 ? (
            <p className={BODY}>Nothing in this filter yet.</p>
          ) : (
            <ol className="grid gap-2.5 lg:grid-cols-2">
              {filteredTracker.map((u) => {
                const c = survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50);
                return (
                  <li key={`${u.date}-${u.headline}`} className="rounded-xl border border-white/12 bg-white/[0.04] px-4 py-3">
                    <p className="flex flex-wrap items-center gap-2 text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)]">
                      <span>{u.date} · {u.category}</span>
                      <span
                        className="rounded-full px-2.5 py-1 font-[family-name:var(--font-display)] text-[12px] font-black tracking-wide"
                        style={{ background: c.bgStrong, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }}
                      >
                        {u.impact === "helps" ? "▲ Helps" : u.impact === "hurts" ? "▼ Hurts" : "● Watch"}
                      </span>
                    </p>
                    <h3 className="mt-1 font-[family-name:var(--font-display)] text-base font-black leading-tight tracking-tight text-white">
                      {u.headline}
                    </h3>
                    <p className="mt-1 text-base font-medium leading-relaxed text-[var(--dim)] sm:text-sm">
                      {fanVoice(u.detail)}{" "}
                      <a href={u.sourceUrl} target="_blank" rel="noreferrer" className="text-[12px] font-extrabold uppercase tracking-[0.12em] text-[var(--sky)] underline decoration-dotted underline-offset-4">
                        Source: {u.sourceLabel}
                      </a>
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Scenario simulator */}
        <section id="simulator" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle sub="Pick our results in the next five league games. The site's joint Monte Carlo model re-runs the rest of the season 6,000 times with those results fixed — rivals play each other too, so points are conserved.">
            Scenario simulator: the next five
          </SectionTitle>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-2">
              {nextFive.map((f) => (
                <div
                  key={f.matchweek}
                  className="grid min-h-[8.25rem] grid-cols-1 items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-3 sm:min-h-[5rem] sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-3"
                >
                  <div className="min-h-[3.5rem] min-w-0 sm:min-h-0">
                    <span className="block text-pretty font-[family-name:var(--font-display)] text-[15px] font-black uppercase leading-tight tracking-tight text-white sm:text-base">
                      {f.opponent} <span className="whitespace-nowrap text-[var(--sky)]">({f.venue === "H" ? "home" : "away"})</span>
                    </span>
                    <span className="mt-1 block text-pretty text-[13px] font-medium leading-snug text-[var(--dim)] sm:text-sm">
                      {f.date}{f.kickoff ? ` · ${f.kickoff}` : ""} · MW{f.matchweek}
                      {isSixPointer(snap, f.opponent) ? " · six-pointer" : ""}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1 justify-self-end sm:justify-self-auto" role="group" aria-label={`Result against ${f.opponent}`}>
                    {(["W", "D", "L"] as Result[]).map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={scenario[f.matchweek] === r}
                        aria-label={`${r === "W" ? "Win" : r === "D" ? "Draw" : "Lose"} against ${f.opponent}`}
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
            <div className={`${INNER} p-5 text-center [&_p]:text-pretty`} style={{ borderColor: survivalColour(scenarioSim.survivalPct).borderStrong, background: survivalColour(scenarioSim.survivalPct).bg, boxShadow: `0 0 22px ${survivalColour(scenarioSim.survivalPct).glow}` }}>
              <p className={`${MICRO} mx-auto max-w-[34ch] text-balance`}>
                {scenarioSet === 0 ? "Our survival chance, site model (no results fixed)" : `Our survival chance with ${scenarioPoints} pts from the next five`}
              </p>
              <p className="mt-2 font-[family-name:var(--font-display)] text-7xl font-black tracking-tighter" style={{ color: survivalColour(scenarioSim.survivalPct).text, textShadow: `0 0 34px ${survivalColour(scenarioSim.survivalPct).glow}` }}>
                {scenarioSim.survivalPct.toFixed(1)}%
              </p>
              {scenarioSet > 0 ? (
                <p className="mx-auto mt-1.5 max-w-[36ch] text-balance text-base font-bold" style={{ color: scenarioDelta >= 0 ? "var(--safe)" : "var(--danger)" }}>
                  {scenarioDelta >= 0 ? "+" : ""}
                  {scenarioDelta.toFixed(1)} percentage points vs the {baseSim.survivalPct.toFixed(1)}% baseline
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
                <strong className="text-[var(--text)]">Median final total: {scenarioSim.medianPoints} points.</strong>{" "}
                80% of simulations land between {scenarioSim.p10Points} and {scenarioSim.p90Points}.
              </p>
              <p className="mx-auto mt-2 max-w-[42ch] text-sm font-medium leading-relaxed text-[var(--dim)]">
                Unpicked games are still simulated.
                {(() => {
                  const six = nextFive.filter((f) => isSixPointer(snap, f.opponent));
                  return six.length > 0
                    ? ` The six-pointer${six.length === 1 ? "" : "s"} in this run (${six.map((f) => `${f.opponent} ${f.venue === "H" ? "home" : "away"}`).join(", ")}) move${six.length === 1 ? "s" : ""} the number most.`
                    : " No six-pointers in this run — it is about banking points, not taking them off rivals.";
                })()}
              </p>
            </div>
          </div>
        </section>

        {/* Pace chart + points needed */}
        <section id="pace" className="mt-4 grid scroll-mt-20 gap-4 sm:mt-5 sm:gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className={`[&_p]:text-pretty [&_h3]:text-balance ${CARD} flex h-full flex-col`}>
            <SectionTitle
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
            <SectionTitle sub={`${gamesLeft} games left. Current rate: ${(cov.points / cov.played).toFixed(2)} points per game.`}>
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
                      ? "the cheapest route to the usual safety total."
                      : target === 38
                        ? "the route to a comfortable cushion."
                        : "the route to the old safety mark.";
                return (
                  <div key={target} className={`${INNER} flex flex-1 flex-col justify-center`} style={{ borderColor: c.border, background: c.bg }}>
                    <div className="flex items-baseline justify-between">
                      <span className="font-[family-name:var(--font-display)] text-[2.6rem] font-black leading-none tracking-tight sm:text-5xl" style={{ color: c.text }}>{target}<span className="ml-2 text-sm font-extrabold uppercase tracking-[0.14em] text-[var(--dim)]">points</span></span>
                      <span className="text-base font-bold text-white/90">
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
                        <span>{cov.points} banked</span>
                        <span>{needed} to go</span>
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
                          ? "A comfortable cushion in most seasons."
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
                      <div key={tile.label} className="rounded-xl border px-2 py-2.5 text-center" style={{ borderColor: c.border, background: c.bg }}>
                        <p className={MICRO}>{tile.label}</p>
                        <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight sm:text-3xl" style={{ color: c.text, textShadow: `0 0 18px ${c.glow}` }}>
                          {tile.value.toFixed(1)}
                        </p>
                        <p className="mt-1 text-xs font-semibold text-[var(--dim)]">{tile.note}</p>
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
          <SectionTitle sub={`Difficulty 1–5 comes from blended expected points: half market, half form. Market xPts are odds-implied (match odds where priced${snap.marketStrengthAsOf ? `, otherwise market-implied strength as of ${snap.marketStrengthAsOf}` : ""}); form xPts use goals scored and conceded this season, shrunk toward the league average — not xG. Each card shows market, form and their blend; the blend is used for difficulty in this fixtures section only — the site model and simulator stay market-based. Swing is match leverage: how far our model survival chance moves between winning and losing that game, in percentage points. Each card ranks that swing against the rest of the run-in — "2nd biggest of ${snap.fixtures.length}" means only one remaining game matters more. Labels are relative to this run-in: the five biggest swings are season-defining, the next seven huge, the rest big. Bookmaker prices are shown fractional.`}>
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
                note: sixPointers.map((f) => f.opponent.replace(" Town", "").replace("Crystal ", "")).join(" · ") || "none",
                colour: survivalColour(68),
              },
              ...(hardest
                ? [{
                    label: `Hardest ${windowSize}-game stretch`,
                    value: `${hardest.avg.toFixed(2)}/game`,
                    note: `MW${hardest.from.matchweek}–${hardest.to.matchweek}: ${hardest.from.opponent} (${hardest.from.venue}) to ${hardest.to.opponent} (${hardest.to.venue})`,
                    colour: survivalColour(18),
                  }]
                : []),
              ...(easiest
                ? [{
                    label: `Kindest ${windowSize}-game stretch`,
                    value: `${easiest.avg.toFixed(2)}/game`,
                    note: `MW${easiest.from.matchweek}–${easiest.to.matchweek}: ${easiest.from.opponent} (${easiest.from.venue}) to ${easiest.to.opponent} (${easiest.to.venue})`,
                    colour: survivalColour(80),
                  }]
                : []),
            ];
            return (
              <div className="mb-4 rounded-xl border border-[var(--sky)]/60 bg-[linear-gradient(155deg,rgba(108,180,228,0.18),rgba(108,180,228,0.05))] px-4 py-3.5 shadow-[0_0_18px_rgba(108,180,228,0.25)]">
                <p className={MICRO}>The run-in at a glance</p>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
                  {stats.map((stat) => (
                    <div key={stat.label}>
                      <p className="font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight" style={{ color: stat.colour.text, textShadow: `0 0 16px ${stat.colour.glow}` }}>
                        {stat.value}
                      </p>
                      <p className="mt-1 text-[12px] font-extrabold uppercase tracking-[0.12em] text-white/90">{stat.label}</p>
                      <p className="mt-0.5 text-xs font-medium leading-snug text-[var(--dim)]">{stat.note}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2.5 text-[13px] font-medium leading-relaxed text-[var(--dim)]">
                  Market ≈{marketTotalXPts.toFixed(1)} · Form {formTotalXPts != null ? `≈${formTotalXPts.toFixed(1)}` : "unavailable"} ·
                  Blend ≈{totalXPts.toFixed(1)}. The blended view expects ≈{homeXPts.toFixed(1)} of those points
                  at home and ≈{awayXPts.toFixed(1)} away — our home form has to carry us.
                  {biggestSwing?.leverage && smallestSwing?.leverage ? (
                    <>
                      {" "}Biggest swing of the {snap.fixtures.length} games left: {biggestSwing.opponent} ({biggestSwing.venue}) moves our survival
                      chance by ≈{biggestSwing.leverage.swingPp.toFixed(1)} points between a win and a loss;
                      even the smallest swing, {smallestSwing.opponent} ({smallestSwing.venue}), is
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
          <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filter remaining fixtures">
            {(
              [
                ["all", `All · ${snap.fixtures.length}`],
                ["six", `★ Six-pointers · ${snap.fixtures.filter((f) => isSixPointer(snap, f.opponent)).length}`],
                ["home", `Home · ${snap.fixtures.filter((f) => f.venue === "H").length}`],
                ["away", `Away · ${snap.fixtures.filter((f) => f.venue === "A").length}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={fixtureFilter === key}
                aria-label={`Show ${label} fixtures`}
                onClick={() => { setFixtureFilter(key); track(`fixtures-filter-${key}`); }}
                className="min-h-11 rounded-full px-4 py-2 font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-wide transition focus-visible:outline-2 focus-visible:outline-[var(--sky)]"
                style={
                  fixtureFilter === key
                    ? { background: "rgba(108,180,228,0.30)", color: "#ffffff", boxShadow: "inset 0 0 0 2px var(--sky)" }
                    : { background: "rgba(108,180,228,0.12)", color: "var(--dim)", boxShadow: "inset 0 0 0 1px var(--border)" }
                }
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mb-3.5 flex flex-wrap gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.1em] text-[var(--dim)]" aria-label="Difficulty scale">
            {[
              [1, "Banker"],
              [2, "Winnable"],
              [3, "Scrap"],
              [4, "Underdogs"],
              [5, "Free hit"],
            ].map(([n, label]) => (
              <span
                key={n}
                className="rounded-full px-3 py-1.5"
                style={(() => { const c = survivalColour(85 - (Number(n) - 1) * 17.5); return { background: c.bg, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }; })()}
              >
                {n} · {label}
              </span>
            ))}
          </div>
          {(() => {
            const visible = snap.fixtures.filter((f) =>
              fixtureFilter === "all"
                ? true
                : fixtureFilter === "six"
                  ? isSixPointer(snap, f.opponent)
                  : fixtureFilter === "home"
                    ? f.venue === "H"
                    : f.venue === "A",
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
            if (visible.length === 0) return <p className={BODY}>No fixtures match that filter.</p>;
            return groups.map((group) => (
              <div key={group.month} className="mb-4 last:mb-0">
                <h3 className="mb-2 font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.12em] text-[var(--sky)]">
                  {group.month}
                </h3>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((f) => {
                    const sixPointer = isSixPointer(snap, f.opponent);
                    return (
                      <div
                        key={f.matchweek}
                        className={`flex h-full flex-col rounded-xl border px-3.5 py-3 ${
                          sixPointer
                            ? "border-[var(--sky)]/70 bg-[var(--hero-chip)]"
                            : "border-white/10 bg-white/[0.03]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-[family-name:var(--font-display)] text-[15px] font-extrabold uppercase leading-tight tracking-tight text-white [text-wrap:balance]">
                              {f.opponent} <span className="font-bold text-[var(--sky)]">({f.venue})</span>
                            </p>
                            <p className="mt-1 text-xs font-medium leading-snug text-[var(--dim)]">
                              {f.date}{f.kickoff ? ` · ${f.kickoff}` : ""} · MW{f.matchweek}
                              {sixPointer ? <span className="font-semibold text-[var(--sky)]"> · ★ Six-pointer</span> : null}
                            </p>
                          </div>
                          <span className="flex shrink-0 flex-col items-center gap-1">
                            <span
                              className="rounded-md px-2.5 py-1 font-[family-name:var(--font-display)] text-base font-extrabold leading-none"
                              style={(() => { const c = survivalColour(85 - (f.fdr - 1) * 17.5); return { background: c.bg, color: c.text, boxShadow: `inset 0 0 0 1px ${c.border}` }; })()}
                              aria-label={`Difficulty ${f.fdr} of 5`}
                            >
                              {f.fdr}
                            </span>
                            <span className="whitespace-nowrap text-[11px] font-medium uppercase tracking-wide text-[var(--dim)]">
                              {["", "Banker", "Winnable", "Scrap", "Underdogs", "Free hit"][f.fdr] ?? ""}
                            </span>
                          </span>
                        </div>
                        <div className="mt-2 space-y-0.5 text-[13px] font-normal leading-snug text-[var(--dim)]">
                          {f.oddsNote ? <p>{formatOddsNote(f.oddsNote)}</p> : null}
                          {f.leverage ? (
                            <p
                              className="[text-wrap:pretty]"
                              title={`${f.leverage.label}: model survival ${f.leverage.winSurvivalPct.toFixed(1)}% if we win, ${f.leverage.drawSurvivalPct.toFixed(1)}% if we draw, ${f.leverage.lossSurvivalPct.toFixed(1)}% if we lose`}
                            >
                              Swing <span className="font-semibold text-white/90">≈{f.leverage.swingPp.toFixed(1)}pp</span>
                              {" "}· {ordinal(f.leverage.rank)} biggest of {snap.fixtures.length}
                              {" "}· {f.leverage.label.replace(/ swing$/, "")}
                            </p>
                          ) : null}
                        </div>
                        <div aria-hidden="true" className="min-h-3 flex-1" />
                        <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5">
                          {([
                            ["Market", `≈${marketXPts(f).toFixed(2)}`, false],
                            ["Form", formXPts(f) != null ? `≈${formXPts(f)!.toFixed(2)}` : "—", false],
                            ["Blend", `≈${blendedXPts(f).toFixed(2)}`, true],
                          ] as const).map(([label, value, strong]) => (
                            <span key={label} className="flex flex-col">
                              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--dim)]">{label}</span>
                              <span className={`text-sm tabular-nums ${strong ? "font-semibold text-white" : "font-medium text-white/75"}`}>{value}</span>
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
                      The only 5s are {fives.map((f) => `${f.opponent} (${f.venue})`).join(", ")}.{" "}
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

        {/* Man City wildcard */}
        <section id="wildcard" className={`mt-4 scroll-mt-20 sm:mt-5 ${CARD}`}>
          <SectionTitle
            sub={`Manchester City are ${ordinal(snap.table.find((t) => t.team === "Manchester City")?.pos ?? 2)} on ${snap.table.find((t) => t.team === "Manchester City")?.points ?? "—"} points but ${snap.odds.manCity} with the bookmakers to be relegated, after September's guilty verdict on 114 of 115 charges. An appeal is still pending. This switch is a what-if for the site model only: turn it on and the model assumes City are deducted into the bottom three, so only two other clubs go down on merit. Opta and the bookmakers do not move.`}
            action={
            <div className="flex shrink-0 items-center gap-2.5">
              <span className={`font-[family-name:var(--font-display)] text-sm font-black uppercase tracking-[0.14em] ${cityDeducted ? "text-[var(--sky)]" : "text-[var(--dim)]"}`} aria-hidden="true">
                {cityDeducted ? "On" : "Off"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={cityDeducted}
                aria-label="Assume Manchester City are deducted into the relegation places"
                onClick={() => { setCityDeducted((v) => !v); track("city-deduction-toggle"); }}
                className={`relative h-9 w-16 shrink-0 rounded-full border border-white/20 transition ${cityDeducted ? "bg-[var(--sky)] shadow-[0_0_16px_rgba(108,180,228,0.6)]" : "bg-white/12"}`}
              >
                <span
                  className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${cityDeducted ? "left-8" : "left-1"}`}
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
            style={(() => { const c = survivalColour(cityDeducted ? citySim.survivalPct : noCitySim.survivalPct); return { borderColor: c.borderStrong, background: c.bg, boxShadow: `0 0 18px ${c.glow}` }; })()}
          >
            {cityDeducted ? (
              <p className={PUNCHY}>
                Wildcard <strong className="font-black uppercase tracking-wide text-[var(--sky)]">on</strong>: City take one relegation place, so only{" "}
                <strong className="font-black">two</strong> other clubs go down. Our site-model survival chance jumps{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: survivalColour(noCitySim.survivalPct).text }}>
                  {noCitySim.survivalPct.toFixed(1)}%
                </span>{" "}
                →{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: survivalColour(citySim.survivalPct).text }}>
                  {citySim.survivalPct.toFixed(1)}%
                </span>{" "}
                (+{(citySim.survivalPct - noCitySim.survivalPct).toFixed(1)} percentage points). The gauge&apos;s “Site model” figure and the scenario simulator above now use the higher number; Opta and the bookmakers are unchanged.
              </p>
            ) : (
              <p className={PUNCHY}>
                Wildcard <strong className="font-black uppercase tracking-wide text-[var(--dim)]">off</strong>: three clubs go down on merit and our site-model survival chance is{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: survivalColour(noCitySim.survivalPct).text }}>
                  {noCitySim.survivalPct.toFixed(1)}%
                </span>
                . Flip the switch to see it rise to{" "}
                <span className="whitespace-nowrap font-[family-name:var(--font-display)] text-xl font-black tracking-tight sm:text-2xl" style={{ color: survivalColour(citySim.survivalPct).text }}>
                  {citySim.survivalPct.toFixed(1)}%
                </span>{" "}
                if City&apos;s deduction lands this season — a what-if, not a prediction.
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {([
              { title: "No deduction (site model)", pct: noCitySim.survivalPct, note: "We stay up, three go down", active: !cityDeducted },
              { title: "City deducted into bottom three", pct: citySim.survivalPct, note: "Only two other clubs go down", active: cityDeducted },
            ] as const).map((card) => {
              const c = survivalColour(card.pct);
              return (
                <div
                  key={card.title}
                  className={`${INNER} text-center transition ${card.active ? "" : "opacity-55"}`}
                  style={card.active ? { borderColor: c.borderStrong, background: c.bgStrong, boxShadow: `0 0 20px ${c.glow}, inset 0 0 0 1px ${c.borderStrong}` } : undefined}
                >
                  <p className={MICRO}>
                    {card.title}
                    {card.active ? <span className="ml-2 font-black text-[var(--sky)]">· in use</span> : null}
                  </p>
                  <p className="mt-1.5 font-[family-name:var(--font-display)] text-5xl font-black tracking-tighter" style={{ color: c.text, textShadow: card.active ? `0 0 26px ${c.glow}` : undefined }}>
                    {card.pct.toFixed(1)}%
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
            <SectionTitle tight>How the site model works (and its limits)</SectionTitle>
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
                once rather than on their real dates, injuries, transfers, the January window and pundit
                sentiment are tracked on the page but not fed into the model, and goal difference only breaks
                ties. Treat the three
                estimates as a range, not a verdict.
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
            <SectionTitle tight>History, briefly</SectionTitle>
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
            <h3 className="mb-2.5 mt-6 font-[family-name:var(--font-display)] text-lg font-black uppercase tracking-tight text-white">Sources <span className="text-sm font-bold normal-case tracking-normal text-[var(--dim)]">(snapshot as of {snap.asOf})</span></h3>
            <ul className="space-y-2 text-[15px] sm:text-base">
              {snap.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer" className="font-bold text-[var(--sky)] underline decoration-dotted underline-offset-4">
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-3.5 text-[13px] font-medium leading-relaxed text-[var(--dim)]">
              Odds as quoted {snap.odds.asOf}; prices move and include bookmaker margin. Probabilities are
              model estimates, not guarantees. Data refreshes automatically every 6 hours.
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
