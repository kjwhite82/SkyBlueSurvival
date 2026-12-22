// Static data layer: the whole tracker is driven by data.json at the
// site root. Muse refreshes that file every 6 hours and pushes it to
// the repo; GitHub Pages serves it as-is. No server, no API keys.

export interface TeamRow {
  pos: number; team: string; played: number; won: number; drawn: number;
  lost: number; gf: number; ga: number; gd: number; points: number;
  form?: ("W" | "D" | "L")[];
}
export interface OptaRow { team: string; predictedPoints: number | null; relegationPct: number; }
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
  fixtures: Fixture[];
  cumulativePoints: { matchweek: number; points: number }[];
  updates: UpdateItem[];
  tracker: UpdateItem[];
  weekend?: { matchweek: number; fixtures: { home: string; away: string; date: string; kickoff?: string }[] };
  marketStrength?: Record<string, number>;
  /** Clubs whose marketStrength is a labelled estimate, team -> value. */
  marketStrengthEstimated?: Record<string, number>;
  marketStrengthAsOf?: string;
  formRatings?: Record<string, FormRating>;
  formModel?: FormModel;
  leverageModel?: LeverageModel;
  sources: { label: string; url: string }[];
}
export interface RefreshStatus {
  asOf: string | null;
  attemptedAt?: string | null;
  error: string | null;
  late?: boolean;
  running?: boolean;
  runningUntil?: string | null;
  key?: string;
  items?: Record<string, unknown>;
}
export interface SnapshotResponse { snapshot: Snapshot; status: RefreshStatus; }

export const api = {
  async getSnapshot(_args: Record<string, never> = {}): Promise<SnapshotResponse> {
    const res = await fetch("./data.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`data.json ${res.status}`);
    return (await res.json()) as SnapshotResponse;
  },
};
export type ApiResponse<T, K extends keyof T> = Awaited<ReturnType<T[K] & ((...a: never[]) => unknown)>>;
