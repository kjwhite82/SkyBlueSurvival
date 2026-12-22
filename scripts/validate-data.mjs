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
warnings.forEach(w => console.warn("WARN:", w));
if (errors.length) { errors.forEach(e => console.error("FAIL:", e)); process.exit(1); }
console.log(`OK: 20 teams, played ${Math.min(...played)}-${Math.max(...played)}, ${fixtures.length} fixtures, asOf ${snap.asOf}`);
