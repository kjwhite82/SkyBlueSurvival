// Pure logic for the tracker: model, odds, dates, editorial rules.
// Extracted from App.tsx so tests/ can unit-test it directly — the UI
// imports everything from here, so tested code is shipped code.
import type { Fixture, PunditItem, Snapshot, TeamRow, WeekendFixture, WeekendRound } from "./api";
export type { Fixture, Snapshot, TeamRow, WeekendFixture, WeekendRound };

export type Result = "W" | "D" | "L";

/**
 * Short fan names used site-wide (Kevin, 23 Dec 2026): nobody says
 * "AFC Bournemouth" or "Tottenham Hotspur" in conversation. Formal
 * names stay only in the league table (desktop) and SEO pages, where
 * they aid clarity/search. Data keys stay formal everywhere — this is
 * display-only, so lookups, odds rivals and model inputs never change.
 * Coventry City displays as "Coventry" in table/fixtures/SEO and
 * "Sky Blues" in fan-voice lists/cards/headlines (fanTeamName).
 */
export const SHORT_TEAM_NAMES: Record<string, string> = {
  "Arsenal": "Arsenal",
  "Aston Villa": "Villa",
  "AFC Bournemouth": "Bournemouth",
  "Brentford": "Brentford",
  "Brighton": "Brighton",
  "Chelsea": "Chelsea",
  "Crystal Palace": "Palace",
  "Everton": "Everton",
  "Fulham": "Fulham",
  "Hull City": "Hull",
  "Ipswich Town": "Ipswich",
  "Leeds United": "Leeds",
  "Liverpool": "Liverpool",
  "Manchester City": "Man City",
  "Manchester United": "Man Utd",
  "Newcastle United": "Newcastle",
  "Nottingham Forest": "Forest",
  "Sunderland": "Sunderland",
  "Tottenham Hotspur": "Spurs",
  "Coventry City": "Coventry",
};
export function shortTeam(name: string): string {
  return SHORT_TEAM_NAMES[name] ?? name;
}

/**
 * Rival Risk shirt icons (Kevin, 24 Dec 2026, muted preview B):
 * one original generic shirt silhouette in broad colours/simple
 * patterns only — solid, stripes, halves or contrast sleeves.
 * Deliberately no crests, badges, sponsors, manufacturer marks or
 * exact season-kit details, so this stays generic-icon territory
 * rather than club-IP territory. Decorative only: the name and
 * figures beside it carry the meaning. Unknown clubs fall back to
 * a neutral shirt so a newly promoted side never breaks the panel.
 */
export type ShirtPattern = "solid" | "stripes" | "halves" | "sleeves";
export interface ShirtColours { body: string; accent: string; pattern: ShirtPattern }
export const SHIRT_COLOURS: Record<string, ShirtColours> = {
  "Arsenal": { body: "#c8102e", accent: "#ffffff", pattern: "sleeves" },
  "Aston Villa": { body: "#670e36", accent: "#95bfe5", pattern: "sleeves" },
  "AFC Bournemouth": { body: "#c8102e", accent: "#141414", pattern: "stripes" },
  "Brentford": { body: "#e03a31", accent: "#ffffff", pattern: "stripes" },
  "Brighton": { body: "#0057b8", accent: "#ffffff", pattern: "stripes" },
  "Chelsea": { body: "#034694", accent: "#034694", pattern: "solid" },
  "Coventry City": { body: "#6cb4e4", accent: "#6cb4e4", pattern: "solid" },
  "Crystal Palace": { body: "#c8102e", accent: "#1b449c", pattern: "halves" },
  "Everton": { body: "#003399", accent: "#003399", pattern: "solid" },
  "Fulham": { body: "#ffffff", accent: "#141414", pattern: "sleeves" },
  "Hull City": { body: "#f5a800", accent: "#141414", pattern: "stripes" },
  "Ipswich Town": { body: "#2f6fd0", accent: "#ffffff", pattern: "sleeves" },
  "Leeds United": { body: "#ffffff", accent: "#ffffff", pattern: "solid" },
  "Liverpool": { body: "#c8102e", accent: "#c8102e", pattern: "solid" },
  "Manchester City": { body: "#6cabdd", accent: "#ffffff", pattern: "sleeves" },
  "Manchester United": { body: "#da291c", accent: "#da291c", pattern: "solid" },
  "Newcastle United": { body: "#ffffff", accent: "#141414", pattern: "stripes" },
  "Nottingham Forest": { body: "#dd0000", accent: "#dd0000", pattern: "solid" },
  "Sunderland": { body: "#e03a31", accent: "#ffffff", pattern: "stripes" },
  "Tottenham Hotspur": { body: "#ffffff", accent: "#132257", pattern: "sleeves" },
};
export function shirtColours(team: string): ShirtColours {
  return SHIRT_COLOURS[team] ?? { body: "#8fb8d8", accent: "#ffffff", pattern: "solid" };
}

/**
 * Which club's generic shirt (if any) sits on a Latest teaser story
 * (Kevin, 29 Dec 2026). Conservative by design — a wrong shirt is
 * worse than none, so anything ambiguous or multi-club hides it:
 * - Headline names exactly one club (formal/short name, or us/we/our,
 *   Sky Blues, Lampard/Doug King for Coventry) -> that club.
 * - Headline names two or more -> null ("Chelsea beat us").
 * - Headline names none ("Moyes pressure grows") -> only the detail's
 *   first sentence, and only when a club is its subject (in the first
 *   five words). A possessive subject ("Fulham's defeat by Brighton")
 *   or a Coventry person ("Lampard does not expect… against Palace")
 *   still counts with an opponent later in the sentence; any other
 *   second club in that sentence makes it a match report -> null.
 * Bare "United"/"City" never count: too many clubs share them.
 */
const SHIRT_ALIASES: { alias: string; team: string; person?: boolean }[] = [
  ...Object.entries(SHORT_TEAM_NAMES).flatMap(([formal, short]) =>
    [...new Set([formal, short])].map((alias) => ({ alias, team: formal }))),
  { alias: "Man United", team: "Manchester United" },
  { alias: "Tottenham", team: "Tottenham Hotspur" },
  { alias: "Sky Blues", team: "Coventry City" },
  { alias: "Lampard", team: "Coventry City", person: true },
  { alias: "Doug King", team: "Coventry City", person: true },
].sort((a, b) => b.alias.length - a.alias.length);
interface ShirtSignal { team: string; index: number; end: number; possessive: boolean; person: boolean }
function shirtSignals(text: string): ShirtSignal[] {
  const found: ShirtSignal[] = [];
  for (const { alias, team, person } of SHIRT_ALIASES) {
    const re = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}('s|’s)?\\b`, "g");
    for (const m of text.matchAll(re)) {
      found.push({ team, index: m.index, end: m.index + m[0].length, possessive: Boolean(m[1]), person: Boolean(person) });
    }
  }
  for (const m of text.matchAll(/\b(us|we|our)\b/gi)) {
    found.push({ team: "Coventry City", index: m.index, end: m.index + m[0].length, possessive: false, person: false });
  }
  // Earliest first, longest first at the same spot; drop overlaps
  // ("Coventry City" also matches "Coventry" — one signal, not two).
  const kept: ShirtSignal[] = [];
  for (const s of found.sort((a, b) => a.index - b.index || b.end - a.end)) {
    if (!kept.some((k) => s.index < k.end && k.index < s.end)) kept.push(s);
  }
  return kept;
}
export function latestStoryShirtTeam(
  item: Pick<Snapshot["updates"][number], "headline" | "detail">,
): string | null {
  // Story owner, not opponent mentioned (Kevin, 29-30 Dec 2026,
  // Ops 64/66): "Yirenkyi banned for Brentford" is our player, so
  // sky blue, not Brentford stripes. A club named only as the
  // opponent/destination ("banned for X", "doubt against X",
  // "suspended v X", "move to X") never owns the shirt; the owner
  // then comes from the detail's first sentence (Coventry signals
  // anywhere in it, else its subject club), or no shirt at all.
  const opponentContext = (text: string, s: ShirtSignal) => {
    const before = text.slice(0, s.index).trimEnd().toLowerCase();
    // "our Chelsea clash": the named club is the opponent.
    if (/(^|\s)our$/.test(before) && /^\s+(clash|game|match|trip)\b/i.test(text.slice(s.end))) return true;
    if (/(^|\s)(against|v|vs|at|facing|by)$/.test(before) || /to face$/.test(before)) return true;
    if (/(^|\s)for$/.test(before)
      && /\b(banned|suspended|doubt|injured|out|fit|return|miss|missing)\b/i.test(text)) return true;
    if (/(^|\s)to$/.test(before)
      && /\b(move|join|sign|loan|leave|chase|want|target)\b/i.test(text)) return true;
    return false;
  };
  const detailText = (item.detail ?? "").toLowerCase();
  const coventryEvidence = /lampard|our (key man|creator|talisman|injured list|fight|squad|options|cushion)|one fewer (option|player|man) as we|as we (defend|fight|protect|chase)|we (are|'re) (shorter|thinner|without)|for our \w+ clash/.test(detailText);
  const headlineSignals = shirtSignals(item.headline);
  const headlineOwners = [...new Set(
    headlineSignals.filter((s) => !opponentContext(item.headline, s)).map((s) => s.team),
  )];
  if (headlineOwners.length === 1 && headlineSignals.every(
    (s) => s.team === headlineOwners[0] || opponentContext(item.headline, s))) {
    // One owner club; any other club is only the opponent named.
    // But a Coventry owner signal beside a rival owner is a match
    // report ("Chelsea beat us"), not a story about one club.
    if (headlineOwners[0] !== "Coventry City"
      && headlineSignals.some((s) => s.team === "Coventry City")) return null;
    // "Rudoni major Brentford doubt" (detail: "Lampard says… lose
    // our four-goal creator"): the headline club is the opponent,
    // not the subject — Coventry evidence wins. A rival named as
    // headline subject ("Brentford lose Jensen") keeps its shirt.
    if (coventryEvidence && headlineOwners[0] !== "Coventry City"
      && headlineSignals.every((s) => s.team !== headlineOwners[0] || s.index > 0)) return "Coventry City";
    return headlineOwners[0]!;
  }
  if (headlineOwners.length > 1) return null;
  // Coventry-owner evidence anywhere in the detail (same phrasing
  // family as the confirmed-absence rules): "one fewer option as
  // we defend…", "lose our key man", "for our Chelsea clash".
  // Bare gap wording ("three behind us") never counts.
  if (coventryEvidence) return "Coventry City";
  const firstSentence = (item.detail ?? "").split(/(?<=[.!?])\s+/)[0] ?? "";
  const signals = shirtSignals(firstSentence);
  if (!signals.length) return null;
  if (signals.some((s) => s.team === "Coventry City")) return "Coventry City";
  const first = signals[0]!;
  if (opponentContext(firstSentence, first)) return null;
  const wordsBefore = firstSentence.slice(0, first.index).trim().split(/\s+/).filter(Boolean).length;
  const others = signals.slice(1).filter((s) => s.team !== first.team);
  if (wordsBefore <= 4 && (first.possessive || first.person || !others.length
    || others.every((s) => opponentContext(firstSentence, s)))) return first.team;
  // "Garner misses Everton v Sunderland": owner club named before
  // the opponent, even though the player is the sentence subject.
  if (others.length && others.every((s) => opponentContext(firstSentence, s))) return first.team;
  return null;
}
/** Shorten formal club names inside prose (headlines, tile copy,
 * odds notes). Longest names first so "Manchester United" wins over
 * any shorter overlap; possessives survive ("Man Utd's"). */
export function shortTeamNamesInText(text: string): string {
  let out = text;
  for (const formal of Object.keys(SHORT_TEAM_NAMES).sort((a, b) => b.length - a.length)) {
    const short = SHORT_TEAM_NAMES[formal]!;
    if (short !== formal) out = out.replaceAll(formal, short);
  }
  // Prose often drops the suffix: "the exiled Tottenham forward".
  return out.replace(/\bTottenham\b/g, "Spurs");
}

/** Fan-voice team name (Kevin, 31 Dec 2026): verdict/rooting cards
 * and Latest headlines say "Sky Blues", never "Coventry" — "Sky
 * Blues 1–3 Brentford", "Sky Blues beaten again". Table, fixtures
 * and SEO keep Coventry/Coventry City for clarity and search. */
export function fanTeamName(name: string): string {
  return name === "Coventry City" ? "Sky Blues" : shortTeam(name);
}

/** Clean fan-voice headline: short rival names, Coventry -> Sky
 * Blues (outlet/place names protected), and no "(rumour)" bracket
 * suffix — rumours carry a RUMOUR tag beside the kicker/impact
 * instead (Kevin, 31 Dec 2026), so the headline stays clean. */
export function fanHeadline(text: string): string {
  const parked: string[] = [];
  const park = (m: string) => { parked.push(m); return `\u0001${parked.length - 1}\u0002`; };
  let out = shortTeamNamesInText(text)
    .replace(/\s*\(rumours?\)\s*$/i, "")
    .replace(/\s*\(rumors?\)\s*$/i, "")
    .replace(/\bBBC Coventry(?:\s*&\s*Warwickshire)?\b/g, park)
    .replace(/\bCoventry (?:Telegraph|Live)\b/g, park)
    .replace(/\bCoventryLive\b/g, park)
    .replace(/\bCoventry(?: City)?'s\b/g, "Sky Blues'")
    .replace(/\bCoventry(?: City)?\b/g, "Sky Blues");
  parked.forEach((m, i) => { out = out.replace(`\u0001${i}\u0002`, m); });
  return out.trim();
}

/** Join a headline's last two words with a non-breaking space so a
 * wrapped teaser headline can never leave one orphaned word alone
 * on its last line ("Fernandez", "4/6" — Kevin, 31 Dec 2026).
 * text-balance alone could not fix it: the impact chip sits inline
 * before the headline, so balancing the headline span in isolation
 * never sees the chip eating the first line. */
export function noOrphanHeadline(text: string): string {
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/);
  if (words.length < 3) return trimmed;
  return `${words.slice(0, -2).join(" ")} ${words.at(-2)}\u00a0${words.at(-1)}`;
}

/**
 * One definition of "the scrap" everywhere — simulator, rooting guide,
 * six-pointers and rival risk: the bottom nine clubs (12th–20th) in the
 * current table. Derived from the live table, never a frozen name list,
 * so it follows the season as clubs move in and out.
 */
export function scrapTeams(snap: Snapshot): string[] {
  return snap.table.filter((t) => t.pos >= 12).map((t) => t.team);
}
export function isSixPointer(snap: Snapshot, opponent: string): boolean {
  return opponent !== "Coventry City" && scrapTeams(snap).includes(opponent);
}
/**
 * Blended expected points (50% market + 50% form) are a fixtures-section
 * comparison/difficulty display only. They must not feed the headline
 * site model, simulator, pace or projections.
 */
export function blendedXPts(f: Fixture): number {
  if (f.blendedXPts != null) return f.blendedXPts;
  return f.formXPts != null ? (marketXPts(f) + f.formXPts) / 2 : marketXPts(f);
}
/** Market expected points: the model-facing figure (xPts aliases this). */
export function marketXPts(f: Fixture): number {
  return f.marketXPts ?? f.xPts ?? 0;
}
export function formXPts(f: Fixture): number | null {
  return f.formXPts ?? null;
}

export interface StatsTileRow {
  team: string; pos: number; played: number; points: number;
  gf: number; ga: number;
  xPts: number; xG: number; xGA: number;
  /** points - xPts: negative = fewer points than chances were worth. */
  diff: number;
}
export interface StatsTileModel {
  source: string; sourceUrl: string; asOf: string;
  rows: StatsTileRow[];
  /** Plain-English read, Sky Blues voice. */
  lines: string[];
}
/**
 * Expected-points tile model (Kevin, 2 Jan 2027). Bottom half
 * only: exactly 10 rows, the clubs in 11th-20th, each matching
 * the live table on played + points. Any mismatch — a result in
 * the table before stats refresh, a club moving out of the
 * bottom half, Sky Blues climbing out of it — hides the tile
 * rather than showing stale figures beside fresh ones. Display
 * only: xPts here never feeds the survival model.
 */
export function statsTileModel(snap: Snapshot): StatsTileModel | null {
  const stats = snap.stats;
  if (!stats || !Array.isArray(stats.rows) || stats.rows.length !== 10) return null;
  if (typeof stats.source !== "string" || !stats.source.trim()
    || !/^https:\/\//.test(stats.sourceUrl ?? "")
    || typeof stats.asOf !== "string" || !stats.asOf.trim()) return null;
  const rows: StatsTileRow[] = [];
  const seen = new Set<string>();
  for (const r of stats.rows) {
    const t = snap.table.find((row) => row.team === r.team);
    if (!t || seen.has(r.team) || t.pos < 11 || t.pos > 20) return null;
    if (t.played !== r.played || t.points !== r.points) return null;
    if (!Number.isInteger(r.played) || r.played < 0 || r.played > 38
      || !Number.isInteger(r.points) || r.points < 0 || r.points > 3 * r.played
      || ![t.gf, t.ga].every((n) => Number.isInteger(n) && n >= 0 && n <= 10 * r.played)
      || ![r.xPts, r.xG, r.xGA].every((n) => Number.isFinite(n) && n >= 0)
      || r.xPts > 3 * r.played || r.xG > 5 * r.played || r.xGA > 5 * r.played)
      return null;
    seen.add(r.team);
    rows.push({ team: r.team, pos: t.pos, played: r.played, points: r.points,
      gf: t.gf, ga: t.ga,
      xPts: r.xPts, xG: r.xG, xGA: r.xGA, diff: r.points - r.xPts });
  }
  // 10 unique clubs in 11th-20th is the whole bottom half; Sky
  // Blues must be one of them or there is no tile to show.
  const cov = rows.find((r) => r.team === "Coventry City");
  if (!cov) return null;
  rows.sort((a, b) => a.pos - b.pos);
  const gap = Math.abs(cov.diff);
  const lines: string[] = [gap < 0.5
    ? `Sky Blues' chances have been worth ${cov.xPts.toFixed(1)} points. They have ${cov.points}. About fair.`
    : cov.diff < 0
      ? `Sky Blues' chances have been worth ${cov.xPts.toFixed(1)} points. They have ${cov.points} — ${gap.toFixed(1)} short of that mark.`
      : `Sky Blues' chances have been worth ${cov.xPts.toFixed(1)} points. They have ${cov.points} — ${gap.toFixed(1)} more than that mark. That edge may not last.`];
  const below = rows.filter((r) => r.pos > cov.pos)
    .sort((a, b) => b.xPts - a.xPts);
  const bestBelow = below[0];
  if (bestBelow && bestBelow.xPts > cov.xPts + 1) {
    lines.push(`${shortTeam(bestBelow.team)} below are the warning: chances worth ${bestBelow.xPts.toFixed(1)} points, ${bestBelow.points} taken. If they start finishing, the gap closes fast.`);
  } else if (bestBelow) {
    lines.push(`No one below Sky Blues is hiding much. ${shortTeam(bestBelow.team)} have the strongest numbers there, worth ${bestBelow.xPts.toFixed(1)} points.`);
  }
  return { source: stats.source, sourceUrl: stats.sourceUrl, asOf: stats.asOf, rows, lines };
}

export type StatsSortKey = "points" | "xPts" | "gf" | "xG" | "ga" | "xGA" | "diff";
export type StatsSortDirection = "ascending" | "descending";

/**
 * Sort the Stats tile by one numeric column (Kevin, 2 Jan 2027).
 * Team is deliberately not a sort key. League position breaks
 * every tie, so equal figures keep table order in both directions
 * and the displayed position numbers stay meaningful.
 */
export function sortStatsRows(
  rows: StatsTileRow[],
  key: StatsSortKey,
  direction: StatsSortDirection,
): StatsTileRow[] {
  const sign = direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) =>
    sign * (a[key] - b[key]) || a.pos - b.pos);
}

/**
 * Fixture bookmaker prices are always shown fractional (UK convention),
 * whatever format the refresh stored. Decimal prices in an odds note
 * (e.g. "Bookies: us 4.82, Chelsea 1.75") are converted at display time
 * to the nearest standard fractional price; the stored data is untouched.
 * Already-fractional prices ("17/2") pass through unchanged. Display
 * labels are normalised too: we are "Sky Blues" in this club-name
 * list (Kevin, 31 Dec 2026: "Us" reads ambiguous beside club
 * names; sentences keep us/we) and the draw outcome is
 * capitalised ("Draw"), matching the opponent name.
 */
export const FRACTIONAL_LADDER: [number, number][] = [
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
export function decimalToFractional(decimal: number): string {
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
export function formatOddsNote(note: string): string {
  return shortTeamNamesInText(note)
    .replace(/\b\d+\.\d+\b/g, (token) => decimalToFractional(Number(token)))
    .replace(/\b(?:us|coventry(?: city)?)\b/gi, "Sky Blues")
    .replace(/\bdraw\b/gi, "Draw");
}
/** Fixture prices always show all three outcomes: Sky Blues, Draw, opponent.
 * A partial price set is hidden rather than shown as if complete
 * (Kevin, 27 Dec 2026: Brentford card had no Coventry win price);
 * the validator/merge guard stops partial sets being published. */
export function formatFixtureOdds(f: Fixture): string | null {
  if (!f.oddsNote) return null;
  const note = formatOddsNote(f.oddsNote).replace(/^Bookies:\s*/i, "");
  const parts = note.split(",").map((x) => x.trim()).filter(Boolean);
  const price = (label: RegExp) => parts.find((x) => label.test(x))?.match(/\d+\/\d+$/)?.[0];
  const us = price(/^(?:Sky Blues|Us)\b/i);
  const draw = price(/^Draw\b/i) ?? (f.drawOdds ? formatOddsNote(f.drawOdds).match(/^\d+\/\d+$/)?.[0] : undefined);
  const opponent = parts.find((x) => !/^(Sky Blues|Us|Draw)\b/i.test(x) && /\d+\/\d+$/.test(x));
  if (!us || !draw || !opponent) return null;
  return `Bookies: Sky Blues ${us}, Draw ${draw}, ${opponent}`;
}

export const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7,
  sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
};

/** Parses '20 Dec 2026' / '21 December 2026' (month-only dates count as the 1st). */
export function parseDateLabel(label: string): number | null {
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

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5, sat: 6, saturday: 6,
};

/**
 * "What matters…" wording from the round's actual fixture dates.
 * A normal Fri–Mon round is a weekend; a Tue–Thu round is midweek;
 * anything mixed, shoulder-only or unparseable falls back to the
 * neutral "matchweek" rather than guessing.
 */
export function matchweekTiming(
  fixtures: { date: string }[] | undefined | null,
): { title: string; nav: string } {
  let weekend = 0; // Sat/Sun
  let shoulder = 0; // Fri/Mon — part of a weekend round
  let midweek = 0; // Tue/Wed/Thu
  for (const f of fixtures ?? []) {
    const label = (f.date ?? "").trim();
    let day: number | undefined;
    const iso = label.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const named = label.match(/^([A-Za-z]+)\b/);
    if (iso) day = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))).getUTCDay();
    else if (named) day = WEEKDAYS[(named[1] ?? "").toLowerCase()];
    if (day === undefined) {
      const parsed = parseDateLabel(label);
      if (parsed !== null) day = new Date(parsed).getUTCDay();
    }
    if (day === undefined) continue;
    if (day === 0 || day === 6) weekend++;
    else if (day === 1 || day === 5) shoulder++;
    else midweek++;
  }
  if (midweek > 0 && weekend + shoulder === 0)
    return { title: "What matters in midweek", nav: "Midweek" };
  if (weekend > 0 && midweek === 0)
    return { title: "What matters this weekend", nav: "Weekend" };
  return { title: "What matters this matchweek", nav: "Matchweek" };
}

/**
 * Who we root for, and how a result grades (Kevin, 31 Dec 2026).
 *
 * A rooting rival is a club below us (keep them below us — three of
 * them have to finish there) or a club above us within six points
 * (two wins: still catchable, still a threat). A club further above
 * is no threat however the bottom-nine "scrap" label reads:
 * Bournemouth were 10th and ten clear of us after MW18, so Palace
 * losing to them was simply good for us, never "wanted a draw".
 *
 * Wanted follows one rule, in order: minimise points for clubs below
 * us first, then for threats above us. Below v above-threat: back
 * the side above (Man Utd below us v Sunderland above us — wanted
 * Sunderland, so a Utd win that leapfrogs us hurts, it is not half
 * a favour). Below v no-threat: back the no-threat side. Threat v
 * no-threat: back the no-threat side and drag the threat down.
 * Both below or both threats above: back the draw. Neither: no dog.
 *
 * Post-round verdict: green when we got what we wanted, red when the
 * opposite winner happened, yellow for neutral — a draw when we
 * wanted a winner, or a winner when we wanted a draw (one rival
 * still dropped points). Coventry's own game is win green / draw
 * yellow / defeat red. Wanted is a pre-round judgement: for a played
 * fixture it is derived from the reconstructed pre-round table
 * (round scores subtracted back out), so a stored `wanted` captured
 * wrong by extraction — MW18 stored "draw" for both games above —
 * can never make the label and the grade disagree.
 */
export type ResultImpact = "helps" | "neutral" | "hurts";
export type WantedOutcome = "home" | "draw" | "away" | "none";
export type RootingSide = "below" | "above-threat" | "none";
/** Above us within this many points = still a rooting threat. */
export const ROOTING_THREAT_GAP = 6;
export interface RootingRow { team: string; pos: number; points: number; gd?: number; gf?: number }

export function rootingSide(row: RootingRow | undefined, cov: RootingRow | undefined): RootingSide {
  if (!row || !cov || row.team === "Coventry City") return "none";
  if (row.points < cov.points || (row.points === cov.points && row.pos > cov.pos)) return "below";
  if (row.points - cov.points <= ROOTING_THREAT_GAP) return "above-threat";
  return "none";
}
export function rootingWanted(home: string, away: string, table: readonly RootingRow[]): WantedOutcome {
  if (home === "Coventry City") return "home";
  if (away === "Coventry City") return "away";
  const cov = table.find((t) => t.team === "Coventry City");
  const homeSide = rootingSide(table.find((t) => t.team === home), cov);
  const awaySide = rootingSide(table.find((t) => t.team === away), cov);
  if (homeSide === "none" && awaySide === "none") return "none";
  if (homeSide === "below" && awaySide === "below") return "draw";
  if (homeSide === "above-threat" && awaySide === "above-threat") return "draw";
  if (homeSide === "below") return "away";
  if (awaySide === "below") return "home";
  // One threat above, one no-threat: back the no-threat side.
  return homeSide === "above-threat" ? "away" : "home";
}
/** Table as it stood before this round: played scores subtracted. */
export function preRoundTable(
  table: readonly RootingRow[],
  roundFixtures: readonly WeekendFixture[],
): RootingRow[] {
  const rows = table.map((t) => ({ ...t }));
  const byTeam = new Map(rows.map((t) => [t.team, t]));
  for (const f of roundFixtures) {
    if (f.homeGoals == null || f.awayGoals == null) continue;
    const home = byTeam.get(f.home);
    const away = byTeam.get(f.away);
    if (home) {
      home.points -= f.homeGoals > f.awayGoals ? 3 : f.homeGoals === f.awayGoals ? 1 : 0;
      if (home.gd != null) home.gd -= f.homeGoals - f.awayGoals;
      if (home.gf != null) home.gf -= f.homeGoals;
    }
    if (away) {
      away.points -= f.awayGoals > f.homeGoals ? 3 : f.homeGoals === f.awayGoals ? 1 : 0;
      if (away.gd != null) away.gd -= f.awayGoals - f.homeGoals;
      if (away.gf != null) away.gf -= f.awayGoals;
    }
  }
  rows.sort((a, b) => b.points - a.points || (b.gd ?? 0) - (a.gd ?? 0) || (b.gf ?? 0) - (a.gf ?? 0));
  rows.forEach((t, i) => { t.pos = i + 1; });
  return rows;
}
/**
 * The wanted outcome a verdict card should show. Played fixture with
 * the round known: derived from the pre-round table (see above).
 * Otherwise the stored capture, falling back to the current table.
 */
export function effectiveWanted(
  f: WeekendFixture,
  table?: readonly RootingRow[],
  roundFixtures?: readonly WeekendFixture[],
): WantedOutcome {
  if (f.home === "Coventry City") return "home";
  if (f.away === "Coventry City") return "away";
  if (table?.length && f.homeGoals != null && f.awayGoals != null)
    return rootingWanted(f.home, f.away, preRoundTable(table, roundFixtures ?? [f]));
  if (f.wanted) return f.wanted;
  return table?.length ? rootingWanted(f.home, f.away, table) : "none";
}

/** Rotating pill labels by outcome (Kevin's picks, 23 Dec 2026).
 * Rotation counts occurrences within the same outcome, so a panel
 * never repeats a label until that outcome's list is exhausted. */
export const RESULT_OUTCOME_LABELS: Record<ResultImpact, readonly string[]> = {
  helps: ["Got it", "Lovely", "Perfect", "Job done", "Get in", "Beautiful", "Buzzing", "Magic", "Dreamland", "Yes!"],
  neutral: ["Could've been worse", "No harm done", "Fair enough", "We'll take it", "Not fatal", "Damage limited", "Still breathing", "No disaster", "Half a favour", "Not the worst"],
  hurts: ["Hurt us", "Backfired", "Annoying", "Bad news", "Ouch", "Gut punch", "Sickener", "Painful", "Nightmare", "Ugh"],
};
export function resultOutcomeLabel(impact: ResultImpact, occurrence: number, seed = 0): string {
  // Seed (the matchweek) shifts where rotation starts each round, so
  // the first helped/hurt tile is not "Got it"/"Hurt us" every week
  // (Kevin, 26 Dec 2026: more hyped variety, vary all three lists).
  const labels = RESULT_OUTCOME_LABELS[impact];
  const label = labels[Math.abs(Math.trunc(occurrence) + Math.trunc(seed)) % labels.length];
  return impact === "helps" ? `${label} \u2713` : impact === "hurts" ? `${label} \u2717` : label;
}
/** Whole-percent display (UI17 #17): hero/rivals round, Method keeps 1dp. */
export function pctWhole(value: number | null | undefined): string {
  return value == null ? "\u2013\u2013%" : `${Math.round(value)}%`;
}
/** Frequency framing (UI17 #6): "~6 in 10 seasons like this, we stay up". */
export function frequencyLine(survivalPct: number): string {
  const n = Math.min(10, Math.max(0, Math.round(survivalPct / 10)));
  return `~${n} in 10 seasons like this, we stay up`;
}
/**
 * Rooting-guide order by swing (UI17 #13), not kick-off: our game
 * first, then scrap-v-scrap, then games involving the rivals closest
 * to us / the drop, then the rest. Stable for equal scores.
 *
 * Frozen once set (Kevin, 26 Dec 2026): when every fixture carries a
 * stored `rank` (assigned by the merge when the round first becomes
 * current, from the table at that point), that order is used as-is —
 * results landing mid-round change the table, and recomputing swing
 * from the new table reshuffled #2/#3 on Boxing Day. The swing score
 * is only for a round with no ranks yet (e.g. the next round preview
 * before it becomes current).
 */
export function rootingSwingScore(
  f: WeekendFixture,
  table: { team: string; pos: number; points: number }[],
): number {
  const cov = table.find((t) => t.team === "Coventry City");
  if (!cov) return 0;
  if (f.home === "Coventry City" || f.away === "Coventry City") return 1000;
  // Rooting rivals only (below us, or above within six): a club ten
  // clear adds no swing however the bottom-nine label reads.
  let score = 0;
  let rivals = 0;
  for (const team of [f.home, f.away]) {
    const row = table.find((t) => t.team === team);
    if (!row || rootingSide(row, cov) === "none") continue;
    rivals++;
    score += 100 - Math.abs(row.points - cov.points) * 8 - Math.abs(row.pos - 18) * 4;
    if (row.pos >= 18) score += 30;
  }
  if (rivals === 2) score += 120;
  return score;
}
export function sortRootingFixtures<T extends WeekendFixture>(
  fixtures: readonly T[],
  table: { team: string; pos: number; points: number }[],
): T[] {
  // Frozen ranks win over the live table, always (see above). A
  // partial set of ranks is not trusted: fall back to swing for all,
  // rather than mixing two orderings.
  if (fixtures.length && fixtures.every((f) => Number.isInteger(f.rank) && (f.rank ?? 0) > 0))
    return fixtures
      .map((f, i) => ({ f, i }))
      .sort((a, b) => (a.f.rank ?? 0) - (b.f.rank ?? 0) || a.i - b.i)
      .map((x) => x.f);
  return fixtures
    .map((f, i) => ({ f, i, score: rootingSwingScore(f, table) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((x) => x.f);
}
export function resultImpact(
  f: WeekendFixture,
  table?: readonly RootingRow[],
  roundFixtures?: readonly WeekendFixture[],
): ResultImpact | null {
  if (f.homeGoals == null || f.awayGoals == null) return null;
  const outcome = f.homeGoals > f.awayGoals ? "home" : f.homeGoals < f.awayGoals ? "away" : "draw";
  if (f.home === "Coventry City" || f.away === "Coventry City") {
    const ours = f.home === "Coventry City" ? "home" : "away";
    return outcome === ours ? "helps" : outcome === "draw" ? "neutral" : "hurts";
  }
  const wanted = effectiveWanted(f, table, roundFixtures);
  if (wanted === "none") return "neutral";
  if (outcome === wanted) return "helps";
  if (outcome === "draw" || wanted === "draw") return "neutral";
  return "hurts";
}

/**
 * Whole-round verdict headline (Kevin, 31 Dec 2026): Coventry's own
 * result leads, the cushion movement qualifies it — never "Good
 * round for us" after a defeat, however kind the other results
 * were. MW18: lost 1–3 to Brentford, cushion held at three, so
 * "Could've been worse. Beaten, but the cushion held." The
 * helped/could've-been-worse/hurt counts sit under the headline;
 * they only decide it when Coventry did not play in the round.
 */
export function roundVerdictHeadline(args: {
  fixtures: readonly WeekendFixture[];
  cushionBefore?: number | null;
  cushionAfter?: number | null;
  table?: readonly RootingRow[];
}): string {
  const { fixtures, cushionBefore, cushionAfter, table } = args;
  const ours = fixtures.find(
    (f) => (f.home === "Coventry City" || f.away === "Coventry City")
      && f.homeGoals != null && f.awayGoals != null,
  );
  const delta = cushionBefore != null && cushionAfter != null
    ? Math.sign(cushionAfter - cushionBefore) : null;
  if (ours) {
    const ourGoals = ours.home === "Coventry City" ? ours.homeGoals! : ours.awayGoals!;
    const oppGoals = ours.home === "Coventry City" ? ours.awayGoals! : ours.homeGoals!;
    if (ourGoals > oppGoals) {
      if (delta != null && delta < 0) return "We won, but ground lost below us.";
      return delta != null && delta > 0 ? "Great round for us." : "Good round for us.";
    }
    if (ourGoals === oppGoals) {
      if (delta != null && delta > 0) return "Good round for us.";
      if (delta != null && delta < 0) return "We drew, but ground lost below us.";
      return cushionAfter != null && cushionAfter <= 0
        ? "A point, but still in the drop." : "A point, and no ground lost.";
    }
    if (delta != null && delta > 0) return "Beaten, but the cushion still grew.";
    if (delta != null && delta < 0) return "Rough round for us.";
    return cushionAfter != null && cushionAfter <= 0
      ? "Beaten, and no ground made up."
      : "Could've been worse. Beaten, but the cushion held.";
  }
  const impacts = fixtures.map((f) => resultImpact(f, table, fixtures));
  const helps = impacts.filter((i) => i === "helps").length;
  const hurts = impacts.filter((i) => i === "hurts").length;
  return helps > hurts ? "Good round for us." : hurts > helps ? "Rough round for us." : "Mixed round for us.";
}

/**
 * Specific Weekend result line (Kevin, 27 Dec 2026): the card already
 * carries a WANTED · PAINFUL/NIGHTMARE label, so the description must
 * say what actually changed — never the generic "That hurts us." /
 * "That helps us." fallback, and never a stored tail like
 * "— hurts." repeating the label. Stored verdicts are cleaned;
 * missing/generic ones are derived from the score + live table
 * (position and gap to us), in fan voice.
 */
const GENERIC_WEEKEND_VERDICT =
  /^(that\s+)?(helps|hurts)(\s+us)?\.?$|^could have been worse( for us)?\.?$/i;
export function cleanWeekendVerdict(verdict: string | null | undefined): string | null {
  if (typeof verdict !== "string") return null;
  const cleaned = verdict
    .trim()
    .replace(/\s*[—–-]\s*(that\s+)?(helps|hurts)(\s+us)?\.?$/i, "")
    .trim();
  if (!cleaned || GENERIC_WEEKEND_VERDICT.test(cleaned)) return null;
  return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

/** Deterministic copy variants (Kevin, 31 Dec 2026): same outcome
 * template repeated down the panel read robotic. Variant is seeded
 * by fixture position in the round (adjacent cards always differ)
 * or fixture names standalone — stable across renders, no flicker. */
export function verdictVariant<T>(category: string, variants: readonly T[], f: WeekendFixture, roundFixtures?: readonly WeekendFixture[]): T {
  const found = roundFixtures?.findIndex((x) => x.home === f.home && x.away === f.away) ?? -1;
  // Panel order is frozen rank, not array order — seed by rank so
  // adjacent cards on screen differ.
  const pos = f.rank != null && f.rank > 0 ? f.rank - 1 : found;
  let seed = 0;
  const key = pos >= 0 ? category : `${category}|${f.home}|${f.away}`;
  for (const ch of key) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return variants[(seed + (pos >= 0 ? pos : 0)) % variants.length]!;
}
export function weekendResultVerdict(
  f: WeekendFixture,
  table: { team: string; pos: number; points: number }[],
  cushionAfter?: number | null,
  roundFixtures?: readonly WeekendFixture[],
  cushionBefore?: number | null,
): string {
  const stored = cleanWeekendVerdict(f.verdict);
  if (stored) return stored;
  const cov = table.find((t) => t.team === "Coventry City");
  const words = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  const gapWord = (n: number) => words[Math.abs(n)] ?? `${Math.abs(n)}`;
  const gapLine = (row: { team: string; pos: number; points: number }) => {
    if (!cov) return `${shortTeam(row.team)} ${ordinal(row.pos)} on ${row.points} pts.`;
    const gap = cov.points - row.points;
    if (gap === 0) return `${shortTeam(row.team)} level with us, ${ordinal(row.pos)}.`;
    return gap > 0
      ? `${shortTeam(row.team)} ${ordinal(row.pos)}, ${gapWord(gap)} behind us.`
      : `${shortTeam(row.team)} ${ordinal(row.pos)}, ${gapWord(gap)} ahead of us.`;
  };
  if (f.homeGoals == null || f.awayGoals == null) return "Still to play.";
  const ours = f.home === "Coventry City" || f.away === "Coventry City";
  if (ours && cov) {
    const opp = shortTeam(f.home === "Coventry City" ? f.away : f.home);
    const ourGoals = f.home === "Coventry City" ? f.homeGoals : f.awayGoals;
    const oppGoals = f.home === "Coventry City" ? f.awayGoals : f.homeGoals;
    if (ourGoals > oppGoals)
      return `We take the points. ${ordinal(cov.pos)} on ${cov.points} points.`;
    if (ourGoals === oppGoals)
      return `A point apiece. ${ordinal(cov.pos)} on ${cov.points} points.`;
    if (cushionAfter != null && cushionAfter > 0) {
      // Direction only when known: MW18's cushion held at three, it
      // did not go "down to three" (Kevin, 31 Dec 2026).
      const move = cushionBefore == null ? "at"
        : cushionAfter < cushionBefore ? "down to"
        : cushionAfter > cushionBefore ? "up to" : "held at";
      return `${opp} too strong. Cushion ${move} ${gapWord(cushionAfter)}.`;
    }
    return `${opp} too strong. ${ordinal(cov.pos)} on ${cov.points} points.`;
  }
  const homeRow = table.find((t) => t.team === f.home);
  const awayRow = table.find((t) => t.team === f.away);
  const impact = resultImpact(f, table, roundFixtures) ?? "neutral";
  if (f.homeGoals === f.awayGoals) {
    const lower = [homeRow, awayRow]
      .filter((r): r is NonNullable<typeof r> => !!r && r.team !== "Coventry City")
      .sort((a, b) => b.pos - a.pos)[0];
    const drawLine = verdictVariant("draw", [
      "Both drop two points.",
      "A point each — neither side escapes.",
      "Honours even, ground lost for both.",
      "Stalemate. Two points dropped apiece.",
    ], f, roundFixtures);
    return lower ? `${drawLine} ${gapLine(lower)}` : drawLine;
  }
  const winner = f.homeGoals > f.awayGoals ? homeRow : awayRow;
  const loser = f.homeGoals > f.awayGoals ? awayRow : homeRow;
  // Trade-off copy (Kevin, 31 Dec 2026): when the round is known,
  // say which side of the wanted outcome we landed on and what the
  // consolation / price is, so label, grade and line all agree.
  if (roundFixtures && winner && loser && cov) {
    const pre = preRoundTable(table, roundFixtures);
    const preCov = pre.find((t) => t.team === "Coventry City");
    const winnerSide = rootingSide(pre.find((t) => t.team === winner.team), preCov);
    const loserSide = rootingSide(pre.find((t) => t.team === loser.team), preCov);
    const w = shortTeam(winner.team);
    const l = shortTeam(loser.team);
    if (loserSide === "below" && winnerSide === "none")
      return verdictVariant("below-none", [
        `${l} stay below us. ${w} pulling away costs us nothing.`,
        `${l} get nothing — exactly what we wanted.`,
        `No help for ${l}. ${w} were never our problem.`,
        `${l} stay in the mire. Perfect for us.`,
      ], f, roundFixtures);
    if (loserSide === "below" && winnerSide === "above-threat")
      return verdictVariant("below-threat", [
        `${l} stay below us. ${w} pulling away is the price.`,
        `${l} get nothing, though ${w} edge further clear.`,
        `Main thing: ${l} stay below us. ${w} gain is the trade-off.`,
      ], f, roundFixtures);
    if (winnerSide === "below" && loserSide !== "below")
      return winner.pos < cov.pos
        ? verdictVariant("below-jump", [
            `${w} jump above us. ${l} getting nothing is no consolation.`,
            `${w} leapfrog us — that one stings.`,
            `Bad one: ${w} climb past us.`,
          ], f, roundFixtures)
        : verdictVariant("below-close", [
            `${w} close in on us. ${l} getting nothing barely helps.`,
            `${w} gain ground on us. Not what we needed.`,
            `Pressure from below: ${w} win.`,
          ], f, roundFixtures);
    if (winnerSide === "below" && loserSide === "below")
      return verdictVariant("both-below", [
        `${w} take the points, but ${l} stay below us.`,
        `Mixed bag: ${w} win, ${l} get nothing.`,
        `${l} stay down there, even if ${w} gain.`,
      ], f, roundFixtures);
    if (winnerSide === "above-threat" && loserSide === "above-threat")
      return verdictVariant("both-threat", [
        `${w} pull away, but ${l} stay in reach.`,
        `${l} stay catchable, even as ${w} gain.`,
        `One escapes a bit, one stays in range: ${l}.`,
      ], f, roundFixtures);
    if (winnerSide === "none" && loserSide === "above-threat")
      return verdictVariant("none-threat", [
        `${l} drop points and stay in reach. ${gapLine(loser)}`,
        `${l} slip up — still catchable. ${gapLine(loser)}`,
        `Good news: ${l} lose. ${gapLine(loser)}`,
      ], f, roundFixtures);
  }
  // Helps: the rival we wanted beaten stayed down — name them.
  // Hurts/neutral: the winner is the threat closing in — name them.
  const focus = impact === "helps" ? loser : winner;
  if (focus) return gapLine(focus);
  const winnerName = shortTeam(f.homeGoals > f.awayGoals ? f.home : f.away);
  return `${winnerName} take the points.`;
}

/**
 * Which face the matchweek panel shows. Before/during the round:
 * rooting guide, with played fixtures flipped to score + verdict as
 * soon as their score lands (partial round). Once every fixture has
 * a score: results verdicts,
 * held until halfway to the next round (`flipsAt`, or the midpoint
 * between the last kick-off +2h and the next round's first kick-off),
 * then the next round's rooting guide. No next round known: results
 * stay up rather than blanking the panel.
 */
/** Partial round (Kevin, 26 Dec 2026): some scores in, some still to
 * play. Played cards must show score + verdict immediately; only the
 * pending cards keep their BACK rooting label. */
export function weekendProgress(
  fixtures: readonly WeekendFixture[] | undefined | null,
  table?: readonly RootingRow[],
) {
  const all = fixtures ?? [];
  const played = all.filter((f) => f.homeGoals != null && f.awayGoals != null);
  const impacts = played.map((f) => resultImpact(f, table, all));
  return {
    played: played.length,
    pending: all.length - played.length,
    partial: played.length > 0 && played.length < all.length,
    helps: impacts.filter((i) => i === "helps").length,
    neutral: impacts.filter((i) => i === "neutral").length,
    hurts: impacts.filter((i) => i === "hurts").length,
  };
}
/** Fan-voice cushion line for a partial round (Kevin, 27 Dec 2026):
 * "Three clear for now · Two games still to play." — never analyst
 * shorthand like "Cushion +4 ↓ +3 so far". */
export function weekendCushionLine(cushion: number, pending: number): string {
  const words = ["No points", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  const gap = words[Math.abs(cushion)] ?? `${Math.abs(cushion)}`;
  const clear = cushion > 0 ? `${gap} clear for now`
    : cushion === 0 ? "Level with the drop for now"
    : `${gap} short of safety for now`;
  const games = pending === 1 ? "One game" : `${words[pending] ?? pending} games`;
  return pending > 0 ? `${clear} · ${games} still to play.` : `${clear.replace(/ for now$/, "")}.`;
}
/**
 * Dynamic post-results (Kevin, 26 Dec 2026): once Coventry's weekend
 * fixture has a score, it is no longer "next" — even if the hourly
 * refresh has not rolled fixtures[0] on yet. Hero verdict, hero
 * next-fixture tile and share card all read through this, so none of
 * them can say "Chelsea, you're next" after Chelsea have been played.
 */
export function playedCoventryWeekendFixture(
  weekend: WeekendRound | undefined | null,
): WeekendFixture | undefined {
  return weekend?.fixtures.find(
    (f) => (f.home === "Coventry City" || f.away === "Coventry City")
      && f.homeGoals != null && f.awayGoals != null,
  );
}
export function effectiveNextFixture(
  fixtures: readonly Fixture[],
  weekend: WeekendRound | undefined | null,
): Fixture | undefined {
  const played = playedCoventryWeekendFixture(weekend);
  if (!played) return fixtures[0];
  const playedOpponent = played.home === "Coventry City" ? played.away : played.home;
  return fixtures.find((f) => f.opponent !== playedOpponent || f.matchweek > (weekend?.matchweek ?? 0))
    ?? fixtures[1];
}
/**
 * Hero gameweek focus (Kevin, 27 Dec 2026): the current round owns
 * the hero until every stored fixture in that round is full-time
 * (scores in data include FPL provisional full-times) or officially
 * postponed, and then for 24 hours after round completion
 * (Kevin, 27 Dec 2026; earlier at halfway if the next Coventry
 * kick-off is within 48 hours) — only then does
 * the next opponent take over. Hero tile,
 * verdict and share card all read this one state machine, so they
 * cannot disagree; simulator/fixtures keep using the next unplayed
 * Coventry game. Delayed/abandoned games and stale missing scores
 * keep the round live — never guess a rollover.
 */
export type HeroFocusPhase =
  | "upcoming" | "matchday" | "live" | "result-pending"
  | "round-live" | "round-complete" | "season-complete";
export interface HeroGameweekFocus {
  phase: HeroFocusPhase;
  matchweek?: number;
  /** Fixture the hero tile/verdict/share card should feature. */
  fixture?: Fixture;
  opponent?: string;
  venue?: "H" | "A";
  date?: string;
  kickoff?: string;
  roundComplete: boolean;
  /** Rollover flip instant (ms) when round is complete. */
  flipsAtMs?: number;
  /** Stored round fixtures still awaiting a score/postponement. */
  remaining: number;
  result?: {
    coventryGoals: number; opponentGoals: number;
    outcome: Result; scoreLabel: string;
    /** "Possession 28–72% · Shots 11–13 · On target 4–4"
     * (us first), or undefined when no sourced stats stored. */
    statsLine?: string;
  };
  tileLabel: string;
  tileNote?: string;
}
export function weekendFixtureSettled(f: WeekendFixture): boolean {
  return (f.homeGoals != null && f.awayGoals != null) || f.status === "postponed";
}
export function heroGameweekFocus(args: {
  fixtures: readonly Fixture[];
  weekend?: WeekendRound | null;
  gamesLeft: number;
  nowMs?: number;
}): HeroGameweekFocus {
  const nowMs = args.nowMs ?? Date.now();
  const round = args.weekend?.fixtures ?? [];
  const covFixture = round.find((f) => f.home === "Coventry City" || f.away === "Coventry City");
  const remaining = round.filter((f) => !weekendFixtureSettled(f)).length;
  const roundComplete = round.length > 0 && remaining === 0;
  const nextFixture = effectiveNextFixture(args.fixtures, args.weekend);
  const fixtureFor = (wf: WeekendFixture): Fixture => {
    const opponent = wf.home === "Coventry City" ? wf.away : wf.home;
    return args.fixtures.find((f) => f.matchweek === args.weekend?.matchweek && f.opponent === opponent)
      ?? args.fixtures.find((f) => f.opponent === opponent)
      ?? { matchweek: args.weekend?.matchweek ?? 0, date: wf.date, kickoff: wf.kickoff,
           opponent, venue: wf.home === "Coventry City" ? "H" : "A", fdr: 3 };
  };
  const base = (fixture: Fixture | undefined) => ({
    matchweek: args.weekend?.matchweek, fixture,
    opponent: fixture?.opponent, venue: fixture?.venue,
    date: fixture?.date, kickoff: fixture?.kickoff,
    roundComplete, remaining,
  });
  // Final day / season done: no next opponent to roll to.
  if (args.gamesLeft <= 0 || (!nextFixture && !covFixture)) {
    const fixture = covFixture ? fixtureFor(covFixture) : undefined;
    const result = covFixture?.homeGoals != null && covFixture.awayGoals != null
      ? coventryResult(covFixture) : undefined;
    return { ...base(fixture), phase: "season-complete", result,
      tileLabel: result ? "Full time" : "Season complete" };
  }
  // Coventry result in, round still live: stay on this round.
  if (covFixture && covFixture.homeGoals != null && covFixture.awayGoals != null && !roundComplete) {
    const fixture = fixtureFor(covFixture);
    const result = coventryResult(covFixture);
    return { ...base(fixture), phase: "round-live", result,
      tileLabel: "Full time" };
  }
  // Round complete (or Coventry game postponed and nothing else
  // unsettled): hero holds the current-round result for 24 hours
  // after round completion (halfway if next kick-off within 48h), then the
  // next opponent owns it (Kevin, 27 Dec 2026). Completion time is
  // the last settled fixture's scheduled end (kick-off + 2h15; a
  // postponed game settles at its scheduled slot unless flipsAt is
  // stored). Client clock flips it — no publish needed for the flip.
  if (roundComplete || covFixture?.status === "postponed") {
    const fixture = args.fixtures.find((f) => f.matchweek > (args.weekend?.matchweek ?? 0))
      ?? (covFixture?.status === "postponed" ? undefined : nextFixture);
    if (!fixture) {
      return { ...base(undefined), phase: "season-complete",
        tileLabel: "Season complete" };
    }
    const nextKo = kickoffMs(fixture.date, fixture.kickoff, nowMs);
    const settledEnds = round.map((f) => {
      const ko = f.kickoffAt ? Date.parse(f.kickoffAt) : kickoffMs(f.date, f.kickoff, nowMs);
      return ko != null && Number.isFinite(ko) ? ko + 2.25 * 3_600_000 : null;
    }).filter((v): v is number => v != null);
    const roundEnd = settledEnds.length ? Math.max(...settledEnds) : undefined;
    // Final rule: +24h, but congestion guard rolls at halfway when
    // next kick-off is within 48h so build-up/matchday is not missed.
    const flipsAtMs = roundEnd == null ? undefined
      : nextKo != null && nextKo - roundEnd < 48 * 3_600_000
        ? (roundEnd + nextKo) / 2
        : roundEnd + 24 * 3_600_000;
    if (covFixture?.homeGoals != null && covFixture.awayGoals != null
        && flipsAtMs != null && nowMs < flipsAtMs) {
      const result = coventryResult(covFixture);
      return { ...base(fixtureFor(covFixture)), phase: "round-complete", result, flipsAtMs,
        tileLabel: "Full time" };
    }
    const cd = countdownState(fixture.date, fixture.kickoff, nowMs);
    return { ...base(fixture), matchweek: fixture.matchweek, flipsAtMs,
      phase: cd?.phase === "matchday" ? "matchday" : cd?.phase === "live" ? "live"
        : cd?.phase === "pending" ? "result-pending" : "upcoming",
      tileLabel: `Next · ${fixture.venue === "H" ? "home" : "away"}` };
  }
  // Before/during Coventry's game in the current round (or no round
  // data yet: fall back to the next fixture, never blank).
  const fixture = covFixture ? fixtureFor(covFixture) : nextFixture;
  const cd = fixture ? countdownState(fixture.date, fixture.kickoff, nowMs) : null;
  return { ...base(fixture), matchweek: fixture?.matchweek ?? args.weekend?.matchweek,
    phase: cd?.phase === "matchday" ? "matchday" : cd?.phase === "live" ? "live"
      : cd?.phase === "pending" ? "result-pending" : "upcoming",
    tileLabel: fixture ? `Next · ${fixture.venue === "H" ? "home" : "away"}` : "Next" };
}
/** Hero match-stats line (Kevin, 28 Dec 2026): possession,
 * shots, on target, plus xG when both figures and their source
 * are present and sane (2 Jan 2027). Sky Blues first, to match
 * the score. Undefined unless the core figures are sane; a
 * partial or insane xG pair is dropped, never shown half-way. */
export function matchStatsLine(f: WeekendFixture): string | undefined {
  const m = f.matchStats;
  if (!m) return undefined;
  const nums = [m.homePossession, m.awayPossession, m.homeShots,
    m.awayShots, m.homeShotsOnTarget, m.awayShotsOnTarget];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return undefined;
  if (m.homePossession < 0 || m.homePossession > 100
    || m.awayPossession < 0 || m.awayPossession > 100) return undefined;
  if (Math.abs(m.homePossession + m.awayPossession - 100) > 2) return undefined;
  if ([m.homeShots, m.awayShots, m.homeShotsOnTarget, m.awayShotsOnTarget]
    .some((n) => !Number.isInteger(n) || n < 0 || n > 60)) return undefined;
  if (m.homeShotsOnTarget > m.homeShots || m.awayShotsOnTarget > m.awayShots)
    return undefined;
  const home = f.home === "Coventry City";
  const [poss, oppPoss, shots, oppShots, on, oppOn] = home
    ? [m.homePossession, m.awayPossession, m.homeShots, m.awayShots, m.homeShotsOnTarget, m.awayShotsOnTarget]
    : [m.awayPossession, m.homePossession, m.awayShots, m.homeShots, m.awayShotsOnTarget, m.homeShotsOnTarget];
  const xgSane = [m.homeXg, m.awayXg].every(
    (n) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 10)
    && typeof m.xgSource === "string" && m.xgSource.trim() !== "";
  const [xg, oppXg] = home ? [m.homeXg, m.awayXg] : [m.awayXg, m.homeXg];
  const xgPart = xgSane && xg != null && oppXg != null
    ? ` \u00b7 xG ${xg.toFixed(2)}\u2013${oppXg.toFixed(2)}` : "";
  return `Possession ${Math.round(poss)}\u2013${Math.round(oppPoss)}%\nShots ${shots}\u2013${oppShots} \u00b7 On\u00a0target\u00a0${on}\u2013${oppOn}${xgPart}`;
}
function coventryResult(f: WeekendFixture) {
  const home = f.home === "Coventry City";
  const coventryGoals = home ? f.homeGoals! : f.awayGoals!;
  const opponentGoals = home ? f.awayGoals! : f.homeGoals!;
  const outcome: Result = coventryGoals > opponentGoals ? "W"
    : coventryGoals === opponentGoals ? "D" : "L";
  return { coventryGoals, opponentGoals, outcome,
    scoreLabel: `Coventry ${coventryGoals}–${opponentGoals} ${shortTeam(home ? f.away : f.home)}`,
    statsLine: matchStatsLine(f) };
}
export type MatchweekPhase = "upcoming" | "results" | "next";
export function matchweekPhase(
  weekend: WeekendRound | undefined | null,
  nowMs: number,
): MatchweekPhase {
  const fixtures = weekend?.fixtures ?? [];
  if (!fixtures.length || fixtures.some((f) => f.homeGoals == null || f.awayGoals == null))
    return "upcoming";
  if (!weekend?.next?.fixtures.length) return "results";
  let flip = weekend.flipsAt ? Date.parse(weekend.flipsAt) : NaN;
  if (!Number.isFinite(flip)) {
    // kickoffAt is preferred; stored date+kickoff labels are the
    // fallback so a round without ISO stamps can still flip
    // (29 Dec 2026: MW17 fixtures carried no kickoffAt at all).
    const koOf = (f: WeekendFixture) => {
      const iso = Date.parse(f.kickoffAt ?? "");
      return Number.isFinite(iso) ? iso : kickoffMs(f.date, f.kickoff, nowMs) ?? NaN;
    };
    const lastKo = Math.max(...fixtures.map(koOf));
    const nextKo = Math.min(...weekend.next.fixtures.map(koOf));
    if (!Number.isFinite(lastKo) || !Number.isFinite(nextKo)) return "results";
    flip = (lastKo + 2 * 3_600_000 + nextKo) / 2;
  }
  return nowMs >= flip ? "next" : "results";
}

export const UPDATE_STOPWORDS = new Set(["the","a","an","and","or","of","to","in","on","at","after","before","with","from","into","over","under","for","as","is","are","was","were","be","by","it","its","this","that","win","wins","won","defeat","loss","draw","game","match","league","premier"]);
export function updateTokens(headline: string): Set<string> {
  const canonical = headline.toLowerCase()
    .replace(/\bman utd\b|\bman united\b/g, "manchester united")
    .replace(/\bman city\b/g, "manchester city")
    .replace(/\bspurs\b/g, "tottenham")
    .replace(/\bsacked\b|\bsacking\b/g, "sack")
    .replace(/\blose\b|\blost\b|\bloses\b|\bbeaten\b/g, "defeat")
    .replace(/\bsnatch\w*\b|\bseal\w*\b/g, "earn");
  return new Set(canonical.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !UPDATE_STOPWORDS.has(w)));
}

export const TEAM_ALIASES: [string, string[]][] = [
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
export function teamsIn(headline: string): Set<string> {
  const text = ` ${headline.toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `;
  return new Set(TEAM_ALIASES.filter(([, aliases]) => aliases.some((a) => text.includes(` ${a} `) || text.includes(` ${a}s `))).map(([team]) => team));
}
/** Same event told twice (refresh merge / multiple outlets) counts once. */
export function isSameStory(a: Snapshot["updates"][number], b: Snapshot["updates"][number]): boolean {
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (norm(a.headline) === norm(b.headline)) return true;
  // Odds arc (cut one day, ease the next) is two stories, however
  // similar the headlines — never dedupe opposite directions.
  if (/odds/i.test(a.category) && /odds/i.test(b.category)
      && /odds|bookies|shorten|cut|drift|ease|lengthen/i.test(`${a.headline} ${b.headline}`)) {
    const direction = (u: Snapshot["updates"][number]) =>
      /ease|drift|lengthen/.test(`${u.headline} ${u.detail}`.toLowerCase()) ? "ease"
      : /cut|shorten/.test(`${u.headline} ${u.detail}`.toLowerCase()) ? "cut" : null;
    const dA = direction(a), dB = direction(b);
    if (dA !== null && dB !== null && dA !== dB) return false;
  }
  const ta = updateTokens(a.headline); const tb = updateTokens(b.headline);
  if (ta.size === 0 || tb.size === 0) return false;
  const shared = [...ta].filter((w) => tb.has(w)).length;
  const jaccard = shared / new Set([...ta, ...tb]).size;
  if (jaccard >= 0.45 || (a.date === b.date && shared >= 3 && jaccard >= 0.3)) return true;
  // Entity + event fuzzy dedupe (Kevin, 23 Dec 2026: Garner
  // suspension x3 with three impacts, Kelleher ban x2, Mateta
  // injury x3 — one story, one tile, one category/impact). Same
  // event family, a shared non-team entity token (player name) in
  // the headlines, a shared team across headline+detail, close in
  // time. Keep in sync with merge-snapshot.mjs + validate-data.mjs.
  // Mutable classification is NOT identity (1 Jan 2027): normalised
  // labels (Team news, Result / odds) and legacy labels (Suspension,
  // Injury, Odds move) map through one content-aware family, mirrored
  // in merge-snapshot.mjs + validate-data.mjs.
  const family = (u: Snapshot["updates"][number]) => {
    const k = u.category.toLowerCase();
    const text = `${u.headline} ${u.detail}`.toLowerCase();
    const tags = u.tags ?? [];
    if (/suspension|suspended|\bban/.test(k)
        || (/team news|club voice/.test(k) && /\bsuspended\b|\bbanned\b|\bsuspension\b/.test(text))) return "ban";
    if (/injur/.test(k) || tags.includes("injury")
        || (/team news|club voice/.test(k)
          && /\bdoubt|doubtful|\bsweat|sweating on|racing to (be fit|face)|thigh|hamstring|ankle|\bknee\b|\bcalf\b|\bgroin\b|\bquad\b|ruled out|sidelined|fitness test|late test|out (until|with|for)\b/.test(text))) return "injury";
    if (/odds move/.test(k)
        || (/result \/ odds|odds/.test(k)
          && /\bodds\b|bookies|shorten|\bcut\b|drift|ease|lengthen|\d+\/\d+|evens/.test(text)
          && /relegation|drop|go down|odds|bookies|price/.test(text))) return "odds";
    if (/result/.test(k)) return "result";
    if (/transfer|signing|sale/.test(k) || tags.includes("transfer")) return "transfer";
    if (/contract/.test(k)) return "contract";
    if (/manager|boardroom|board confidence|dressing/.test(k) || tags.includes("pressure")) return "manager";
    if (/money|psr|financial|budget/.test(k) || tags.includes("money")) return "money";
    return k.replace(/\s*rumours?\s*$/, "").trim() || null;
  };
  const famA = family(a); const famB = family(b);
  if (famA !== null && famA === famB) {
    const generic = new Set(["banned","suspended","suspension","injured","injury","doubt","doubtful","sweat","hamstring","thigh","misses","missing","ruled","fitness","return","returns","back","trip","game","match","clash","lose","loses","lost","draw","late","rescues","blow","lead","bottom","christmas","leapfrog","weekend","result","beat","defeat","earn","point","points","target","targets","linked","move","talks","deal","open","leave","could","sign","signing","sale","exit","bookies","odds","relegation","drop","ease","eases","easing","cut","drift","drifts","shorten","shortens","lengthen","price","sack","sacked","appointed","interim","face","games","days","still","three","pair","minute","banked","clear","first","away","season","week","after","rival","below","above","weakened","edge","side","need","them","they","behind","exactly","break","until","from","with","that","this","will","would","could","have","been","were","their","there","about","into","over","under","more","than","then","when","what","only","also","just","like","make","makes","keep","keeps","stay","stays","help","helps","hurt","hurts","watch","confirmed","absence","talisman","racing","limped","problem","pressure","eases","grows","favourite","crucial","manager","sack","race","racing"]);
    const teamWords = new Set(TEAM_ALIASES.flatMap(([, aliases]) => aliases.flatMap((x) => x.split(" "))));
    // "pair" is the entity in "Fulham pair suspended" vs "Fulham
    // lose pair to suspension" — keep it for ban/injury only.
    if (famA === "ban" || famA === "injury") generic.delete("pair");
    const entities = (t: Set<string>) => [...t].filter((w) => w.length >= 4 && !generic.has(w) && !teamWords.has(w) && !/^\d+$/.test(w));
    // Result/absence entities may sit in the detail ("Late draw
    // for us at Bournemouth" / "Sakamoto rescues us…" — Sakamoto
    // is in the first tile's detail, the second's headline).
    const entityText = (u: Snapshot["updates"][number], t: Set<string>) =>
      famA === "result" || famA === "ban" || famA === "injury"
        ? entities(updateTokens(`${u.headline} ${u.detail}`)) : entities(t);
    const sharedEntity = entities(ta).some((w) => entityText(b, tb).includes(w))
      || entities(tb).some((w) => entityText(a, ta).includes(w))
      || ((entities(ta).length === 0 || entities(tb).length === 0)
        && entityText(a, ta).some((w) => entityText(b, tb).includes(w)));
    const teamsA = teamsIn(`${a.headline} ${a.detail}`);
    const teamsB = teamsIn(`${b.headline} ${b.detail}`);
    const sharedTeams = [...teamsA].filter((t) => teamsB.has(t)).length;
    const whenA = parseDateLabel(a.date); const whenB = parseDateLabel(b.date);
    const windowDays = famA === "transfer" ? 7 : famA === "result" ? 2 : 3;
    const close = whenA !== null && whenB !== null
      && Math.abs(whenA - whenB) <= windowDays * 86_400_000;
    if (sharedEntity && sharedTeams >= 1 && close) return true;
    // Results: same two teams within two days is the same match,
    // however differently worded ("Palace blow lead at Sunderland"
    // vs "Sunderland 2-2 Crystal Palace").
    if (famA === "result" && sharedTeams >= 2 && close) return true;
    // Odds: same club, same direction, close together is one move;
    // the opposite direction is the arc (cut then ease) — keep both.
    if (famA === "odds" && sharedTeams >= 1 && close) {
      const direction = (h: string) => /ease|drift|lengthen/.test(h.toLowerCase()) ? "ease"
        : /cut|shorten/.test(h.toLowerCase()) ? "cut" : null;
      const dA = direction(`${a.headline} ${a.detail}`);
      if (dA !== null && dA === direction(`${b.headline} ${b.detail}`)) return true;
    }
  }
  return false;
}
export function dedupeUpdates(updates: Snapshot["updates"]): Snapshot["updates"] {
  // Callers sort newest first: the newest telling wins, so a
  // duplicate can never resurrect an older category/impact
  // (Garner ban arrived as watch/helps/hurts, 23 Dec 2026).
  const kept: Snapshot["updates"] = [];
  for (const u of updates) {
    if (!kept.some((k) => isSameStory(k, u))) kept.push(u);
  }
  return kept;
}

/**
 * Impact tagging rules (mirrors the server): Helps/Hurts only for results,
 * confirmed signings/sales, confirmed injuries/suspensions, points
 * deductions, directional relegation odds moves and directional
 * fixture congestion (Kevin, 23 Dec 2026: our odds easing / a
 * rival's shortening Helps us, the reverse Hurts us; a rival's
 * congestion Helps us, ours Hurts us — extraction tags the
 * direction, this rule only allows the category through).
 * Everything else in the merged "Latest in the relegation
 * battle" feed — transfer rumours, manager changes/sacking rumours,
 * fan unrest/protests, board confidence statements, takeovers, PSR
 * charges (not yet a deduction), postponements, international
 * call-ups/AFCON, contracts/free agents and dressing-room
 * fallouts — is always Watch, however the
 * extraction tagged it. Whitelist, not blacklist: a new category
 * defaults to Watch until it is deliberately allowed Helps/Hurts.
 * Rumours are labelled exactly once: a RUMOUR tag beside the
 * kicker/impact (Kevin, 31 Dec 2026), never a "(rumour)" bracket
 * in the headline — the suffix is stripped wherever it appears.
 */
/** Fractional odds everywhere (Kevin, 27 Dec 2026): American
 * prices in Latest copy ("cut to -117 from +127") convert to the
 * nearest standard UK fraction, marked "about" — -117 is about
 * 5/6, +127 about 5/4 — never false precision. Mirrored in
 * merge-snapshot.mjs; validator fails closed on any survivor. */
const STANDARD_FRACTIONS: [number, string][] = [
  [0.1, "1/10"], [0.125, "1/8"], [1 / 6, "1/6"], [0.2, "1/5"], [0.25, "1/4"],
  [1 / 3, "1/3"], [0.4, "2/5"], [0.5, "1/2"], [8 / 15, "8/15"], [4 / 7, "4/7"],
  [8 / 13, "8/13"], [2 / 3, "4/6"], [8 / 11, "8/11"], [0.8, "4/5"], [5 / 6, "5/6"],
  [10 / 11, "10/11"], [1, "evens"], [1.1, "11/10"], [1.2, "6/5"], [1.25, "5/4"],
  [1.3, "13/10"], [1.375, "11/8"], [1.4, "7/5"], [1.5, "6/4"], [1.625, "13/8"],
  [1.75, "7/4"], [1.875, "15/8"], [2, "2/1"], [2.25, "9/4"], [2.5, "5/2"],
  [2.75, "11/4"], [3, "3/1"], [10 / 3, "10/3"], [3.5, "7/2"], [4, "4/1"],
  [4.5, "9/2"], [5, "5/1"], [6, "6/1"], [7, "7/1"], [8, "8/1"], [9, "9/1"], [10, "10/1"],
];
export function americanOddsToFractional(text: string): string {
  return text.replace(/(?<![\w/])([+-])(\d{3,4})\b/g, (m, sign, digits) => {
    const n = Number(digits);
    if (n < 100) return m;
    const profit = sign === "+" ? n / 100 : 100 / n;
    const nearest = STANDARD_FRACTIONS.reduce((best, f) =>
      Math.abs(f[0] - profit) < Math.abs(best[0] - profit) ? f : best);
    return `about ${nearest[1]}`;
  }).replace(/\babout about\b/g, "about");
}

/** Is this Latest story a rumour? One definition for impact rules
 * and the RUMOUR tag: rumour category/headline wording, or an
 * unconfirmed transfer (confirmed signing/sale is not a rumour). */
export function isRumourStory(u: Pick<Snapshot["updates"][number], "category" | "headline" | "detail">): boolean {
  const category = u.category.toLowerCase();
  const headline = u.headline.toLowerCase();
  return /rumour|rumor/.test(category)
    || /\(rumour\)|\(rumor\)|\brumours?\b|\brumors?\b/.test(headline)
    || (/\btransfer\b/.test(category) && !/confirmed|signing|sale|done deal/.test(category)
      && !/confirmed (signing|sale)|done deal|officially (joined|signed)/.test(`${headline} ${u.detail.toLowerCase()}`));
}

export function applyImpactRules(updates: Snapshot["updates"]): Snapshot["updates"] {
  return updates.map((raw) => {
    const u = { ...raw, headline: americanOddsToFractional(raw.headline), detail: americanOddsToFractional(raw.detail) };
    const category = u.category.toLowerCase();
    const headline = u.headline.toLowerCase();
    if (isRumourStory(u)) {
      return {
        ...u,
        impact: "watch" as const,
        headline: u.headline.replace(/\s*\(rumours?\)\s*$/i, "").replace(/\s*\(rumors?\)\s*$/i, ""),
      };
    }
    const isManagerChange =
      /manager|head coach/.test(category) ||
      (!/result/.test(category) &&
        /\b(sack|sacked|sacking|appoint|appointed|appointment|resign|resigned|departure|parts company|interim manager|new manager|managerial)\b/.test(headline));
    if (isManagerChange) return { ...u, impact: "watch" as const };
    // Directional odds moves filed as Team news (27 Dec 2026).
    const oddsText = `${u.headline} ${u.detail}`.toLowerCase();
    if (!/manager/.test(category) && !/sack race/.test(oddsText) && (/odds move/.test(category)
        || (/\b\d+\/\d+\b|\bevens\b/.test(oddsText) && /odds|shorten|\bcut\b|drift|ease|lengthen/.test(oddsText)
            && /drop zone|relegation|go down|for the drop/.test(oddsText)))) {
      const headDir = /shorten|\bcut\b/.test(headline) ? "shorten" : /ease|drift|lengthen/.test(headline) ? "ease" : null;
      const shorten = headDir ? headDir === "shorten" : /shorten|\bcut\b/.test(oddsText);
      const ease = headDir ? headDir === "ease" : /ease|drift|lengthen/.test(oddsText);
      const oursOdds = /\bour\b|\bus\b|\bwe\b|coventry/.test(headline);
      if (shorten !== ease)
        return { ...u, category: "Odds move", impact: oursOdds === shorten ? "hurts" as const : "helps" as const };
      return { ...u, category: "Odds move" };
    }
    // Helps/Hurts whitelist (see above). "Confirmed" alone is not
    // enough — a confirmed takeover is still Watch; it must be a
    // confirmed signing/sale.
    const helpsHurtsAllowed =
      /result/.test(category) ||
      /transfer budget|must sell|squad cost|spending headroom|contract expiry|board confidence|dressing-room confidence/.test(category) ||
      /confirmed (signing|sale)|done deal/.test(category) || (/^transfer$/.test(category) && /confirmed (signing|sale)|done deal|officially (joined|signed)/.test(`${headline} ${u.detail.toLowerCase()}`)) ||
      /injur|suspension|suspended/.test(category) ||
      /points deduction|deducted/.test(category) || (/^money$/.test(category) && /points deduction|deducted|deduction/.test(`${headline} ${u.detail.toLowerCase()}`)) ||
      /odds move/.test(category) ||
      /congestion/.test(category) || /team news|club voice/.test(category);
    if (!helpsHurtsAllowed) return { ...u, impact: "watch" as const };
    // Confirmed absence direction (Kevin, 27 Dec 2026): our player
    // confirmed out Hurts us, a rival confirmed out Helps us; a
    // doubt stays Watch. Extraction sometimes files these as
    // "Team news" + Watch (Awoniyi/Eccles), so direction is derived
    // from the confirmed-absence wording, not the category alone.
    if (/injur|suspension|suspended|team news|club voice/.test(category)) {
      const text = `${u.headline} ${u.detail}`.toLowerCase();
      const headlineText = u.headline.toLowerCase();
      const doubt = /\bdoubt|doubtful|sweat|monitored|fitness test|late test|racing to (be fit|face)/.test(text);
      const confirmedOut = /\bout (until|with|for)\b|\bruled out\b|\bmiss(es|ing)?\b|\bsuspended\b|\bbanned\b|\bsidelined\b|\bunavailable\b|\blose(s)?\b.*\binjur|remain(s)? on .*injured list|not expect .* back before/.test(text);
      // Next-opponent return strengthening them Hurts (Kerkez,
      // Kevin 1 Jan 2027); a possible return/doubt stays Watch.
      const opponentReturn = /\b(back|returns?|returning|fit again|available again)\b[^.]*\b(strengthening them|strengthens them|against us|to face us|for our (clash|game|match|trip))\b/.test(text)
        || /\b(get|gets|welcome|welcomes)\b[^.]*\bback\b[^.]*\bstrengthening them\b/.test(text);
      // Owner/club rallying call urging unity Helps us (Doug King
      // New Year message, Kevin 1 Jan 2027); other club voices Watch.
      const rallyingCall = /club voice/.test(category)
        && /rallying call|stick together|stay with the team|unity we need/.test(text);
      if (rallyingCall && !doubt && !confirmedOut) return { ...u, impact: "helps" as const };
      if (opponentReturn && !doubt) return { ...u, impact: "hurts" as const };
      if (confirmedOut && !doubt) {
        // Subject, not gap wording: "Palace lose three to injury …
        // four behind us" is a RIVAL absence (Helps) — the "us" is
        // the cushion, not the injured club (Kevin, 27 Dec 2026).
        // A rival named as headline subject can never be Hurts;
        // ours needs Coventry/our in the headline or a Coventry-
        // subject phrase in the detail (Lampard, leaves us, our
        // fight/injured list/key man), never bare "behind us".
        const rivalSubject = /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(headlineText)
          && !/\bour\b|coventry/.test(headlineText);
        const detailText = (u.detail ?? "").toLowerCase();
        const ours = !rivalSubject && (/\bour\b|\bus\b|coventry|lampard/.test(headlineText)
          || /lampard|leaves us|our (fight|injured list|key man|threat|striker|squad|options|cushion|chelsea clash)|our [a-z]+(?: [a-z]+)? is (banned|suspended|out|injured|missing|unavailable|sidelined)|we (head|travel|go|face|play|host)[^.]* without (him|her|them)|one less (shield|option|player|man)|leaves us without|one fewer (option|player|man) as we|fewer options? as we|as we (defend|fight|protect|chase)|we (are|re) (shorter|thinner|without)|^(coventry|sky blues)\b/.test(text)
          || /^(coventry|sky blues)\b/.test(detailText));
        const rivalAbsence = rivalSubject
          || /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(detailText)
          || /rival weakened|their (midfield|squad|options|defence|attack) is weaker/.test(text);
        // Beneficiary exception: a rival absence that edges a
        // game to a side below us Hurts (Garner/Kelleher bans).
        // Ambiguous owner = Watch, never default Helps: Yirenkyi
        // (our ban, "one fewer option as we defend…") shipped as
        // Helps on 29 Dec 2026 because no signal matched.
        const beneficiaryHurts = /edge to .*below us|points we would rather|need them to lose/.test(text);
        return { ...u, impact: ours || beneficiaryHurts ? "hurts" as const : rivalAbsence ? "helps" as const : "watch" as const };
      }
      if (doubt) return { ...u, impact: "watch" as const };
      if (/team news|club voice/.test(category)) return { ...u, impact: "watch" as const };
    }
    return u;
  });
}


/** Stale/resurfaced transfer guard (Kevin, 27 Dec 2026): summer
 * stories were re-dated into December (McAtee/Eze/Savinho/
 * Gibbs-White/Elanga/Kudus), Richarlison-to-Palace was superseded
 * by Trabzonspor, and Núñez-to-United was ruled out by Romano.
 * Date-bound fingerprints only block the December tellings; a
 * genuinely new January story about the same player passes.
 * Sky live-blog postids are sequential: December 2026 posts are
 * ~11m, so a transfer tile citing a <10.2m post is a resurfaced
 * summer page. Confirmed signing/sale outside a window needs
 * explicit January/club evidence in the tile. Mirrored in
 * merge-snapshot.mjs and validate-data.mjs — keep in sync. */
export function isStaleTransferStory(u: Snapshot["updates"][number]): boolean {
  const category = u.category.toLowerCase();
  if (!/transfer|confirmed signing|confirmed sale/.test(category)
      && !(u.tags ?? []).includes("transfer")) return false;
  const text = `${u.headline} ${u.detail}`.toLowerCase();
  const when = parseDateLabel(u.date);
  const dec2026 = when !== null && when <= Date.UTC(2026, 11, 27, 23, 59);
  const fingerprints = [
    /mcatee/, /\beze\b.*(spurs|tottenham)|(spurs|tottenham).*\beze\b/,
    /savinho/, /gibbs-white/, /elanga/, /kudus/,
    /richarlison.*palace|palace.*richarlison/, /united eye darwin|n[uú]ñez.*united|united.*n[uú]ñez/,
  ];
  if (dec2026 && fingerprints.some((r) => r.test(text))) return true;
  const post = /postid=(\d+)/.exec(u.sourceUrl ?? "");
  if (dec2026 && post && Number(post[1]) < 10_200_000) return true;
  if (/confirmed (signing|sale)/.test(category) && when !== null) {
    const month = new Date(when).getUTCMonth();
    if (![0, 5, 6, 7].includes(month) && !/january|club (have )?confirmed|officially (joined|signed)/.test(text)) return true;
  }
  return false;
}

/** Only developments from the last week relative to the latest data date, deduped, capped at 50. */
export function recentUpdates(snap: Snapshot): Snapshot["updates"] {
  const latest = parseDateLabel(snap.asOf);
  const sorted = [...snap.updates].filter((u) => !isStaleTransferStory(u)).sort((a, b) => (parseDateLabel(b.date) ?? 0) - (parseDateLabel(a.date) ?? 0));
  if (latest === null) return applyImpactRules(dedupeUpdates(sorted).slice(0, 50));
  const DAY = 86_400_000;
  return applyImpactRules(dedupeUpdates(sorted.filter((u) => {
    const when = parseDateLabel(u.date);
    return when !== null && latest - when <= 7 * DAY && when - latest <= DAY;
  })).slice(0, 50));
}

/**
 * "Latest in the relegation battle" (23 Dec 2026): the merged feed
 * replacing What's Changed + January Window. One list from every
 * editorial field the snapshot may carry (latest, plus legacy
 * updates/tracker so pre-merge snapshots render identically),
 * deduped across fields, last 14 days relative to the snapshot
 * date, newest first, capped at 100. Visibility defaults (4 mobile
 * / 9 desktop) live in App.tsx and are unchanged.
 */
export const LATEST_CAP = 100;
export const LATEST_DAYS = 14;
export function latestBattleItems(snap: Snapshot): Snapshot["updates"] {
  const all = [...(snap.latest ?? []), ...(snap.updates ?? []), ...(snap.tracker ?? [])].filter((u) => !isStaleTransferStory(u));
  const sorted = all.sort((a, b) => (parseDateLabel(b.date) ?? 0) - (parseDateLabel(a.date) ?? 0));
  const latest = parseDateLabel(snap.asOf);
  const DAY = 86_400_000;
  const windowed = latest === null ? sorted : sorted.filter((u) => {
    const when = parseDateLabel(u.date);
    return when !== null && latest - when <= LATEST_DAYS * DAY && when - latest <= DAY;
  });
  return applyImpactRules(dedupeUpdates(windowed).slice(0, LATEST_CAP));
}


/**
 * Transfer Window Latest (Kevin, 2 Jan 2027): prominent January
 * panel replacing the Latest teaser while the window is open.
 * Bottom eight only (13th-20th), transfers / transfer rumours /
 * manager changes / manager rumours only — no generic "wants
 * signings", sack-race odds, pressure or boardroom filler.
 * Strict sources: club/league official, BBC, Sky Sports and named
 * national/local outlets below. Aggregators and fan sites that
 * pad the Latest feed (Everything Everton, SportFusion, West Ham
 * Zone, Sports Mole…) never make this panel; a club with nothing
 * credible says so plainly. Done deals first, then rumours;
 * rumours expire after seven days without a fresh telling.
 * Deadline confirmed: Mon 1 Feb 2027, 23:00 GMT (Sky Sports /
 * Premier League guidance, checked 2 Jan 2027). Outside the
 * window the model is null and the Latest teaser returns.
 */
export const TRANSFER_WINDOW_DEADLINE = Date.UTC(2027, 1, 1, 23, 0, 0);
export const TRANSFER_WINDOW_OPEN = Date.UTC(2027, 0, 1, 0, 0, 0);
export interface TransferWindowItem {
  headline: string;
  detail: string;
  date: string;
  sourceLabel: string;
  sourceUrl: string;
  status: "done" | "rumour";
  impact: "helps" | "hurts" | "watch";
}
export interface TransferWindowClub {
  team: string; pos: number; points: number;
  items: TransferWindowItem[];
}
export interface TransferWindowModel {
  deadline: number;
  clubs: TransferWindowClub[];
}
const WINDOW_STRICT_SOURCE =
  /^(bbc\b.*|sky sports|the times|the guardian|the telegraph|the athletic|the independent|evening standard|talksport|premier league|ccfc|coventry city|coventry telegraph|coventry ?live)$/i;
export function isStrictWindowSource(label: string, url = "", team = ""): boolean {
  const clean = cleanSourceLabel(label ?? "");
  if (WINDOW_STRICT_SOURCE.test(clean)) return true;
  // Club official: label is the club itself (formal or short name),
  // or the source sits on a club/league domain.
  if (team && (clean.toLowerCase() === team.toLowerCase()
    || clean.toLowerCase() === shortTeam(team).toLowerCase())) return true;
  return /(^|\.)(ccfc\.co\.uk|premierleague\.com)$/i.test(
    (() => { try { return new URL(url).hostname; } catch { return ""; } })());
}
export function transferWindowModel(
  snap: Snapshot,
  nowMs: number = Date.now(),
): TransferWindowModel | null {
  if (nowMs < TRANSFER_WINDOW_OPEN || nowMs >= TRANSFER_WINDOW_DEADLINE) return null;
  const bottom = snap.table.filter((t) => t.pos >= 13 && t.pos <= 20)
    .sort((a, b) => a.pos - b.pos);
  if (bottom.length !== 8) return null;
  const asOf = parseDateLabel(snap.asOf);
  const clubs: TransferWindowClub[] = bottom.map((t) => ({
    team: t.team, pos: t.pos, points: t.points, items: [],
  }));
  const byTeam = new Map(clubs.map((c) => [c.team, c]));
  for (const u of latestBattleItems(snap)) {
    const kicker = latestKicker(u);
    if (!["Transfer", "Contract", "Manager / boardroom"].includes(kicker)) continue;
    const text = `${u.headline} ${u.detail}`.toLowerCase();
    // Generic window filler is not a move: no named player/manager
    // changing clubs, no panel slot (Pochettino "wants signings").
    if (/wants signings|signings in fast|window help|help needed|transfer plans|war chest|busy (january|window)|active in the (january )?window/.test(text)) continue;
    let status: "done" | "rumour" | null = null;
    if (kicker === "Manager / boardroom") {
      if (/sack race|next manager out|favourite for (the )?sack|\d+\/\d+/.test(text)) continue;
      if (/\b(appoint|appointed|appointment|sack|sacked|resign|resigned|depart|departed|parts company|interim manager|new manager|takes over|named .* manager)\b/.test(text)
        && !/rumour|linked|talks|candidate|target|eye|consider/.test(text)) status = "done";
      else if (/\b(linked|talks|candidate|target|eye|consider|approach|in contention|shortlist)\b/.test(text)) status = "rumour";
      else continue;
    } else if (kicker === "Contract") {
      if (/\b(signed|signs|new deal|extension agreed|extends)\b/.test(text)
        && !/talks|linked|interest|move|exit|leave/.test(text)) status = "done";
      else if (/\b(talks|offer|extension)\b/.test(text)) status = "rumour";
      else continue;
    } else {
      status = /confirmed|done deal|officially|\bjoined\b|\bsigned\b|\bsigns\b|completed|deal agreed/.test(text)
        && !/unconfirmed|not confirmed|no deal/.test(text)
        ? "done" : isRumourStory(u) ? "rumour" : null;
      if (!status) continue;
    }
    const when = parseDateLabel(u.date);
    if (status === "rumour" && asOf !== null
      && (when === null || asOf - when > 7 * 86_400_000)) continue;
    let team = latestStoryShirtTeam(u);
    if (!team || !byTeam.has(team)) {
      // "Milan eye Diallo": no shirt owner (buyer is outside the
      // league), but exactly one bottom-eight club is named in
      // the story — that club owns the panel slot. Two named
      // bottom-eight clubs with no shirt owner stays out rather
      // than guessing which side of the deal it belongs to.
      const mentioned = clubs.filter((c) =>
        [c.team, shortTeam(c.team), fanTeamName(c.team)].some((alias) =>
          new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i")
            .test(`${u.headline} ${u.detail}`)));
      team = mentioned.length === 1 ? mentioned[0]!.team : null;
    }
    if (!team || !byTeam.has(team)) continue;
    if (!isStrictWindowSource(u.sourceLabel, u.sourceUrl, team)) continue;
    // Direction from a Sky Blues seat: our done deal helps, a
    // rival's done deal hurts, the reverse for a sale/departure.
    // Rumours never move the needle until they land.
    let impact: TransferWindowItem["impact"] = "watch";
    if (status === "done") {
      const leaving = /\b(sale|sold|departs|departed|resigns|resigned|sacked|parts company|leaves|left|exit)\b/.test(text)
        && !/\b(appoint|appointed|signed|signs|new deal)\b/.test(u.headline.toLowerCase());
      impact = (team === "Coventry City") !== leaving ? "helps" : "hurts";
    }
    byTeam.get(team)!.items.push({
      headline: fanHeadline(u.headline),
      detail: u.detail,
      date: u.date,
      sourceLabel: cleanSourceLabel(u.sourceLabel),
      sourceUrl: u.sourceUrl,
      status,
      impact,
    });
  }
  for (const club of clubs) {
    club.items.sort((a, b) =>
      (a.status === b.status ? 0 : a.status === "done" ? -1 : 1)
      || (parseDateLabel(b.date) ?? 0) - (parseDateLabel(a.date) ?? 0));
  }
  return { deadline: TRANSFER_WINDOW_DEADLINE, clubs };
}
/** Countdown text for the window clock: "30d 06:14:25". */
export function transferWindowCountdown(deadline: number, nowMs: number): string {
  let s = Math.max(0, Math.floor((deadline - nowMs) / 1000));
  const d = Math.floor(s / 86_400); s %= 86_400;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d}d ${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`;
}

export type Pundit = PunditItem;

/** Sort time for a pundit take; ranges carry an ISO sortDate. */
export function punditTime(p: Pundit): number | null {
  if (p.sortDate) {
    const t = Date.parse(p.sortDate);
    if (!Number.isNaN(t)) return t;
  }
  return parseDateLabel(p.date);
}

/**
 * Standard pundit attribution (23 Dec 2026): every tile reads
 * "Outlet · 18 Dec 2026" — plain outlet only, no "via …" syndication
 * clutter and no trailing note, whatever extraction stored. The source
 * link itself carries the exact page.
 */
export function punditOutletLabel(outlet: string): string {
  return outlet.split(/\s+via\s+/i)[0].trim();
}

/**
 * Local press angle (23 Dec 2026): the outlets that cover us day to
 * day, as opposed to national pundits and aggregators. Detection is
 * from the stored outlet label / source URL only, so the hourly
 * refresh tags new local items automatically with no schema change —
 * extraction just has to prefer these outlets for Coventry stories
 * (see docs/LATEST-PANEL-REFRESH-PROMPT.md). Deliberately narrow:
 * coventrycitynews.co.uk-style aggregators and national BBC Sport
 * do not count as local.
 */
const LOCAL_SOURCE = /coventry telegraph|coventry ?live|bbc coventry|bbc c&w|coventrytelegraph\.net|covfeed/i;
export function isLocalSource(label: string, url = ""): boolean {
  return LOCAL_SOURCE.test(`${label} ${url}`);
}

/**
 * Named local voices (Kevin, 23 Dec 2026): the people who cover us
 * day to day — and the ex-Sky Blues who still talk about us like
 * locals — count as local in Doubters and believers even when the
 * outlet is national. Oggy in the Daily Mail is still Oggy; Dion
 * Dublin on national TV is still one of ours. Latest stays
 * source-based (isLocalSource); this list is pundits only. Club
 * staff/players (Lampard, Doug King, Dean Austin, the squad) are
 * NOT pundits — they belong in Latest as club voices, below.
 */
const LOCAL_PUNDITS = /^(steve ogrizovic|rob gurney|clive eakin|dave bennett|danny fox|geoff foster|andy turner|jim brown|bobby gould|micky quinn|dion dublin|clinton morrison|john hartson|gary mcallister|gordon strachan|kevin kilbane)$/i;
export function isLocalPundit(pundit: string, outlet: string, url = ""): boolean {
  return LOCAL_PUNDITS.test(pundit.trim()) || isLocalSource(outlet, url);
}

/**
 * Club voices (Kevin, 23 Dec 2026): Lampard, Doug King, Dean Austin
 * and players speaking out go in Latest, never in Doubters and
 * believers — they are the club, not pundits. Tagged by the exact
 * `Club voice` category the refresh prompt emits, so a rumour that
 * merely mentions Lampard does not count.
 */
export function isClubVoice(category: string): boolean {
  return category.trim().toLowerCase() === "club voice";
}

/** Money/Pressure tags (Kevin, 24 Dec 2026): explicit tags win,
 * category inference is the fallback so refresh items tag
 * themselves. Tags are many; impact stays exactly one. */
export function latestTags(u: Snapshot["updates"][number]): ("money" | "pressure" | "transfer" | "injury")[] {
  const tags = new Set<"money" | "pressure" | "transfer" | "injury">(u.tags ?? []);
  const c = u.category.toLowerCase();
  const text = `${u.headline} ${u.detail}`.toLowerCase();
  if (/budget|must sell|squad cost|spending headroom|financial|psr|scr/.test(c)) tags.add("money");
  // Money is fees/wages/SCR/headroom/sell-before-buy/owner
  // funding/budget only (Kevin, 27 Dec 2026): contract expiry
  // alone is not Money (Simms = Watch+Transfer, Mateta free
  // expiry loses Money), whatever extraction stored.
  if (!/£|\bfee\b|wage|salary|squad cost|\bscr\b|\bpsr\b|headroom|budget|must sell|sell.*first|trim|owner.*fund|war chest|spending|overspend|threshold/.test(`${c} ${text}`)) tags.delete("money");
  // Transfer + Injury (Kevin, 27 Dec 2026): stacked topic tags,
  // exactly one impact. Category inference backfills the stored
  // feed (Simms/Núñez/Robinson/Rudoni-Leeds = Transfer;
  // Awoniyi/Eccles/Rudoni doubt = Injury).
  if (/transfer|confirmed signing|confirmed sale/.test(c)
      || (/team news/.test(c) && /\blink\b|interest in a .*move|january move|left out amid/.test(text))) tags.add("transfer");
  // Six-category parity (31 Dec 2026): Team news now carries what
  // legacy Injury did, so absence wording alone is evidence —
  // Xhaka "cannot put a timeline on return / staying out", Mateta
  // "sweat / racing to face". Mirrored in merge + validator.
  const explicitInjury = /injur|ankle|hamstring|\bquad\b|\bknee\b|\bcalf\b|\bgroin\b|\bthigh\b|shoulder blow|bone bruising|\bknock\b|injured list/.test(text);
  const injuryEvidence = explicitInjury
    || /\bdoubt|doubtful|\bsweat|sweating on|racing to (be fit|face)|timeline on .*return|staying out|still miss|out until|out with|out for|ruled out|sidelined|unavailable|monitored after|not in full training|fitness test|late test/.test(text);
  const suspensionOnly = (/suspension|suspended|\bbanned\b|\bban\b/.test(c)
      || /\bsuspended\b|\bbanned\b/.test(u.headline.toLowerCase())) && !explicitInjury;
  if (/injur/.test(c)
      || (/team news|club voice/.test(c) && injuryEvidence && !suspensionOnly)) tags.add("injury");
  // Suspensions are not injuries (27 Dec 2026): bans keep their
  // impact but never the Injury tag unless also injured.
  if (suspensionOnly) tags.delete("injury");
  // Pressure is incumbent-only (Kevin, 24 Dec 2026): the sitting
  // manager under sack pressure / sacked, board confidence, or
  // dressing-room unrest. Candidate rumours (Barry in talks with
  // Ipswich) are NOT pressure. But an incumbent whose next games
  // are "crucial" with owners unimpressed IS pressure even when
  // extraction files it as "Manager rumour" (Pochettino, 27 Dec).
  const candidate = c === "manager rumour" || /candidate|in talks|appointment rumour|talks with|set to be appointed|next manager(?! out)/.test(`${c} ${text}`);
  const incumbentPressure = /manager pressure|board confidence|dressing-room confidence/.test(c)
    || /sack race|next manager out|favourite for (the )?sack|manager to be sacked/.test(text)
    || (/manager/.test(c) && /sack|pressure|crucial|owners unimpressed|board unhappy|unimpressed|next two|must win|fighting for (his|their) job/.test(text));
  const pressureAllowed = incumbentPressure
    || /^(manager change|manager \/ boardroom|boardroom|dressing room|fan unrest|dressing-room confidence|board confidence)$/.test(c)
    || /\bsack(s|ed|ing)?\b/.test(u.headline.toLowerCase());
  if (candidate && !incumbentPressure) tags.delete("pressure");
  else if (pressureAllowed) tags.add("pressure");
  else tags.delete("pressure"); // "eases the pressure" in an odds tile is not Pressure
  return [...tags];
}


/** Impact-first taxonomy (Kevin, 31 Dec 2026, option 1): tiles show
 * ONE impact pill + ONE kicker from seven story types (Contract
 * added 31 Dec 2026). Legacy stored categories and internal tags
 * map onto the seven
 * deterministically, so the existing feed needs no migration and
 * extraction tags stay internal-only. */
export const LATEST_KICKERS = ["Result / odds", "Transfer", "Contract", "Team news", "Manager / boardroom", "Money", "Club voice"] as const;
export type LatestKicker = (typeof LATEST_KICKERS)[number];
export function latestKicker(u: Snapshot["updates"][number]): LatestKicker {
  const c = u.category.trim().toLowerCase();
  if (!["Team news", "Contract", "Club voice"].includes(u.category.trim()) && (LATEST_KICKERS as readonly string[]).includes(u.category.trim())) return u.category.trim() as LatestKicker;
  if (/result|odds/.test(c)) return "Result / odds";
  const tags = latestTags(u);
  if (/manager|boardroom|board confidence|dressing|fan unrest/.test(c)) return "Manager / boardroom";
  if (/psr|squad cost|spending|takeover|points deduction|deducted|scr|financial/.test(c)) return "Money";
  // Contract talks/deals with the player's own club are their own
  // category (Sakamoto new-deal talks, Kevin 31 Dec 2026): Contract,
  // not Transfer or Club voice, unless a move/link/exit is the story;
  // Money only with fee/wage figures (expiry alone is not Money).
  const contractTalks = /contract|new deal|extension/.test(`${c} ${u.headline.toLowerCase()}`)
    && /talks|new deal|extension|tie down|sign a new|signed|signs/.test(`${u.headline} ${u.detail}`.toLowerCase())
    && !/\blink\b|interest|move to|exit|leave|chase|want|target|free agent/.test(`${u.headline} ${u.detail}`.toLowerCase());
  if (contractTalks) return "Contract";
  if (c === "contract" && !/\blink\b|interest|move|exit|leave|chase|target|free agent/.test(`${u.headline} ${u.detail}`.toLowerCase())) return "Contract";
  if (c === "club voice") return "Club voice";
  if (/transfer|confirmed signing|confirmed sale|contract/.test(c)) return "Transfer";
  if (/team news/.test(c) && tags.includes("pressure")) return "Manager / boardroom";
  if (/team news/.test(c) && tags.includes("transfer")) return "Transfer";
  // Fixture congestion is schedule/manager territory, not Team
  // news (Palace 14 games in 45 days, Kevin 31 Dec 2026): Team
  // news is absences — injuries, doubts, suspensions, call-ups.
  if (/congestion/.test(c)
      || /\b\d+ (games|matches) in \d+ days\b|fixture pile-?up|schedule (load|pile)/.test(`${u.headline} ${u.detail}`.toLowerCase()))
    return "Manager / boardroom";
  if (/injur|suspension|suspended|team news|international|postponement|call-up/.test(c)) return "Team news";
  if (tags.includes("money")) return "Money";
  if (tags.includes("pressure")) return "Manager / boardroom";
  if (tags.includes("transfer")) return "Transfer";
  return "Team news";
}

/** Display kicker (Kevin, 31 Dec 2026): rumour stories append
 * RUMOUR to the kicker — "Transfer rumour" — instead of a
 * separate tag or "(rumour)" in the headline. */
export function latestKickerLabel(u: Snapshot["updates"][number]): string {
  const kicker = latestKicker(u);
  return isRumourStory(u) ? `${kicker} rumour` : kicker;
}

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** One date format for every tile; ranges collapse to their sortDate. */
export function punditDateLabel(p: Pundit): string {
  const t = punditTime(p);
  if (t === null) return p.date;
  const d = new Date(t);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * Pundit receipts (23 Dec 2026): every stored take by one pundit,
 * oldest first, so a card can show the arc behind the latest take.
 * Stored history is never deduped away — the grid shows the most
 * recent take, the receipts toggle shows what they said before.
 * A flip is any sentiment change between consecutive takes; there
 * is deliberately no credibility score, the dated arc is the point.
 */
export function punditArc(all: Pundit[], pundit: string): Pundit[] {
  const key = pundit.trim().toLowerCase();
  return all
    .filter((p) => p.pundit.trim().toLowerCase() === key)
    .sort((a, b) => (punditTime(a) ?? 0) - (punditTime(b) ?? 0));
}

const PUNDIT_RANK: Record<Pundit["sentiment"], number> = {
  "writing-off": 0, worried: 1, backing: 2,
};

/** Direction of the latest move: "warmer" towards backing us,
 *  "colder" towards writing us off, null if the tune never changed. */
export function punditFlip(arc: Pundit[]): "warmer" | "colder" | null {
  if (arc.length < 2) return null;
  const last = arc[arc.length - 1], prev = arc[arc.length - 2];
  const move = PUNDIT_RANK[last.sentiment] - PUNDIT_RANK[prev.sentiment];
  return move > 0 ? "warmer" : move < 0 ? "colder" : null;
}

export const PUNDIT_SENTIMENTS = [
  { key: "backing", label: "Backing us", colourPct: 85 },
  { key: "worried", label: "Worried", colourPct: 50 },
  { key: "writing-off", label: "Writing us off", colourPct: 15 },
] as const;

export function impliedPct(fractional: string): number {
  const [n = 1, d = 1] = fractional.split("/").map(Number);
  return (d / (n + d)) * 100;
}

/**
 * Margin-adjusted bookmaker probability (power de-vigging, 1 Jan
 * 2027, after r/ccfc feedback). Raw implied percentages across a
 * single book's relegation market sum to more than the three places
 * available — the margin. Proportional scaling spreads that margin
 * evenly, which bookmakers do not: longshots carry more of it.
 * Raising every implied probability to one exponent k (solved so
 * the priced book sums to the places it contests) allocates more
 * margin to longshots and less to favourites. Still an estimate:
 * the market also prices Man City legal risk, unlike the headline
 * site model.
 */
export function bookiesFair(snap: Snapshot): { rawRelegation: number; fairRelegation: number; fairSurvival: number; bookTotal: number | null; residual: number } {
  const rawRelegation = impliedPct(snap.odds.coventry);
  const rivals = snap.odds.rivals;
  if (!rivals || Object.keys(rivals).length < 5) {
    return { rawRelegation, fairRelegation: rawRelegation, fairSurvival: 100 - rawRelegation, bookTotal: null, residual: 0 };
  }
  const implied = Object.values(rivals).map((price) => impliedPct(price) / 100);
  const bookTotal = implied.reduce((sum, p) => sum + p, 0) * 100;
  // Residual chance for clubs the book does not price, taken from Opta's
  // relegation % for those clubs (not an arbitrary allowance), so the
  // priced book is de-vigged to the places it actually contests.
  const residual = snap.opta
    .filter((o) => !(o.team in rivals) && o.relegationPct != null)
    .reduce((sum, o) => sum + (o.relegationPct ?? 0), 0);
  const target = (300 - residual) / 100;
  // No margin to remove (or a nonsensical target): never invent one.
  if (!(target > 0) || bookTotal / 100 <= target) {
    return { rawRelegation, fairRelegation: rawRelegation, fairSurvival: 100 - rawRelegation, bookTotal, residual };
  }
  const totalAt = (k: number) => implied.reduce((sum, p) => sum + p ** k, 0);
  let lo = 1, hi = 10;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (totalAt(mid) > target) lo = mid; else hi = mid;
  }
  const fairRelegation = Math.min(97, Math.max(3, (rawRelegation / 100) ** ((lo + hi) / 2) * 100));
  return { rawRelegation, fairRelegation, fairSurvival: 100 - fairRelegation, bookTotal, residual };
}

export function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PointsDistributionBin {
  /** Final Coventry points total. */
  points: number;
  /** Share of simulated seasons ending on exactly this total. */
  pct: number;
  /**
   * Chance we stay up given we finish on this total, smoothed over
   * ±1 point so one noisy exact total cannot flip a bar's colour.
   */
  survivalPct: number;
}

export type DistributionBandKey = "likely-down" | "coin-flip" | "likely-safe" | "very-likely-safe";

export interface DistributionBand {
  key: DistributionBandKey;
  label: string;
  colour: string;
}

/**
 * Colour bands for the likely-final-total distribution (Kevin,
 * 24 Dec 2026, after the football-md preview): the bar colour is
 * what that points total would mean, not just how likely it is.
 */
export function distributionBand(survivalPct: number): DistributionBand {
  if (survivalPct >= 90) return { key: "very-likely-safe", label: "Very likely safe", colour: "#16a34a" };
  if (survivalPct >= 75) return { key: "likely-safe", label: "Likely safe", colour: "#4ade80" };
  if (survivalPct >= 50) return { key: "coin-flip", label: "Coin flip", colour: "#f0c06a" };
  return { key: "likely-down", label: "Likely down", colour: "#e57368" };
}

export const DISTRIBUTION_BANDS: DistributionBand[] = [
  distributionBand(25),
  distributionBand(50),
  distributionBand(75),
  distributionBand(90),
];

/** First final total at which staying up reaches `targetPct`, or null. */
export function distributionThreshold(
  distribution: PointsDistributionBin[],
  targetPct: number,
): number | null {
  return distribution.find((bin) => bin.survivalPct >= targetPct)?.points ?? null;
}

/**
 * Display window for the distribution: trim the far tails (outside
 * the middle 95% of seasons) so the bars that matter stay readable
 * on mobile, while always including the model average and Opta's
 * predicted total so their marker lines are on the chart.
 */
export function distributionWindow(
  distribution: PointsDistributionBin[],
  include: number[] = [],
): PointsDistributionBin[] {
  if (distribution.length === 0) return [];
  let cumulative = 0;
  let lo = distribution[0]?.points ?? 0;
  let hi = distribution[distribution.length - 1]?.points ?? lo;
  for (const bin of distribution) {
    cumulative += bin.pct;
    if (cumulative >= 2.5) { lo = bin.points; break; }
  }
  cumulative = 0;
  for (const bin of distribution) {
    cumulative += bin.pct;
    if (cumulative >= 97.5) { hi = bin.points; break; }
  }
  for (const value of include) {
    if (Number.isFinite(value)) {
      lo = Math.min(lo, Math.floor(value));
      hi = Math.max(hi, Math.ceil(value));
    }
  }
  // Never show a sliver: late in the season the distribution narrows,
  // but the chart still needs a readable span of totals.
  while (hi - lo < 10) { lo -= 1; hi += 1; }
  const byPoints = new Map(distribution.map((bin) => [bin.points, bin]));
  const window: PointsDistributionBin[] = [];
  for (let points = lo; points <= hi; points += 1) {
    window.push(byPoints.get(points) ?? { points, pct: 0, survivalPct: points < lo + 5 ? 0 : 100 });
  }
  return window;
}

export interface SimResult {
  survivalPct: number;
  meanPoints: number;
  medianPoints: number;
  p10Points: number;
  p90Points: number;
  distribution: PointsDistributionBin[];
  relegatedPctByTeam: Record<string, number>;
}

/**
 * Worker protocol for running the Monte Carlo off the main thread
 * (src/sim-worker.ts). Jobs in one request run in order and each result
 * is posted back as soon as it is ready, so the hero's site-model
 * figure lands before the below-fold ones. The snapshot is sent only
 * when it changes; the worker keeps the last one it was given.
 */
export type SimKey = "noCity" | "city" | "win" | "scenario";
export interface SimJob {
  key: SimKey;
  scenario: Record<number, Result>;
  cityDeducted: boolean;
}
export interface SimRequest {
  id: number;
  snap?: Snapshot;
  jobs: SimJob[];
}
export interface SimResponse {
  id: number;
  key: SimKey;
  result: SimResult;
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
export function simulate(
  snap: Snapshot,
  scenario: Record<number, Result>,
  cityDeducted: boolean,
  runs = 6000,
): SimResult {
  const steps = simulateSteps(snap, scenario, cityDeducted, runs, runs);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/**
 * The same simulation as a generator, yielding the number of completed
 * seasons every `chunkRuns` so a caller on the main thread can spread
 * the work across frames (the worker path just drains it). Yielding
 * consumes no randomness, so chunked and one-shot runs return identical
 * fixed-seed results.
 */
export function* simulateSteps(
  snap: Snapshot,
  scenario: Record<number, Result>,
  cityDeducted: boolean,
  runs = 6000,
  chunkRuns = 250,
): Generator<number, SimResult> {
  const rand = mulberry32(20261221);
  const byTeam = new Map(snap.table.map((t) => [t.team, t]));
  const optaByTeam = new Map(snap.opta.map((o) => [o.team, o]));
  const cov = byTeam.get("Coventry City");
  if (!cov) return { survivalPct: 0, meanPoints: 0, medianPoints: 0, p10Points: 0, p90Points: 0, distribution: [], relegatedPctByTeam: {} };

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
  const totalCounts = new Map<number, number>();
  const survivedCounts = new Map<number, number>();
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
  // Hoisted out of the run loop: all pure functions of the snapshot and
  // scenario, so precomputing them changes no result (and no RNG draw),
  // it just stops 6,000 seasons re-deriving the same fixture lists.
  const ourOtherFixtures = snap.fixtures.filter((f) => !scrap.includes(f.opponent));
  const scenarioCutoff = snap.fixtures[4]?.matchweek ?? 0;
  const covPpg = expectedPpg(cov);
  const jointPpg = ourJointFixtures.map((f) => Math.min(2.3, Math.max(0.2, marketXPts(f) || 1)));
  const otherPpg = ourOtherFixtures.map((f) =>
    Math.min(2.3, Math.max(0.2, (f.marketXPts ?? f.xPts) ?? covPpg + fdrAdj(f.fdr) + (f.venue === "H" ? 0.07 : -0.07))),
  );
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
    for (const name of scrap) {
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
    for (let i = 0; i < ourJointFixtures.length; i++) {
      const f = ourJointFixtures[i]!;
      const fixed =
        scenario[f.matchweek] && f.matchweek <= scenarioCutoff
          ? scenario[f.matchweek]
          : undefined;
      if (fixed) {
        add("Coventry City", fixed === "W" ? 3 : fixed === "D" ? 1 : 0);
        add(f.opponent, fixed === "W" ? 0 : fixed === "D" ? 1 : 3);
      } else {
        const ourPts = outcomePoints(jointPpg[i]!, 0.16);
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
    for (let i = 0; i < ourOtherFixtures.length; i++) {
      const f = ourOtherFixtures[i]!;
      const fixed =
        scenario[f.matchweek] && f.matchweek <= scenarioCutoff
          ? scenario[f.matchweek]
          : undefined;
      if (fixed) {
        add("Coventry City", fixed === "W" ? 3 : fixed === "D" ? 1 : 0);
      } else {
        add("Coventry City", outcomePoints(otherPpg[i]!, 0.16));
      }
    }
    for (const name of others) {
      const t = byTeam.get(name);
      if (!t || !totals.has(name)) continue;
      const remaining = Math.max(0, 38 - t.played - (gamesPlayed.get(name) ?? 0));
      const ppg = strength.get(name) ?? expectedPpg(t);
      for (let g = 0; g < remaining; g++) {
        totals.set(name, (totals.get(name) ?? 0) + outcomePoints(ppg, 0.24));
      }
    }
    const finals = [...totals.entries()].map(([team, total]) => ({
      team,
      score: total + (byTeam.get(team)?.gd ?? 0) / 1000 + rand() / 10000,
    }));
    const covTotal = totals.get("Coventry City") ?? cov.points;
    covTotals.push(covTotal);
    totalCounts.set(covTotal, (totalCounts.get(covTotal) ?? 0) + 1);
    finals.sort((a, b) => a.score - b.score);
    const down = finals.slice(0, slots).map((f) => f.team);
    if (!down.includes("Coventry City")) {
      survived++;
      survivedCounts.set(covTotal, (survivedCounts.get(covTotal) ?? 0) + 1);
    }
    for (const team of down) relegatedCount[team] = (relegatedCount[team] ?? 0) + 1;
    if (chunkRuns > 0 && run + 1 < runs && (run + 1) % chunkRuns === 0) yield run + 1;
  }

  covTotals.sort((a, b) => a - b);
  const pct = (p: number) => covTotals[Math.min(covTotals.length - 1, Math.floor(p * covTotals.length))] ?? 0;
  const relegatedPctByTeam: Record<string, number> = {};
  for (const [team, count] of Object.entries(relegatedCount)) {
    relegatedPctByTeam[team] = (count / runs) * 100;
  }
  const minTotal = covTotals[0] ?? cov.points;
  const maxTotal = covTotals[covTotals.length - 1] ?? cov.points;
  const distribution: PointsDistributionBin[] = [];
  for (let points = minTotal; points <= maxTotal; points += 1) {
    let seasons = 0;
    let stayedUp = 0;
    for (let near = points - 1; near <= points + 1; near += 1) {
      seasons += totalCounts.get(near) ?? 0;
      stayedUp += survivedCounts.get(near) ?? 0;
    }
    distribution.push({
      points,
      pct: ((totalCounts.get(points) ?? 0) / runs) * 100,
      survivalPct: seasons > 0 ? (stayedUp / seasons) * 100 : 0,
    });
  }
  return {
    survivalPct: (survived / runs) * 100,
    meanPoints: covTotals.reduce((sum, total) => sum + total, 0) / Math.max(1, runs),
    medianPoints: pct(0.5),
    p10Points: pct(0.1),
    p90Points: pct(0.9),
    distribution,
    relegatedPctByTeam,
  };
}

/**
 * Fan voice for update details: this site is for Coventry fans, so stored or
 * freshly extracted copy that names Coventry in prose reads as us/we/our.
 * Headlines keep the club name where a scoreline needs identifying.
 */
/**
 * Standard Latest attribution (23 Dec 2026, same rule as pundits):
 * every tile reads "Outlet · 22 Dec 2026" — plain outlet only.
 * Extraction sometimes stores "EPL News reporting Sky Sports News,
 * 22 Dec 2026", "Football League World via Yardbarker" or a
 * descriptor ("Oddschecker relegation odds"); strip the syndication
 * clutter, descriptor and duplicate date (the tile meta line already
 * shows the item date). Keep in sync with merge-snapshot.mjs, which
 * normalises stored labels the same way on publish.
 */
export function cleanSourceLabel(label: string): string {
  return label
    .replace(/,\s*(?:updated\s+)?\d{1,2}\s+\w{3,9}\s+\d{4}$/i, "")
    .split(/\s+(?:reporting|citing|via)\s+/i)[0]!
    .replace(/\s+(?:transfer rumours?|relegation odds|injury list)$/i, "")
    .trim();
}

export function fanVoice(text: string): string {
  // Outlet / place names are not the team: "BBC Coventry &
  // Warwickshire" and "Coventry Telegraph" must never fan-voice into
  // "BBC us & Warwickshire" (Kevin screenshot, 23 Dec 2026). Park
  // them behind placeholders, convert the team mentions, restore.
  const parked: string[] = [];
  const park = (m: string) => `\u0000${parked.push(m) - 1}\u0000`;
  return text
    .replace(/\bBBC Coventry(?:\s*&\s*Warwickshire)?\b/g, park)
    .replace(/\bCoventry (?:Telegraph|Live)\b/g, park)
    .replace(/\bCoventryLive\b/g, park)
    .replace(/(\d+)(st|nd|rd|th)-placed Coventry(?: City)?\b/g, "us in $1$2")
    .replace(/^Coventry(?: City)?'s\b/, "Our")
    .replace(/\bCoventry(?: City)?'s\b/g, "our")
    .replace(/\bCoventry(?: City)? are\b/g, "We are")
    .replace(/\bCoventry(?: City)? have\b/g, "We have")
    .replace(/\bCoventry(?: City)?\b/g, "us")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => parked[Number(i)]!);
}

/**
 * Continuous survival-likelihood colour scale, muted to sit on navy:
 * near 0% red, ~50% amber, near 100% green. Computed from the value, so
 * refreshed estimates recolour automatically. Numbers stay the primary
 * signal — colour is the at-a-glance read.
 */
export function survivalColour(pct: number) {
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
 * Fixture swing significance label ("Big" / "Huge" / "Season-defining",
 * stored with a " swing" suffix): display text plus a heat colour so the
 * label stands out on the card — amber → orange → red as significance
 * rises. Unknown labels fall back to white.
 */
export function swingSignificance(label: string): { text: string; colour: string } {
  const text = label.replace(/ swing$/, "");
  const colour =
    text === "Season-defining" ? "hsl(4 92% 74%)"
    : text === "Huge" ? "hsl(24 96% 68%)"
    : text === "Big" ? "hsl(40 90% 70%)"
    : "#ffffff";
  return { text, colour };
}

/**
 * Hero verdict with its probabilities highlighted on the same
 * red-amber-green survival scale: a survival % colours by its own value,
 * a relegation % or relegation odds (10/11) by the survival chance they
 * imply — so 60.8% glows yellow-green and 10/11 to go down glows amber.
 */

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0] ?? "th");
}


/** Days from snapshot as-of date to a fixture label like "Sun 27 Dec". */
export function daysUntilFixture(fixtureDate?: string, asOf?: string): number | null {
  if (!fixtureDate || !asOf) return null;
  const asOfMs = parseDateLabel(asOf);
  const m = fixtureDate.match(/(\d{1,2})\s+([A-Za-z]+)/);
  if (asOfMs === null || !m) return null;
  const month = MONTHS[(m[2] ?? "").toLowerCase()];
  if (month === undefined) return null;
  const year = new Date(asOfMs).getUTCFullYear();
  let fx = Date.UTC(year, month, Number(m[1]));
  if (fx < asOfMs - 180 * 86_400_000) fx = Date.UTC(year + 1, month, Number(m[1]));
  return Math.round((fx - asOfMs) / 86_400_000);
}

/**
 * Live countdown to the next fixture, for the hero next-fixture tile.
 * Kick-off times in the snapshot are UK local times, so they are
 * converted from Europe/London explicitly — a fan abroad still counts
 * down to the real kick-off, not their own 14:00. Fixtures with no
 * confirmed kick-off (date-only, e.g. March onwards before TV picks)
 * return null and the tile simply shows no countdown.
 */
function londonOffsetMs(ms: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(ms));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

export function kickoffMs(fixtureDate?: string, kickoff?: string, nowMs = Date.now()): number | null {
  if (!fixtureDate || !kickoff) return null;
  const date = fixtureDate.match(/(\d{1,2})\s+([A-Za-z]+)/);
  const time = kickoff.match(/^(\d{1,2}):(\d{2})$/);
  if (!date || !time) return null;
  const month = MONTHS[(date[2] ?? "").toLowerCase()];
  if (month === undefined) return null;
  // Fixture labels carry no year; anchor on now, rolling Dec→Jan.
  let year = new Date(nowMs).getUTCFullYear();
  let guess = Date.UTC(year, month, Number(date[1]), Number(time[1]), Number(time[2]));
  if (guess < nowMs - 180 * 86_400_000) {
    year += 1;
    guess = Date.UTC(year, month, Number(date[1]), Number(time[1]), Number(time[2]));
  }
  return guess - londonOffsetMs(guess);
}

export type CountdownPhase = "countdown" | "matchday" | "live" | "pending";
export type CountdownUnit = { value: string; label: "D" | "H" | "M" | "S" };
export function countdownState(
  fixtureDate: string | undefined,
  kickoff: string | undefined,
  nowMs = Date.now(),
): { phase: CountdownPhase; text: string; units?: CountdownUnit[] } | null {
  const ko = kickoffMs(fixtureDate, kickoff, nowMs);
  if (ko === null) return null;
  const diff = ko - nowMs;
  if (diff > 0) {
    const totalSeconds = Math.floor(diff / 1000);
    const d = Math.floor(totalSeconds / 86_400);
    const h = Math.floor((totalSeconds % 86_400) / 3_600);
    const m = Math.floor((totalSeconds % 3_600) / 60);
    const s = totalSeconds % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    const clock = d > 0
      ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s`
      : h > 0
        ? `${h}h ${pad(m)}m ${pad(s)}s`
        : `${m}m ${pad(s)}s`;
    const sameLondonDay =
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "short" }).format(nowMs) ===
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "short" }).format(ko);
    const units: CountdownUnit[] = [
      { value: String(d), label: "D" },
      { value: pad(h), label: "H" },
      { value: pad(m), label: "M" },
      { value: pad(s), label: "S" },
    ];
    return sameLondonDay
      ? { phase: "matchday", text: `Matchday · ${clock}`, units }
      : { phase: "countdown", text: clock, units };
  }
  // Kicked off: "live" for a normal match duration, then honest
  // "result pending" until the hourly refresh rolls fixtures[0] on.
  if (diff > -2.25 * 3_600_000) return { phase: "live", text: "Live now — PUSB" };
  return { phase: "pending", text: "Result pending" };
}

/**
 * Dynamic hero verdict, generated from live data every render (hourly
 * refresh): gap to the drop, last result, Opta survival %, bookmaker
 * odds, next opponent and how close that game is. Style chosen by
 * Kevin 23 Dec 2026 bravado only when form earns it; 1 Jan 2027:
 * poor form (<=2 pts from last five) gets honest tone — "Cushion
 * intact, form alarming — Liverpool away next. Time to respond."
 * No "doubters rattled / you're next / beat them" on a losing run.
 */
const NUMBER_WORDS = ["No points","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten"];
export function computedVerdict(args: {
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
  lastResult?: string;
  recentForm?: string[];
  daysToNext?: number | null;
  focus?: HeroGameweekFocus;
}): { lead: string; rest: string } {
  const { pos, cushion, gamesLeft, optaSurvival, bookiesOdds } = args;
  const opta = `${optaSurvival.toFixed(1)}%`;
  const nextName = args.nextOpponent ? shortTeam(args.nextOpponent) : undefined;
  const gapWord = NUMBER_WORDS[Math.abs(cushion)] ?? `${Math.abs(cushion)}`;
  const formPts = (args.recentForm ?? []).slice(-5)
    .reduce((sum, r) => sum + (r === "W" ? 3 : r === "D" ? 1 : 0), 0);
  const poorForm = (args.recentForm?.length ?? 0) >= 3 && formPts <= 2;
  const venueWord = args.nextVenue === "H" ? "at home" : "away";
  const lead = poorForm
    ? pos >= 18
      ? `In the drop, form alarming${nextName ? ` — ${nextName} ${venueWord} next.` : "."}`
      : cushion === 0
        ? `Level with the drop, form alarming${nextName ? ` — ${nextName} ${venueWord} next.` : "."}`
        : `Cushion intact, form alarming${nextName ? ` — ${nextName} ${venueWord} next.` : "."}`
    : pos >= 18
      ? `In the drop, doubters circling${nextName ? ` — ${nextName}, you're next!` : "."}`
      : cushion === 0
        ? `Level with the drop, doubters rattled${nextName ? ` — ${nextName}, you're next!` : "."}`
        : `${gapWord} clear, doubters rattled${nextName ? ` — ${nextName}, you're next!` : "."}`;
  const last =
    args.lastResult === "W" ? "Last time out: a win. "
    : args.lastResult === "D" ? "Last time out: a point banked. "
    : args.lastResult === "L" ? "Last time out hurt. Response needed. "
    : "";
  const dayName = args.nextDate?.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)/)?.[1];
  const dayFull = dayName ? {Mon:"Monday",Tue:"Tuesday",Wed:"Wednesday",Thu:"Thursday",Fri:"Friday",Sat:"Saturday",Sun:"Sunday"}[dayName] : undefined;
  const when = args.daysToNext === 0 ? "today" : args.daysToNext === 1 ? "tomorrow" : dayFull;
  const approach = !nextName || poorForm ? ""
    : ` ${nextName} ${args.nextVenue === "H" ? "at home" : "away"}${when ? ` ${when}` : ""}. Beat them, and watch them panic below us.`;
  // Orphan guard (v1.4.1): bind the final words of lead/rest with
  // non-breaking spaces so "…panic below / us." can never strand
  // one word on the last line, whatever the dynamic copy is.
  const bindTail = (t: string) => t.replace(/ (\S+) (\S+)$/, "\u00a0$1\u00a0$2");
  const focus = args.focus;
  const mw = focus?.matchweek ? `MW${focus.matchweek}: ` : "";
  if ((focus?.phase === "round-live" || focus?.phase === "round-complete") && focus.result && focus.opponent) {
    const opp = shortTeam(focus.opponent);
    const resultWord = focus.result.outcome === "W" ? "Job done against"
      : focus.result.outcome === "D" ? "Point banked against" : "Beaten by";
    const live = focus.phase === "round-live";
    const gapLower = gapWord.toLowerCase();
    const remainingWord = (NUMBER_WORDS[focus.remaining] ?? `${focus.remaining}`).toLowerCase();
    const cushionText = cushion > 0 ? `${gapLower} clear${live ? " for now" : ""}`
      : cushion === 0 ? `level with the drop${live ? " for now" : ""}`
      : `${gapLower} short of safety${live ? " for now" : ""}`;
    return {
      lead: bindTail(`${mw}${resultWord} ${opp} ${focus.result.coventryGoals}–${focus.result.opponentGoals}.`),
      rest: bindTail(live
        ? `${ordinal(pos)} on ${args.points} points, ${cushionText} with ${remainingWord} game${focus.remaining === 1 ? "" : "s"} still to play. Opta give us ${opta} to stay up; the bookies still price us at ${bookiesOdds} to go down.`
        : `${ordinal(pos)} on ${args.points} points, ${cushionText}. Opta give us ${opta} to stay up; the bookies still price us at ${bookiesOdds} to go down.`),
    };
  }
  if (focus?.phase === "season-complete") {
    const survived = pos < 18;
    return {
      lead: bindTail(`${mw}${survived ? "Safe. The doubters can do one." : "Down, not done. We go again."}`),
      rest: bindTail(`Final table: ${ordinal(pos)} on ${args.points} points. ${survived ? "Premier League football again next season." : "We rebuild and come back swinging."}`),
    };
  }
  if (focus?.phase === "live" && focus.opponent) {
    return {
      lead: bindTail(`${mw}Live against ${shortTeam(focus.opponent)} — PUSB!`),
      rest: bindTail(`${ordinal(pos)} on ${args.points} points, ${gamesLeft} games left including this one. Opta give us ${opta} to stay up; the bookies still price us at ${bookiesOdds} to go down.`),
    };
  }
  return {
    lead: bindTail(`${mw}${lead}`),
    rest: bindTail(poorForm
      ? `${ordinal(pos)} on ${args.points} points, ${gamesLeft} games left. Time to respond. Opta give us ${opta} to stay up; the bookies still price us at ${bookiesOdds} to go down.`
      : `${last}${ordinal(pos)} on ${args.points} points, ${gamesLeft} games left. Opta give us ${opta} to stay up; the bookies still price us at ${bookiesOdds} to go down.${approach}`),
  };
}

/**
 * Share card: the live numbers packaged as one portrait image fans can
 * drop into WhatsApp / X / Reddit. Pure model here (unit-tested); the
 * canvas drawing lives in App.tsx. Everything derives from the same
 * snapshot figures as the hero, so the card can never disagree with
 * the page. The share URL carries UTM tags (Kevin's standing rule for
 * outbound links); the channel is unknown at share-sheet time, so the
 * source is the card itself.
 */
export type ShareCardModel = {
  state: "relegated" | "safe" | "in-drop" | "scrap";
  buttonLabel: string;
  modalTitle: string;
  season: string;
  lead: string;
  /** Punchy closing line under the lead, dynamic on cushion/next game. */
  strap: string;
  /** Metrics-panel heading, dynamic on which way Opta lean. */
  chanceHeading: string;
  optaPct: string;
  optaValue: number;
  modelPct: string;
  bookiesPct: string;
  bookiesOdds: string;
  /** Canvas label over bookiesPct: just "Bookmakers" (Kevin,
   * 26 Dec 2026) — word, then the % below it. */
  bookiesLabel: string;
  position: string;
  positionLabel: string;
  cushion: string;
  cushionLabel: string;
  nextValue: string;
  nextLabel: string;
  asOf: string;
  shareTitle: string;
  shareText: string;
  shareUrl: string;
  filename: string;
};

export function shareCardModel(args: {
  season: string;
  lead: string;
  optaSurvival: number;
  modelSurvival: number | null;
  bookiesSurvival: number;
  bookiesOdds: string;
  pos: number;
  points: number;
  cushion: number;
  gamesLeft: number;
  nextOpponent?: string;
  nextVenue?: "H" | "A";
  nextDate?: string;
  nextKickoff?: string;
  asOf: string;
  focus?: HeroGameweekFocus;
}): ShareCardModel {
  const optaPct = `${args.optaSurvival.toFixed(1)}%`;
  const asOfMs = parseDateLabel(args.asOf);
  const dateSlug = asOfMs === null
    ? "latest"
    : new Date(asOfMs).toISOString().slice(0, 10);
  const nextName = args.nextOpponent ? shortTeam(args.nextOpponent) : "—";
  const nextWhen = [args.nextDate, args.nextKickoff].filter(Boolean).join(" · ");
  // The lead already names the next opponent, so the strap uses the
  // pronoun — no repetition. In the drop, "panic below us" would be
  // nonsense, so the line flips to the climb instead.
  const relegated = args.gamesLeft === 0 && args.pos >= 18;
  const safe = (args.gamesLeft === 0 && args.pos < 18) || args.cushion > args.gamesLeft * 3;
  const state = relegated ? "relegated" as const : safe ? "safe" as const : args.pos >= 18 ? "in-drop" as const : "scrap" as const;
  const focus = args.focus;
  const strap = relegated
    ? "Down, not done. We go again."
    : safe
      ? "Safe. The doubters can do one."
      : focus?.phase === "round-live"
        ? args.cushion > 0 ? `${(NUMBER_WORDS[args.cushion] ?? args.cushion)} clear for now.`
          : args.cushion === 0 ? "Level with danger for now."
          : `${(NUMBER_WORDS[Math.abs(args.cushion)] ?? Math.abs(args.cushion))} short of safety for now.`
        : focus?.phase === "round-complete"
          ? args.cushion > 0 ? `${(NUMBER_WORDS[args.cushion] ?? args.cushion)} clear.`
            : args.cushion === 0 ? "Level with danger."
            : `${(NUMBER_WORDS[Math.abs(args.cushion)] ?? Math.abs(args.cushion))} short of safety.`
        : focus?.phase === "live"
          ? "Every point matters now."
          : !args.nextOpponent
    ? "Every point is a punch."
    : args.cushion > 0
      ? "Beat them, and watch them panic below us."
      : args.cushion === 0
        ? "Beat them, and put daylight between us and danger."
        : "Beat them. Start the climb.";
  return {
    season: args.season,
    lead: args.lead,
    strap,
    state,
    buttonLabel: relegated ? "Share the card" : safe ? "Share & wind them up" : "Share & stir it",
    modalTitle: relegated ? "Down, not done" : "Ready to share the survival card?",
    chanceHeading: relegated
      ? "The numbers told the story"
      : safe
        ? "Safe — Opta called it"
        : args.optaSurvival >= 50
          ? "Opta back us to stay up"
          : "Opta say we're in trouble",
    optaPct,
    optaValue: args.optaSurvival,
    modelPct: args.modelSurvival == null ? "––.–%" : `${args.modelSurvival.toFixed(1)}%`,
    bookiesPct: `${args.bookiesSurvival.toFixed(1)}%`,
    bookiesOdds: args.bookiesOdds,
    bookiesLabel: "Bookmakers",
    position: ordinal(args.pos),
    positionLabel: `${args.points} pts banked`,
    cushion: `${args.cushion >= 0 ? "+" : ""}${args.cushion}`,
    cushionLabel: relegated ? "Relegated" : safe ? "Safe" : focus?.phase === "round-live" ? "Clear for now" : args.cushion > 0
      ? "Clear of the drop"
      : args.cushion === 0
        ? "Level with danger"
        : "Short of safety",
    nextValue: (focus?.phase === "round-live" || focus?.phase === "round-complete") && focus.result
      ? `${focus.result.coventryGoals}–${focus.result.opponentGoals}`
      : focus?.phase === "season-complete" ? ordinal(args.pos) : nextName,
    nextLabel: (focus?.phase === "round-live" || focus?.phase === "round-complete") && focus.opponent
      ? `Full time v ${shortTeam(focus.opponent)}`
      : focus?.phase === "season-complete"
        ? "Final table settled"
        : args.nextOpponent
          ? `Next up · ${args.nextVenue === "H" ? "home" : "away"}${nextWhen ? ` · ${nextWhen}` : ""}`
          : `${args.gamesLeft} games to save us`,
    asOf: args.asOf,
    shareTitle: "Coventry City Survival Tracker — PUSB!",
    shareText: relegated
      ? `${args.lead} ${strap} PUSB!`
      : safe
        ? `${args.lead} ${strap} Opta gave us ${optaPct} to stay up. PUSB!`
        : `${args.lead} ${strap} Opta give us ${optaPct} to stay up; the bookies still price us at ${args.bookiesOdds} to go down. PUSB!`,
    shareUrl: "https://skybluesurvival.co.uk/?utm_source=share-card&utm_medium=share&utm_campaign=survival-card",
    filename: `sky-blue-survival-${dateSlug}.png`,
  };
}

/** Cushion bar (Rival Risk): points clear of 18th on a fixed
 *  -6..+10 scale. Zones: red in/level with the drop, amber a
 *  result from trouble, sky clear-not-safe, green breathing room.
 *  Marker clamps to the scale; the number itself never lies. */
export function cushionBarModel(args: { cushion: number; pos: number; gamesLeft: number }) {
  const min = -6, max = 10;
  const clamped = Math.min(max, Math.max(min, args.cushion));
  const markerPct = ((clamped - min) / (max - min)) * 100;
  const relegated = args.gamesLeft === 0 && args.pos >= 18;
  const safe = (args.gamesLeft === 0 && args.pos < 18) || args.cushion > args.gamesLeft * 3;
  const zone = relegated ? "relegated" as const
    : safe ? "safe" as const
    : args.cushion <= 0 ? "danger" as const
    : args.cushion <= 3 ? "tight" as const
    : args.cushion <= 6 ? "clear" as const
    : "breathing" as const;
  const headline = relegated ? "Down. The cushion ran out."
    : safe ? "Safe. Cushion did its job."
    : args.cushion < 0 ? `${Math.abs(args.cushion)} short of safety`
    : args.cushion === 0 ? "Level with danger"
    : `+${args.cushion} clear of the drop`;
  const verdict = relegated ? "Down, not done. We go again."
    : safe ? "The doubters can do one."
    : args.cushion < 0 ? "In the drop. Start the climb."
    : args.cushion === 0 ? "One bad weekend and we're in it."
    : args.cushion <= 3 ? "A result from trouble. No slip-ups."
    : args.cushion <= 6 ? "Clear, not safe. Keep them below us."
    : "Breathing room. Don't get comfortable.";
  return { min, max, markerPct, zone, headline, verdict };
}

/** Rival Risk bar fill. A small-but-real probability (Spurs 2.5% down,
 *  23 Dec 2026) rendered as a near-invisible dot on the 0-100 scale,
 *  which read as a bug. Keep the width honest in percent, but give any
 *  non-zero fill a minimum visible width so it reads as a bar. */
export function rivalBarFill(pct: number | null | undefined): { widthPct: number; minWidthPx: number } {
  if (pct == null || !Number.isFinite(pct) || pct <= 0) return { widthPct: 0, minWidthPx: 0 };
  return { widthPct: Math.min(100, pct), minWidthPx: 28 };
}

/** Mobile/tablet fill for the hero Games Left tile (23 Dec 2026): on
 * phones the tile sits beside the taller next-fixture countdown tile,
 * leaving dead space. Points pace to the usual-safety 36 line — same
 * target and cheapest-route maths as What We Need — fills it with
 * something useful instead of decoration. */
export function gamesLeftTileModel(args: { points: number; gamesLeft: number }) {
  const target = 36;
  const needed = Math.max(0, target - args.points);
  const progressPct = Math.min(100, Math.max(0, (args.points / target) * 100));
  if (needed === 0) {
    return { target, needed, progressPct, headline: `${target} banked. Feet up.`, sub: "Usual safety reached" };
  }
  if (args.gamesLeft <= 0) {
    return { target, needed, progressPct, headline: `${needed} short of ${target}`, sub: "Season done" };
  }
  const wins = Math.floor(needed / 3);
  const draws = needed - wins * 3;
  const route = [wins > 0 ? `${wins}W` : null, draws > 0 ? `${draws}D` : null].filter(Boolean).join(" · ");
  return {
    target,
    needed,
    progressPct,
    headline: `${needed} more to ${target} pts`,
    sub: `${(needed / args.gamesLeft).toFixed(2)}/game needed\n${route} gets us there`,
  };
}

/** Extra Games Left fill (Kevin, 31 Dec 2026): while the hero tile
 * beside it shows a full-time result (tall score + match stats), the
 * Games Left tile has dead space — fill it with the next fixture and
 * the points-per-game needed to reach 36. The moment the hero flips
 * to the next gameweek's fixture tile this must disappear, or the
 * next opponent would be duplicated in two tiles. Null in every
 * other phase (upcoming/matchday/live/result-pending/season-complete),
 * when there is no next fixture, or when 36 is already banked. */
export function gamesLeftExtraModel(args: {
  phase: HeroFocusPhase;
  nextFixture?: Fixture | null;
  points: number;
  gamesLeft: number;
}): { nextLine: string; nextTeamLine: string; nextDateLine: string; paceLine: string } | null {
  if (args.phase !== "round-live" && args.phase !== "round-complete") return null;
  const f = args.nextFixture;
  if (!f || args.gamesLeft <= 0) return null;
  const target = 36;
  const needed = target - args.points;
  if (needed <= 0) return null;
  const pace = (needed / args.gamesLeft).toFixed(2).replace(/0$/, "");
  return {
    nextLine: `Next: ${shortTeam(f.opponent)} (${f.venue}) · ${f.date}`,
    // Venue bound to the team with a non-breaking space and the date
    // kept on its own line (Kevin, 31 Dec 2026): text-balance wrapped
    // "Next: Liverpool / (A) · Sat 2 Jan" on mobile, stranding (A).
    nextTeamLine: `Next: ${shortTeam(f.opponent)}\u00a0(${f.venue})`,
    nextDateLine: f.date.replaceAll(" ", "\u00a0"),
    paceLine: `${pace} pts/game to ${target}`,
  };
}

/** Mobile/tablet fill for the hero cushion (+4) tile (23 Dec 2026):
 * beside the two-line Position label the tile ended in dead space.
 * A mini version of the Rival Risk cushion bar — same −6..+10 scale,
 * zones and verdict as cushionBarModel, so the two can never disagree —
 * plus who actually sits 18th and how many clubs are below us. */
export function cushionTileModel(args: {
  cushion: number; pos: number; gamesLeft: number;
  eighteenthTeam?: string; eighteenthPoints?: number;
}) {
  const bar = cushionBarModel(args);
  const headline = bar.zone === "relegated" ? "Down, not done."
    : bar.zone === "safe" ? "Safe. Feet up."
    : bar.verdict.split(". ")[0]!.replace(/\.$/, "") + ".";
  const clubsBelow = Math.max(0, 20 - args.pos);
  const belowLine = clubsBelow === 0 ? "Nobody below us"
    : `${clubsBelow} club${clubsBelow === 1 ? "" : "s"} below us`;
  const eighteenthLine = args.eighteenthTeam && args.eighteenthPoints != null
    ? `${shortTeam(args.eighteenthTeam)} 18th on ${args.eighteenthPoints} pts`
    : null;
  return {
    ...bar,
    headline,
    sub: [eighteenthLine, belowLine].filter(Boolean).join("\n"),
  };
}

/** Mobile/tablet fill for the hero Position tile, balancing the
 * cushion tile beside it (23 Dec 2026): recent form points and the
 * gap to the club directly above us. */
export function positionTileModel(args: {
  pos: number; points: number; form?: string[];
  aboveTeam?: string; abovePoints?: number;
}) {
  const form = args.form ?? [];
  const formPoints = form.reduce((sum, r) => sum + (r === "W" ? 3 : r === "D" ? 1 : 0), 0);
  const headline = form.length
    ? `${formPoints} pt${formPoints === 1 ? "" : "s"} from last ${form.length === 5 ? "five" : form.length}`
    : "Form unavailable";
  const gap = args.abovePoints != null ? args.abovePoints - args.points : null;
  const sub = args.pos <= 1 ? "Top of the pile"
    : gap != null && args.aboveTeam
      ? gap <= 0 ? `Level with ${shortTeam(args.aboveTeam)}`
        : `${gap} pt${gap === 1 ? "" : "s"} behind ${shortTeam(args.aboveTeam)}`
      : "";
  return { form, formPoints, headline, sub };
}

/** UI17 #14 + v1.4.2 readability fix: survival-over-time sparkline
 * geometry. Kevin (24 Dec): the fixed 0-100 scale in a 32px strip
 * was unreadable — 54-68% collapsed to a near-flat line with no
 * labels. Now a padded scale: domain snapped out to 5% steps with
 * at least a 25-point span (so small moves still aren't
 * exaggerated), axis min/max labelled in the UI, 50% reference
 * line positioned on the same scale. Coordinates are percentages
 * of width/height so the UI can overlay HTML markers/labels that
 * don't distort when the SVG stretches. */
export function sparklineModel(values: number[], width = 100, height = 100) {
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 2) return { points: "", markers: [] as {x:number;y:number;value:number}[], midY: height / 2, fiftyY: null as number | null, domainMin: 0, domainMax: 100 };
  let domainMin = Math.floor((Math.min(...pts) - 5) / 5) * 5;
  let domainMax = Math.ceil((Math.max(...pts) + 5) / 5) * 5;
  while (domainMax - domainMin < 25) {
    if (domainMin > 0) domainMin -= 5;
    if (domainMax - domainMin < 25 && domainMax < 100) domainMax += 5;
    if (domainMin <= 0 && domainMax >= 100) break;
  }
  domainMin = Math.max(0, domainMin);
  domainMax = Math.min(100, domainMax);
  const yFor = (value: number) =>
    Math.round((height - ((Math.max(domainMin, Math.min(domainMax, value)) - domainMin) / (domainMax - domainMin)) * height) * 10) / 10;
  const markers = pts.map((value, i) => ({
    x: Math.round((i / (pts.length - 1)) * width * 10) / 10,
    y: yFor(value),
    value,
  }));
  return {
    points: markers.map((m) => `${m.x},${m.y}`).join(" "),
    markers,
    midY: yFor(50),
    fiftyY: domainMin <= 50 && 50 <= domainMax ? yFor(50) : null,
    domainMin,
    domainMax,
  };
}

/** UI17 #12: Rival Risk lens ordering. */
export type RivalLens = "risk" | "table" | "form";
export function formPoints(form?: string[]): number {
  return (form ?? []).reduce((s, r) => s + (r === "W" ? 3 : r === "D" ? 1 : 0), 0);
}
export function sortRivals<T extends { relegationPct: number | null }>(
  rows: T[], lens: RivalLens,
  meta: (row: T) => { pos?: number; points?: number; form?: string[]; risk?: number },
): T[] {
  const sorted = [...rows];
  if (lens === "table") sorted.sort((a, b) => (meta(a).pos ?? 99) - (meta(b).pos ?? 99));
  else if (lens === "form") sorted.sort((a, b) => formPoints(meta(b).form) - formPoints(meta(a).form) || (meta(a).pos ?? 99) - (meta(b).pos ?? 99));
  else sorted.sort((a, b) => (b.relegationPct ?? meta(b).risk ?? 0) - (a.relegationPct ?? meta(a).risk ?? 0));
  return sorted;
}

/** Fixtures expand/collapse labels (Kevin, 26 Dec 2026): every
 * filter combination defaults to its first five matches, so the
 * buttons name that filter and its dynamic count — "Show all 11
 * home fixtures" / "Show next five home only". Unfiltered keeps
 * the plain wording. */
export function fixtureFilterDescriptor(
  primary: "all" | "six" | "home" | "away",
  difficulty: number | null,
): string {
  const parts: string[] = [];
  if (primary === "six") parts.push("six-pointer");
  else if (primary !== "all") parts.push(primary);
  const diff = ["", "banker", "winnable", "scrap", "underdogs", "free hit"][difficulty ?? 0];
  if (diff) parts.push(diff);
  return parts.join(" ");
}
export function fixturesExpandLabel(primary: "all" | "six" | "home" | "away", difficulty: number | null, count: number): string {
  const d = fixtureFilterDescriptor(primary, difficulty);
  return `Show all ${count} ${d ? `${d} ` : ""}fixtures`;
}
export function fixturesCollapseLabel(primary: "all" | "six" | "home" | "away", difficulty: number | null): string {
  const d = fixtureFilterDescriptor(primary, difficulty);
  return `Show next five${d ? ` ${d}` : ""} only`;
}
