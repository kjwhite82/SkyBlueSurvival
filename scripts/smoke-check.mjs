#!/usr/bin/env node
// Post-deploy smoke check: live site must match local published data.json.
// Exit 0 match (silent), 1 mismatch (alert), 2 could not check (alert, not all-clear).
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function extractFacts(data) {
  const s = data?.snapshot ?? data;
  const cov = (s?.table ?? []).find(t => /Coventry/.test(t.team ?? ""));
  return {
    asOf: s?.asOf ?? null,
    oddsAsOf: s?.odds?.asOf ?? null,
    coventryOdds: s?.odds?.coventry ?? null,
    pos: cov?.pos ?? null,
    points: cov?.points ?? null,
    played: cov?.played ?? null,
    teams: s?.table?.length ?? 0,
    heroVerdict: s?.heroVerdict ?? null,
  };
}

export function compareFacts(local, live) {
  const diffs = [];
  for (const k of ["asOf","oddsAsOf","coventryOdds","pos","points","played","teams","heroVerdict"]) {
    if (JSON.stringify(local[k]) !== JSON.stringify(live[k])) diffs.push(`${k}: local=${JSON.stringify(local[k])} live=${JSON.stringify(live[k])}`);
  }
  return diffs;
}

export function heroInHtml(html, facts) {
  // Prerendered hero should contain position ordinal and points if present.
  const checks = [];
  if (facts.pos != null) {
    const ord = facts.pos + (facts.pos===1?"st":facts.pos===2?"nd":facts.pos===3?"rd":"th");
    if (!html.includes(ord)) checks.push(`hero missing ${ord}`);
  }
  if (!/Coventry City Survival Tracker/.test(html)) checks.push("hero missing title");
  return checks;
}

async function main() {
  const localPath = process.argv[2] || new URL("../data.json", import.meta.url).pathname;
  const base = (process.env.SMOKE_BASE || "https://skybluesurvival.co.uk").replace(/\/$/,"");
  let local;
  try { local = extractFacts(JSON.parse(readFileSync(localPath,"utf8"))); }
  catch(e){ console.error(`SMOKE BROKEN: cannot read local ${localPath}: ${e.message}`); process.exit(2); }
  try {
    const bust = `?smoke=${Date.now()}`;
    const [dataRes, htmlRes] = await Promise.all([
      fetch(`${base}/data.json${bust}`, {signal: AbortSignal.timeout(15000)}),
      fetch(`${base}/${bust}`, {signal: AbortSignal.timeout(15000)}),
    ]);
    if (!dataRes.ok || !htmlRes.ok) { console.error(`SMOKE MISMATCH: live HTTP data=${dataRes.status} html=${htmlRes.status}`); process.exit(1); }
    const live = extractFacts(await dataRes.json());
    const diffs = [...compareFacts(local,live), ...heroInHtml(await htmlRes.text(), live)];
    if (diffs.length) { console.error(`SMOKE MISMATCH vs ${base}:\n`+diffs.join("\n")); process.exit(1); }
    console.log(`OK smoke: live matches local asOf=${live.asOf} Coventry ${live.pos}th/${live.points}pts odds ${live.coventryOdds} (${live.oddsAsOf})`);
  } catch(e){ console.error(`SMOKE BROKEN: ${e.message}`); process.exit(2); }
}
if (import.meta.url === pathToFileURL(process.argv[1]||"").href) main();
