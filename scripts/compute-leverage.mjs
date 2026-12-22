#!/usr/bin/env node
// Deterministic match-leverage enrichment for tracker data.json.
//
// Run in the publish pipeline AFTER compute-form-xpts.mjs and BEFORE
// validate-data.mjs:
//   node scripts/compute-form-xpts.mjs data.json
//   node scripts/compute-leverage.mjs data.json
//   node scripts/validate-data.mjs data.json published.json
//   node scripts/update-seo-pages.mjs data.json .
//
// Question answered (Reddit suggestion, 22 Dec 2026): how much does each
// remaining fixture actually matter to survival? Facing a relegation
// rival should matter more than facing Arsenal — this puts a number on
// it. For every remaining Coventry fixture we report the site model's
// survival % with that result fixed as a win, a draw and a loss;
// swing = win% − loss% in percentage points, plus each outcome's delta
// against the unfixed baseline.
//
// Method: an offline replica of the browser Monte Carlo in
// src/App.tsx simulate() — same scrap (bottom nine, 12th–20th), same
// market-xPts fixture simulation, same expected-PPG rivals, same
// points-conserved rival pairings, same fixed seed. Two differences,
// both deliberate:
//   1. More runs (50,000 vs the browser's 6,000) for a stable ranking.
//   2. Common random numbers: instead of re-simulating 67 scenarios,
//      each simulated season is recorded once and every fixture's
//      win/draw/loss counterfactual is derived from that same season
//      by adjusting only Coventry's points (and the opponent's, when
//      the opponent is in the scrap) and re-ranking. Every other
//      result in the season is held identical, so the swing is the
//      pure effect of that one result, with far less Monte Carlo
//      noise than independent re-runs. It is also fast: 50,000
//      seasons total, not 50,000 per scenario (~2 seconds).
//
// Honest limits, also stated on the page: leverage is model-based and
// as-of the snapshot; it changes as the table moves. Difficulty does
// not make a game matter more — a hard game is less likely to be won,
// but a win in it is worth the same three points. What makes a fixture
// swing survival more is mainly whether the opponent is in the scrap
// (their points move too) and how close that opponent is to the drop.
// Form/blend xPts deliberately do not feed this, matching the headline
// model; leverage is market-based like the simulator.
//
// Fallback: if the snapshot cannot support the simulation, leverage is
// null on every fixture and leverageModel.available is false; the
// validator then warns rather than blocking publication.
import { readFileSync, writeFileSync } from "node:fs";

const CLUB = "Coventry City";
const SEED = 20261221; // same seed as the browser model
const DEFAULT_RUNS = 50000;

const path = process.argv[2];
const runs = Number(process.argv[3] ?? DEFAULT_RUNS);
if (!path || !Number.isInteger(runs) || runs < 1000) {
  console.error("usage: compute-leverage.mjs <data.json> [runs>=1000]");
  process.exit(2);
}

let data;
try {
  data = JSON.parse(readFileSync(path, "utf8"));
} catch (e) {
  console.error("FAIL: data does not parse, file unchanged:", e.message);
  process.exit(1);
}
const snap = data.snapshot ?? data;
const table = Array.isArray(snap.table) ? snap.table : [];
const fixtures = Array.isArray(snap.fixtures) ? snap.fixtures : [];
const finite = (n) => typeof n === "number" && Number.isFinite(n);
const round1 = (n) => Math.round(n * 10) / 10;

function unavailable(reason) {
  for (const f of fixtures) f.leverage = null;
  snap.leverageModel = {
    available: false,
    asOf: snap.asOf ?? null,
    runs,
    seed: SEED,
    baselineSurvivalPct: null,
    label: "Match leverage unavailable for this snapshot.",
    fallback: reason,
  };
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
  console.log(`OK: leverage unavailable (${reason}); fixtures carry null leverage`);
}

const byTeam = new Map(table.map((t) => [t.team, t]));
const cov = byTeam.get(CLUB);
const scrap = table.filter((t) => t.pos >= 12).map((t) => t.team);
if (
  table.length !== 20 || !cov || scrap.length !== 9 || !scrap.includes(CLUB) ||
  !fixtures.length ||
  fixtures.some((f) => !byTeam.has(f.opponent) || !finite(f.marketXPts ?? f.xPts))
) {
  unavailable("table/fixtures incomplete or fixture market xPts missing");
  process.exit(0);
}

function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Replica of simulate() in src/App.tsx (keep the two in step) ---
const rand = mulberry32(SEED);
const optaByTeam = new Map((snap.opta ?? []).map((o) => [o.team, o]));
const regressedPpg = (t) => 0.6 * (t.points / Math.max(1, t.played)) + 0.4 * 1.22;
const expectedPpg = (t) => {
  const base = regressedPpg(t);
  const opta = optaByTeam.get(t.team);
  if (opta?.predictedPoints != null) {
    const remaining = Math.max(1, 38 - t.played);
    const optaPpg = (opta.predictedPoints - t.points) / remaining;
    return (base + optaPpg) / 2;
  }
  return base;
};
const outcomePoints = (ppg, drawProb) => {
  const winProb = Math.min(0.78, Math.max(0.04, (ppg - drawProb) / 3));
  const r = rand();
  if (r < winProb) return 3;
  if (r < winProb + drawProb) return 1;
  return 0;
};
const strength = new Map();
for (const name of scrap) {
  const t = byTeam.get(name);
  if (t) strength.set(name, expectedPpg(t));
}
const pairOutcome = (home, away) => {
  const diff = (strength.get(home) ?? 1.1) - (strength.get(away) ?? 1.1) + 0.22;
  const drawProb = Math.max(0.18, 0.27 - Math.abs(diff) * 0.05);
  const homeWin = Math.min(0.78, Math.max(0.06, 0.38 + diff * 0.28));
  const r = rand();
  if (r < homeWin) return [3, 0];
  if (r < homeWin + drawProb) return [1, 1];
  return [0, 3];
};
const others = scrap.filter((n) => n !== CLUB);
const otherPairs = [];
for (let i = 0; i < others.length; i++) {
  for (let j = i + 1; j < others.length; j++) {
    const a = others[i], b = others[j];
    otherPairs.push((i + j) % 2 === 0 ? [a, b] : [b, a]);
  }
}
const marketXPts = (f) => f.marketXPts ?? f.xPts ?? 0;
const scrapFixtureIdx = fixtures
  .map((f, i) => (scrap.includes(f.opponent) ? i : -1))
  .filter((i) => i >= 0);
const otherFixtureIdx = fixtures
  .map((f, i) => (scrap.includes(f.opponent) ? -1 : i))
  .filter((i) => i >= 0);

// Survival = at least three scrap clubs finish below us (bottom three go).
const survivedWith = (scores, covScore) =>
  scores.reduce((below, s) => below + (s < covScore ? 1 : 0), 0) >= 3;

const started = performance.now();
let baselineSurvived = 0;
// counts[fixtureIdx] = [winSurvived, drawSurvived, lossSurvived]
const counts = fixtures.map(() => [0, 0, 0]);

for (let run = 0; run < runs; run++) {
  const totals = new Map();
  const gamesPlayed = new Map();
  for (const name of scrap) {
    totals.set(name, byTeam.get(name).points);
    gamesPlayed.set(name, 0);
  }
  const add = (team, pts) => {
    totals.set(team, (totals.get(team) ?? 0) + pts);
    gamesPlayed.set(team, (gamesPlayed.get(team) ?? 0) + 1);
  };
  const ourPtsByFixture = new Array(fixtures.length).fill(0);

  for (const i of scrapFixtureIdx) {
    const f = fixtures[i];
    const ppg = Math.min(2.3, Math.max(0.2, marketXPts(f) || 1));
    const ourPts = outcomePoints(ppg, 0.16);
    ourPtsByFixture[i] = ourPts;
    add(CLUB, ourPts);
    add(f.opponent, ourPts === 3 ? 0 : ourPts === 1 ? 1 : 3);
  }
  for (const [home, away] of otherPairs) {
    const [hp, ap] = pairOutcome(home, away);
    add(home, hp);
    add(away, ap);
  }
  for (const i of otherFixtureIdx) {
    const f = fixtures[i];
    const ppg = Math.min(2.3, Math.max(0.2, marketXPts(f)));
    const ourPts = outcomePoints(ppg, 0.16);
    ourPtsByFixture[i] = ourPts;
    add(CLUB, ourPts);
  }
  for (const name of others) {
    const t = byTeam.get(name);
    const remaining = Math.max(0, 38 - t.played - (gamesPlayed.get(name) ?? 0));
    const ppg = expectedPpg(t);
    for (let g = 0; g < remaining; g++) {
      totals.set(name, (totals.get(name) ?? 0) + outcomePoints(ppg, 0.24));
    }
  }
  // Final scores with the browser model's tiebreaks; rand() call order
  // matches simulate() so the first 6,000 seasons are the same seasons.
  const scores = new Map();
  for (const [team, total] of totals) {
    scores.set(team, total + (byTeam.get(team)?.gd ?? 0) / 1000 + rand() / 10000);
  }
  const covScore = scores.get(CLUB);
  const otherScores = [...scores.entries()]
    .filter(([team]) => team !== CLUB)
    .map(([, s]) => s);
  if (survivedWith(otherScores, covScore)) baselineSurvived++;

  // Counterfactuals from this same season (common random numbers).
  for (let i = 0; i < fixtures.length; i++) {
    const f = fixtures[i];
    const basePts = ourPtsByFixture[i];
    const oppInScrap = scrap.includes(f.opponent);
    const oppBasePts = basePts === 3 ? 0 : basePts === 1 ? 1 : 3;
    [3, 1, 0].forEach((fixedPts, k) => {
      const adjustedCov = covScore + (fixedPts - basePts);
      let adjustedOthers = otherScores;
      if (oppInScrap) {
        const oppFixedPts = fixedPts === 3 ? 0 : fixedPts === 1 ? 1 : 3;
        const oppDelta = oppFixedPts - oppBasePts;
        if (oppDelta !== 0) {
          adjustedOthers = [...scores.entries()]
            .filter(([team]) => team !== CLUB)
            .map(([team, s]) => (team === f.opponent ? s + oppDelta : s));
        }
      }
      if (survivedWith(adjustedOthers, adjustedCov)) counts[i][k]++;
    });
  }
}
const elapsedMs = performance.now() - started;

const baselinePct = (baselineSurvived / runs) * 100;
// Relative bands by rank, not absolute swing size: with 22 games left
// every swing sits in a narrow band (~17-21pp), so absolute thresholds
// labelled almost everything big/season-defining and told the reader
// nothing. Top five season-defining, next seven huge, rest big —
// the label always means "relative to the other games left".
const labelForRank = (rank) =>
  rank <= 5 ? "Season-defining swing"
  : rank <= 12 ? "Huge swing"
  : "Big swing";

const rows = fixtures.map((f, i) => {
  const [win, draw, loss] = counts[i].map((c) => (c / runs) * 100);
  return { f, win, draw, loss, swing: win - loss };
});
const ranked = [...rows].sort(
  (a, b) => b.swing - a.swing || a.f.matchweek - b.f.matchweek,
);
ranked.forEach((row, i) => { row.rank = i + 1; });

for (const row of rows) {
  row.f.leverage = {
    winSurvivalPct: round1(row.win),
    drawSurvivalPct: round1(row.draw),
    lossSurvivalPct: round1(row.loss),
    swingPp: round1(row.swing),
    winDeltaPp: round1(row.win - baselinePct),
    drawDeltaPp: round1(row.draw - baselinePct),
    lossDeltaPp: round1(row.loss - baselinePct),
    rank: row.rank,
    label: labelForRank(row.rank),
  };
}
snap.leverageModel = {
  available: true,
  asOf: snap.asOf ?? null,
  runs,
  seed: SEED,
  baselineSurvivalPct: round1(baselinePct),
  label:
    "Match leverage — site-model survival % with this result fixed as a win, draw or loss; " +
    "swing is win minus loss, in percentage points. Model-based, as of the snapshot, and it " +
    "moves as the table moves.",
};

writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
const top = ranked[0], bottom = ranked[ranked.length - 1];
console.log(
  `OK: leverage over ${fixtures.length} fixtures, ${runs.toLocaleString("en-GB")} seasons ` +
  `(common random numbers) in ${(elapsedMs / 1000).toFixed(2)}s; baseline survival ` +
  `${baselinePct.toFixed(1)}%; biggest swing ${top.f.opponent} (${top.f.venue}) ` +
  `${top.swing.toFixed(1)}pp, smallest ${bottom.f.opponent} (${bottom.f.venue}) ` +
  `${bottom.swing.toFixed(1)}pp`,
);
