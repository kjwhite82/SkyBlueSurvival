#!/usr/bin/env node
// Monotonic merge: new Space snapshot + last published data.json -> merged.
// Core (table/fixtures/weekend/cumulative) is accepted only if it never
// regresses vs published; editorial (latest/updates/tracker) is union-merged and
// can publish even when core is rejected. This is the reliability fix for
// 22 Dec 2026: an LLM-reconstructed stale table (Chelsea/Villa 15 played)
// blocked fresh editorial for hours because publish was all-or-nothing.
//
// Kick-off guard (Kevin's rule, 22 Dec 2026): kick-offs verified through
// February 2027 are published; March 2027 onwards stays date-only until
// TV picks are confirmed. So merge never silently accepts (a) a changed
// time/date for a fixture whose kick-off is already published, or (b) a
// brand-new kick-off dated March 2027 onwards (or with an unparseable
// date, where Dec-Feb cannot be proved). Published verified times are
// preserved, new March+ times are stripped, and every such decision is
// surfaced in report.warnings / report.kickoffGuard for manual review.
// A March+ kick-off already in the published file (i.e. manually
// verified and put there deliberately) is preserved as verified.
// Legitimate new Dec-Feb kick-offs are accepted and reported.
// When TV picks land, update MARCH_ONWARDS_CUTOFF deliberately (and the
// matching constant in validate-data.mjs) rather than letting a refresh
// smuggle the times in.
//
// Usage: node scripts/merge-snapshot.mjs <new.json> <published.json> <out.json>
//          [fpl-fixtures.json] [fpl-bootstrap.json]
// Optional FPL files let merge build weekend.next deterministically
// when the refresh snapshot carries no next round (29 Dec 2026:
// MW17 verdict stuck because weekend.next never existed).
// Prints a JSON report; exit 0 unless inputs are unparseable or the
// published file is not a usable snapshot (garbage incoming data is
// rejected field-by-field, never an unhandled crash).
import { readFileSync, writeFileSync } from "node:fs";
import { buildNextRound, effectiveWantedFor, flipsAtFor, rootingSide, stampKickoffAt } from "./weekend-next.mjs";

const [newPath, pubPath, outPath, fplFixturesPath, fplBootstrapPath] = process.argv.slice(2);
if (!newPath || !pubPath || !outPath) {
  console.error("usage: merge-snapshot.mjs <new.json> <published.json> <out.json>");
  process.exit(2);
}
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const arr = v => (Array.isArray(v) ? v : []);
const str = v => (typeof v === "string" && v.trim() ? v.trim() : null);
const finite = n => typeof n === "number" && Number.isFinite(n);
const parseDate = s => { const t = Date.parse(typeof s === "string" ? s : ""); return Number.isNaN(t) ? null : t; };

function load(p, label) {
  try { return JSON.parse(readFileSync(p, "utf8")); }
  catch (e) { console.error(`FAIL: ${label} JSON does not parse: ${e.message}`); process.exit(1); }
}
const incomingRaw = load(newPath, "incoming");
const publishedRaw = load(pubPath, "published");
const snapshotOf = v => (plain(v) && plain(v.snapshot) ? v.snapshot : plain(v) ? v : null);
const inc = snapshotOf(incomingRaw) ?? {};
const pub = snapshotOf(publishedRaw);
// Published is the last-good anchor for every monotonicity invariant; if
// it is not a real snapshot there is nothing safe to merge into, so fail
// cleanly (no output written) instead of guessing.
if (!pub || !Array.isArray(pub.table) || pub.table.length !== 20 ||
    pub.table.some(r => !plain(r) || !str(r.team) || !finite(r.played) || !finite(r.points))) {
  console.error("FAIL: published file is not a usable snapshot (expected a 20-team table)");
  process.exit(1);
}
const report = {
  coreAccepted: false, coreRejectedReason: null, editorialMerged: 0,
  fieldsAccepted: [], fieldsKept: [],
  // warnings/kickoffWarnings: kick-off guard decisions needing review.
  // provenanceWarnings: dating/freshness gaps (non-blocking here; the
  // validator decides what blocks publication).
  warnings: [], kickoffWarnings: [], provenanceWarnings: [],
  kickoffGuard: { preserved: [], rejected: [], acceptedNew: [] },
};
const out = structuredClone(pub);
// Weekend verdicts (Kevin, 27 Dec 2026): the card label already says
// WANTED · PAINFUL/NIGHTMARE, so a stored verdict must be specific —
// generic "That hurts us." and trailing "— hurts/helps" duplicate it.
// Clean on the way in; the UI derives a specific line when none stored.
const cleanWeekendVerdict = v => {
  if (typeof v !== "string") return undefined;
  const cleaned = v.trim().replace(/\s*[—–-]\s*(that\s+)?(helps|hurts)(\s+us)?\.?$/i, "").trim();
  if (!cleaned || /^(that\s+)?(helps|hurts)(\s+us)?\.?$|^could have been worse( for us)?\.?$/i.test(cleaned))
    return undefined;
  return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
};


// ---- fixture-date parsing (dates are display strings, often yearless) ----
const MARCH_ONWARDS_CUTOFF = Date.UTC(2027, 2, 1); // 1 Mar 2027
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const seasonStartYear = (() => {
  const m = /(\d{4})\s*\//.exec(typeof pub.season === "string" ? pub.season : "");
  if (m) return Math.max(2026, Number(m[1])); // clamp: relabelling cannot move March 2027 into the past
  const t = parseDate(pub.asOf);
  if (t !== null) { const d = new Date(t); return Math.max(2026, d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1); }
  return 2026;
})();
function fixtureDateMs(value) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  let y, mo, d;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
  else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) { d = +m[1]; mo = +m[2] - 1; y = +m[3]; }
  else if ((m = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?\b/i.exec(s))) {
    d = +m[1]; mo = MONTHS[m[2].slice(0, 3).toLowerCase()]; y = m[3] ? +m[3] : null;
  } else if ((m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/i.exec(s))) {
    mo = MONTHS[m[1].slice(0, 3).toLowerCase()]; d = +m[2]; y = m[3] ? +m[3] : null;
  } else return null;
  // Yearless season dates: Aug-Dec belong to the season's first year,
  // Jan-Jul to its second (e.g. "Wed 3 Mar" in 2026/27 is Mar 2027).
  if (y === null) y = mo >= 7 ? seasonStartYear : seasonStartYear + 1;
  const t = Date.UTC(y, mo, d);
  const check = new Date(t);
  return check.getUTCFullYear() === y && check.getUTCMonth() === mo && check.getUTCDate() === d ? t : null;
}

// Fixture odds completeness (Kevin, 27 Dec 2026): a shown price set
// must carry Us, Draw and opponent, fractional only. Decimal draw
// prices are converted on the standard ladder; an incomplete
// incoming set never overwrites a complete published set.
const FRACTIONAL_LADDER = [[1,10],[1,9],[1,8],[1,7],[1,6],[1,5],[2,9],[1,4],[2,7],[3,10],[1,3],[4,11],[2,5],[4,9],[1,2],[8,15],[4,7],[8,13],[2,3],[7,10],[3,4],[4,5],[5,6],[10,11],[1,1],[11,10],[6,5],[5,4],[11,8],[7,5],[3,2],[13,8],[7,4],[15,8],[2,1],[21,10],[11,5],[9,4],[12,5],[5,2],[13,5],[11,4],[14,5],[3,1],[16,5],[10,3],[7,2],[18,5],[15,4],[4,1],[9,2],[5,1],[11,2],[6,1],[13,2],[7,1],[15,2],[8,1],[17,2],[9,1],[10,1],[11,1],[12,1],[14,1],[16,1],[20,1],[25,1],[33,1],[40,1],[50,1],[66,1],[100,1]];
const decimalToFractional = decimal => {
  const profit = decimal - 1;
  if (!Number.isFinite(profit) || profit <= 0) return null;
  let best = FRACTIONAL_LADDER[0];
  for (const c of FRACTIONAL_LADDER)
    if (Math.abs(c[0]/c[1]-profit) < Math.abs(best[0]/best[1]-profit)) best = c;
  return `${best[0]}/${best[1]}`;
};
const fractionalPrice = v => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (/^\d+\/\d+$/.test(t)) return t;
  if (/^\d+\.\d+$/.test(t)) return decimalToFractional(Number(t));
  return null;
};
function completeFixtureOdds(f) {
  if (!plain(f) || typeof f.oddsNote !== "string") return null;
  const note = f.oddsNote.replace(/^Bookies:\s*/i, "");
  const parts = note.split(",").map(x => x.trim()).filter(Boolean);
  const labelled = label => {
    const part = parts.find(x => new RegExp(`^${label}\\b`, "i").test(x));
    return part ? fractionalPrice(part.split(/\s+/).at(-1)) : null;
  };
  const us = labelled("us|coventry(?: city)?");
  const draw = labelled("draw") ?? fractionalPrice(f.drawOdds);
  const opponentPart = parts.find(x => !/^(us|coventry(?: city)?|draw)\b/i.test(x));
  const opponentPrice = opponentPart ? fractionalPrice(opponentPart.split(/\s+/).at(-1)) : null;
  const opponentName = opponentPart?.replace(/\s+\S+$/, "").trim();
  if (!us || !draw || !opponentPrice || !opponentName) return null;
  return { oddsNote: `Bookies: us ${us}, draw ${draw}, ${opponentName} ${opponentPrice}`, drawOdds: draw };
}

const validKickoff = v => (typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.trim()) ? v.trim() : null);

// Evaluate one incoming fixture against its published counterpart.
// Returns the kick-off/date that may publish plus any guard decision.
function evaluateKickoff(scope, f, old) {
  const identity = scope === "fixtures"
    ? { matchweek: f.matchweek ?? null, opponent: f.opponent ?? null }
    : { home: f.home ?? null, away: f.away ?? null };
  const label = scope === "fixtures"
    ? `MW${f.matchweek ?? "?"} ${f.opponent ?? "?"}`
    : `${f.home ?? "?"} v ${f.away ?? "?"}`;
  const pubK = old ? validKickoff(old.kickoff) : null;
  const incRaw = f.kickoff ?? null;
  const incK = validKickoff(f.kickoff);
  const entry = (reason, message) => ({
    scope, ...identity, date: f.date ?? null, publishedDate: old?.date ?? null,
    publishedKickoff: pubK, incomingKickoff: incRaw, reason, message,
  });
  if (pubK) {
    // Already verified: a different (or malformed) incoming time, or a
    // moved date, is a rescheduling claim — preserve the published
    // date+time pair intact (never a hybrid) and flag for review.
    if (incRaw !== null && incRaw !== "" && incK !== pubK)
      return { kickoff: pubK, date: old.date ?? f.date, bucket: "preserved",
        warning: entry("changed-verified-kickoff",
          `${label}: incoming kick-off ${JSON.stringify(incRaw)} differs from published verified ${pubK} (${old.date ?? "?"}); published time preserved`) };
    if (str(f.date) && str(old.date) && f.date.trim() !== old.date.trim())
      return { kickoff: pubK, date: old.date, bucket: "preserved",
        warning: entry("changed-verified-fixture-date",
          `${label}: incoming date ${JSON.stringify(f.date)} differs from published verified ${JSON.stringify(old.date)} ${pubK}; published date and time preserved`) };
    return { kickoff: pubK, date: f.date ?? old.date };
  }
  if (incRaw === null || incRaw === "") return { kickoff: undefined, date: f.date };
  if (!incK)
    return { kickoff: undefined, date: f.date, bucket: "rejected",
      warning: entry("invalid-kickoff",
        `${label}: incoming kick-off ${JSON.stringify(incRaw)} is not a valid HH:MM time; stripped`) };
  // A new kick-off arriving together with a changed fixture date is
  // exactly how a March time could be smuggled in relabelled as Feb;
  // date-only corrections still merge, the time needs manual review.
  if (old && str(f.date) && str(old.date) && f.date.trim() !== old.date.trim())
    return { kickoff: undefined, date: f.date, bucket: "rejected",
      warning: entry("changed-fixture-date-with-new-kickoff",
        `${label}: new kick-off ${incK} arrived with changed date ${JSON.stringify(f.date)} (published ${JSON.stringify(old.date)}); stripped pending manual review`) };
  const when = fixtureDateMs(f.date);
  if (when === null)
    return { kickoff: undefined, date: f.date, bucket: "rejected",
      warning: entry("unparseable-fixture-date",
        `${label}: kick-off ${incK} has unparseable fixture date ${JSON.stringify(f.date ?? null)}; cannot prove it is Dec-Feb, stripped`) };
  if (when >= MARCH_ONWARDS_CUTOFF)
    return { kickoff: undefined, date: f.date, bucket: "rejected",
      warning: entry("march-onwards-kickoff",
        `${label}: new kick-off ${incK} on ${f.date} is March 2027 onwards (date-only until TV picks); stripped`) };
  return { kickoff: incK, date: f.date,
    accepted: { scope, ...identity, date: f.date ?? null, kickoff: incK } };
}
const recordedGuard = new Set();
function recordKickoff(decision, applied) {
  if (decision.warning) {
    const w = { ...decision.warning, applied };
    const key = JSON.stringify([w.scope, w.matchweek, w.opponent, w.home, w.away, w.reason, w.incomingKickoff, w.publishedKickoff, w.date]);
    if (recordedGuard.has(key)) return;
    recordedGuard.add(key);
    report.kickoffGuard[decision.bucket].push(w);
    report.warnings.push(w.message);
    report.kickoffWarnings.push(w.message);
  } else if (decision.accepted && applied) {
    report.kickoffGuard.acceptedNew.push(decision.accepted);
  }
}
// When fixtures/weekend are not merged at all, still surface attempted
// kick-off changes in the report rather than dropping them silently.
function scanKickoffs(scope, rows, publishedByKey, keyOf) {
  for (const f of arr(rows)) if (plain(f)) recordKickoff(evaluateKickoff(scope, f, publishedByKey.get(keyOf(f))), false);
}

// ---- table: monotonic acceptance ----
function tableProblem(table) {
  if (!Array.isArray(table) || table.length !== 20) return `table has ${Array.isArray(table) ? table.length : 0} teams`;
  const teams = new Set(), positions = new Set();
  const pubByTeam = new Map(pub.table.map(r => [r.team, r]));
  for (const r of table) {
    if (!plain(r) || !str(r.team) || teams.has(r.team)) return `duplicate/missing team ${plain(r) ? r.team : typeof r}`;
    teams.add(r.team);
    if (!Number.isInteger(r.pos) || r.pos < 1 || r.pos > 20 || positions.has(r.pos)) return `bad position ${r.pos}`;
    positions.add(r.pos);
    for (const f of ["played","won","drawn","lost","gf","ga","gd","points"])
      if (!finite(r[f])) return `${r.team} ${f} not a number`;
    if (r.played !== r.won + r.drawn + r.lost) return `${r.team} played != W+D+L`;
    if (r.points !== 3 * r.won + r.drawn) return `${r.team} points != 3W+D (deduction needs manual review)`;
    if (r.gd !== r.gf - r.ga) return `${r.team} gd != gf-ga`;
  }
  const played = table.map(r => r.played);
  if (Math.max(...played) - Math.min(...played) > 1) return "played spread > 1";
  // Monotonicity vs published: the guard whose absence caused 22 Dec.
  for (const r of table) {
    const old = pubByTeam.get(r.team);
    if (!old) return `${r.team} not in published table`;
    for (const f of ["played","won","drawn","lost","gf","ga","points"])
      if (finite(old[f]) && r[f] < old[f]) return `${r.team} ${f} regressed ${old[f]} -> ${r[f]}`;
  }
  return null;
}
const problem = tableProblem(inc.table);
if (!problem) {
  out.table = structuredClone(inc.table);
  report.coreAccepted = true;
  report.fieldsAccepted.push("table");
} else {
  report.coreRejectedReason = problem;
  report.fieldsKept.push("table");
}
const cov = out.table.find(r => r.team === "Coventry City");

// ---- cumulative points: extend only ----
{
  const rows = arr(inc.cumulativePoints), pubRows = arr(pub.cumulativePoints);
  const sane = rows.every(p => plain(p) && Number.isInteger(p.matchweek) && finite(p.points)) &&
    rows.every((p, i) => i === 0 || p.points >= rows[i - 1].points);
  const regresses = pubRows.some((p, i) =>
    !plain(p) || rows[i]?.matchweek !== p.matchweek || (finite(p.points) && rows[i]?.points < p.points));
  if (sane && rows.length >= pubRows.length && rows.length > 0 && !regresses) {
    out.cumulativePoints = structuredClone(rows); report.fieldsAccepted.push("cumulativePoints");
  } else report.fieldsKept.push("cumulativePoints");
}

// ---- fixtures: shape-checked, kick-offs guarded per matchweek ----
const pubFixturesByMw = new Map(arr(pub.fixtures).filter(plain).map(f => [f.matchweek, f]));
if (report.coreAccepted && Array.isArray(inc.fixtures) && cov && inc.fixtures.length === 38 - cov.played) {
  const mws = new Set(); let ok = true;
  for (const f of inc.fixtures) {
    if (!plain(f) || !Number.isInteger(f.matchweek) || f.matchweek <= cov.played || mws.has(f.matchweek) || !str(f.opponent) || !str(f.date)) ok = false;
    if (plain(f)) mws.add(f.matchweek);
  }
  if (ok) {
    out.fixtures = inc.fixtures.map(f => {
      const old = pubFixturesByMw.get(f.matchweek) ?? {};
      const decision = evaluateKickoff("fixtures", f, pubFixturesByMw.get(f.matchweek));
      recordKickoff(decision, true);
      const marketXPts = finite(f.marketXPts) ? f.marketXPts : finite(f.xPts) ? f.xPts : old.marketXPts;
      const odds = completeFixtureOdds(f) ?? completeFixtureOdds(old)
        ?? (f.oddsNote ? null : { oddsNote: old.oddsNote, drawOdds: old.drawOdds });
      return { ...old, ...f, date: decision.date, marketXPts, xPts: marketXPts,
        kickoff: decision.kickoff, oddsNote: odds?.oddsNote, drawOdds: odds?.drawOdds };
    });
    report.fieldsAccepted.push("fixtures");
  } else {
    scanKickoffs("fixtures", inc.fixtures, pubFixturesByMw, f => f.matchweek);
    report.fieldsKept.push("fixtures");
  }
} else {
  scanKickoffs("fixtures", inc.fixtures, pubFixturesByMw, f => f.matchweek);
  report.fieldsKept.push("fixtures");
}

// ---- weekend rooting fixtures / matchweek verdict ----
// Rooting guide: matchweek > Coventry played. Results phase:
// matchweek == played, scores landing fixture by fixture; `wanted`
// (captured pre-round) and any score already published are preserved
// if a refresh drops them, so verdicts cannot be rewritten. If the
// refresh jumps straight to the next round while the completed
// round's verdict is still up (before the halfway flip), wrap the
// incoming round as weekend.next instead of losing the verdict.
//
// Frozen importance rank (Kevin, 26 Dec 2026): the #1/#2/#3 order is
// set once, when a round first becomes the current weekend, from the
// table at that point (swing score mirroring rootingSwingScore in
// src/lib.ts), stored as fixture.rank, and never recomputed —
// results landing mid-round change the table and used to reshuffle
// the order (Boxing Day #2/#3 swapped). A refresh can neither change
// nor strip a published rank for the same matchweek. The `next`
// round preview carries no ranks: its order is only set when it
// becomes current, from the then-current table.
const pubWeekendByPair = new Map(arr(pub.weekend?.fixtures).filter(plain).map(f => [`${f.home}|${f.away}`, f]));
const allScored = fs => fs.length && fs.every(f => Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals));
// Hero gameweek focus (27 Dec 2026): a round is settled only when
// every fixture is full-time (incl. provisional FT scores) or
// officially postponed. Delayed/abandoned/missing scores keep it live.
const allSettled = fs => fs.length && fs.every(f =>
  (Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals)) || f.status === "postponed");
const rootingSwingScore = (f, table) => {
  const covRow = table.find(t => t.team === "Coventry City");
  if (!covRow) return 0;
  if (f.home === "Coventry City" || f.away === "Coventry City") return 1000;
  // Rooting rivals only (below us, or above within six), mirroring
  // rootingSwingScore in src/lib.ts.
  let score = 0;
  let rivals = 0;
  for (const team of [f.home, f.away]) {
    const row = table.find(t => t.team === team);
    if (!row || rootingSide(row, covRow) === "none") continue;
    rivals++;
    score += 100 - Math.abs(row.points - covRow.points) * 8 - Math.abs(row.pos - 18) * 4;
    if (row.pos >= 18) score += 30;
  }
  if (rivals === 2) score += 120;
  return score;
};
const validRank = v => Number.isInteger(v) && v > 0 ? v : undefined;
const incWeekendValid = report.coreAccepted && plain(inc.weekend) && Array.isArray(inc.weekend.fixtures) &&
    inc.weekend.fixtures.length && cov && Number.isInteger(inc.weekend.matchweek) &&
    inc.weekend.matchweek >= cov.played &&
    inc.weekend.fixtures.every(f => plain(f) && str(f.home) && str(f.away) && str(f.date));
if (incWeekendValid) {
  // prevByPair: published fixtures of the SAME matchweek only, so
  // wanted/scores/ranks are preserved within a round and never leak
  // into the next one. freezeRanks: current round only (see above).
  const clean = (round, { freezeRanks }) => {
    // Previous pairs come from the published round with the SAME
    // matchweek — current weekend or its `next` preview (29 Dec:
    // next-round fixtures were re-reported as brand-new kick-offs
    // on every merge once weekend.next existed).
    const prevByPair = plain(pub.weekend) && pub.weekend.matchweek === round.matchweek
      ? pubWeekendByPair
      : plain(pub.weekend?.next) && pub.weekend.next.matchweek === round.matchweek
        ? new Map(arr(pub.weekend.next.fixtures).filter(plain).map(f => [`${f.home}|${f.away}`, f]))
        : new Map();
    const fixtures = round.fixtures.map(f => {
      const prev = prevByPair.get(`${f.home}|${f.away}`);
      const decision = evaluateKickoff("weekend", f, prev);
      recordKickoff(decision, true);
      return { ...f, date: decision.date, kickoff: decision.kickoff,
        wanted: f.wanted ?? prev?.wanted,
        homeGoals: f.homeGoals ?? prev?.homeGoals,
        awayGoals: f.awayGoals ?? prev?.awayGoals,
        verdict: cleanWeekendVerdict(f.verdict) ?? cleanWeekendVerdict(prev?.verdict),
        // Match stats (28 Dec 2026): sourced once, never dropped
        // by a refresh that does not carry them.
        matchStats: f.matchStats ?? prev?.matchStats,
        status: ["postponed", "delayed", "abandoned"].includes(f.status) ? f.status
          : prev?.status === "postponed" ? "postponed" : undefined,
        // Published rank for this matchweek wins over anything the
        // refresh sends; incoming ranks are never trusted.
        rank: freezeRanks ? validRank(prev?.rank) : undefined };
    });
    // Wanted is deterministic, never an extraction guess (Kevin,
    // 31 Dec 2026: MW18 stored "draw" for Man Utd v Sunderland and
    // Palace v Bournemouth, contradicting the rooting logic and the
    // grades). Played fixtures derive from the reconstructed
    // pre-round table; unplayed keep the published capture, else
    // derive from the current table.
    for (const f of fixtures) {
      const played = Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals);
      const prev = prevByPair.get(`${f.home}|${f.away}`);
      f.wanted = played || !prev?.wanted
        ? effectiveWantedFor(f, out.table, fixtures)
        : prev.wanted;
    }
    if (freezeRanks) {
      const used = new Set(fixtures.map(f => f.rank).filter(r => r !== undefined));
      // Unranked fixtures (new round, or one added mid-round) are
      // ranked by swing from the current table into the free slots,
      // so existing frozen ranks never move.
      const unranked = fixtures.filter(f => f.rank === undefined)
        .map((f, i) => ({ f, i, score: rootingSwingScore(f, out.table) }))
        .sort((a, b) => b.score - a.score || a.i - b.i);
      let slot = 1;
      for (const { f } of unranked) {
        while (used.has(slot)) slot++;
        f.rank = slot; used.add(slot);
      }
    }
    return { ...round, fixtures };
  };
  const pubFs = arr(pub.weekend?.fixtures).filter(plain);
  // Wrap-as-next only while Coventry have not played the incoming
  // round. Once they have (30 Dec 2026: Brentford result in, one
  // late kick-off still pending), keeping the previous round as
  // current left weekend.matchweek behind Coventry played, the
  // validator rightly blocked the publish, and the hero skipped
  // the result — promote the incoming round instead.
  if (plain(pub.weekend) && inc.weekend.matchweek === pub.weekend.matchweek + 1 &&
      cov.played < inc.weekend.matchweek &&
      (!allSettled(pubFs) || (allScored(pubFs) && !allScored(inc.weekend.fixtures)))) {
    out.weekend = { ...structuredClone(pub.weekend), next: clean(inc.weekend, { freezeRanks: false }) };
  } else {
    out.weekend = clean(inc.weekend, { freezeRanks: true });
    if (plain(inc.weekend.next) && Array.isArray(inc.weekend.next.fixtures))
      out.weekend.next = clean(inc.weekend.next, { freezeRanks: false });
  }
  report.fieldsAccepted.push("weekend");
} else {
  scanKickoffs("weekend", plain(inc.weekend) ? inc.weekend.fixtures : null, pubWeekendByPair, f => `${f.home}|${f.away}`);
  report.fieldsKept.push("weekend");
}

// ---- weekend.next from FPL (29 Dec 2026 stuck-verdict fix) ----
// When the stored round is complete and no next round is known, the
// panel can never flip. Build it deterministically from the FPL
// feed files the publish pipeline passes in; stamp kickoffAt and
// flipsAt so the client flip needs no guesswork. Missing/unusable
// FPL files keep the published weekend untouched (never regress).
if (plain(out.weekend) && Array.isArray(out.weekend.fixtures) && out.weekend.fixtures.length
    && fplFixturesPath && fplBootstrapPath) {
  try {
    const fplFixtures = JSON.parse(readFileSync(fplFixturesPath, "utf8"));
    const teams = JSON.parse(readFileSync(fplBootstrapPath, "utf8"))?.teams;
    stampKickoffAt(out.weekend.fixtures, fplFixtures, teams);
    if (plain(out.weekend.next) && Array.isArray(out.weekend.next.fixtures))
      stampKickoffAt(out.weekend.next.fixtures, fplFixtures, teams);
    const settled = out.weekend.fixtures.every(f =>
      (Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals)) || f.status === "postponed");
    if (settled && !arr(out.weekend.next?.fixtures).length) {
      const next = buildNextRound({
        fixtures: fplFixtures, teams, table: out.table,
        matchweek: out.weekend.matchweek,
      });
      if (next) {
        out.weekend.next = next;
        report.fieldsAccepted.push("weekend.next");
      } else {
        report.warnings.push("weekend round complete but FPL feed has no next-round scrap fixtures; verdict held");
      }
    }
    if (arr(out.weekend.next?.fixtures).length && !out.weekend.flipsAt) {
      const flipsAt = flipsAtFor(out.weekend.fixtures, out.weekend.next.fixtures);
      if (flipsAt) out.weekend.flipsAt = flipsAt;
    }
  } catch (e) {
    report.warnings.push(`weekend.next FPL build skipped: ${e.message}`);
  }
}

// ---- Opta: sane + trend union (history never shrinks) ----
const incOptaAsOf = inc.optaAsOf ?? (plain(inc.provenance) ? inc.provenance.optaAsOf : null) ?? null;
const optaRowOk = o => plain(o) && str(o.team) &&
  (finite(o.relegationPct) ? o.relegationPct >= 0 && o.relegationPct <= 100
    : o.relegationPct == null && finite(o.predictedPoints));
if (report.coreAccepted && Array.isArray(inc.opta) && inc.opta.length >= 4 &&
    inc.opta.every(optaRowOk) &&
    inc.opta.some(o => o.team === "Coventry City" && finite(o.relegationPct))) {
  // Per-team union (Kevin, 26 Dec 2026): a refresh that only captured
  // the relegation section must not drop predicted totals for clubs
  // above it — when one of them drops into the scrap (Bournemouth
  // 12th) Rival Risk would lose its Opta figure. Incoming wins per
  // team; published fills gaps.
  const byTeam = new Map(arr(pub.opta).filter(optaRowOk).map(o => [o.team, structuredClone(o)]));
  for (const o of inc.opta) byTeam.set(o.team, structuredClone(o));
  out.opta = [...byTeam.values()]; report.fieldsAccepted.push("opta");
  // optaAsOf is monotonic (27 Dec 2026): extraction often keeps the
  // stored Opta set and emits no date — dropping the published date
  // then broke the gate and Mood labelling. Never regress or drop:
  // the later of published/incoming wins (inheriting the older date
  // understates freshness, never overstates it).
  const pubOptaAsOf = pub.optaAsOf ?? (plain(pub.provenance) ? pub.provenance.optaAsOf : null) ?? null;
  const optaDates = [pubOptaAsOf, incOptaAsOf].filter(v => parseDate(v) !== null);
  if (optaDates.length) out.optaAsOf = optaDates.sort((a, b) => parseDate(b) - parseDate(a))[0];
  else delete out.optaAsOf;
} else report.fieldsKept.push("opta");
{
  const byLabel = new Map(arr(pub.optaTrend).filter(t => plain(t) && str(t.label)).map(t => [t.label, structuredClone(t)]));
  for (const t of arr(inc.optaTrend)) if (plain(t) && str(t.label)) byLabel.set(t.label, structuredClone(t));
  out.optaTrend = [...byLabel.values()].slice(-80);
  // Mood append (Kevin, 27 Dec 2026): a new full 20-club Opta set
  // must append a trend snapshot, never silently replace the
  // figures while Mood keeps an old label. Extraction captured
  // 0 clubs on 27 Dec and the Christmas set (39.04/39.45) had
  // landed without a trend point; merge now derives the point
  // from the accepted Coventry row + optaAsOf, inventing nothing.
  const covOpta = arr(out.opta).find(o => plain(o) && o.team === "Coventry City");
  const fullOpta = arr(out.opta).length >= 20
    && new Set(arr(out.opta).map(o => o.team)).size >= 20
    && arr(out.opta).every(o => plain(o) && finite(o.predictedPoints));
  const lastTrend = out.optaTrend.at(-1);
  if (fullOpta && covOpta && finite(covOpta.predictedPoints) && finite(covOpta.relegationPct)
      && (!lastTrend || Math.abs(lastTrend.predictedPoints - covOpta.predictedPoints) > 0.005
          || Math.abs(lastTrend.relegationPct - covOpta.relegationPct) > 0.005)) {
    const when = parseDate(out.optaAsOf) ?? parseDate(inc.asOf) ?? parseDate(out.asOf);
    const label = when === null ? "Latest"
      : new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Europe/London" });
    const point = { label, predictedPoints: covOpta.predictedPoints, relegationPct: covOpta.relegationPct };
    const existing = out.optaTrend.findIndex(t => t.label === label);
    if (existing >= 0) out.optaTrend[existing] = point;
    else out.optaTrend.push(point);
    report.optaTrendAppended = point;
  }
}

// ---- odds: only if not older than published ----
if (plain(inc.odds) && typeof inc.odds.coventry === "string" && /^\d+\/\d+$/.test(inc.odds.coventry) &&
    (parseDate(inc.odds.asOf) ?? 0) >= (parseDate(pub.odds?.asOf) ?? 0)) {
  out.odds = structuredClone(inc.odds); report.fieldsAccepted.push("odds");
} else report.fieldsKept.push("odds");
// Surface stale odds in the report so the publish run can alert/recheck
// instead of silently carrying yesterday's date (22 Dec 2026).
report.oddsAsOf = plain(out.odds) ? out.odds.asOf ?? null : null;
const oddsAgeMs = (parseDate(inc.asOf) ?? parseDate(pub.asOf) ?? 0) - (parseDate(out.odds?.asOf) ?? 0);
report.oddsStale = !(oddsAgeMs >= 0 && oddsAgeMs <= 48 * 3600e3);

// ---- market strength: per-team merge, published fills gaps ----
if (plain(inc.marketStrength) && Object.keys(inc.marketStrength).length >= 6) {
  out.marketStrength = { ...(plain(pub.marketStrength) ? pub.marketStrength : {}) };
  for (const [team, v] of Object.entries(inc.marketStrength))
    if (finite(v) && v >= 0.3 && v <= 3) out.marketStrength[team] = v;
  if (parseDate(inc.marketStrengthAsOf) !== null &&
      (parseDate(inc.marketStrengthAsOf) ?? 0) >= (parseDate(pub.marketStrengthAsOf) ?? 0))
    out.marketStrengthAsOf = inc.marketStrengthAsOf;
  report.fieldsAccepted.push("marketStrength");
} else report.fieldsKept.push("marketStrength");

// ---- stats tile: sane incoming panel wins, else keep published ----
// Bottom-half expected points (2 Jan 2027). Shape/ranges checked
// here; matching the table is the UI's hide rule, so a lagging
// panel is carried and hidden, never shown stale. A refresh with
// no panel keeps the published one (same hide rule applies).
{
  const st = inc.stats;
  const rows = plain(st) && Array.isArray(st.rows) ? st.rows : [];
  const known = new Set(out.table.map((t) => t.team));
  const rowSane = (r) => plain(r) && str(r.team) && known.has(r.team)
    && Number.isInteger(r.played) && r.played >= 0 && r.played <= 38
    && Number.isInteger(r.points) && r.points >= 0 && r.points <= 3 * r.played
    && [r.xPts, r.xG, r.xGA].every((n) => finite(n) && n >= 0)
    && r.xPts <= 3 * r.played && r.xG <= 5 * r.played && r.xGA <= 5 * r.played;
  if (plain(st) && str(st.source) && typeof st.sourceUrl === "string"
    && /^https:\/\//.test(st.sourceUrl) && str(st.asOf)
    && rows.length === 10 && rows.every(rowSane)
    && new Set(rows.map((r) => r.team)).size === 10) {
    out.stats = structuredClone(st); report.fieldsAccepted.push("stats");
  } else report.fieldsKept.push("stats");
}

// ---- editorial: union merge, newest first, never blocked by core ----
function mergeItems(pubItems, incItems, cap) {
  const usable = i => plain(i) && str(i.headline) && str(i.sourceUrl);
  const key = i => `${i.headline.toLowerCase().trim()}|${i.date ?? ""}`;
  const byKey = new Map(arr(pubItems).filter(usable).map(i => [key(i), i]));
  let added = 0;
  for (const i of arr(incItems)) {
    if (!usable(i)) continue;
    // Exact headline+date already published: published wins, so a
    // manual recategorisation/impact correction is never overwritten
    // by the Space's stored copy on the next union merge.
    if (!byKey.has(key(i))) { added++; byKey.set(key(i), i); }
  }
  const sorted = [...byKey.values()]
    .sort((a, b) => (parseDate(b.date) ?? 0) - (parseDate(a.date) ?? 0));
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
  const items = [];
  for (const item of sorted) {
    if (!items.some((k) => sameStory(k, item))) items.push(item);
    if (items.length >= cap) break;
  }
  return { items, added };
}
{
  // Rumour labelled once with a RUMOUR tag in the UI (Kevin,
  // 31 Dec 2026): strip any trailing "(rumour)" bracket from
  // headlines on the way in, whatever the category.
  const stripRumourSuffix = items => arr(items).filter(plain).map(u =>
    typeof u.headline === "string"
      ? { ...u, headline: u.headline.replace(/\s*\(rumours?\)\s*$/i, "").replace(/\s*\(rumors?\)\s*$/i, "") }
      : u);
  // Standard Latest attribution: plain outlet only, whatever extraction
  // stored ("EPL News reporting Sky Sports News, 22 Dec 2026" -> "EPL
  // News"). Keep in sync with cleanSourceLabel in src/lib.ts.
  const cleanSourceLabel = label => typeof label === "string"
    ? label
        .replace(/,\s*(?:updated\s+)?\d{1,2}\s+\w{3,9}\s+\d{4}$/i, "")
        .split(/\s+(?:reporting|citing|via)\s+/i)[0]
        .replace(/\s+(?:transfer rumours?|relegation odds|injury list)$/i, "")
        .trim()
    : label;
  // Latest tags/impact normalisation (Kevin, 27 Dec 2026), mirroring
  // latestTags/applyImpactRules in src/lib.ts: Transfer/Injury stack,
  // confirmed Coventry absence Hurts, rival Helps, doubt Watch,
  // incumbent-manager pressure tagged, candidates not. Applied to
  // published + incoming so stored Space items cannot reintroduce
  // Awoniyi=Watch or Pochettino without Pressure.
  // Fractional odds everywhere (Kevin, 27 Dec 2026), mirroring
  // americanOddsToFractional in src/lib.ts: -117 -> about 5/6,
  // +127 -> about 5/4, nearest standard fraction, no false precision.
  const STANDARD_FRACTIONS = [[0.1,"1/10"],[0.125,"1/8"],[1/6,"1/6"],[0.2,"1/5"],[0.25,"1/4"],[1/3,"1/3"],[0.4,"2/5"],[0.5,"1/2"],[8/15,"8/15"],[4/7,"4/7"],[8/13,"8/13"],[2/3,"4/6"],[8/11,"8/11"],[0.8,"4/5"],[5/6,"5/6"],[10/11,"10/11"],[1,"evens"],[1.1,"11/10"],[1.2,"6/5"],[1.25,"5/4"],[1.3,"13/10"],[1.375,"11/8"],[1.4,"7/5"],[1.5,"6/4"],[1.625,"13/8"],[1.75,"7/4"],[1.875,"15/8"],[2,"2/1"],[2.25,"9/4"],[2.5,"5/2"],[2.75,"11/4"],[3,"3/1"],[10/3,"10/3"],[3.5,"7/2"],[4,"4/1"],[4.5,"9/2"],[5,"5/1"],[6,"6/1"],[7,"7/1"],[8,"8/1"],[9,"9/1"],[10,"10/1"]];
  const americanToFractional = text => typeof text === "string"
    ? text.replace(/(?<![\w/])([+-])(\d{3,4})\b/g, (m, sign, digits) => {
        const n = Number(digits);
        if (n < 100) return m;
        const profit = sign === "+" ? n / 100 : 100 / n;
        const nearest = STANDARD_FRACTIONS.reduce((best, f) => Math.abs(f[0] - profit) < Math.abs(best[0] - profit) ? f : best);
        return `about ${nearest[1]}`;
      }).replace(/\babout about\b/g, "about")
    : text;
  const normaliseTagsImpact = raw => {
    if (!plain(raw)) return raw;
    const u = { ...raw, headline: americanToFractional(raw.headline), detail: americanToFractional(raw.detail) };
    const category = String(u.category ?? "").toLowerCase();
    const text = `${u.headline ?? ""} ${u.detail ?? ""}`.toLowerCase();
    const tags = new Set(arr(u.tags).filter(t => ["money","pressure"].includes(t))); // transfer/injury re-derived below
    if (/budget|must sell|squad cost|spending headroom|financial|psr|scr/.test(category)) tags.add("money");
    // Contract expiry alone is not Money (Simms/Mateta, 27 Dec).
    if (!/£|\bfee\b|wage|salary|squad cost|\bscr\b|\bpsr\b|headroom|budget|must sell|sell.*first|trim|owner.*fund|war chest|spending|overspend|threshold/.test(`${category} ${text}`)) tags.delete("money");
    if (/transfer|confirmed signing|confirmed sale/.test(category)
        || (/team news/.test(category) && /\blink\b|interest in a .*move|january move|left out amid/.test(text))) tags.add("transfer");
    // Six-category parity (31 Dec 2026): Team news absence wording
    // is injury evidence (Xhaka timeline/staying out, Mateta
    // sweat/racing); suspensions exempt unless explicitly injured.
    // Mirrored in lib latestTags + validator.
    const explicitInjury = /injur|ankle|hamstring|\bquad\b|\bknee\b|\bcalf\b|\bgroin\b|\bthigh\b|shoulder blow|bone bruising|\bknock\b|injured list/.test(text);
    const injuryEvidence = explicitInjury
      || /\bdoubt|doubtful|\bsweat|sweating on|racing to (be fit|face)|timeline on .*return|staying out|still miss|out until|out with|out for|ruled out|sidelined|unavailable|monitored after|not in full training|fitness test|late test/.test(text);
    const suspensionOnly = (/suspension|suspended|\bbanned\b|\bban\b/.test(category)
      || /\bsuspended\b|\bbanned\b/.test(String(u.headline ?? "").toLowerCase())) && !explicitInjury;
    if (/injur/.test(category)
        || (/team news|club voice/.test(category) && injuryEvidence && !suspensionOnly)) tags.add("injury");
    if (suspensionOnly) tags.delete("injury");
    const candidate = category === "manager rumour" || /candidate|in talks|appointment rumour|talks with|set to be appointed|next manager(?! out)/.test(`${category} ${text}`);
    const incumbentPressure = /manager pressure|board confidence|dressing-room confidence/.test(category)
      || /sack race|next manager out|favourite for (the )?sack|manager to be sacked/.test(text)
      || (/manager/.test(category) && /sack|pressure|crucial|owners unimpressed|board unhappy|unimpressed|next two|must win|fighting for (his|their) job/.test(text));
    const pressureAllowed = incumbentPressure
      || /^(manager change|manager \/ boardroom|boardroom|dressing room|fan unrest|dressing-room confidence|board confidence)$/.test(category)
      || /\bsack(s|ed|ing)?\b/.test(String(u.headline ?? "").toLowerCase());
    if (candidate && !incumbentPressure) tags.delete("pressure");
    else if (pressureAllowed) tags.add("pressure");
    else tags.delete("pressure"); // e.g. Fulham odds tile: "eases the pressure" is not Pressure
    let impact = u.impact;
    const headlineText = String(u.headline ?? "").toLowerCase();
    // Directional odds moves filed as Team news (27 Dec 2026): our
    // odds shortening Hurts, a rival's shortening Helps, reverse on
    // easing. Fractional prices only — American already converted.
    const oddsMove = !/manager/.test(category) && !/sack race/.test(text) && (/odds move/.test(category)
      || (/\b\d+\/\d+\b|\bevens\b/.test(text) && /odds|shorten|\bcut\b|drift|ease|lengthen/.test(text)
          && /drop zone|relegation|go down|for the drop/.test(text)));
    if (oddsMove) {
      u.category = "Odds move";
      const headDir = /shorten|\bcut\b/.test(headlineText) ? "shorten" : /ease|drift|lengthen/.test(headlineText) ? "ease" : null;
      const shorten = headDir ? headDir === "shorten" : /shorten|\bcut\b/.test(text);
      const ease = headDir ? headDir === "ease" : /ease|drift|lengthen/.test(text);
      const oursOdds = /\bour\b|\bus\b|\bwe\b|coventry/.test(headlineText);
      if (shorten !== ease) impact = (oursOdds === shorten) ? "hurts" : "helps";
    }
    if (!oddsMove && /injur|suspension|suspended|team news|club voice/.test(category)) {
      const doubt = /\bdoubt|doubtful|sweat|monitored|fitness test|late test|racing to (be fit|face)/.test(text);
      const confirmedOut = /\bout (until|with|for)\b|\bruled out\b|\bmiss(es|ing)?\b|\bsuspended\b|\bbanned\b|\bsidelined\b|\bunavailable\b|\blose(s)?\b.*\binjur|remain(s)? on .*injured list|not expect .* back before/.test(text);
      const opponentReturn = /\b(back|returns?|returning|fit again|available again)\b[^.]*\b(strengthening them|strengthens them|against us|to face us|for our (clash|game|match|trip))\b/.test(text)
        || /\b(get|gets|welcome|welcomes)\b[^.]*\bback\b[^.]*\bstrengthening them\b/.test(text);
      const rallyingCall = /club voice/.test(category)
        && /rallying call|stick together|stay with the team|unity we need/.test(text);
      if (rallyingCall && !doubt && !confirmedOut) impact = "helps";
      else if (opponentReturn && !doubt) impact = "hurts";
      else if (confirmedOut && !doubt) {

        // Rival headline subject = Helps even when detail says
        // "four behind us" (Palace, Kevin 27 Dec 2026); bare
        // gap "us" never makes a rival injury Hurts.
        const rivalSubject = /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(headlineText)
          && !/\bour\b|coventry/.test(headlineText);
        const detailText = String(u.detail ?? "").toLowerCase();
        const ours = !rivalSubject && (/\bour\b|\bus\b|coventry|lampard/.test(headlineText)
          || /lampard|leaves us|our (fight|injured list|key man|threat|striker|squad|options|cushion|chelsea clash)|our [a-z]+(?: [a-z]+)? is (banned|suspended|out|injured|missing|unavailable|sidelined)|we (head|travel|go|face|play|host)[^.]* without (him|her|them)|one less (shield|option|player|man)|leaves us without|one fewer (option|player|man) as we|fewer options? as we|as we (defend|fight|protect|chase)|we (are|re) (shorter|thinner|without)/.test(text)
          || /^(coventry|sky blues)\b/.test(detailText));
        const rivalAbsence = rivalSubject
          || /^(arsenal|aston villa|villa|bournemouth|brentford|brighton|chelsea|crystal palace|palace|everton|fulham|hull|ipswich|leeds|liverpool|manchester city|man city|manchester united|man utd|man united|bottom united|united|newcastle|nottingham forest|forest|sunderland|tottenham|spurs)\b/.test(detailText)
          || /rival weakened|their (midfield|squad|options|defence|attack) is weaker/.test(text);
        const beneficiaryHurts = /edge to .*below us|points we would rather|need them to lose/.test(text);
        // Ambiguous owner = Watch, never default Helps (Yirenkyi
        // ban shipped Helps, 29 Dec 2026).
        impact = ours || beneficiaryHurts ? "hurts" : rivalAbsence ? "helps" : "watch";
      }
      else if (doubt || /team news|club voice/.test(category)) impact = "watch";
    }
    const { tags: _storedTags, ...rest } = u; // empty set must clear stored tags, not retain them
    return { ...rest, impact, ...(tags.size ? { tags: [...tags] } : {}) };
  };

  // Stale/resurfaced transfer guard (Kevin, 27 Dec 2026), mirroring
  // isStaleTransferStory in src/lib.ts: drop summer stories re-dated
  // into December and superseded Richarlison/Núñez tellings so the
  // Space cannot reintroduce them. Date-bound: new January stories
  // about the same players pass.
  const isStaleTransferStory = u => {
    if (!plain(u)) return false;
    const category = String(u.category ?? "").toLowerCase();
    if (!/transfer|confirmed signing|confirmed sale/.test(category) && !arr(u.tags).includes("transfer")) return false;
    const text = `${u.headline ?? ""} ${u.detail ?? ""}`.toLowerCase();
    const when = parseDate(u.date);
    const dec2026 = when !== null && when <= Date.UTC(2026, 11, 27, 23, 59);
    const fingerprints = [/mcatee/, /\beze\b.*(spurs|tottenham)|(spurs|tottenham).*\beze\b/, /savinho/, /gibbs-white/, /elanga/, /kudus/, /richarlison.*palace|palace.*richarlison/, /united eye darwin|n[uú]ñez.*united|united.*n[uú]ñez/];
    if (dec2026 && fingerprints.some(r => r.test(text))) return true;
    const post = /postid=(\d+)/.exec(String(u.sourceUrl ?? ""));
    if (dec2026 && post && Number(post[1]) < 10_200_000) return true;
    if (/confirmed (signing|sale)/.test(category) && when !== null) {
      const month = new Date(when).getUTCMonth();
      if (![0, 5, 6, 7].includes(month) && !/january|club (have )?confirmed|officially (joined|signed)/.test(text)) return true;
    }
    return false;
  };
  const normaliseEditorial = items => stripRumourSuffix(items).filter(u => !isStaleTransferStory(u)).map(u => normaliseTagsImpact(
    typeof u.sourceLabel === "string" ? { ...u, sourceLabel: cleanSourceLabel(u.sourceLabel) } : u));
  const u = mergeItems(normaliseEditorial(pub.updates), normaliseEditorial(inc.updates), 25);
  const t = mergeItems(normaliseEditorial(pub.tracker), normaliseEditorial(inc.tracker), 30);
  out.updates = u.items; out.tracker = t.items;
  // "Latest in the relegation battle" (23 Dec 2026): one merged feed
  // replacing What's Changed + January Window. Union of every
  // editorial field either side carries (latest, plus legacy
  // updates/tracker so a pre-merge refresh still feeds the panel),
  // last 14 days relative to the newest date in play, cap 100.
  // updates/tracker stay published (capped as before) for rollback
  // and older clients; the panel reads latest.
  const pubLatest = [...arr(pub.latest), ...arr(pub.updates), ...arr(pub.tracker)];
  const incLatest = [...arr(inc.latest), ...arr(inc.updates), ...arr(inc.tracker)];
  // Resurfaced stale guard (1 Jan 2027): extraction only searches
  // 48h, so an incoming Latest item unseen in published data and
  // over 7 days old is a stored Space copy of something manually
  // removed/corrected — dropping it makes removals survive union.
  const pubKeys = new Set(pubLatest.filter(plain).map(i => `${String(i.headline ?? "").toLowerCase().trim()}|${i.date ?? ""}`));
  const incRefMs = Math.max(parseDate(inc.asOf) ?? 0, parseDate(pub.asOf) ?? 0);
  const freshIncLatest = incLatest.filter(i => {
    if (!plain(i) || incRefMs === 0) return true;
    if (pubKeys.has(`${String(i.headline ?? "").toLowerCase().trim()}|${i.date ?? ""}`)) return true;
    const when = parseDate(i.date);
    return when === null || incRefMs - when <= 7 * 86_400_000;
  });
  const mergedLatest = mergeItems(normaliseEditorial(pubLatest), normaliseEditorial(freshIncLatest), 100);
  const refMs = Math.max(parseDate(inc.asOf) ?? 0, parseDate(pub.asOf) ?? 0,
    ...mergedLatest.items.map(i => parseDate(i.date) ?? 0));
  out.latest = refMs > 0
    ? mergedLatest.items.filter(i => {
        const when = parseDate(i.date);
        return when !== null && refMs - when <= 14 * 86_400_000 && when - refMs <= 2 * 86_400_000;
      })
    : mergedLatest.items;
  report.editorialMerged = mergedLatest.added;
  report.latestItems = out.latest.length;
  report.fieldsAccepted.push("updates", "tracker", "latest");
}

// ---- pundit sentiment: editorial union merge, opinion only ----
// Incoming takes win on the same pundit+date+source (a corrected tag or
// paraphrase replaces the old one); a refresh that omits pundits keeps
// the published set, so the section can never be silently stripped.
{
  const valid = p => plain(p) && str(p.pundit) && str(p.outlet) && str(p.date) && str(p.paraphrase) &&
    ["backing", "worried", "writing-off"].includes(p.sentiment) &&
    typeof p.sourceUrl === "string" && p.sourceUrl.startsWith("https://");
  const key = p => `${p.pundit.toLowerCase().trim()}|${p.date}|${p.sourceUrl}`;
  // Tag guard (26 Dec 2026): the Space stored pundits (Mick Brown,
  // Stuart Pearce, Micah Richards) with kickers over the 24-char
  // validator limit and kept re-sending them, so fail-closed
  // validation blocked whole publishes even though published data
  // already had shortened tags. One overlong tag must hold only that
  // tag, never the snapshot: keep the published tag when it fits,
  // otherwise shorten at a word boundary to fit.
  const fitTag = (value, prevValue) => {
    if (typeof value !== "string" || !value.trim()) return prevValue;
    const v = value.trim();
    if (v.length <= 24) return v;
    if (typeof prevValue === "string" && prevValue.trim() && prevValue.trim().length <= 24)
      return prevValue.trim();
    const cut = v.slice(0, 25);
    const atWord = cut.slice(0, cut.lastIndexOf(" ")).replace(/[\s·,;:—-]+$/, "");
    return (atWord || v.slice(0, 24)).slice(0, 24);
  };
  const fitTags = (p, prev) => ({ ...p, kicker: fitTag(p.kicker, prev?.kicker), background: fitTag(p.background, prev?.background) });
  const byKey = new Map(arr(pub.pundits).filter(valid).map(p => [key(p), fitTags(p)]));
  let added = 0;
  for (const p of arr(inc.pundits)) {
    if (!valid(p)) continue;
    if (!byKey.has(key(p))) added++;
    // A refresh that re-sends a take without its kicker/note/background
    // must not strip the published headline/context/tag.
    const prev = byKey.get(key(p));
    byKey.set(key(p), fitTags(prev ? { ...prev, ...p, note: p.note ?? prev.note } : p, prev));
  }
  const when = p => parseDate(p.sortDate) ?? parseDate(p.date) ?? 0;
  // Cap 30 (Kevin, 28 Dec 2026), but protect Changed tune? arcs:
  // reserve the earliest take for any pundit whose latest sentiment
  // differs, then fill remaining slots newest-first. A plain newest
  // slice dropped Shearer's Aug write-off when Sutton arrived 1 Jan,
  // silently breaking the arc the UI exists to show.
  const sorted = [...byKey.values()].sort((a, b) => when(b) - when(a));
  const byPundit = new Map();
  for (const p of sorted) {
    const name = p.pundit.toLowerCase().trim();
    if (!byPundit.has(name)) byPundit.set(name, []);
    byPundit.get(name).push(p);
  }
  const anchors = new Set();
  for (const takes of byPundit.values()) {
    const earliest = takes.at(-1);
    if (takes.length > 1 && earliest.sentiment !== takes[0].sentiment) anchors.add(key(earliest));
  }
  const kept = [];
  for (const p of sorted) if (anchors.has(key(p))) kept.push(p);
  for (const p of sorted) {
    if (kept.length >= 30) break;
    if (!anchors.has(key(p))) kept.push(p);
  }
  out.pundits = kept.sort((a, b) => when(b) - when(a)).slice(0, 30);
  report.editorialMerged += added;
  if (arr(inc.pundits).some(valid)) report.fieldsAccepted.push("pundits");
  else report.fieldsKept.push("pundits");
}

// ---- verdict only with accepted core (its numbers describe the table) ----
if (report.coreAccepted && plain(inc.heroVerdict) && str(inc.heroVerdict.lead)) {
  out.heroVerdict = structuredClone(inc.heroVerdict); report.fieldsAccepted.push("heroVerdict");
} else report.fieldsKept.push("heroVerdict");

// ---- sources union ----
{
  const usable = s => plain(s) && str(s.url);
  const byUrl = new Map(arr(pub.sources).filter(usable).map(s => [s.url, s]));
  for (const s of arr(inc.sources)) if (usable(s)) byUrl.set(s.url, s);
  out.sources = [...byUrl.values()].slice(-30);
}

// ---- dating/provenance: per-field, no mixed-vintage single date ----
const incDate = parseDate(inc.asOf), pubDate = parseDate(pub.asOf);
out.asOf = incDate && (!pubDate || incDate >= pubDate) ? inc.asOf : pub.asOf;
const outAsOfMs = parseDate(out.asOf);
report.optaAsOf = out.optaAsOf ?? null;
{
  const optaMs = parseDate(out.optaAsOf);
  if (optaMs === null)
    report.provenanceWarnings.push("optaAsOf missing/unparseable; Opta freshness cannot be verified");
  else if (outAsOfMs !== null && outAsOfMs - optaMs > 7 * 24 * 3600e3)
    report.provenanceWarnings.push(`Opta as of ${out.optaAsOf} lags snapshot ${out.asOf} by over 7 days`);
  if (report.oddsStale)
    report.provenanceWarnings.push(`odds as of ${report.oddsAsOf ?? "unknown"} are stale vs snapshot ${out.asOf ?? "unknown"} (48h limit)`);
  const editorialDates = [...arr(out.latest), ...arr(out.updates), ...arr(out.tracker)]
    .map(i => parseDate(i?.date)).filter(t => t !== null);
  const newest = editorialDates.length ? Math.max(...editorialDates) : null;
  report.editorialNewestDate = newest === null ? null : new Date(newest).toISOString().slice(0, 10);
  if (newest === null)
    report.provenanceWarnings.push("no dated editorial items (latest/updates/tracker)");
  else if (outAsOfMs !== null && outAsOfMs - (newest + 24 * 3600e3) > 36 * 3600e3)
    report.provenanceWarnings.push(`EDITORIAL STALE ALERT: newest Latest item ${report.editorialNewestDate} is over 36h old; editorial extraction returned stored/no fresh stories — alert Kevin`);
  report.editorialStale = newest === null || (outAsOfMs !== null && outAsOfMs - (newest + 24 * 3600e3) > 36 * 3600e3);
  // Pundits stale guard (31 Dec 2026 Warnock miss): post-match
  // named pundits were not captured and status still said ok.
  // Newest take over 72h old (from end of its day) alerts; a
  // Coventry match in that window makes it a missed capture.
  const punditDates = arr(out.pundits)
    .map(i => parseDate(i?.sortDate) ?? parseDate(i?.date)).filter(t => t !== null);
  const punditNewest = punditDates.length ? Math.max(...punditDates) : null;
  report.punditNewestDate = punditNewest === null ? null : new Date(punditNewest).toISOString().slice(0, 10);
  report.punditsStale = punditNewest === null || (outAsOfMs !== null && outAsOfMs - (punditNewest + 24 * 3600e3) > 72 * 3600e3);
  if (report.punditsStale)
    report.provenanceWarnings.push(`PUNDITS STALE ALERT: newest pundit take ${report.punditNewestDate ?? "none"} is over 72h old; post-match MOTD/Sky named-pundit capture may have been missed — alert Kevin, do not report pundits ok`);
  const covFt = arr(out.weekend?.fixtures).find(f =>
    (f?.home === "Coventry City" || f?.away === "Coventry City")
    && Number.isInteger(f?.homeGoals) && Number.isInteger(f?.awayGoals));
  report.matchStatsMissing = Boolean(covFt && covFt.matchStats == null);
  if (report.matchStatsMissing)
    report.provenanceWarnings.push(`MATCH STATS MISSING ALERT: Coventry full-time fixture ${covFt.home} v ${covFt.away} has no matchStats; FotMob capture missed or BBC fallback incomplete — alert Kevin, do not report matchStats ok`);
  const sourceDated = s => {
    if (parseDate(s.date) !== null || parseDate(s.asOf) !== null || parseDate(s.checkedAt) !== null) return true;
    return typeof s.label === "string" &&
      (/\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(s.label) ||
       /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i.test(s.label) ||
       /\b\d{4}-\d{2}-\d{2}\b/.test(s.label));
  };
  report.sourcesDated = arr(out.sources).filter(sourceDated).length;
  report.sourcesUndated = arr(out.sources).length - report.sourcesDated;
  if (report.sourcesUndated > 0)
    report.provenanceWarnings.push(`${report.sourcesUndated} of ${arr(out.sources).length} sources have no date in their label/fields`);
}
out.provenance = {
  mergedAt: new Date().toISOString(),
  coreAccepted: report.coreAccepted,
  coreRejectedReason: report.coreRejectedReason,
  tablePlayed: `${Math.min(...out.table.map(r => r.played))}-${Math.max(...out.table.map(r => r.played))}`,
  editorialItemsAdded: report.editorialMerged,
  kickoffWarnings: report.kickoffWarnings,
  optaAsOf: report.optaAsOf,
  oddsAsOf: report.oddsAsOf,
  editorialNewestDate: report.editorialNewestDate,
  sourcesDated: report.sourcesDated,
  sourcesUndated: report.sourcesUndated,
};
const incStatus = plain(incomingRaw) && plain(incomingRaw.status) ? incomingRaw.status : {};
const pubStatus = plain(publishedRaw) && plain(publishedRaw.status) ? publishedRaw.status : {};
// Honest freshness (Kevin, 27 Dec 2026): status.checkedAt advances on
// every full merge/check, even when nothing material changed, so the
// footer can show "Last checked today HH:MM". status.asOf is the last
// MATERIAL change and must not advance on a quiet check. Material =
// snapshot content differs ignoring provenance, snapshot asOf date and
// leverageModel.asOf (all three advance on quiet runs). checkedAt is
// monotonic: max of published, incoming check/attempt times and now.
const materialSnapshot = (snap) => {
  const copy = structuredClone(snap ?? {});
  delete copy.provenance;
  delete copy.asOf;
  for (const field of ["latest", "updates", "tracker"])
    for (const i of arr(copy[field])) if (plain(i) && Array.isArray(i.tags) && i.tags.length === 0) delete i.tags;
  if (plain(copy.leverageModel)) delete copy.leverageModel.asOf;
  return JSON.stringify(copy);
};
const materialChanged = materialSnapshot(out) !== materialSnapshot(pub);
const checkedCandidates = [pubStatus.checkedAt, incStatus.checkedAt, incStatus.attemptedAt, incStatus.asOf]
  .map(parseDate).filter(t => t !== null);
const checkedAtMs = Math.max(Date.now(), ...checkedCandidates);
const status = { ...pubStatus, ...incStatus,
  asOf: materialChanged
    ? ((parseDate(incStatus.asOf) ?? 0) >= (parseDate(pubStatus.asOf) ?? 0) ? incStatus.asOf : pubStatus.asOf)
    : (pubStatus.asOf ?? incStatus.asOf ?? null),
  checkedAt: new Date(checkedAtMs).toISOString() };
report.materialChanged = materialChanged;
report.checkedAt = status.checkedAt;
report.lastChangeAt = status.asOf;
try { writeFileSync(outPath, JSON.stringify({ snapshot: out, status }, null, 2) + "\n"); }
catch (e) { console.error(`FAIL: cannot write output: ${e.message}`); process.exit(1); }
console.log(JSON.stringify(report));
