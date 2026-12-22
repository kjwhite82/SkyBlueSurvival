#!/usr/bin/env node
// Validation gate for tracker data.json. Fail closed: exit 1 = do not publish.
// Usage: node scripts/validate-data.mjs <new.json> [published.json]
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
else if (Date.now() - asOf > 36 * 3600e3) errors.push(`snapshot asOf ${snap.asOf} is over 36h old`);
const statusAsOf = Date.parse(data.status?.asOf ?? "");
if (!Number.isNaN(statusAsOf) && Date.now() - statusAsOf > 12 * 3600e3)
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
warnings.forEach(w => console.warn("WARN:", w));
if (errors.length) { errors.forEach(e => console.error("FAIL:", e)); process.exit(1); }
console.log(`OK: 20 teams, played ${Math.min(...played)}-${Math.max(...played)}, ${fixtures.length} fixtures, market xPts ${marketTotal.toFixed(2)}, form xPts ${formAvailable ? formTotal.toFixed(2) : "n/a"}, blended xPts ${blendedTotal.toFixed(2)}, asOf ${snap.asOf}`);
