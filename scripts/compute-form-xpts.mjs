#!/usr/bin/env node
// Deterministic Phase 1 form xPts enrichment for tracker data.json.
//
// Run in the publish pipeline BEFORE validate-data.mjs and
// update-seo-pages.mjs:
//   node scripts/compute-form-xpts.mjs data.json
//   node scripts/validate-data.mjs data.json published.json
//   node scripts/update-seo-pages.mjs data.json .
//
// Method (transparent, £0, no new source):
// - League average goals per team-game from the snapshot table.
// - Attack rating = shrunk GF/game ÷ league average; defence leak =
//   shrunk GA/game ÷ league average. Shrinkage prior = 8 games at the
//   league average, so 16 games of form cannot dominate completely.
// - Expected goals for/against use attack × opponent leak × league
//   average, with a home multiplier of 1.15 and away 1/1.15.
// - A Poisson scoreline grid (0–10 goals each) gives W/D/L and formXPts.
// - Existing odds-implied xPts are preserved as marketXPts, and xPts
//   remains an alias of marketXPts for the site model/simulator.
//   blendedXPts = 50% market + 50% form is fixtures-section display and
//   difficulty only; it must not feed headline modelling.
// - Form xPts is goals scored/conceded this season, shrunk toward the
//   average. It is NOT xG, is not opponent-adjusted beyond the ratings
//   above, and does not know injuries, transfers or schedule strength.
// - Fallback: if table form data is missing/invalid, formXPts is null
//   and the fixtures-only blendedXPts falls back to marketXPts. The validator then warns
//   rather than blocking publication on the optional form layer.
// - marketStrength gaps are filled with a labelled estimate from a
//   deterministic linear fit of strength against points among the clubs
//   that do have a market rating (Bournemouth was missing on 22 Dec).
//   Estimated clubs are listed in marketStrengthEstimated; a later real
//   market rating simply replaces the estimate on the next refresh.
import { readFileSync, writeFileSync } from "node:fs";

const PRIOR_GAMES = 8;
const HOME_MULTIPLIER = 1.15;
const AWAY_MULTIPLIER = 1 / HOME_MULTIPLIER;
const MARKET_WEIGHT = 0.5;
const MAX_GOALS = 10;
const CLUB = "Coventry City";

const path = process.argv[2];
if (!path) {
  console.error("usage: compute-form-xpts.mjs <data.json>");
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
const round = (n, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;
const finite = (n) => typeof n === "number" && Number.isFinite(n);

// Preserve the market figure first; xPts stays market-facing.
// Idempotent: on a re-run marketXPts already exists and is reused.
for (const f of fixtures) {
  if (!finite(f.marketXPts) && finite(f.xPts)) f.marketXPts = f.xPts;
}

// Fill any missing marketStrength with a labelled deterministic estimate.
snap.marketStrength = snap.marketStrength && typeof snap.marketStrength === "object"
  ? snap.marketStrength
  : {};
const rated = table.filter((t) => finite(snap.marketStrength[t.team]) && finite(t.points));
const estimated = [];
if (rated.length >= 5) {
  const mx = rated.reduce((s, t) => s + t.points, 0) / rated.length;
  const my = rated.reduce((s, t) => s + snap.marketStrength[t.team], 0) / rated.length;
  const denom = rated.reduce((s, t) => s + (t.points - mx) ** 2, 0);
  const slope = denom > 0
    ? rated.reduce((s, t) => s + (t.points - mx) * (snap.marketStrength[t.team] - my), 0) / denom
    : 0;
  const intercept = my - slope * mx;
  for (const t of table) {
    if (!finite(snap.marketStrength[t.team]) && finite(t.points)) {
      snap.marketStrength[t.team] = round(Math.min(3, Math.max(0.3, intercept + slope * t.points)), 2);
      estimated.push(t.team);
    }
  }
}
// Record estimates as team -> value. On a later refresh, if a supplied
// real rating differs from the recorded estimate, the label drops; if
// the value is unchanged the estimate label is preserved (idempotent).
const priorEstimates = snap.marketStrengthEstimated && typeof snap.marketStrengthEstimated === "object"
  && !Array.isArray(snap.marketStrengthEstimated)
  ? snap.marketStrengthEstimated
  : {};
const estimateLabels = {};
for (const [team, value] of Object.entries(priorEstimates)) {
  if (snap.marketStrength[team] === value) estimateLabels[team] = value;
}
for (const team of estimated) estimateLabels[team] = snap.marketStrength[team];
if (Object.keys(estimateLabels).length) snap.marketStrengthEstimated = estimateLabels;
else delete snap.marketStrengthEstimated;

const formRowsValid = table.length === 20 && table.every((t) =>
  typeof t.team === "string" && finite(t.played) && t.played > 0 &&
  finite(t.gf) && t.gf >= 0 && finite(t.ga) && t.ga >= 0);
const cov = table.find((t) => t.team === CLUB);
const opponentsKnown = fixtures.every((f) => table.some((t) => t.team === f.opponent));

function poisson(k, lambda) {
  let p = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) p *= lambda / i;
  return p;
}
function expectedPoints(lambdaFor, lambdaAgainst) {
  let win = 0, draw = 0, total = 0;
  for (let gf = 0; gf <= MAX_GOALS; gf++) {
    for (let ga = 0; ga <= MAX_GOALS; ga++) {
      const p = poisson(gf, lambdaFor) * poisson(ga, lambdaAgainst);
      total += p;
      if (gf > ga) win += p;
      else if (gf === ga) draw += p;
    }
  }
  // Renormalise the truncated grid so W+D+L sums to 1.
  return { xPts: (3 * win + draw) / total, win: win / total, draw: draw / total };
}
const fdrFor = (x) => (x >= 1.7 ? 1 : x >= 1.15 ? 2 : x >= 0.85 ? 3 : x >= 0.55 ? 4 : 5);

let formAvailable = false;
let leagueAvg = null;
const ratings = {};
if (formRowsValid && cov && opponentsKnown && fixtures.length) {
  const totalPlayed = table.reduce((s, t) => s + t.played, 0);
  const totalGf = table.reduce((s, t) => s + t.gf, 0);
  leagueAvg = totalPlayed > 0 ? totalGf / totalPlayed : null;
  if (finite(leagueAvg) && leagueAvg > 0.5 && leagueAvg < 3) {
    for (const t of table) {
      const gfShrunk = (t.gf + PRIOR_GAMES * leagueAvg) / (t.played + PRIOR_GAMES);
      const gaShrunk = (t.ga + PRIOR_GAMES * leagueAvg) / (t.played + PRIOR_GAMES);
      ratings[t.team] = {
        attack: round(gfShrunk / leagueAvg, 4),
        defenceLeak: round(gaShrunk / leagueAvg, 4),
        gfPerGameShrunk: round(gfShrunk, 4),
        gaPerGameShrunk: round(gaShrunk, 4),
      };
    }
    formAvailable = Object.keys(ratings).length === 20;
  }
}

let marketTotal = 0, formTotal = 0, blendedTotal = 0, formCount = 0;
for (const f of fixtures) {
  const market = finite(f.marketXPts) ? f.marketXPts : null;
  let form = null, lambdaFor = null, lambdaAgainst = null;
  if (formAvailable && ratings[CLUB] && ratings[f.opponent]) {
    const home = f.venue === "H";
    lambdaFor = leagueAvg * ratings[CLUB].attack * ratings[f.opponent].defenceLeak
      * (home ? HOME_MULTIPLIER : AWAY_MULTIPLIER);
    lambdaAgainst = leagueAvg * ratings[f.opponent].attack * ratings[CLUB].defenceLeak
      * (home ? AWAY_MULTIPLIER : HOME_MULTIPLIER);
    form = expectedPoints(lambdaFor, lambdaAgainst).xPts;
  }
  // Round rows first, then derive blended + totals from the rounded
  // rows actually stored. Summing unrounded values can drift a penny
  // from the row sum at a .xx5 boundary (form total 18.425 on
  // 29 Dec 2026) and breaks idempotency: a re-run only sees rounded
  // rows, so its totals must be a function of those rows alone.
  f.marketXPts = market == null ? null : round(market, 3);
  f.formXPts = form == null ? null : round(form, 3);
  f.formExpectedGoalsFor = lambdaFor == null ? null : round(lambdaFor, 3);
  f.formExpectedGoalsAgainst = lambdaAgainst == null ? null : round(lambdaAgainst, 3);
  const blended = f.marketXPts != null && f.formXPts != null
    ? MARKET_WEIGHT * f.marketXPts + (1 - MARKET_WEIGHT) * f.formXPts
    : (f.marketXPts ?? f.formXPts);
  f.blendedXPts = blended == null ? null : round(blended, 3);
  f.xPts = f.marketXPts;
  if (f.blendedXPts != null) f.fdr = fdrFor(f.blendedXPts);
  if (f.marketXPts != null) marketTotal += f.marketXPts;
  if (f.formXPts != null) { formTotal += f.formXPts; formCount++; }
  if (f.blendedXPts != null) blendedTotal += f.blendedXPts;
}

snap.formRatings = formAvailable ? ratings : {};
snap.formModel = {
  available: formAvailable,
  label: "Form xPts — goals scored/conceded this season, shrunk toward the league average. Not xG.",
  priorGames: PRIOR_GAMES,
  leagueAvgGoalsPerTeamGame: leagueAvg == null ? null : round(leagueAvg, 4),
  homeMultiplier: HOME_MULTIPLIER,
  awayMultiplier: round(AWAY_MULTIPLIER, 4),
  marketWeight: MARKET_WEIGHT,
  formWeight: 1 - MARKET_WEIGHT,
  totals: {
    fixtures: fixtures.length,
    marketXPts: round(marketTotal, 2),
    formXPts: formCount ? round(formTotal, 2) : null,
    blendedXPts: round(blendedTotal, 2),
  },
  ...(formAvailable ? {} : { fallback: "Form data missing/invalid; fixtures-only blended xPts falls back to market xPts." }),
};

writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
console.log(
  `OK: form xPts ${formAvailable ? "computed" : "unavailable (market fallback)"}; ` +
  `market ${marketTotal.toFixed(2)}, form ${formCount ? formTotal.toFixed(2) : "n/a"}, ` +
  `blended ${blendedTotal.toFixed(2)} over ${fixtures.length} fixtures` +
  (estimated.length ? `; marketStrength estimated for ${estimated.join(", ")}` : ""),
);
