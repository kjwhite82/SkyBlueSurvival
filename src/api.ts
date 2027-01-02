// Static data layer: the whole tracker is driven by data.json at the
// site root. Muse checks through the day and pushes material changes to
// the repo; GitHub Pages serves it as-is. No server, no API keys.

export interface TeamRow {
  pos: number; team: string; played: number; won: number; drawn: number;
  lost: number; gf: number; ga: number; gd: number; points: number;
  form?: ("W" | "D" | "L")[];
}
export interface OptaRow {
  team: string;
  predictedPoints: number | null;
  /** Null when the Opta source published predicted points for this
   * club but no relegation % (typical above the relegation section).
   * Never invent one: Rival Risk falls back to the site-model % and
   * labels it as such (Kevin, 26 Dec 2026: new scrap teams such as
   * Bournemouth must still get their Opta predicted total). */
  relegationPct: number | null;
}
export interface Fixture {
  matchweek: number; date: string; kickoff?: string; opponent: string; venue: "H" | "A";
  fdr: number;
  /** Alias of marketXPts; the site model and simulator remain market-based. */
  xPts?: number | null;
  /** Odds-implied expected points. */
  marketXPts?: number | null;
  /** Form expected points: GF/GA this season, shrunk to average. Not xG. */
  formXPts?: number | null;
  /** Fixtures-section comparison only: 50% market + 50% form. */
  blendedXPts?: number | null;
  formExpectedGoalsFor?: number | null;
  formExpectedGoalsAgainst?: number | null;
  oddsNote?: string;
  /** Quoted bookmaker draw price (fractional), shown wherever oddsNote is. */
  drawOdds?: string;
  /** Match leverage: model survival % with this result fixed W/D/L. */
  leverage?: FixtureLeverage | null;
}
export interface FixtureLeverage {
  winSurvivalPct: number; drawSurvivalPct: number; lossSurvivalPct: number;
  /** winSurvivalPct − lossSurvivalPct, percentage points. */
  swingPp: number;
  winDeltaPp: number; drawDeltaPp: number; lossDeltaPp: number;
  /** 1 = biggest swing among remaining fixtures. */
  rank: number; label: string;
}
export interface LeverageModel {
  available: boolean; asOf: string | null; runs: number; seed: number;
  baselineSurvivalPct: number | null; label: string; fallback?: string;
}
export interface FormRating {
  attack: number; defenceLeak: number;
  gfPerGameShrunk: number; gaPerGameShrunk: number;
}
export interface FormModel {
  available: boolean; label: string; priorGames: number;
  leagueAvgGoalsPerTeamGame: number | null;
  homeMultiplier: number; awayMultiplier: number;
  marketWeight: number; formWeight: number;
  totals: { fixtures: number; marketXPts: number; formXPts: number | null; blendedXPts: number };
  fallback?: string;
}
export interface UpdateItem {
  date: string;
  kickoff?: string; headline: string; detail: string;
  impact: "helps" | "hurts" | "watch"; category: string;
  sourceLabel: string; sourceUrl: string;
  /** Tag filters (Kevin, 24 Dec 2026): a tile can carry several
   * tags (e.g. money + club) but exactly one impact. */
  tags?: ("money" | "pressure" | "transfer" | "injury")[];
}
/**
 * Pundit sentiment: named opinion, paraphrased with attribution and a
 * link. Display only — never an input to the model or simulator.
 */
export interface PunditItem {
  pundit: string;
  /** Punchy but factual background tag, max 24 chars, e.g. "PL record scorer". */
  background?: string;
  outlet: string;
  /** Human-readable date as reported, e.g. "11 Dec 2026" or "2–3 Dec 2026". */
  date: string;
  /** ISO date used only for sorting when `date` is a range. */
  sortDate?: string;
  /** One-line paraphrase in our words — never a lifted quote. */
  paraphrase: string;
  sentiment: "backing" | "worried" | "writing-off";
  /** Short headline for the tile, max 24 chars, e.g. "Backing, with a warning". */
  kicker?: string;
  sourceUrl: string;
  /** Optional context tag, e.g. "Pre-season" or "Match preview". */
  note?: string;
}
/** One rival-round fixture. `wanted` is captured from the pre-round
 * table (who we were rooting for) so the post-round verdict cannot be
 * rewritten by the new table. `rank` is the fixture's importance
 * ranking for the round, frozen when the round is first set
 * (Kevin, 26 Dec 2026): results landing mid-round must not reshuffle
 * the order. Scores appear once the game is played. */
export interface WeekendFixture {
  home: string; away: string; date: string; kickoff?: string;
  /** Frozen importance rank within the round (1 = matters most). */
  rank?: number;
  /** ISO kick-off, for the halfway flip to the next round. */
  kickoffAt?: string;
  homeGoals?: number; awayGoals?: number;
  /** Fixture state when there is no full-time score. Only
   * "postponed" settles a round for hero rollover; delayed or
   * abandoned games keep the round live until a score or an
   * official postponement lands (Kevin, 27 Dec 2026). */
  status?: "postponed" | "delayed" | "abandoned";
  wanted?: "home" | "draw" | "away" | "none";
  /** Punchy post-round verdict line, written with the score. */
  verdict?: string;
  /** Post-match stats for Coventry's game only (Kevin, 28 Dec
   * 2026): one hero line — possession, shots, on target, plus xG
   * when sourced (2 Jan 2027). Captured by editorial refresh from
   * one named source (FotMob/Opta preferred, BBC Sport fallback).
   * Absent until sourced — UI hides the line rather than
   * inventing stats. */
  matchStats?: MatchStats;
}
export interface MatchStats {
  homePossession: number; awayPossession: number;
  homeShots: number; awayShots: number;
  homeShotsOnTarget: number; awayShotsOnTarget: number;
  /** Expected goals, both or neither, with their own provider:
   * xG models differ, so xgSource is named separately and never
   * assumed to be `source`. */
  homeXg?: number; awayXg?: number; xgSource?: string;
  /** Named provider, e.g. "FotMob" — providers differ. */
  source: string;
  /** ISO date the stats were captured. */
  asOf: string;
}
export interface WeekendRound {
  matchweek: number;
  fixtures: WeekendFixture[];
  /** The following round, shown once halfway between rounds. */
  next?: { matchweek: number; fixtures: WeekendFixture[] };
  /** ISO instant the panel flips from results to `next`. */
  flipsAt?: string;
  /** Cushion (points clear of 18th) before / after the round. */
  cushionBefore?: number;
  cushionAfter?: number;
}
export interface StatsRow {
  team: string; played: number; points: number;
  /** Expected points from chance quality (xG), season to date. */
  xPts: number; xG: number; xGA: number;
}
export interface StatsPanel {
  /** Named provider; xG models differ, never mix providers. */
  source: string; sourceUrl: string;
  /** Human date the figures were captured, e.g. "2 January 2027". */
  asOf: string;
  /** Bottom half only: exactly the 10 clubs in 11th-20th. */
  rows: StatsRow[];
}
export interface Snapshot {
  asOf: string;
  season: string;
  heroVerdict?: { lead: string; rest: string };
  table: TeamRow[];
  opta: OptaRow[];
  optaTrend: { label: string; relegationPct: number; predictedPoints: number | null }[];
  odds: {
    coventry: string; manCity: string; ipswich: string; asOf: string;
    rivals?: Record<string, string>;
  };
  /** Date of the Opta set in `opta` (not the snapshot date). */
  optaAsOf?: string;
  fixtures: Fixture[];
  cumulativePoints: { matchweek: number; points: number }[];
  updates: UpdateItem[];
  tracker: UpdateItem[];
  /** Merged "Latest in the relegation battle" feed (23 Dec 2026):
   * union of updates+tracker plus the wider news types, deduped,
   * last 14 days, capped at 100. Optional so older snapshots and
   * the pre-merge refresh still render (UI falls back to
   * updates+tracker). */
  latest?: UpdateItem[];
  pundits?: PunditItem[];
  weekend?: WeekendRound;
  marketStrength?: Record<string, number>;
  /** Clubs whose marketStrength is a labelled estimate, team -> value. */
  marketStrengthEstimated?: Record<string, number>;
  marketStrengthAsOf?: string;
  formRatings?: Record<string, FormRating>;
  formModel?: FormModel;
  leverageModel?: LeverageModel;
  /** Expected-points stats tile (Kevin, 2 Jan 2027). Optional:
   * absent, or any row not matching the table, hides the tile. */
  stats?: StatsPanel;
  sources: { label: string; url: string }[];
}
export interface RefreshStatus {
  /** Last material data change; never advances on a no-change check. */
  asOf: string | null;
  /** Last scheduled full check, even when nothing material changed. */
  checkedAt?: string | null;
  attemptedAt?: string | null;
  error: string | null;
  late?: boolean;
  running?: boolean;
  runningUntil?: string | null;
  key?: string;
  items?: Record<string, unknown>;
}
export interface SnapshotResponse { snapshot: Snapshot; status: RefreshStatus; }

/**
 * Single-file previews (scripts/make-preview.mjs) embed the snapshot as
 * window.__DATA__ because there is no sibling data.json to fetch — e.g.
 * inside a Muse artifact, where "./data.json" 404s. The live site never
 * sets __DATA__, so production behaviour is unchanged: fetch first, and
 * only fall back to the embedded copy when the fetch fails, returns a
 * non-OK status, or does not parse as a snapshot.
 */
function embeddedSnapshot(): SnapshotResponse | null {
  if (typeof window === "undefined") return null;
  const data = (window as unknown as { __DATA__?: SnapshotResponse }).__DATA__;
  return data?.snapshot && Array.isArray(data.snapshot.table) ? data : null;
}

export const api = {
  async getSnapshot(_args: Record<string, never> = {}): Promise<SnapshotResponse> {
    try {
      const res = await fetch("./data.json", { cache: "no-cache" });
      if (!res.ok) throw new Error(`data.json ${res.status}`);
      const data = (await res.json()) as SnapshotResponse;
      if (!data?.snapshot || !Array.isArray(data.snapshot.table))
        throw new Error("data.json: not a snapshot");
      return data;
    } catch (err) {
      const embedded = embeddedSnapshot();
      if (embedded) return embedded;
      throw err;
    }
  },
};
export type ApiResponse<T, K extends keyof T> = Awaited<ReturnType<T[K] & ((...a: never[]) => unknown)>>;
