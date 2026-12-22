#!/usr/bin/env node
// Validation gate for tracker data.json. Fail closed: exit 1 = do not publish.
// Usage: node scripts/validate-data.mjs <new.json> [published.json] [--allow-spread] [--allow-stale]
// --allow-stale is for CI/code checks only; the publish gate stays strict.
import { readFileSync } from "node:fs";

const [newPath, pubPath] = process.argv.slice(2);
if (!newPath) { console.error("usage: validate-data.mjs <new.json> [published.json]"); process.exit(2); }
const errors = [], warnings = [];
let data, pub = null;
try { data = JSON.parse(readFileSync(newPath, "utf8")); } catch (e) { console.error("FAIL: JSON does not parse:", e.message); process.exit(1); }
if (pubPath) { try { pub = JSON.parse(readFileSync(pubPath, "utf8")); } catch { warnings.push("published file unreadable; kick-off check skipped"); } }
const snap = data.snapshot ?? data;
const table = snap.table ?? [];
if (table.length !== 20) errors.push(`table has ${table.length} teams, expected 20`);
const played = table.map(r => r.played).filter(n => typeof n === "number");
if (played.length === 20) {
  const spread = Math.max(...played) - Math.min(...played);
  // Fail closed on any spread: mid-matchweek spreads are legitimate, but
  // the 22 Dec 2026 stale snapshot had spread 1 (Chelsea/Villa on 15,
  // rest on 16) after the round had completed. Worker may pass
  // --allow-spread only after verifying a round is genuinely in progress.
  if (spread > 1) errors.push(`played spread is ${spread} (min ${Math.min(...played)}, max ${Math.max(...played)}); snapshot likely predates a completed match`);
  else if (spread === 1 && !process.argv.includes("--allow-spread"))
    errors.push(`played spread is 1 (min ${Math.min(...played)}, max ${Math.max(...played)}); verify the round is still in progress, then re-run with --allow-spread`);
}
const fixtures = snap.fixtures ?? [];
if (!fixtures.length) errors.push("no Coventry fixtures present");
if (!snap.weekend?.fixtures?.length) warnings.push("no weekend fixtures");
// as-of must not be older than yesterday (last completed matchday guard)
const asOf = Date.parse(snap.asOf ?? "");
if (Number.isNaN(asOf)) errors.push(`snapshot asOf unparseable: ${snap.asOf}`);
else if (!process.argv.includes("--allow-stale") && Date.now() - asOf > 36 * 3600e3) errors.push(`snapshot asOf ${snap.asOf} is over 36h old`);
// Odds freshness: prices dated by when they were last checked, not by
// the article they came from. Warn (never block core) when the odds
// date lags the snapshot by over 48h — the 22 Dec 2026 History panel
// still said "Odds as of 21 December" because nothing forced a recheck.
const oddsAsOf = Date.parse(snap.odds?.asOf ?? "");
if (!snap.odds?.coventry || Number.isNaN(oddsAsOf))
  warnings.push(`odds missing or odds.asOf unparseable: ${snap.odds?.asOf}`);
else if (!Number.isNaN(asOf) && asOf - oddsAsOf > 48 * 3600e3)
  warnings.push(`odds as of ${snap.odds.asOf} lag snapshot ${snap.asOf} by over 48h; recheck prices`);
const statusAsOf = Date.parse(data.status?.asOf ?? "");
if (!process.argv.includes("--allow-stale") && !Number.isNaN(statusAsOf) && Date.now() - statusAsOf > 12 * 3600e3)
  errors.push(`refresh status.asOf ${data.status.asOf} is over 12h old; refresh did not complete`);
if (pub) for (const r of table) {
  const old = (pub.snapshot?.table ?? []).find(x => x.team === r.team);
  if (old && r.played < old.played) errors.push(`${r.team} played regressed ${old.played} -> ${r.played}`);
}
// kick-offs must not regress vs published
if (pub) {
  const key = f => `${f.opponent ?? f.home}|${f.date}`;
  const pubK = new Map([...(pub.snapshot?.fixtures ?? []), ...(pub.snapshot?.weekend?.fixtures ?? [])].filter(f => f.kickoff).map(f => [key(f), f.kickoff]));
  for (const f of [...fixtures, ...(snap.weekend?.fixtures ?? [])])
    if (pubK.has(key(f)) && !f.kickoff) errors.push(`kick-off stripped for ${key(f)} (was ${pubK.get(key(f))})`);
}
// Market + form xPts layer (scripts/compute-form-xpts.mjs runs first).
// Market strength must cover all 20 clubs; estimated values are allowed
// only when labelled in marketStrengthEstimated. Form is optional: if
// unavailable, fixtures-only blended must fall back to market and we warn, not block.
// xPts is the model-facing alias and must equal marketXPts, never the blend.
// If form claims to be available, every rating/figure must be sane.
const finite = n => typeof n === "number" && Number.isFinite(n);
const marketStrength = snap.marketStrength ?? {};
for (const r of table) {
  const v = marketStrength[r.team];
  if (!finite(v) || v < 0.3 || v > 3)
    errors.push(`marketStrength missing/implausible for ${r.team}: ${v}`);
}
const formAvailable = snap.formModel?.available === true;
if (!formAvailable) {
  warnings.push("form xPts unavailable; fixtures-only blended xPts falls back to market xPts");
} else {
  const ratings = snap.formRatings ?? {};
  if (Object.keys(ratings).length !== 20)
    errors.push(`formRatings has ${Object.keys(ratings).length} teams, expected 20`);
  for (const r of table) {
    const rating = ratings[r.team];
    if (!rating || !finite(rating.attack) || rating.attack <= 0.2 || rating.attack > 3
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
  if (f.oddsNote && !/\bdraw\b/i.test(f.oddsNote) && !/^(\d+\/\d+|\d+\.\d+)$/.test(f.drawOdds ?? ""))
    errors.push(`${label} oddsNote shown without a quoted drawOdds price`);
  if (f.drawOdds && !/^(\d+\/\d+|\d+\.\d+)$/.test(f.drawOdds))
    errors.push(`${label} drawOdds not a fractional/decimal price: ${f.drawOdds}`);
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
  const totals = snap.formModel?.totals;
  if (totals) {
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
const leverageAvailable = snap.leverageModel?.available === true;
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
  let topSwing = null;
  for (const f of fixtures) {
    const label = `${f.opponent ?? "?"} (${f.venue ?? "?"}) MW${f.matchweek ?? "?"}`;
    const lev = f.leverage;
    if (!lev || typeof lev !== "object") { errors.push(`${label} leverage missing`); continue; }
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
    if (finite(lev.swingPp) && (!topSwing || lev.swingPp > topSwing.swingPp))
      topSwing = { opponent: f.opponent, swingPp: lev.swingPp, rank: lev.rank };
  }
  if (ranks.length === fixtures.length && new Set(ranks).size !== fixtures.length)
    errors.push(`leverage ranks are not a permutation of 1-${fixtures.length}`);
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
  if ((pub?.snapshot?.pundits?.length ?? 0) > 0)
    errors.push("pundits stripped vs published (merge must preserve them)");
  else warnings.push("pundit sentiment unavailable; section shows its empty state");
} else if (!Array.isArray(pundits)) {
  errors.push(`pundits is not an array: ${typeof pundits}`);
} else {
  if (pundits.length > 30) errors.push(`pundits has ${pundits.length} entries, expected at most 30`);
  const seen = new Set();
  const tally = { backing: 0, worried: 0, "writing-off": 0 };
  for (const [i, p] of pundits.entries()) {
    const label = `pundits[${i}] ${p?.pundit ?? "?"}`;
    if (!p || typeof p !== "object") { errors.push(`${label} is not an object`); continue; }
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
    if (p.sortDate != null && Number.isNaN(Date.parse(p.sortDate)))
      errors.push(`${label} sortDate unparseable: ${p.sortDate}`);
    if (p.note != null && (typeof p.note !== "string" || p.note.length > 60))
      errors.push(`${label} note missing/too long`);
    if (p.kicker != null && (typeof p.kicker !== "string" || !p.kicker.trim() || p.kicker.length > 24))
      errors.push(`${label} kicker empty/too long (max 24 chars so it fits beside the pill)`);
    if (p.background != null && (typeof p.background !== "string" || !p.background.trim() || p.background.length > 24))
      errors.push(`${label} background empty/too long (max 24 chars so it fits beside the name)`);
    const key = `${(p.pundit ?? "").toLowerCase().trim()}|${p.date ?? ""}|${p.sourceUrl ?? ""}`;
    if (seen.has(key)) errors.push(`${label} duplicates an earlier pundit entry`);
    seen.add(key);
  }
  punditSummary = `pundits ${pundits.length} (${tally.backing} backing / ${tally.worried} worried / ${tally["writing-off"]} writing off)`;
}
// Every outbound link must be https: source URLs arrive via LLM
// extraction, and a javascript:/data: URL must never publish.
for (const [field, items] of [["updates", snap.updates], ["tracker", snap.tracker], ["sources", snap.sources]]) {
  for (const [i, item] of (items ?? []).entries()) {
    const url = item?.sourceUrl ?? item?.url;
    if (typeof url !== "string" || !/^https:\/\//.test(url))
      errors.push(`${field}[${i}] url is not https: ${url}`);
  }
}
// Table arithmetic and uniqueness (defence in depth beside merge checks).
{
  const teams = new Set(), positions = new Set();
  for (const r of table) {
    if (teams.has(r.team)) errors.push(`duplicate team in table: ${r.team}`);
    teams.add(r.team);
    if (!Number.isInteger(r.pos) || r.pos < 1 || r.pos > 20 || positions.has(r.pos))
      errors.push(`bad/duplicate position ${r.pos} (${r.team})`);
    positions.add(r.pos);
    if (r.played !== r.won + r.drawn + r.lost) errors.push(`${r.team} played != W+D+L`);
    if (r.gd !== r.gf - r.ga) errors.push(`${r.team} gd != gf-ga`);
    if (r.points > 3 * r.won + r.drawn) errors.push(`${r.team} points exceed 3W+D`);
    if (r.form && (!Array.isArray(r.form) || r.form.some((x) => !["W", "D", "L"].includes(x))))
      errors.push(`${r.team} form contains non-W/D/L entries`);
  }
}
warnings.forEach(w => console.warn("WARN:", w));
if (errors.length) { errors.forEach(e => console.error("FAIL:", e)); process.exit(1); }
console.log(`OK: 20 teams, played ${Math.min(...played)}-${Math.max(...played)}, ${fixtures.length} fixtures, market xPts ${marketTotal.toFixed(2)}, form xPts ${formAvailable ? formTotal.toFixed(2) : "n/a"}, blended xPts ${blendedTotal.toFixed(2)}, ${leverageSummary}, ${punditSummary}, asOf ${snap.asOf}`);
