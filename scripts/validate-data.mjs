#!/usr/bin/env node
// Validation gate for tracker data.json. Fail closed: exit 1 = do not publish.
// Usage: node scripts/validate-data.mjs <new.json> [published.json] [--allow-spread] [--allow-stale]
// --allow-stale is for CI/code checks only; the publish gate stays strict.
// It downgrades staleness errors (snapshot/status/Opta/editorial age) to
// warnings; it never excuses garbage, regressed core data, or kick-off
// guard breaches.
//
// Kick-off guard (Kevin's rule, 22 Dec 2026): verified kick-offs run
// through February 2027; March 2027 onwards is date-only until TV picks
// are confirmed. A candidate that changes a published verified kick-off
// time/date, strips it, or introduces a March 2027 onwards kick-off
// (other than one already published verbatim, i.e. manually verified)
// fails closed. Legitimate new Dec-Feb kick-offs pass. When TV picks
// land, update MARCH_ONWARDS_CUTOFF deliberately (and the matching
// constant in merge-snapshot.mjs).
//
// Provenance/stale checks: snapshot asOf (>36h error), refresh status
// (>12h error), odds asOf (warns past 48h, never blocks core), Opta
// asOf (warns past 7d / when missing, error past 14d), editorial newest
// date (ALERT warning when newest story day ended >36h before
// status.checkedAt — 29 Dec 2026 stale-Latest incident; error past 14d), and sources carrying a date
// (undated sources warn; no dated source at all fails). Malformed
// garbage of any shape is rejected with FAIL lines, never a stack trace.
import { readFileSync } from "node:fs";
import { effectiveWantedFor } from "./weekend-next.mjs";

const argv = process.argv.slice(2);
const flags = argv.filter(a => a.startsWith("--"));
const [newPath, pubPath] = argv.filter(a => !a.startsWith("--"));
const allowStale = flags.includes("--allow-stale");
const allowSpread = flags.includes("--allow-spread");
if (!newPath || flags.some(f => f !== "--allow-stale" && f !== "--allow-spread")) {
  console.error("usage: validate-data.mjs <new.json> [published.json] [--allow-spread] [--allow-stale]");
  process.exit(2);
}
const errors = [], warnings = [];
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const finite = n => typeof n === "number" && Number.isFinite(n);
const parseDate = s => { const t = Date.parse(typeof s === "string" ? s : ""); return Number.isNaN(t) ? null : t; };
// Staleness is an error at the publish gate, a visible warning under
// --allow-stale (CI checking code against an ageing fixture file).
const staleError = msg => (allowStale ? warnings : errors).push(allowStale ? `${msg} (--allow-stale: warning only)` : msg);

let data, pubSnap = null, pubStatus = null;
try { data = JSON.parse(readFileSync(newPath, "utf8")); } catch (e) { console.error("FAIL: JSON does not parse:", e.message); process.exit(1); }
if (!plain(data) || !plain(data.snapshot ?? data)) {
  console.error("FAIL: candidate is not a snapshot object");
  process.exit(1);
}
const snap = plain(data.snapshot) ? data.snapshot : data;
if (pubPath) {
  try {
    const pub = JSON.parse(readFileSync(pubPath, "utf8"));
    const candidate = plain(pub) ? (plain(pub.snapshot) ? pub.snapshot : pub) : null;
    if (plain(candidate) && Array.isArray(candidate.table)) pubSnap = candidate;
    if (plain(pub) && plain(pub.status)) pubStatus = pub.status;
    else warnings.push("published file is not a usable snapshot; regression/kick-off checks skipped");
  } catch { warnings.push("published file unreadable; regression/kick-off checks skipped"); }
}

// ---- fixture-date parsing (display strings, often yearless) ----
const MARCH_ONWARDS_CUTOFF = Date.UTC(2027, 2, 1); // 1 Mar 2027
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const seasonStartYear = (() => {
  // Prefer the published season so a candidate cannot shift the cutoff
  // by relabelling itself; fall back to the candidate, then 2026/27.
  for (const s of [pubSnap, snap]) {
    const m = /(\d{4})\s*\//.exec(typeof s?.season === "string" ? s.season : "");
    if (m) return Math.max(2026, Number(m[1])); // clamp: relabelling cannot move March 2027 into the past
    const t = parseDate(s?.asOf);
    if (t !== null) { const d = new Date(t); return Math.max(2026, d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1); }
  }
  return 2026;
})();
function fixtureDateMs(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  let y, mo, d, m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
  else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2] - 1; y = +m[3]; }
  else if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?\b/i.exec(s))) {
    d = +m[1]; mo = MONTHS[m[2].slice(0, 3).toLowerCase()]; y = m[3] ? +m[3] : null;
  } else if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i.exec(s))) {
    mo = MONTHS[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; y = m[3] ? +m[3] : null;
  } else return null;
  if (y === null) y = mo >= 7 ? seasonStartYear : seasonStartYear + 1;
  const t = Date.UTC(y, mo, d);
  const check = new Date(t);
  return check.getUTCFullYear() === y && check.getUTCMonth() === mo && check.getUTCDate() === d ? t : null;
}
const validKickoff = v => (typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.trim()) ? v.trim() : null);

// ---- table shape / spread ----
if (!Array.isArray(snap.table)) errors.push(`table is not an array: ${typeof snap.table}`);
const table = arr(snap.table).filter(plain);
if (arr(snap.table).length !== table.length) errors.push("table contains non-object rows");
if (arr(snap.table).length !== 20) errors.push(`table has ${arr(snap.table).length} teams, expected 20`);
const played = table.map(r => r.played).filter(finite);
if (played.length === 20) {
  const spread = Math.max(...played) - Math.min(...played);
  // Fail closed on any spread: mid-matchweek spreads are legitimate, but
  // the 22 Dec 2026 stale snapshot had spread 1 (Chelsea/Villa on 15,
  // rest on 16) after the round had completed. Worker may pass
  // --allow-spread only after verifying a round is genuinely in progress.
  const weekend = plain(snap.weekend) ? arr(snap.weekend.fixtures).filter(plain) : [];
  // Next round counts too: on 29 Dec 2026 MW18 had started (table
  // played 17-18) while weekend still carried completed MW17 and
  // weekend.next scores were not yet captured, so CI validation
  // (no --allow-spread) blocked the deploy. A next round whose
  // kick-off window contains the check time is in progress.
  const nextRound = plain(snap.weekend) && plain(snap.weekend.next)
    ? arr(snap.weekend.next.fixtures).filter(plain) : [];
  const nextKickoffs = nextRound.map((f) => Date.parse(f.kickoffAt ?? "")).filter(Number.isFinite);
  const checkedMs = Date.parse(data.status?.checkedAt ?? snap.provenance?.mergedAt ?? "");
  const nextInProgress = nextKickoffs.length > 0 && Number.isFinite(checkedMs)
    && checkedMs >= Math.min(...nextKickoffs)
    && checkedMs <= Math.max(...nextKickoffs) + 2.25 * 3_600_000
    && nextRound.some((f) => (f.homeGoals == null || f.awayGoals == null) && f.status !== "postponed");
  const roundInProgress = nextInProgress || (weekend.some((f) => f.homeGoals != null && f.awayGoals != null)
    && weekend.some((f) => (f.homeGoals == null || f.awayGoals == null) && f.status !== "postponed"));
  if (spread > 1) errors.push(`played spread is ${spread} (min ${Math.min(...played)}, max ${Math.max(...played)}); snapshot likely predates a completed match`);
  else if (spread === 1 && !allowSpread && !roundInProgress)
    errors.push(`played spread is 1 (min ${Math.min(...played)}, max ${Math.max(...played)}); verify the round is still in progress, then re-run with --allow-spread`);
  else if (spread === 1 && roundInProgress)
    warnings.push("played spread 1 with weekend round in progress (some scores in, some pending)");
}
if (!Array.isArray(snap.fixtures)) errors.push(`fixtures is not an array: ${typeof snap.fixtures}`);
const fixtures = arr(snap.fixtures).filter(plain);
if (arr(snap.fixtures).length !== fixtures.length) errors.push("fixtures contains non-object rows");
if (!fixtures.length) errors.push("no Coventry fixtures present");
const weekendFixtures = plain(snap.weekend) ? arr(snap.weekend.fixtures).filter(plain) : [];
if (snap.weekend != null && !plain(snap.weekend)) errors.push(`weekend is not an object: ${typeof snap.weekend}`);
if (plain(snap.weekend) && snap.weekend.fixtures != null && !Array.isArray(snap.weekend.fixtures))
  errors.push("weekend.fixtures is not an array");
if (!weekendFixtures.length) warnings.push("no weekend fixtures");
// Remaining-fixture completeness: MW(played+1)..38, exactly once each.
// A candidate that quietly drops future fixtures must not publish.
const cov = table.find(r => r.team === "Coventry City");
if (!cov) errors.push("Coventry City missing from table");
else if (Number.isInteger(cov.played) && cov.played >= 0 && cov.played < 38) {
  const expected = Array.from({ length: 38 - cov.played }, (_, i) => cov.played + 1 + i);
  const actual = fixtures.map(f => f.matchweek);
  if (fixtures.length !== expected.length || expected.some(mw => !actual.includes(mw)) ||
      new Set(actual).size !== actual.length)
    errors.push(`fixtures should be matchweeks ${expected[0]}-38 (${expected.length} games), got ${fixtures.length} fixtures [${actual.join(",")}]`);
  if (plain(snap.weekend) && weekendFixtures.length) {
    if (!Number.isInteger(snap.weekend.matchweek)) warnings.push("weekend matchweek missing/not an integer");
    else if (snap.weekend.matchweek < cov.played)
      errors.push(`weekend matchweek ${snap.weekend.matchweek} is before Coventry played ${cov.played}; weekend fixtures are stale`);
    // matchweek == played is the results/verdict phase (or round still
    // finishing); matchweek > played is the rooting guide. Both valid.
  }
}
for (const f of fixtures)
  if (typeof f.opponent !== "string" || !f.opponent.trim() || typeof f.date !== "string" || !f.date.trim())
    errors.push(`fixture MW${f.matchweek ?? "?"} missing opponent/date`);
for (const f of [...weekendFixtures, ...(plain(snap.weekend?.next) ? arr(snap.weekend.next.fixtures).filter(plain) : [])]) {
  if (typeof f.home !== "string" || !f.home.trim() || typeof f.away !== "string" || !f.away.trim() ||
      typeof f.date !== "string" || !f.date.trim())
    errors.push(`weekend fixture ${f.home ?? "?"} v ${f.away ?? "?"} missing home/away/date`);
  for (const k of ["homeGoals", "awayGoals"])
    if (f[k] != null && (!Number.isInteger(f[k]) || f[k] < 0 || f[k] > 15))
      errors.push(`weekend fixture ${f.home} v ${f.away} ${k} not a sane score: ${f[k]}`);
  if ((f.homeGoals == null) !== (f.awayGoals == null))
    errors.push(`weekend fixture ${f.home} v ${f.away} has only one score`);
  if (f.status != null && !["postponed", "delayed", "abandoned"].includes(f.status))
    errors.push(`weekend fixture ${f.home} v ${f.away} status invalid: ${f.status}`);
  if (f.status === "postponed" && f.homeGoals != null)
    errors.push(`weekend fixture ${f.home} v ${f.away} postponed but has a score`);
  if (f.wanted != null && !["home", "draw", "away", "none"].includes(f.wanted))
    errors.push(`weekend fixture ${f.home} v ${f.away} wanted invalid: ${f.wanted}`);
  if (f.rank != null && (!Number.isInteger(f.rank) || f.rank < 1))
    errors.push(`weekend fixture ${f.home} v ${f.away} rank invalid: ${f.rank}`);
  // Weekend verdict must be specific (Kevin, 27 Dec 2026): generic
  // "That hurts us." or a trailing "— hurts/helps" duplicates the
  // WANTED · PAINFUL label on the card. Missing is fine (UI derives).
  // Match stats (28 Dec 2026): possession/shots/on target, plus
  // optional xG (2 Jan 2027). All-or-nothing core, sane ranges,
  // named source + date; xG is both figures + xgSource or none.
  if (f.matchStats != null) {
    const m = f.matchStats;
    const nums = plain(m) ? [m.homePossession, m.awayPossession, m.homeShots,
      m.awayShots, m.homeShotsOnTarget, m.awayShotsOnTarget] : [];
    if (!plain(m) || nums.some((n) => typeof n !== "number" || !Number.isFinite(n))
      || m.homePossession < 0 || m.homePossession > 100
      || m.awayPossession < 0 || m.awayPossession > 100
      || Math.abs(m.homePossession + m.awayPossession - 100) > 2
      || [m.homeShots, m.awayShots, m.homeShotsOnTarget, m.awayShotsOnTarget]
        .some((n) => !Number.isInteger(n) || n < 0 || n > 60)
      || m.homeShotsOnTarget > m.homeShots || m.awayShotsOnTarget > m.awayShots
      || typeof m.source !== "string" || !m.source.trim()
      || typeof m.asOf !== "string" || !m.asOf.trim())
      errors.push(`weekend fixture ${f.home} v ${f.away} matchStats invalid: ${JSON.stringify(m)}`);
    if (plain(m) && [m.homeXg, m.awayXg, m.xgSource].some((v) => v != null)
      && !([m.homeXg, m.awayXg].every((n) => finite(n) && n >= 0 && n <= 10)
        && typeof m.xgSource === "string" && m.xgSource.trim()))
      errors.push(`weekend fixture ${f.home} v ${f.away} matchStats xG invalid (need homeXg + awayXg 0-10 and xgSource): ${JSON.stringify(m)}`);
    if (f.homeGoals == null)
      errors.push(`weekend fixture ${f.home} v ${f.away} matchStats without a score`);
  }
  if ((f.home === "Coventry City" || f.away === "Coventry City")
      && Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals)
      && f.matchStats == null)
    warnings.push(`MATCH STATS MISSING ALERT: Coventry full-time fixture ${f.home} v ${f.away} has no matchStats; FotMob capture missed or BBC fallback incomplete — alert Kevin, do not report matchStats ok`);
  if (f.verdict != null && (typeof f.verdict !== "string" ||
      /^(that\s+)?(helps|hurts)(\s+us)?\.?$|^could have been worse( for us)?\.?$/i.test(f.verdict.trim()) ||
      /[—–-]\s*(that\s+)?(helps|hurts)(\s+us)?\.?$/i.test(f.verdict.trim())))
    errors.push(`weekend fixture ${f.home} v ${f.away} verdict generic/duplicative: ${f.verdict}`);
}
// Wanted must agree with the rooting logic (Kevin, 31 Dec 2026):
// a played fixture's stored wanted is checked against the wanted
// derived from the reconstructed pre-round table, so an extraction
// guess ("draw" for Man Utd v Sunderland, MW18) fails closed
// instead of contradicting the verdict grade on the card.
for (const f of weekendFixtures) {
  if (Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals) && f.wanted != null) {
    const derived = effectiveWantedFor(f, table, weekendFixtures);
    if (f.wanted !== derived)
      errors.push(`weekend fixture ${f.home} v ${f.away} wanted ${f.wanted} contradicts rooting logic (${derived})`);
  }
}
// Frozen importance rank (Kevin, 26 Dec 2026): the current round's
// fixtures all carry a unique rank, set when the round became
// current; a partial/duplicated set would let the UI fall back to
// recomputing order from the live table mid-round.
if (weekendFixtures.length) {
  const ranks = weekendFixtures.map(f => f.rank);
  if (ranks.some(r => r == null))
    errors.push("weekend fixtures missing frozen rank (importance order must be set once, not recomputed)");
  else if (new Set(ranks).size !== ranks.length)
    errors.push(`weekend fixture ranks are not unique: ${ranks.join(",")}`);
}
// Cumulative points, when present, must be sane and non-decreasing.
if (snap.cumulativePoints != null) {
  if (!Array.isArray(snap.cumulativePoints)) errors.push("cumulativePoints is not an array");
  else {
    let prev = -Infinity;
    for (const [i, p] of snap.cumulativePoints.entries()) {
      if (!plain(p) || !Number.isInteger(p.matchweek) || !finite(p.points))
        errors.push(`cumulativePoints[${i}] is malformed`);
      else if (p.points < prev) errors.push(`cumulativePoints[${i}] points regress ${prev} -> ${p.points}`);
      else prev = p.points;
    }
  }
}

// Stats tile (2 Jan 2027): bottom-half expected points. Shape and
// ranges fail closed; figures lagging the table only warn — the UI
// hides the tile on any mismatch, so a stale panel must never block
// fresh core data from publishing.
if (snap.stats != null) {
  const st = snap.stats;
  const rows = plain(st) && Array.isArray(st.rows) ? st.rows : [];
  const rowSane = (r) => plain(r) && typeof r.team === "string" && r.team.trim()
    && Number.isInteger(r.played) && r.played >= 0 && r.played <= 38
    && Number.isInteger(r.points) && r.points >= 0 && r.points <= 3 * r.played
    && [r.xPts, r.xG, r.xGA].every((n) => finite(n) && n >= 0)
    && r.xPts <= 3 * r.played && r.xG <= 5 * r.played && r.xGA <= 5 * r.played;
  if (!plain(st) || typeof st.source !== "string" || !st.source.trim()
    || typeof st.sourceUrl !== "string" || !/^https:\/\//.test(st.sourceUrl)
    || typeof st.asOf !== "string" || !st.asOf.trim()
    || rows.length !== 10 || !rows.every(rowSane)
    || new Set(rows.map((r) => r.team)).size !== 10
    || rows.some((r) => !table.some((t) => t.team === r.team)))
    errors.push(`stats panel invalid (need source, https sourceUrl, asOf, exactly 10 sane unique known-team rows): ${JSON.stringify(st).slice(0, 300)}`);
  else if (rows.some((r) => {
    const t = table.find((row) => row.team === r.team);
    return t.pos < 11 || t.pos > 20 || t.played !== r.played || t.points !== r.points;
  }) || !rows.some((r) => r.team === "Coventry City"))
    warnings.push("stats tile hidden: figures do not match the bottom half of the table (refresh stats or leave hidden, do not report stats ok)");
}

// ---- provenance / staleness ----
const HOUR = 3600e3, DAY = 24 * HOUR;
const asOf = parseDate(snap.asOf);
if (asOf === null) errors.push(`snapshot asOf unparseable: ${snap.asOf}`);
else {
  const age = Date.now() - asOf;
  if (age > 36 * HOUR) staleError(`snapshot asOf ${snap.asOf} is over 36h old`);
  else if (age > 24 * HOUR) warnings.push(`snapshot asOf ${snap.asOf} is over 24h old`);
  else if (age < -36 * HOUR) staleError(`snapshot asOf ${snap.asOf} is over 36h in the future`);
}
// Odds freshness: prices dated by when they were last checked, not by
// the article they came from. Warn (never block core) when the odds
// date lags the snapshot by over 48h — the 22 Dec 2026 History panel
// still said "Odds as of 21 December" because nothing forced a recheck.
const oddsAsOf = parseDate(plain(snap.odds) ? snap.odds.asOf : null);
if (!plain(snap.odds) || !snap.odds.coventry || oddsAsOf === null)
  warnings.push(`odds missing or odds.asOf unparseable: ${plain(snap.odds) ? snap.odds.asOf : snap.odds}`);
else if (asOf !== null && asOf - oddsAsOf > 48 * HOUR)
  warnings.push(`odds as of ${snap.odds.asOf} lag snapshot ${snap.asOf} by over 48h; recheck prices`);
else if (asOf !== null && oddsAsOf - asOf > 48 * HOUR)
  warnings.push(`odds as of ${snap.odds.asOf} are dated over 48h after snapshot ${snap.asOf}`);
// Opta figures are a headline number, so their date is checked like the
// odds date — but optaAsOf is newer than the current pipeline, so a
// missing date warns (cannot verify) while a present-but-stale or
// unparseable date is held to the stale rules.
if (!Array.isArray(snap.opta)) errors.push(`opta is not an array: ${typeof snap.opta}`);
else {
  if (snap.opta.length < 4) errors.push(`opta has ${snap.opta.length} entries, expected at least 4`);
  for (const [i, o] of snap.opta.entries())
    if (!plain(o) || typeof o.team !== "string" ||
        !(finite(o.relegationPct) ? o.relegationPct >= 0 && o.relegationPct <= 100
          : o.relegationPct == null && finite(o.predictedPoints)))
      errors.push(`opta[${i}] malformed (team/relegationPct): ${JSON.stringify(o)?.slice(0, 80)}`);
  // Every scrap club (12th-20th, dynamic) needs an Opta predicted
  // total, so a club dropping in never shows "no Opta figure yet"
  // (Bournemouth, 26 Dec 2026). Capture all 20 each refresh.
  if (Array.isArray(snap.table))
    for (const t of snap.table.filter(t => plain(t) && t.pos >= 12))
      if (!snap.opta.some(o => plain(o) && o.team === t.team && finite(o.predictedPoints)))
        errors.push(`opta has no predictedPoints for scrap club ${t.team} (${t.pos}th)`);
  if (!snap.opta.some(o => plain(o) && o.team === "Coventry City" && finite(o.relegationPct)))
    errors.push("opta has no Coventry City relegationPct");
  // Full-set capture (Kevin, 26-27 Dec 2026): all 20 clubs with
  // predicted points, and Mood's last point must be the current
  // Coventry Opta row — a new set landing without a trend append
  // left Mood on 21 Dec while figures had moved.
  if (snap.opta.length < 20 || new Set(snap.opta.map(o => o?.team)).size < 20)
    errors.push(`opta has ${snap.opta.length} entries, expected all 20 clubs`);
  for (const o of snap.opta)
    if (!plain(o) || !finite(o.predictedPoints))
      errors.push(`opta missing predictedPoints for ${plain(o) ? o.team : "?"}`);
  const covOpta = snap.opta.find(o => plain(o) && o.team === "Coventry City");
  const lastTrend = arr(snap.optaTrend).at(-1);
  if (!plain(lastTrend) || !finite(lastTrend.predictedPoints) || !finite(lastTrend.relegationPct))
    errors.push("optaTrend last point missing predictedPoints/relegationPct");
  else if (covOpta && (Math.abs(lastTrend.predictedPoints - covOpta.predictedPoints) > 0.005
      || Math.abs(lastTrend.relegationPct - covOpta.relegationPct) > 0.005))
    errors.push(`optaTrend last point ${lastTrend.label} ${lastTrend.predictedPoints}/${lastTrend.relegationPct} != current Coventry Opta ${covOpta.predictedPoints}/${covOpta.relegationPct}; append Mood snapshot`);
}
const optaAsOfRaw = snap.optaAsOf ?? (plain(snap.provenance) ? snap.provenance.optaAsOf : null) ?? null;
const optaAsOf = parseDate(optaAsOfRaw);
const pubOptaAsOf = pubSnap ? parseDate(pubSnap.optaAsOf ?? (plain(pubSnap.provenance) ? pubSnap.provenance.optaAsOf : null)) : null;
if (pubOptaAsOf !== null && (optaAsOf === null || optaAsOf < pubOptaAsOf))
  errors.push("optaAsOf dropped/regressed vs published (never go backwards)");
let optaSummary = "optaAsOf missing";
if (optaAsOfRaw == null) warnings.push("optaAsOf missing; Opta freshness cannot be verified");
else if (optaAsOf === null) errors.push(`optaAsOf unparseable: ${optaAsOfRaw}`);
else {
  optaSummary = `optaAsOf ${optaAsOfRaw}`;
  if (asOf !== null && asOf - optaAsOf > 14 * DAY) staleError(`Opta as of ${optaAsOfRaw} lags snapshot ${snap.asOf} by over 14 days`);
  else if (asOf !== null && asOf - optaAsOf > 7 * DAY) warnings.push(`Opta as of ${optaAsOfRaw} lags snapshot ${snap.asOf} by over 7 days`);
  else if (asOf !== null && optaAsOf - asOf > 7 * DAY) staleError(`Opta as of ${optaAsOfRaw} is dated over 7 days after snapshot ${snap.asOf}`);
  else if (asOf !== null && optaAsOf - asOf > 48 * HOUR) warnings.push(`Opta as of ${optaAsOfRaw} is dated over 48h after snapshot ${snap.asOf}`);
}
// Market-strength dating (same treatment; it feeds every xPts figure).
const marketAsOf = parseDate(snap.marketStrengthAsOf);
if (snap.marketStrengthAsOf == null) warnings.push("marketStrengthAsOf missing; market freshness cannot be verified");
else if (marketAsOf === null) errors.push(`marketStrengthAsOf unparseable: ${snap.marketStrengthAsOf}`);
else if (asOf !== null && asOf - marketAsOf > 14 * DAY) staleError(`market strength as of ${snap.marketStrengthAsOf} lags snapshot ${snap.asOf} by over 14 days`);
else if (asOf !== null && asOf - marketAsOf > 7 * DAY) warnings.push(`market strength as of ${snap.marketStrengthAsOf} lags snapshot ${snap.asOf} by over 7 days`);
// Editorial newest date: a snapshot claiming to be fresh while its
// newest story is weeks old is mixed-vintage, however fresh the table.
for (const field of ["updates", "tracker", "latest"])
  if (snap[field] != null && !Array.isArray(snap[field])) errors.push(`${field} is not an array: ${typeof snap[field]}`);
// Merged Latest feed contract (23 Dec 2026): cap 100, and Helps/Hurts
// only where the whitelist allows — the UI re-applies the rule, but a
// snapshot that ships a fan-unrest "helps" is extraction drift and
// should fail here, not be silently corrected at display time.
if (Array.isArray(snap.latest)) {
  if (snap.latest.length > 100) errors.push(`latest has ${snap.latest.length} items, cap is 100`);
  for (const [i, item] of snap.latest.entries()) {
    if (!plain(item)) { errors.push(`latest[${i}] is not an object`); continue; }
    const category = typeof item.category === "string" ? item.category.toLowerCase() : "";
    const headline = typeof item.headline === "string" ? item.headline.toLowerCase() : "";
    const detailText = typeof item.detail === "string" ? item.detail.toLowerCase() : "";
    const rumour = /rumour|rumor/.test(category) || /\brumours?\b|\brumors?\b/.test(headline) ||
      (/\btransfer\b/.test(category) && !/confirmed|signing|sale|done deal/.test(category)
        && !/confirmed (signing|sale)|done deal|officially (joined|signed)/.test(`${headline} ${detailText}`));
    const allowed = !rumour && (/result/.test(category) ||
      /transfer budget|must sell|squad cost|spending headroom|contract expiry|board confidence|dressing-room confidence/.test(category) ||
      /confirmed (signing|sale)|done deal/.test(category) || (/^transfer$/.test(category) && /confirmed (signing|sale)|done deal|officially (joined|signed)/.test(`${headline} ${detailText}`)) ||
      /injur|suspension|suspended/.test(category) ||
      /points deduction|deducted/.test(category) || (/^money$/.test(category) && /deduction|deducted/.test(`${headline} ${detailText}`)) ||
      /odds/.test(category) ||
      /congestion/.test(category) || /team news|club voice/.test(category));
    if (/\(rumours?\)\s*$|\(rumors?\)\s*$/i.test(String(item.headline ?? "")))
      errors.push(`latest[${i}] headline carries "(rumour)" bracket — RUMOUR tag labels it, headline stays clean: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if ((item.impact === "helps" || item.impact === "hurts") && !allowed)
      errors.push(`latest[${i}] impact ${item.impact} not allowed for category ${JSON.stringify(item.category)}: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    // Impact-first taxonomy (31 Dec 2026): every category must map
    // onto one of the seven display kickers incl. Contract (legacy
    // categories map in lib latestKicker; new extraction emits the
    // seven directly). Unknown category = drift, fail closed.
    const KICKER_CATEGORIES = /^(result \/ odds|transfer|team news|manager \/ boardroom|money|club voice|result|weekend result|coventry result|odds move|transfer rumour|confirmed signing|confirmed sale|contract|contract expiry|injury|suspension|international call-up|postponement|fixture congestion|manager change|manager rumour|manager pressure|boardroom|board confidence|dressing room|dressing-room confidence|fan unrest|psr charge|squad cost ratio|spending headroom|takeover|points deduction)$/;
    if (!KICKER_CATEGORIES.test(category))
      errors.push(`latest[${i}] category ${JSON.stringify(item.category)} does not map to a display kicker: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    // Transfer/Injury/Pressure + confirmed-absence direction
    // (Kevin, 27 Dec 2026): fail closed on the exact miscategorisations
    // he spotted, mirroring lib/merge normalisation.
    const text = `${item.headline ?? ""} ${item.detail ?? ""}`.toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags : [];
    if (tags.some(t => !["money","pressure","transfer","injury"].includes(t)))
      errors.push(`latest[${i}] unknown tag: ${JSON.stringify(item.tags)}`);
    // Fractional odds everywhere (Kevin, 27 Dec 2026): American
    // (+127/-117) or decimal prices in copy fail closed; source
    // URLs are exempt (Oddschecker US slugs carry plus-300 etc.).
    if (/(?<![\w/])[+-]\d{3,4}\b/.test(`${item.headline ?? ""} ${item.detail ?? ""}`))
      errors.push(`latest[${i}] American odds in copy, use fractional: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if (/\b(odds|bookies|price[sd]?|cut|drift|ease[sd]?)\b[^.]{0,40}\b\d+\.\d{2}\b/i.test(`${item.headline ?? ""} ${item.detail ?? ""}`))
      errors.push(`latest[${i}] decimal odds in copy, use fractional: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if (tags.includes("money") && !/£|\bfee\b|wage|salary|squad cost|\bscr\b|\bpsr\b|headroom|budget|must sell|sell.*first|trim|owner.*fund|war chest|spending|overspend|threshold/.test(`${category} ${text}`))
      errors.push(`latest[${i}] Money tag without fee/wage/SCR/headroom evidence (contract expiry alone is not Money): ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if (/transfer|confirmed signing|confirmed sale/.test(category) && !tags.includes("transfer"))
      errors.push(`latest[${i}] transfer story missing Transfer tag: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if (/injur/.test(category) && !tags.includes("injury"))
      errors.push(`latest[${i}] injury story missing Injury tag: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    // Suspensions are not injuries (27 Dec 2026).
    // Six-category parity (31 Dec 2026), mirroring lib/merge:
    // Team news absence wording counts (Xhaka/Mateta); a pure
    // suspension is exempt from the Injury tag entirely.
    const explicitInjury = /injur|ankle|hamstring|\bquad\b|\bknee\b|\bcalf\b|\bgroin\b|\bthigh\b|shoulder blow|bone bruising|\bknock\b|injured list/.test(text);
    const _injuryEvidence = explicitInjury
      || /\bdoubt|doubtful|\bsweat|sweating on|racing to (be fit|face)|timeline on .*return|staying out|still miss|out until|out with|out for|ruled out|sidelined|unavailable|monitored after|not in full training|fitness test|late test/.test(text);
    const suspensionOnly = (/suspension|suspended|\bbanned\b|\bban\b/.test(category) || /\bsuspended\b|\bbanned\b/.test(headline))
        && !explicitInjury;
    if (suspensionOnly && tags.includes("injury"))
      errors.push(`latest[${i}] suspension wrongly tagged Injury: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    // Directional odds moves: impact must follow direction/subject.
    const oddsMove = !/manager/.test(category) && !/sack race/.test(text) && (/odds move/.test(category)
      || (/\b\d+\/\d+\b|\bevens\b/.test(text) && /odds|shorten|\bcut\b|drift|ease|lengthen/.test(text)
          && /drop zone|relegation|go down|for the drop/.test(text)));
    if (oddsMove) {
      const headDir = /shorten|\bcut\b/.test(headline) ? "shorten" : /ease|drift|lengthen/.test(headline) ? "ease" : null;
      const shorten = headDir ? headDir === "shorten" : /shorten|\bcut\b/.test(text);
      const ease = headDir ? headDir === "ease" : /ease|drift|lengthen/.test(text);
      const oursOdds = /\bour\b|\bus\b|\bwe\b|coventry/.test(headline);
      if (shorten !== ease) {
        const expectedOdds = (oursOdds === shorten) ? "hurts" : "helps";
        if (item.impact !== expectedOdds)
          errors.push(`latest[${i}] odds-move impact should be ${expectedOdds}, got ${item.impact}: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
      }
    }
    const candidate = /candidate|in talks|appointment rumour|talks with|set to be appointed|next manager(?! out)/.test(`${category} ${text}`);
    const incumbentPressure = /manager pressure|board confidence|dressing-room confidence/.test(category)
      || /sack race|next manager out|favourite for (the )?sack|manager to be sacked/.test(text)
      || (/manager/.test(category) && /sack|pressure|crucial|owners unimpressed|board unhappy|unimpressed|next two|must win|fighting for (his|their) job/.test(text));
    if (incumbentPressure && !tags.includes("pressure"))
      errors.push(`latest[${i}] incumbent-manager pressure missing Pressure tag: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    if (candidate && !incumbentPressure && tags.includes("pressure"))
      errors.push(`latest[${i}] candidate rumour wrongly tagged Pressure: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    const pressureAllowed = incumbentPressure
      || /^(manager change|manager \/ boardroom|boardroom|dressing room|fan unrest|dressing-room confidence|board confidence)$/.test(category)
      || /\bsack(s|ed|ing)?\b/.test(headline);
    if (!pressureAllowed && tags.includes("pressure"))
      errors.push(`latest[${i}] Pressure tag without incumbent-manager evidence: ${JSON.stringify(item.headline)?.slice(0, 60)}`);

    // Stale/resurfaced transfer guard (Kevin, 27 Dec 2026), mirroring
    // isStaleTransferStory in src/lib.ts — fail closed.
    {
      const when = parseDate(item.date);
      const dec2026 = when !== null && when <= Date.UTC(2026, 11, 27, 23, 59);
      const fingerprints = [/mcatee/, /\beze\b.*(spurs|tottenham)|(spurs|tottenham).*\beze\b/, /savinho/, /gibbs-white/, /elanga/, /kudus/, /richarlison.*palace|palace.*richarlison/, /united eye darwin|n[uú]ñez.*united|united.*n[uú]ñez/];
      const isTransfer = /transfer|confirmed signing|confirmed sale/.test(category) || tags.includes("transfer");
      const post = /postid=(\d+)/.exec(String(item.sourceUrl ?? ""));
      const confirmedOutsideWindow = /confirmed (signing|sale)/.test(category) && when !== null
        && ![0, 5, 6, 7].includes(new Date(when).getUTCMonth())
        && !/january|club (have )?confirmed|officially (joined|signed)/.test(text);
      if (isTransfer && ((dec2026 && fingerprints.some(r => r.test(text)))
          || (dec2026 && post && Number(post[1]) < 10_200_000) || confirmedOutsideWindow))
        errors.push(`latest[${i}] stale/resurfaced transfer story: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    }
    if (/injur|suspension|suspended|team news|club voice/.test(category)) {
      const doubt = /\bdoubt|doubtful|sweat|monitored|fitness test|late test|racing to (be fit|face)/.test(text);
      const confirmedOut = /\bout (until|with|for)\b|\bruled out\b|\bmiss(es|ing)?\b|\bsuspended\b|\bbanned\b|\bsidelined\b|\bunavailable\b|\blose(s)?\b.*\binjur|remain(s)? on .*injured list|not expect .* back before/.test(text);
      // Rival headline subject = Helps; "four behind us" gap
      // wording must not flip Palace injuries to Hurts (27 Dec).
      const rivalSubject = /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(headline)
        && !/\bour\b|coventry/.test(headline);
      const detailText = String(item.detail ?? "").toLowerCase();
      const ours = !rivalSubject && (/\bour\b|\bus\b|coventry|lampard/.test(headline)
        || /lampard|leaves us|our (fight|injured list|key man|threat|striker|squad|options|cushion|chelsea clash)|our [a-z]+(?: [a-z]+)? is (banned|suspended|out|injured|missing|unavailable|sidelined)|we (head|travel|go|face|play|host)[^.]* without (him|her|them)|one less (shield|option|player|man)|leaves us without|one fewer (option|player|man) as we|fewer options? as we|as we (defend|fight|protect|chase)|we (are|re) (shorter|thinner|without)/.test(text)
        || /^(coventry|sky blues)\b/.test(detailText));
      const rivalAbsence = rivalSubject
        || /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(detailText)
        || /rival weakened|their (midfield|squad|options|defence|attack) is weaker/.test(text);
      const beneficiaryHurts = /edge to .*below us|points we would rather|need them to lose/.test(text);
      // Ambiguous owner = Watch, never default Helps (Yirenkyi
      // ban shipped Helps, 29 Dec 2026).
      const opponentReturn = /\b(back|returns?|returning|fit again|available again)\b[^.]*\b(strengthening them|strengthens them|against us|to face us|for our (clash|game|match|trip))\b/.test(text)
        || /\b(get|gets|welcome|welcomes)\b[^.]*\bback\b[^.]*\bstrengthening them\b/.test(text);
      const rallyingCall = /club voice/.test(category)
        && /rallying call|stick together|stay with the team|unity we need/.test(text);
      const expected = rallyingCall && !doubt && !confirmedOut ? "helps"
        : opponentReturn && !doubt ? "hurts"
        : confirmedOut && !doubt
        ? (ours || beneficiaryHurts ? "hurts" : rivalAbsence ? "helps" : "watch")
        : (doubt || /team news|club voice/.test(category) ? "watch" : null);
      if (expected && item.impact !== expected)
        errors.push(`latest[${i}] confirmed-absence impact should be ${expected}, got ${item.impact}: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
      if ((confirmedOut || doubt) && /team news|club voice|injur/.test(category) && !suspensionOnly && !tags.includes("injury"))
        errors.push(`latest[${i}] injury/doubt story missing Injury tag: ${JSON.stringify(item.headline)?.slice(0, 60)}`);
    }
  }
  // Entity + event fuzzy dedupe (Kevin, 23 Dec 2026: Garner x3,
  // Kelleher x2, Mateta x3 — one story, one tile). Mirrors
  // isSameStory in src/lib.ts; keep the three copies in sync.
  const TEAMS = ["arsenal","aston villa","villa","bournemouth","brentford","brighton","chelsea","coventry","crystal palace","palace","everton","fulham","hull","ipswich","leeds","liverpool","manchester city","man city","manchester united","man utd","man united","united","newcastle","nottingham forest","forest","sunderland","tottenham","spurs"];
  const teamWords = new Set(TEAMS.flatMap((t) => t.split(" ")));
  const GENERIC = new Set(["banned","suspended","suspension","injured","injury","doubt","doubtful","sweat","hamstring","thigh","misses","missing","ruled","fitness","return","returns","back","trip","game","match","clash","lose","loses","lost","draw","late","rescues","blow","lead","bottom","christmas","leapfrog","weekend","result","beat","defeat","earn","point","points","target","targets","linked","move","talks","deal","open","leave","could","sign","signing","sale","exit","bookies","odds","relegation","drop","ease","eases","easing","cut","drift","drifts","shorten","shortens","lengthen","price","sack","sacked","appointed","interim","face","games","days","still","three","pair","minute","banked","clear","first","away","season","week","after","rival","below","above","weakened","edge","side","need","them","they","behind","exactly","break","until","from","with","that","this","will","would","could","have","been","were","their","there","about","into","over","under","more","than","then","when","what","only","also","just","like","make","makes","keep","keeps","stay","stays","help","helps","hurt","hurts","watch","confirmed","absence","talisman","racing","limped","problem","pressure","eases","grows","favourite","crucial","manager","sack","race"]);
  // Mutable classification is NOT identity (1 Jan 2027): Space now
  // emits normalised labels (Team news, Result / odds) while stored
  // items carry legacy ones (Suspension, Injury, Odds move). Derive
  // the event family from category + content + tags through one
  // mapping on both sides, or one story dedupes as two.
  const familyOf = (u) => {
    const k = String(u?.category ?? "").toLowerCase();
    const text = `${u?.headline ?? ""} ${u?.detail ?? ""}`.toLowerCase();
    const tags = Array.isArray(u?.tags) ? u.tags : [];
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
  const entitiesOf = (h, fam) => new Set(String(h ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w.length >= 4 && !teamWords.has(w) && !/^\d+$/.test(w)
      && (!GENERIC.has(w) || (w === "pair" && (fam === "ban" || fam === "injury")))));
  const teamsInText = (t) => new Set(TEAMS.filter((team) =>
    ` ${String(t ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ")} `.includes(` ${team} `)));
  const sameStory = (a, b) => {
    const norm = (h) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (norm(a.headline) && norm(a.headline) === norm(b.headline)) return true;
    const fam = familyOf(a);
    if (fam === null || fam !== familyOf(b)) return false;
    const entityText = (u) => (fam === "result" || fam === "ban" || fam === "injury")
      ? `${u.headline} ${u.detail ?? ""}` : u.headline;
    // Entity must anchor in a headline (1 Jan 2027): detail-only
    // shared words ("Lampard", "options") merged distinct Coventry
    // injury stories once families normalised.
    const headA = entitiesOf(a.headline, fam), headB = entitiesOf(b.headline, fam);
    const sharedEntity = [...headA].some((w) => entitiesOf(entityText(b), fam).has(w))
      || [...headB].some((w) => entitiesOf(entityText(a), fam).has(w))
      || ((headA.size === 0 || headB.size === 0)
        && [...entitiesOf(entityText(a), fam)].some((w) => entitiesOf(entityText(b), fam).has(w)));
    const teamsB = teamsInText(`${b.headline} ${b.detail ?? ""}`);
    const sharedTeams = [...teamsInText(`${a.headline} ${a.detail ?? ""}`)].filter((t) => teamsB.has(t)).length;
    const wa = parseDate(a.date), wb = parseDate(b.date);
    const windowDays = fam === "transfer" ? 7 : fam === "result" ? 2 : 3;
    const close = wa !== null && wb !== null && Math.abs(wa - wb) <= windowDays * 86_400_000;
    if (sharedEntity && sharedTeams >= 1 && close) return true;
    if (fam === "result" && sharedTeams >= 2 && close) return true;
    if (fam === "odds" && sharedTeams >= 1 && close) {
      const direction = (t) => /ease|drift|lengthen/.test(String(t).toLowerCase()) ? "ease"
        : /cut|shorten/.test(String(t).toLowerCase()) ? "cut" : null;
      const dA = direction(`${a.headline} ${a.detail ?? ""}`);
      if (dA !== null && dA === direction(`${b.headline} ${b.detail ?? ""}`)) return true;
    }
    return false;
  };
  // One story, one tile (Kevin, 23 Dec 2026): duplicates in the
  // stored feed fail closed — merge dedupes on the way in, so a
  // duplicate here is extraction/merge drift. Kevin: keep an eye
  // on duplicates as part of data gathering.
  for (let i = 0; i < snap.latest.length; i++)
    for (let j = i + 1; j < snap.latest.length; j++)
      if (plain(snap.latest[i]) && plain(snap.latest[j]) && sameStory(snap.latest[i], snap.latest[j]))
        errors.push(`latest duplicate story: ${JSON.stringify(snap.latest[i].headline)} / ${JSON.stringify(snap.latest[j].headline)}`);
}

const editorial = [...arr(snap.latest), ...arr(snap.updates), ...arr(snap.tracker)];
const editorialDates = editorial.map(i => parseDate(plain(i) ? i.date : null)).filter(t => t !== null);
const editorialNewest = editorialDates.length ? Math.max(...editorialDates) : null;
let editorialSummary = "editorial n/a";
if (!editorial.length) {
  if ((arr(pubSnap?.latest).length + arr(pubSnap?.updates).length + arr(pubSnap?.tracker).length) > 0)
    errors.push("editorial (latest/updates/tracker) stripped vs published");
  else warnings.push("no editorial items (latest/updates/tracker)");
} else if (editorialNewest === null) {
  errors.push("no editorial item has a parseable date");
} else {
  editorialSummary = `editorial newest ${new Date(editorialNewest).toISOString().slice(0, 10)}`;
  if (editorialDates.length < editorial.length)
    warnings.push(`${editorial.length - editorialDates.length} editorial item(s) have missing/unparseable dates`);
  const checkedMs = parseDate(plain(data.status) ? data.status.checkedAt : null) ?? asOf;
  // Day-granular dates: age from END of newest story day, so a
  // yesterday story checked tonight does not false-alert, but
  // 27 Dec newest checked 29 Dec evening (42h+) does.
  if (checkedMs !== null && checkedMs - (editorialNewest + DAY) > 36 * 3600e3)
    warnings.push(`EDITORIAL STALE ALERT: newest Latest item ${editorialSummary.slice(17)} is over 36h old at publish check; editorial extraction returned stored/no fresh stories — alert Kevin, do not report ok`);
  if (asOf !== null && asOf - editorialNewest > 14 * DAY)
    staleError(`newest editorial item ${editorialSummary.slice(17)} lags snapshot ${snap.asOf} by over 14 days`);
  else if (asOf !== null && asOf - editorialNewest > 7 * DAY)
    warnings.push(`newest editorial item ${editorialSummary.slice(17)} lags snapshot ${snap.asOf} by over 7 days`);
  else if (asOf !== null && editorialNewest - asOf > 7 * DAY)
    staleError(`newest editorial item ${editorialSummary.slice(17)} is dated over 7 days after snapshot ${snap.asOf}`);
  else if (asOf !== null && editorialNewest - asOf > 2 * DAY)
    warnings.push(`newest editorial item ${editorialSummary.slice(17)} is dated over 2 days after snapshot ${snap.asOf}`);
}
// Sources must carry their date (explicit field or in the label) so a
// reader can tell fresh evidence from a months-old union-merged link.
if (snap.sources != null && !Array.isArray(snap.sources)) errors.push(`sources is not an array: ${typeof snap.sources}`);
const sources = arr(snap.sources);
function sourceDateMs(s) {
  if (!plain(s)) return null;
  for (const field of ["date", "asOf", "checkedAt"]) {
    if (s[field] != null) {
      const t = parseDate(s[field]) ?? fixtureDateMs(s[field]);
      if (t === null) errors.push(`source ${JSON.stringify(s.label ?? s.url ?? "?").slice(0, 60)} ${field} unparseable: ${s[field]}`);
      return t;
    }
  }
  if (typeof s.label !== "string") return null;
  const m = /\b\d{4}-\d{2}-\d{2}\b/.exec(s.label) ??
    /\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+\d{4})?\b/i.exec(s.label) ??
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?\b/i.exec(s.label);
  return m ? fixtureDateMs(m[0]) : null;
}
const sourceDates = sources.map(sourceDateMs);
const datedSources = sourceDates.filter(t => t !== null);
let sourcesSummary = "sources n/a";
if (!sources.length) warnings.push("no sources listed");
else if (!datedSources.length) errors.push(`none of the ${sources.length} sources carries a date (label or date/asOf field)`);
else {
  sourcesSummary = `sources ${datedSources.length}/${sources.length} dated`;
  const undated = sources.filter((_s, i) => sourceDates[i] === null);
  if (undated.length)
    warnings.push(`${undated.length} of ${sources.length} sources have no date in their label/fields (e.g. ${undated.slice(0, 3).map(s => String(plain(s) ? s.label ?? s.url : s).slice(0, 60)).join(" | ")})`);
  const newestSource = Math.max(...datedSources);
  if (asOf !== null && asOf - newestSource > 14 * DAY)
    warnings.push(`newest dated source ${new Date(newestSource).toISOString().slice(0, 10)} lags snapshot ${snap.asOf} by over 14 days`);
}
const statusAsOf = parseDate(plain(data.status) ? data.status.asOf : null);
const statusCheckedAt = parseDate(plain(data.status) ? data.status.checkedAt : null);
if (statusAsOf === null) warnings.push("refresh status.asOf missing/unparseable; last change cannot be verified");
if (plain(data.status) && data.status.checkedAt != null && statusCheckedAt === null)
  errors.push(`refresh status.checkedAt unparseable: ${data.status.checkedAt}`);
if (statusCheckedAt !== null && statusAsOf !== null && statusCheckedAt < statusAsOf)
  errors.push("refresh status.checkedAt is before status.asOf (checked before last change)");
const pubCheckedAt = parseDate(plain(pubStatus) ? pubStatus.checkedAt : null);
if (statusCheckedAt !== null && pubCheckedAt !== null && statusCheckedAt < pubCheckedAt)
  errors.push("refresh status.checkedAt regressed vs published (never go backwards)");
// Freshness gate is on last CHECK, not last change: a quiet day with
// regular checks is healthy even if nothing material changed.
const statusFreshAt = statusCheckedAt ?? statusAsOf;
if (statusFreshAt === null) warnings.push("refresh status checkedAt/asOf missing; refresh completion cannot be verified");
else if (Date.now() - statusFreshAt > 12 * HOUR)
  staleError(`refresh status last checked ${data.status.checkedAt ?? data.status.asOf} is over 12h old; refresh did not complete`);
else if (statusFreshAt - Date.now() > 12 * HOUR)
  warnings.push(`refresh status last checked ${data.status.checkedAt ?? data.status.asOf} is over 12h in the future`);

// ---- regression vs published (played and points never go backwards) ----
if (pubSnap) for (const r of table) {
  const old = arr(pubSnap.table).find(x => plain(x) && x.team === r.team);
  if (!old) continue;
  if (finite(r.played) && finite(old.played) && r.played < old.played)
    errors.push(`${r.team} played regressed ${old.played} -> ${r.played}`);
  if (finite(r.points) && finite(old.points) && r.points < old.points)
    errors.push(`${r.team} points regressed ${old.points} -> ${r.points}`);
}

// ---- kick-off guard ----
{
  const pubByMw = new Map(arr(pubSnap?.fixtures).filter(plain).map(f => [f.matchweek, f]));
  const pubByPair = new Map(arr(pubSnap?.weekend?.fixtures).filter(plain).map(f => [`${f.home}|${f.away}`, f]));
  const check = (f, old, label) => {
    const present = f.kickoff != null && f.kickoff !== "";
    const kickoff = validKickoff(f.kickoff);
    if (present && !kickoff)
      errors.push(`${label} kick-off is not a valid HH:MM time: ${JSON.stringify(f.kickoff)}`);
    const pubK = old ? validKickoff(old.kickoff) : null;
    if (pubK) {
      if (!present) errors.push(`kick-off stripped for ${label} (${old.date ?? "?"} was ${pubK})`);
      else if (kickoff !== pubK)
        errors.push(`verified kick-off changed for ${label}: published ${old.date ?? "?"} ${pubK}, candidate ${f.date ?? "?"} ${JSON.stringify(f.kickoff)}; manual review required`);
      else if (typeof f.date === "string" && typeof old.date === "string" && f.date.trim() !== old.date.trim())
        errors.push(`verified kick-off date changed for ${label}: published ${old.date} ${pubK}, candidate ${f.date} ${kickoff}; manual review required`);
    }
    if (present && kickoff && !pubK && old && typeof f.date === "string" &&
        typeof old.date === "string" && f.date.trim() !== old.date.trim())
      errors.push(`${label} kick-off ${kickoff} introduced alongside changed fixture date (published ${old.date}, candidate ${f.date}); manual review required`);
    if (present && kickoff) {
      const when = fixtureDateMs(f.date);
      if (when === null)
        errors.push(`${label} kick-off ${kickoff} has unparseable fixture date ${JSON.stringify(f.date ?? null)}; cannot prove it is Dec-Feb`);
      else if (when >= MARCH_ONWARDS_CUTOFF && !(pubK === kickoff && old?.date === f.date))
        errors.push(`${label} kick-off ${kickoff} on ${f.date} is March 2027 onwards; date-only until TV picks are confirmed`);
    }
  };
  for (const f of fixtures) check(f, pubByMw.get(f.matchweek), `MW${f.matchweek ?? "?"} ${f.opponent ?? "?"}`);
  for (const f of weekendFixtures) check(f, pubByPair.get(`${f.home}|${f.away}`), `${f.home ?? "?"} v ${f.away ?? "?"}`);
  // Frozen rank regression: same matchweek as published, a fixture's
  // rank must not change or be stripped (Kevin, 26 Dec 2026).
  if (plain(pubSnap?.weekend) && plain(snap.weekend) &&
      pubSnap.weekend.matchweek === snap.weekend.matchweek)
    for (const f of weekendFixtures) {
      const old = pubByPair.get(`${f.home}|${f.away}`);
      if (old && Number.isInteger(old.rank) && f.rank !== old.rank)
        errors.push(`weekend fixture ${f.home} v ${f.away} frozen rank changed ${old.rank} -> ${f.rank ?? "missing"}; importance order is set once per round`);
    }
}

// Market + form xPts layer (scripts/compute-form-xpts.mjs runs first).
// Market strength must cover all 20 clubs; estimated values are allowed
// only when labelled in marketStrengthEstimated. Form is optional: if
// unavailable, fixtures-only blended must fall back to market and we warn, not block.
// xPts is the model-facing alias and must equal marketXPts, never the blend.
// If form claims to be available, every rating/figure must be sane.
if (snap.marketStrength != null && !plain(snap.marketStrength))
  errors.push(`marketStrength is not an object: ${typeof snap.marketStrength}`);
const marketStrength = plain(snap.marketStrength) ? snap.marketStrength : {};
for (const r of table) {
  const v = marketStrength[r.team];
  if (!finite(v) || v < 0.3 || v > 3)
    errors.push(`marketStrength missing/implausible for ${r.team}: ${v}`);
}
const formAvailable = plain(snap.formModel) && snap.formModel.available === true;
if (!formAvailable) {
  warnings.push("form xPts unavailable; fixtures-only blended xPts falls back to market xPts");
} else {
  const ratings = plain(snap.formRatings) ? snap.formRatings : {};
  if (Object.keys(ratings).length !== 20)
    errors.push(`formRatings has ${Object.keys(ratings).length} teams, expected 20`);
  for (const r of table) {
    const rating = ratings[r.team];
    if (!plain(rating) || !finite(rating.attack) || rating.attack <= 0.2 || rating.attack > 3
      || !finite(rating.defenceLeak) || rating.defenceLeak <= 0.2 || rating.defenceLeak > 3)
      errors.push(`form rating missing/implausible for ${r.team}`);
  }
}
let marketTotal = 0, formTotal = 0, blendedTotal = 0;
for (const f of fixtures) {
  const label = `${f.opponent ?? "?"} (${f.venue ?? "?"}) MW${f.matchweek ?? "?"}`;
  for (const [field, value] of [["marketXPts", f.marketXPts], ["blendedXPts", f.blendedXPts], ["xPts", f.xPts]]) {
    if (!finite(value) || value < 0 || value > 3)
      errors.push(`${label} ${field} missing/out of range 0-3: ${value}`);
  }
  if (formAvailable && (!finite(f.formXPts) || f.formXPts < 0 || f.formXPts > 3))
    errors.push(`${label} formXPts missing/out of range 0-3: ${f.formXPts}`);
  if (!formAvailable && f.formXPts != null && (!finite(f.formXPts) || f.formXPts < 0 || f.formXPts > 3))
    errors.push(`${label} formXPts out of range 0-3: ${f.formXPts}`);
  if (finite(f.marketXPts) && finite(f.blendedXPts)) {
    const expected = formAvailable && finite(f.formXPts)
      ? 0.5 * f.marketXPts + 0.5 * f.formXPts
      : f.marketXPts;
    if (Math.abs(f.blendedXPts - expected) > 0.02)
      errors.push(`${label} blendedXPts ${f.blendedXPts} != expected ${expected.toFixed(3)}`);
  }
  if (finite(f.xPts) && finite(f.marketXPts) && Math.abs(f.xPts - f.marketXPts) > 0.02)
    errors.push(`${label} xPts ${f.xPts} != marketXPts ${f.marketXPts} (xPts must stay market-based)`);
  // Complete fractional fixture prices only (Kevin, 27 Dec 2026):
  // Us + Draw + opponent, no decimal prices anywhere in the note.
  if (f.oddsNote) {
    const note = String(f.oddsNote);
    const parts = note.replace(/^Bookies:\s*/i, "").split(",").map(x => x.trim()).filter(Boolean);
    const labelled = re => parts.some(x => re.test(x) && /\d+\/\d+$/.test(x));
    if (!labelled(/^(us|coventry(?: city)?)\b/i))
      errors.push(`${label} oddsNote missing Coventry (Us) fractional price: ${note}`);
    if (!labelled(/^draw\b/i) && !/^\d+\/\d+$/.test(f.drawOdds ?? ""))
      errors.push(`${label} oddsNote missing Draw fractional price: ${note}`);
    if (!parts.some(x => !/^(us|coventry(?: city)?|draw)\b/i.test(x) && /\d+\/\d+$/.test(x)))
      errors.push(`${label} oddsNote missing opponent fractional price: ${note}`);
    if (/\b\d+\.\d+\b/.test(note))
      errors.push(`${label} oddsNote contains a decimal price (fractional only): ${note}`);
  }
  if (f.drawOdds && !/^\d+\/\d+$/.test(f.drawOdds))
    errors.push(`${label} drawOdds not fractional: ${f.drawOdds}`);
  if (!Number.isInteger(f.fdr) || f.fdr < 1 || f.fdr > 5)
    errors.push(`${label} fdr missing/out of range 1-5: ${f.fdr}`);
  if (finite(f.marketXPts)) marketTotal += f.marketXPts;
  if (finite(f.formXPts)) formTotal += f.formXPts;
  if (finite(f.blendedXPts)) blendedTotal += f.blendedXPts;
}
if (fixtures.length) {
  const avgBlended = blendedTotal / fixtures.length;
  if (!finite(blendedTotal) || avgBlended < 0.2 || avgBlended > 2.2)
    errors.push(`blended xPts total implausible: ${blendedTotal.toFixed(2)} over ${fixtures.length} fixtures`);
  const totals = plain(snap.formModel) ? snap.formModel.totals : null;
  if (plain(totals)) {
    if (finite(totals.marketXPts) && Math.abs(totals.marketXPts - marketTotal) > 0.05)
      errors.push(`formModel market total ${totals.marketXPts} != fixture sum ${marketTotal.toFixed(2)}`);
    if (formAvailable && finite(totals.formXPts) && Math.abs(totals.formXPts - formTotal) > 0.05)
      errors.push(`formModel form total ${totals.formXPts} != fixture sum ${formTotal.toFixed(2)}`);
    if (finite(totals.blendedXPts) && Math.abs(totals.blendedXPts - blendedTotal) > 0.05)
      errors.push(`formModel blended total ${totals.blendedXPts} != fixture sum ${blendedTotal.toFixed(2)}`);
  }
}
// Match leverage layer (scripts/compute-leverage.mjs runs after
// compute-form-xpts.mjs, before this validator). Optional like form:
// absent/unavailable warns rather than blocking publication, but if it
// claims to be available every figure must be internally consistent —
// swing is win minus loss, outcomes are monotonic (win >= draw >=
// loss, which common-random-number counterfactuals guarantee), deltas
// are against the stated baseline, and ranks are a permutation.
const leverageAvailable = plain(snap.leverageModel) && snap.leverageModel.available === true;
let leverageSummary = "leverage n/a";
if (!leverageAvailable) {
  warnings.push("match leverage unavailable; fixtures show no swing");
} else {
  const lm = snap.leverageModel;
  if (!finite(lm.baselineSurvivalPct) || lm.baselineSurvivalPct < 0 || lm.baselineSurvivalPct > 100)
    errors.push(`leverageModel baselineSurvivalPct missing/out of range: ${lm.baselineSurvivalPct}`);
  if (!Number.isInteger(lm.runs) || lm.runs < 1000)
    errors.push(`leverageModel runs missing/too few: ${lm.runs}`);
  const ranks = [];
  const leverageRows = [];
  let topSwing = null;
  for (const f of fixtures) {
    const label = `${f.opponent ?? "?"} (${f.venue ?? "?"}) MW${f.matchweek ?? "?"}`;
    const lev = f.leverage;
    if (!plain(lev)) { errors.push(`${label} leverage missing`); continue; }
    for (const field of ["winSurvivalPct", "drawSurvivalPct", "lossSurvivalPct"]) {
      if (!finite(lev[field]) || lev[field] < 0 || lev[field] > 100)
        errors.push(`${label} leverage.${field} missing/out of range 0-100: ${lev[field]}`);
    }
    if (!finite(lev.swingPp) || lev.swingPp < 0 || lev.swingPp > 100)
      errors.push(`${label} leverage.swingPp missing/out of range 0-100: ${lev.swingPp}`);
    if (finite(lev.winSurvivalPct) && finite(lev.drawSurvivalPct) && finite(lev.lossSurvivalPct)) {
      if (!(lev.winSurvivalPct >= lev.drawSurvivalPct && lev.drawSurvivalPct >= lev.lossSurvivalPct))
        errors.push(`${label} leverage not monotonic W>=D>=L: ${lev.winSurvivalPct}/${lev.drawSurvivalPct}/${lev.lossSurvivalPct}`);
      if (finite(lev.swingPp) && Math.abs(lev.swingPp - (lev.winSurvivalPct - lev.lossSurvivalPct)) > 0.11)
        errors.push(`${label} leverage.swingPp ${lev.swingPp} != win-loss ${(lev.winSurvivalPct - lev.lossSurvivalPct).toFixed(1)}`);
    }
    if (finite(lm.baselineSurvivalPct)) {
      for (const [delta, pct] of [["winDeltaPp", lev.winSurvivalPct], ["drawDeltaPp", lev.drawSurvivalPct], ["lossDeltaPp", lev.lossSurvivalPct]]) {
        if (!finite(lev[delta]) || (finite(pct) && Math.abs(lev[delta] - (pct - lm.baselineSurvivalPct)) > 0.11))
          errors.push(`${label} leverage.${delta} ${lev[delta]} inconsistent with baseline ${lm.baselineSurvivalPct}`);
      }
    }
    if (!Number.isInteger(lev.rank) || lev.rank < 1 || lev.rank > fixtures.length)
      errors.push(`${label} leverage.rank missing/out of range: ${lev.rank}`);
    else ranks.push(lev.rank);
    if (typeof lev.label !== "string" || !lev.label)
      errors.push(`${label} leverage.label missing`);
    // Labels are relative to the run-in by rank: top 5 season-defining,
    // next 7 huge, rest big. Absolute swing bands inflated every
    // label when swings sat in a narrow range.
    else if (Number.isInteger(lev.rank)) {
      const expectedLabel = lev.rank <= 5 ? "Season-defining swing"
        : lev.rank <= 12 ? "Huge swing" : "Big swing";
      if (lev.label !== expectedLabel)
        errors.push(`${label} leverage.label "${lev.label}" != "${expectedLabel}" for rank ${lev.rank}`);
    }
    if (finite(lev.swingPp) && Number.isInteger(lev.rank)) {
      leverageRows.push({ opponent: f.opponent, swingPp: lev.swingPp, rank: lev.rank });
      // swingPp is rounded to 1dp, while compute-leverage ranks by
      // the unrounded swing. On an exact rounded tie, either order
      // is valid; prefer the lower rank so fixture order cannot make
      // a tied rank-2 fixture look like the sole biggest swing.
      if (!topSwing || lev.swingPp > topSwing.swingPp ||
          (lev.swingPp === topSwing.swingPp && lev.rank < topSwing.rank))
        topSwing = { opponent: f.opponent, swingPp: lev.swingPp, rank: lev.rank };
    }
  }
  if (ranks.length === fixtures.length && new Set(ranks).size !== fixtures.length)
    errors.push(`leverage ranks are not a permutation of 1-${fixtures.length}`);
  const byRank = [...leverageRows].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i].swingPp > byRank[i - 1].swingPp)
      errors.push(
        `leverage rank ${byRank[i].rank} (${byRank[i].opponent} ${byRank[i].swingPp}pp) ` +
        `exceeds rank ${byRank[i - 1].rank} (${byRank[i - 1].opponent} ${byRank[i - 1].swingPp}pp)`,
      );
  }
  if (topSwing && topSwing.rank !== 1)
    errors.push(`biggest leverage swing (${topSwing.opponent} ${topSwing.swingPp}pp) is rank ${topSwing.rank}, expected 1`);
  if (topSwing) leverageSummary = `leverage top swing ${topSwing.swingPp.toFixed(1)}pp (${topSwing.opponent})`;
}
// Pundit sentiment layer: opinion only, never a model input. Optional
// until first published, but once published it must not be stripped by
// a refresh that simply omitted it (merge-snapshot.mjs union-merges it).
// Every entry needs a named pundit, outlet, date, a one-line paraphrase
// in our words, a sentiment tag and an https source link.
const pundits = snap.pundits;
let punditSummary = "pundits n/a";
if (pundits == null || (Array.isArray(pundits) && pundits.length === 0)) {
  if (arr(pubSnap?.pundits).length > 0)
    errors.push("pundits stripped vs published (merge must preserve them)");
  else warnings.push("pundit sentiment unavailable; section shows its empty state");
} else if (!Array.isArray(pundits)) {
  errors.push(`pundits is not an array: ${typeof pundits}`);
} else {
  if (pundits.length > 100) errors.push(`pundits has ${pundits.length} entries, expected at most 100`);
  const seen = new Set();
  const tally = { backing: 0, worried: 0, "writing-off": 0 };
  for (const [i, p] of pundits.entries()) {
    const label = `pundits[${i}] ${plain(p) ? p.pundit ?? "?" : "?"}`;
    if (!plain(p)) { errors.push(`${label} is not an object`); continue; }
    for (const field of ["pundit", "outlet", "date", "paraphrase", "sourceUrl"])
      if (typeof p[field] !== "string" || !p[field].trim())
        errors.push(`${label} ${field} missing/empty`);
    if (!Object.hasOwn(tally, p.sentiment))
      errors.push(`${label} sentiment missing/invalid: ${p.sentiment}`);
    else tally[p.sentiment]++;
    if (typeof p.paraphrase === "string" && p.paraphrase.length > 320)
      errors.push(`${label} paraphrase over 320 chars (keep it one line, in our words)`);
    if (typeof p.sourceUrl === "string" && !/^https:\/\//.test(p.sourceUrl))
      errors.push(`${label} sourceUrl is not https: ${p.sourceUrl}`);
    if (p.sortDate != null && parseDate(p.sortDate) === null)
      errors.push(`${label} sortDate unparseable: ${p.sortDate}`);
    if (p.note != null && (typeof p.note !== "string" || p.note.length > 60))
      errors.push(`${label} note missing/too long`);
    if (p.kicker != null && (typeof p.kicker !== "string" || !p.kicker.trim() || p.kicker.length > 24))
      errors.push(`${label} kicker empty/too long (max 24 chars so it fits beside the pill)`);
    if (p.background != null && (typeof p.background !== "string" || !p.background.trim() || p.background.length > 24))
      errors.push(`${label} background empty/too long (max 24 chars so it fits beside the name)`);
    const key = `${(typeof p.pundit === "string" ? p.pundit : "").toLowerCase().trim()}|${p.date ?? ""}|${p.sourceUrl ?? ""}`;
    if (seen.has(key)) errors.push(`${label} duplicates an earlier pundit entry`);
    seen.add(key);
  }
  punditSummary = `pundits ${pundits.length} (${tally.backing} backing / ${tally.worried} worried / ${tally["writing-off"]} writing off)`;
  // Pundits stale guard (31 Dec 2026 Warnock miss): warn when the
  // newest take is over 72h old at publish check (from end of its
  // day), so a missed post-match MOTD/Sky capture surfaces instead
  // of a silent "pundits ok".
  const punditDates = pundits.filter(plain)
    .map(i => parseDate(i.sortDate) ?? parseDate(i.date)).filter(t => t !== null);
  const punditNewest = punditDates.length ? Math.max(...punditDates) : null;
  const punditCheckedMs = parseDate(plain(data.status) ? data.status.checkedAt : null) ?? asOf;
  if (punditNewest !== null && punditCheckedMs !== null && punditCheckedMs - (punditNewest + DAY) > 72 * 3600e3)
    warnings.push(`PUNDITS STALE ALERT: newest pundit take ${new Date(punditNewest).toISOString().slice(0, 10)} is over 72h old at publish check; post-match MOTD/Sky named-pundit capture may have been missed — alert Kevin, do not report pundits ok`);
}
// Every outbound link must be https: source URLs arrive via LLM
// extraction, and a javascript:/data: URL must never publish.
for (const [field, items] of [["updates", snap.updates], ["tracker", snap.tracker], ["latest", snap.latest], ["sources", snap.sources]]) {
  for (const [i, item] of arr(items).entries()) {
    const url = plain(item) ? item.sourceUrl ?? item.url : null;
    if (typeof url !== "string" || !/^https:\/\//.test(url))
      errors.push(`${field}[${i}] url is not https: ${url}`);
  }
}
// Table arithmetic and uniqueness (defence in depth beside merge checks).
{
  const teams = new Set(), positions = new Set();
  for (const r of table) {
    if (typeof r.team !== "string" || !r.team.trim()) errors.push(`table row missing team name (pos ${r.pos ?? "?"})`);
    if (teams.has(r.team)) errors.push(`duplicate team in table: ${r.team}`);
    teams.add(r.team);
    if (!Number.isInteger(r.pos) || r.pos < 1 || r.pos > 20 || positions.has(r.pos))
      errors.push(`bad/duplicate position ${r.pos} (${r.team})`);
    positions.add(r.pos);
    for (const f of ["played","won","drawn","lost","gf","ga","gd","points"])
      if (!finite(r[f])) errors.push(`${r.team} ${f} is not a finite number: ${r[f]}`);
    if (finite(r.played) && finite(r.won) && finite(r.drawn) && finite(r.lost) &&
        r.played !== r.won + r.drawn + r.lost) errors.push(`${r.team} played != W+D+L`);
    if (finite(r.gd) && finite(r.gf) && finite(r.ga) && r.gd !== r.gf - r.ga)
      errors.push(`${r.team} gd != gf-ga`);
    if (finite(r.points) && finite(r.won) && finite(r.drawn) && r.points > 3 * r.won + r.drawn)
      errors.push(`${r.team} points exceed 3W+D`);
    if (r.form && (!Array.isArray(r.form) || r.form.some((x) => !["W", "D", "L"].includes(x))))
      errors.push(`${r.team} form contains non-W/D/L entries`);
  }
}
warnings.forEach(w => console.warn("WARN:", w));
if (errors.length) { errors.forEach(e => console.error("FAIL:", e)); process.exit(1); }
console.log(`OK: 20 teams, played ${Math.min(...played)}-${Math.max(...played)}, ${fixtures.length} fixtures, market xPts ${marketTotal.toFixed(2)}, form xPts ${formAvailable ? formTotal.toFixed(2) : "n/a"}, blended xPts ${blendedTotal.toFixed(2)}, ${leverageSummary}, ${punditSummary}, ${optaSummary}, ${editorialSummary}, ${sourcesSummary}, asOf ${snap.asOf}`);
