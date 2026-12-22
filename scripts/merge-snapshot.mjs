#!/usr/bin/env node
// Monotonic merge: new Space snapshot + last published data.json -> merged.
// Core (table/fixtures/weekend/cumulative) is accepted only if it never
// regresses vs published; editorial (updates/tracker) is union-merged and
// can publish even when core is rejected. This is the reliability fix for
// 22 Dec 2026: an LLM-reconstructed stale table (Chelsea/Villa 15 played)
// blocked fresh editorial for hours because publish was all-or-nothing.
// Usage: node scripts/merge-snapshot.mjs <new.json> <published.json> <out.json>
// Prints a JSON report; exit 0 always unless inputs unparseable.
import { readFileSync, writeFileSync } from "node:fs";

const [newPath, pubPath, outPath] = process.argv.slice(2);
if (!newPath || !pubPath || !outPath) {
  console.error("usage: merge-snapshot.mjs <new.json> <published.json> <out.json>");
  process.exit(2);
}
const load = p => JSON.parse(readFileSync(p, "utf8"));
const incoming = load(newPath), published = load(pubPath);
const inc = incoming.snapshot ?? incoming;
const pub = published.snapshot ?? published;
const report = { coreAccepted: false, coreRejectedReason: null, editorialMerged: 0, fieldsAccepted: [], fieldsKept: [] };
const out = structuredClone(pub);
const finite = n => typeof n === "number" && Number.isFinite(n);
const parseDate = s => { const t = Date.parse(s ?? ""); return Number.isNaN(t) ? null : t; };

// ---- table: monotonic acceptance ----
function tableProblem(table) {
  if (!Array.isArray(table) || table.length !== 20) return `table has ${table?.length ?? 0} teams`;
  const teams = new Set(), positions = new Set();
  for (const r of table) {
    if (!r.team || teams.has(r.team)) return `duplicate/missing team ${r.team}`;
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
    const old = (pub.table ?? []).find(x => x.team === r.team);
    if (!old) return `${r.team} not in published table`;
    for (const f of ["played","won","drawn","lost","gf","ga","points"])
      if (r[f] < old[f]) return `${r.team} ${f} regressed ${old[f]} -> ${r[f]}`;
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
const cov = (out.table ?? []).find(r => r.team === "Coventry City");

// ---- cumulative points: extend only ----
if (Array.isArray(inc.cumulativePoints) && inc.cumulativePoints.length >= (pub.cumulativePoints?.length ?? 0)) {
  const regresses = (pub.cumulativePoints ?? []).some((p, i) =>
    inc.cumulativePoints[i]?.matchweek !== p.matchweek || inc.cumulativePoints[i]?.points < p.points);
  if (!regresses) { out.cumulativePoints = structuredClone(inc.cumulativePoints); report.fieldsAccepted.push("cumulativePoints"); }
  else report.fieldsKept.push("cumulativePoints");
}

// ---- fixtures: shape-checked, priced/kickoff fields preserved per matchweek ----
if (report.coreAccepted && Array.isArray(inc.fixtures) && cov && inc.fixtures.length === 38 - cov.played) {
  const pubByMw = new Map((pub.fixtures ?? []).map(f => [f.matchweek, f]));
  const mws = new Set(); let ok = true;
  for (const f of inc.fixtures) {
    if (!Number.isInteger(f.matchweek) || f.matchweek <= cov.played || mws.has(f.matchweek) || !f.opponent) ok = false;
    mws.add(f.matchweek);
  }
  if (ok) {
    out.fixtures = inc.fixtures.map(f => {
      const old = pubByMw.get(f.matchweek) ?? {};
      const marketXPts = finite(f.marketXPts) ? f.marketXPts : finite(f.xPts) ? f.xPts : old.marketXPts;
      return { ...old, ...f, marketXPts, xPts: marketXPts,
        kickoff: f.kickoff ?? old.kickoff, oddsNote: f.oddsNote ?? old.oddsNote,
        drawOdds: f.drawOdds ?? (f.oddsNote && f.oddsNote !== old.oddsNote ? undefined : old.drawOdds) };
    });
    report.fieldsAccepted.push("fixtures");
  } else report.fieldsKept.push("fixtures");
} else report.fieldsKept.push("fixtures");

// ---- weekend rooting fixtures ----
if (report.coreAccepted && inc.weekend?.fixtures?.length && cov && inc.weekend.matchweek > cov.played) {
  const pubW = new Map((pub.weekend?.fixtures ?? []).map(f => [`${f.home}|${f.away}|${f.date}`, f]));
  out.weekend = { ...inc.weekend, fixtures: inc.weekend.fixtures.map(f => ({
    ...f, kickoff: f.kickoff ?? pubW.get(`${f.home}|${f.away}|${f.date}`)?.kickoff })) };
  report.fieldsAccepted.push("weekend");
} else report.fieldsKept.push("weekend");

// ---- Opta: sane + trend union (history never shrinks) ----
if (report.coreAccepted && Array.isArray(inc.opta) && inc.opta.length >= 4 &&
    inc.opta.some(o => o.team === "Coventry City" && finite(o.relegationPct))) {
  out.opta = structuredClone(inc.opta); report.fieldsAccepted.push("opta");
} else report.fieldsKept.push("opta");
{
  const byLabel = new Map((pub.optaTrend ?? []).map(t => [t.label, t]));
  for (const t of inc.optaTrend ?? []) if (t.label) byLabel.set(t.label, t);
  out.optaTrend = [...byLabel.values()].slice(-80);
}

// ---- odds: only if not older than published ----
if (inc.odds?.coventry && /^\d+\/\d+$/.test(inc.odds.coventry) &&
    (parseDate(inc.odds.asOf) ?? 0) >= (parseDate(pub.odds?.asOf) ?? 0)) {
  out.odds = structuredClone(inc.odds); report.fieldsAccepted.push("odds");
} else report.fieldsKept.push("odds");
// Surface stale odds in the report so the publish run can alert/recheck
// instead of silently carrying yesterday's date (22 Dec 2026).
report.oddsAsOf = out.odds?.asOf ?? null;
const oddsAgeMs = (parseDate(inc.asOf) ?? parseDate(pub.asOf) ?? 0) - (parseDate(out.odds?.asOf) ?? 0);
report.oddsStale = !(oddsAgeMs >= 0 && oddsAgeMs <= 48 * 3600e3);

// ---- market strength: per-team merge, published fills gaps ----
if (inc.marketStrength && Object.keys(inc.marketStrength).length >= 6) {
  out.marketStrength = { ...(pub.marketStrength ?? {}) };
  for (const [team, v] of Object.entries(inc.marketStrength))
    if (finite(v) && v >= 0.3 && v <= 3) out.marketStrength[team] = v;
  if ((parseDate(inc.marketStrengthAsOf) ?? 0) >= (parseDate(pub.marketStrengthAsOf) ?? 0))
    out.marketStrengthAsOf = inc.marketStrengthAsOf;
  report.fieldsAccepted.push("marketStrength");
} else report.fieldsKept.push("marketStrength");

// ---- editorial: union merge, newest first, never blocked by core ----
function mergeItems(pubItems, incItems, cap) {
  const key = i => `${(i.headline ?? "").toLowerCase().trim()}|${i.date ?? ""}`;
  const byKey = new Map((pubItems ?? []).map(i => [key(i), i]));
  let added = 0;
  for (const i of incItems ?? []) {
    if (!i.headline || !i.sourceUrl) continue;
    if (!byKey.has(key(i))) added++;
    byKey.set(key(i), i);
  }
  const items = [...byKey.values()]
    .sort((a, b) => (parseDate(b.date) ?? 0) - (parseDate(a.date) ?? 0)).slice(0, cap);
  return { items, added };
}
{
  // Rumour labelled once: "Transfer rumour" category is the label, so
  // strip a duplicate trailing "(rumour)" from headlines on the way in.
  const stripRumourSuffix = items => (items ?? []).map(u =>
    /rumour|rumor/i.test(u.category ?? "")
      ? { ...u, headline: String(u.headline ?? "").replace(/\s*\(rumours?\)\s*$/i, "").replace(/\s*\(rumors?\)\s*$/i, "") }
      : u);
  const u = mergeItems(stripRumourSuffix(pub.updates), stripRumourSuffix(inc.updates), 25);
  const t = mergeItems(stripRumourSuffix(pub.tracker), stripRumourSuffix(inc.tracker), 30);
  out.updates = u.items; out.tracker = t.items;
  report.editorialMerged = u.added + t.added;
  report.fieldsAccepted.push("updates", "tracker");
}

// ---- pundit sentiment: editorial union merge, opinion only ----
// Incoming takes win on the same pundit+date+source (a corrected tag or
// paraphrase replaces the old one); a refresh that omits pundits keeps
// the published set, so the section can never be silently stripped.
{
  const valid = p => p && p.pundit && p.outlet && p.date && p.paraphrase &&
    ["backing", "worried", "writing-off"].includes(p.sentiment) &&
    typeof p.sourceUrl === "string" && p.sourceUrl.startsWith("https://");
  const key = p => `${p.pundit.toLowerCase().trim()}|${p.date}|${p.sourceUrl}`;
  const byKey = new Map((pub.pundits ?? []).filter(valid).map(p => [key(p), p]));
  let added = 0;
  for (const p of inc.pundits ?? []) {
    if (!valid(p)) continue;
    if (!byKey.has(key(p))) added++;
    // A refresh that re-sends a take without its kicker/note/background
    // must not strip the published headline/context/tag.
    const prev = byKey.get(key(p));
    byKey.set(key(p), prev ? { ...prev, ...p, kicker: p.kicker ?? prev.kicker, note: p.note ?? prev.note, background: p.background ?? prev.background } : p);
  }
  const when = p => parseDate(p.sortDate) ?? parseDate(p.date) ?? 0;
  out.pundits = [...byKey.values()].sort((a, b) => when(b) - when(a)).slice(0, 30);
  report.editorialMerged += added;
  if ((inc.pundits ?? []).some(valid)) report.fieldsAccepted.push("pundits");
  else report.fieldsKept.push("pundits");
}

// ---- verdict only with accepted core (its numbers describe the table) ----
if (report.coreAccepted && inc.heroVerdict?.lead) {
  out.heroVerdict = structuredClone(inc.heroVerdict); report.fieldsAccepted.push("heroVerdict");
} else report.fieldsKept.push("heroVerdict");

// ---- sources union ----
{
  const byUrl = new Map((pub.sources ?? []).map(s => [s.url, s]));
  for (const s of inc.sources ?? []) if (s.url) byUrl.set(s.url, s);
  out.sources = [...byUrl.values()].slice(-30);
}

// ---- dating/provenance: per-field, no mixed-vintage single date ----
const incDate = parseDate(inc.asOf), pubDate = parseDate(pub.asOf);
out.asOf = incDate && (!pubDate || incDate >= pubDate) ? inc.asOf : pub.asOf;
out.provenance = {
  mergedAt: new Date().toISOString(),
  coreAccepted: report.coreAccepted,
  coreRejectedReason: report.coreRejectedReason,
  tablePlayed: cov ? `${Math.min(...out.table.map(r => r.played))}-${Math.max(...out.table.map(r => r.played))}` : null,
  editorialItemsAdded: report.editorialMerged,
};
const status = { ...(incoming.status ?? {}),
  // Keep published status time if incoming is older; never fake freshness.
  asOf: (parseDate(incoming.status?.asOf) ?? 0) >= (parseDate(published.status?.asOf) ?? 0)
    ? incoming.status?.asOf : published.status?.asOf };
writeFileSync(outPath, JSON.stringify({ snapshot: out, status }, null, 2) + "\n");
console.log(JSON.stringify(report));
