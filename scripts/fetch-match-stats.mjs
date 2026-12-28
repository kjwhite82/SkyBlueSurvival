// Fetch Coventry's post-match xG + possession from API-Football
// (Kevin, 28 Dec 2026) and store it on the weekend fixture in
// data.json as matchStats. The hero shows one line under the
// full-time score; absent stats hide the line entirely.
//
// Key: API_FOOTBALL_KEY in the environment, supplied by the
// secure connector/vault at run time — never committed, never
// printed. Free tier is 100 requests/day; this uses 2 per match
// (find fixture, then statistics), cached in data.json after.
//
// Usage:
//   API_FOOTBALL_KEY=... node scripts/fetch-match-stats.mjs [--date YYYY-MM-DD] [--write]
// Without --write it prints the matchStats object only.
// Exit 2 = no key yet (dormant, not an error to publish around).

import { readFileSync, writeFileSync } from "node:fs";

const key = process.env.API_FOOTBALL_KEY;
if (!key) {
  console.error("API_FOOTBALL_KEY not set — match stats dormant until Kevin connects the free API-Football key.");
  process.exit(2);
}
const args = process.argv.slice(2);
const write = args.includes("--write");
const dateArg = args.find((a) => a.startsWith("--date="))?.slice(7)
  ?? new Date().toISOString().slice(0, 10);
const BASE = "https://v3.football.api-sports.io";
const headers = { "x-apisports-key": key };

async function get(path) {
  const res = await fetch(`${BASE}${path}`, { headers });
  if (!res.ok) throw new Error(`API-Football ${path} -> ${res.status}`);
  const body = await res.json();
  if (body.errors && Object.keys(body.errors).length)
    throw new Error(`API-Football errors: ${JSON.stringify(body.errors)}`);
  return body.response ?? [];
}

// Premier League id 39; season = year the season started.
const season = Number(dateArg.slice(0, 4)) - (Number(dateArg.slice(5, 7)) < 7 ? 1 : 0);
const fixtures = await get(`/fixtures?league=39&season=${season}&date=${dateArg}`);
const fixture = fixtures.find((f) =>
  [f.teams?.home?.name, f.teams?.away?.name].some((n) => /coventry/i.test(n ?? "")));
if (!fixture) { console.error(`No Coventry fixture on ${dateArg}`); process.exit(1); }
if (!["FT", "AET", "PEN"].includes(fixture.fixture?.status?.short)) {
  console.error("Coventry game not full-time yet — stats not stored.");
  process.exit(1);
}
const stats = await get(`/fixtures/statistics?fixture=${fixture.fixture.id}`);
const pick = (teamName, type) => {
  const row = stats.find((s) => s.team?.name === teamName);
  const v = row?.statistics?.find((x) => x.type === type)?.value;
  return typeof v === "string" ? Number.parseFloat(v) : v;
};
const home = fixture.teams.home.name, away = fixture.teams.away.name;
const matchStats = {
  homeXg: pick(home, "expected_goals"),
  awayXg: pick(away, "expected_goals"),
  homePossession: pick(home, "Ball Possession"),
  awayPossession: pick(away, "Ball Possession"),
  source: "API-Football",
  asOf: new Date().toISOString().slice(0, 10),
};
const nums = [matchStats.homeXg, matchStats.awayXg, matchStats.homePossession, matchStats.awayPossession];
if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) {
  console.error(`Incomplete stats, not stored: ${JSON.stringify(matchStats)}`);
  process.exit(1);
}
console.log(JSON.stringify(matchStats, null, 2));
if (write) {
  const data = JSON.parse(readFileSync("data.json", "utf8"));
  const wf = data.snapshot?.weekend?.fixtures?.find((f) =>
    f.home === "Coventry City" || f.away === "Coventry City");
  if (!wf || wf.homeGoals == null) {
    console.error("No scored Coventry weekend fixture in data.json — not written.");
    process.exit(1);
  }
  // Home/away in data.json must match the API fixture sides.
  const apiHomeIsCov = /coventry/i.test(home);
  const dataHomeIsCov = wf.home === "Coventry City";
  wf.matchStats = apiHomeIsCov === dataHomeIsCov ? matchStats : {
    homeXg: matchStats.awayXg, awayXg: matchStats.homeXg,
    homePossession: matchStats.awayPossession,
    awayPossession: matchStats.homePossession,
    source: matchStats.source, asOf: matchStats.asOf,
  };
  writeFileSync("data.json", `${JSON.stringify(data, null, 2)}\n`);
  console.error(`matchStats written for ${wf.home} v ${wf.away}`);
}
