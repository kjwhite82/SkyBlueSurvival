// Seeded fuzz / property tests for the publish pipeline scripts.
//
// Randomly malformed snapshots (deterministic seed, so a failure
// reproduces exactly) are fed to merge-snapshot.mjs and
// validate-data.mjs as black-box CLIs. Properties asserted for every
// case, however garbage the input:
//   * neither script crashes unhandled (no stack trace / TypeError);
//   * merge against the valid published data always exits 0, emits a
//     JSON report, and its output table never regresses played/points
//     vs published, never changes a verified kick-off, and never
//     carries a new March 2027 onwards kick-off;
//   * validator exits 0 or 1 (fail closed), and anything it passes
//     satisfies the same monotonicity / kick-off invariants;
//   * merge with a garbage *published* file fails cleanly and does
//     not overwrite the output.
// Scripts are spawned with process.execPath (bun under `bun test`,
// ~4x faster to start than node) to keep the whole file under 10s;
// node CLI behaviour is covered by tests/pipeline.test.mjs.
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = join(root, "tests", `.tmp-fuzz-${process.pid}`);
mkdirSync(scratch, { recursive: true });
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const publishedPath = join(root, "data.json");
const base = JSON.parse(readFileSync(publishedPath, "utf8"));
const pub = base.snapshot;
const incomingPath = join(scratch, "incoming.json");
const outPath = join(scratch, "merged.json");

const run = (script, args) =>
  spawnSync(process.execPath, [join(root, "scripts", script), ...args], { encoding: "utf8" });
function assert(cond, message) { if (!cond) throw new Error(message); }
function assertNoCrash(r, context) {
  const text = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  assert(!/TypeError|ReferenceError|RangeError|\n\s+at\s+\S+\s+\(/.test(text),
    `${context}: unhandled crash (status ${r.status}): ${text.slice(0, 600)}`);
}

// mulberry32: tiny deterministic PRNG; same seed, same mutations.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GARBAGE = [null, true, 0, -1, 9999, 1.5, "", "garbage", "15:00", "2027-03-03",
  [], [null, 42], {}, { nested: [1, { x: "y" }] }, "javascript:alert(1)"];
const DATES = ["22 Dec 2026", "1 Nov 2026", "3 Mar 2027", "Wed 3 Mar", "Sat 27 Feb",
  "2027-04-10", "not a date", "", "32 Dec 2026", "29 Feb 2027", null, 42];

function mutators(rand) {
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const snapFields = Object.keys(pub);
  return [
    (d) => { d.snapshot[pick(snapFields)] = pick(GARBAGE); },
    (d) => { delete d.snapshot[pick(snapFields)]; },
    (d) => { d.status = pick(GARBAGE); },
    (d) => { d.snapshot.asOf = pick(DATES); },
    (d) => { d.snapshot.season = pick(["2020/21 Premier League", "garbage", null, 42]); },
    (d) => { const r = pick(d.snapshot.table); if (r) r[pick(["played", "won", "points", "gf", "pos", "team"])] = pick(GARBAGE); },
    (d) => { const r = pick(d.snapshot.table); if (r) { r.played -= 1 + Math.floor(rand() * 5); r.points -= Math.floor(rand() * 10); } },
    (d) => { d.snapshot.table = d.snapshot.table.slice(0, Math.floor(rand() * 22)); },
    (d) => { d.snapshot.table.reverse(); },
    (d) => { const f = pick(d.snapshot.fixtures); if (f) f.kickoff = pick(["15:00", "17:30", "2pm", "25:99", null, 1500]); },
    (d) => { const f = pick(d.snapshot.fixtures); if (f) { f.date = pick(DATES); f.kickoff = "15:00"; } },
    (d) => { const f = pick(d.snapshot.fixtures); if (f) delete f.kickoff; },
    (d) => { const f = pick(d.snapshot.fixtures); if (f) f[pick(["matchweek", "opponent", "marketXPts", "fdr", "leverage"])] = pick(GARBAGE); },
    (d) => { d.snapshot.fixtures = d.snapshot.fixtures.slice(0, Math.floor(rand() * 24)); },
    (d) => { const f = pick(d.snapshot.weekend?.fixtures ?? []); if (f) { f.date = pick(DATES); f.kickoff = pick(["15:00", "20:00", "garbage"]); } },
    (d) => { d.snapshot.weekend = pick(GARBAGE); },
    (d) => { d.snapshot.opta = pick(GARBAGE); },
    (d) => { d.snapshot.optaAsOf = pick(DATES); },
    (d) => { if (Array.isArray(d.snapshot.opta)) { const o = pick(d.snapshot.opta); if (o) o.relegationPct = pick(GARBAGE); } },
    (d) => { d.snapshot.odds = pick(GARBAGE); },
    (d) => { if (d.snapshot.odds && typeof d.snapshot.odds === "object") d.snapshot.odds.asOf = pick(DATES); },
    (d) => { const i = pick([...(d.snapshot.updates ?? []), ...(d.snapshot.tracker ?? [])]);
             if (i) i[pick(["date", "headline", "sourceUrl", "category"])] = pick([...GARBAGE, ...DATES]); },
    (d) => { d.snapshot.updates = pick(GARBAGE); },
    (d) => { const s = pick(d.snapshot.sources ?? []); if (s) s[pick(["label", "url", "date"])] = pick([...GARBAGE, ...DATES]); },
    (d) => { d.snapshot.sources = pick(GARBAGE); },
    (d) => { d.snapshot.marketStrength = pick(GARBAGE); },
    (d) => { d.snapshot.formModel = pick(GARBAGE); d.snapshot.leverageModel = pick(GARBAGE); },
    (d) => { d.snapshot.pundits = pick(GARBAGE); },
    (d) => { d.snapshot.cumulativePoints = pick(GARBAGE); },
    (d) => { d.snapshot.heroVerdict = pick(GARBAGE); },
    // Swap a March fixture's date into February and add a time: the
    // classic relabelling attempt the kick-off guard must defeat.
    (d) => { const f = d.snapshot.fixtures.find((x) => / (Mar|Apr|May)$/.test(x.date ?? ""));
             if (f) { f.date = "Wed 24 Feb"; f.kickoff = "19:45"; } },
    // Plausible-looking advance: every team wins one more game.
    (d) => { for (const r of d.snapshot.table) { r.played += 1; r.won += 1; r.points += 3; r.gf += 2; r.gd += 2; } },
  ];
}

const MONTH_INDEX = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function isMarchOnwards(date) {
  if (typeof date !== "string") return false;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) >= Date.UTC(2027, 2, 1);
  m = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?\b/i.exec(date) ??
      /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/i.exec(date);
  if (!m) return false;
  const monthName = (m[2] && MONTH_INDEX[m[2].slice(0, 3).toLowerCase()] !== undefined ? m[2] : m[1]).slice(0, 3).toLowerCase();
  const month = MONTH_INDEX[monthName];
  const year = m[3] ? +m[3] : month >= 7 ? 2026 : 2027; // 2026/27 season, as published
  return Date.UTC(year, month, 1) >= Date.UTC(2027, 2, 1);
}

function assertInvariants(snap, context) {
  assert(Array.isArray(snap.table) && snap.table.length === 20, `${context}: table is not 20 teams`);
  const pubByTeam = new Map(pub.table.map((r) => [r.team, r]));
  for (const r of snap.table) {
    const old = pubByTeam.get(r.team);
    assert(old, `${context}: unknown team ${r.team} in output`);
    assert(r.played >= old.played, `${context}: ${r.team} played regressed ${old.played} -> ${r.played}`);
    assert(r.points >= old.points, `${context}: ${r.team} points regressed ${old.points} -> ${r.points}`);
  }
  const pubByMw = new Map(pub.fixtures.map((f) => [f.matchweek, f]));
  for (const f of snap.fixtures ?? []) {
    const old = pubByMw.get(f.matchweek);
    if (old?.kickoff)
      assert(f.kickoff === old.kickoff && f.date === old.date,
        `${context}: verified kick-off MW${f.matchweek} changed ${old.date} ${old.kickoff} -> ${f.date} ${f.kickoff}`);
    if (f.kickoff && isMarchOnwards(f.date))
      assert(old?.kickoff === f.kickoff && old?.date === f.date,
        `${context}: new March onwards kick-off MW${f.matchweek} ${f.date} ${f.kickoff}`);
  }
  const pubByPair = new Map((pub.weekend?.fixtures ?? []).map((f) => [`${f.home}|${f.away}`, f]));
  for (const f of snap.weekend?.fixtures ?? []) {
    const old = pubByPair.get(`${f.home}|${f.away}`);
    if (old?.kickoff)
      assert(f.kickoff === old.kickoff && f.date === old.date,
        `${context}: verified weekend kick-off ${f.home} v ${f.away} changed`);
    if (f.kickoff && isMarchOnwards(f.date))
      assert(old?.kickoff === f.kickoff && old?.date === f.date,
        `${context}: new March onwards weekend kick-off ${f.home} v ${f.away} ${f.date} ${f.kickoff}`);
  }
}

function runCase(mutated, context) {
  writeFileSync(incomingPath, JSON.stringify(mutated));
  const merge = run("merge-snapshot.mjs", [incomingPath, publishedPath, outPath]);
  assertNoCrash(merge, `${context} merge`);
  assert(merge.status === 0, `${context} merge: expected exit 0, got ${merge.status}: ${merge.stderr.slice(0, 400)}`);
  let report;
  try { report = JSON.parse(merge.stdout); }
  catch { throw new Error(`${context} merge: report is not JSON: ${merge.stdout.slice(0, 200)}`); }
  assert(Array.isArray(report.warnings) && Array.isArray(report.kickoffWarnings) &&
         report.kickoffGuard && Array.isArray(report.kickoffGuard.preserved) &&
         Array.isArray(report.kickoffGuard.rejected) && Array.isArray(report.kickoffGuard.acceptedNew),
    `${context} merge: report missing kick-off guard fields`);
  const merged = JSON.parse(readFileSync(outPath, "utf8"));
  assertInvariants(merged.snapshot, `${context} merge output`);

  // --allow-stale so a pass stays meaningful as data.json ages; the
  // kick-off/monotonicity/garbage rules are unaffected by the flag.
  const validate = run("validate-data.mjs", [incomingPath, publishedPath, "--allow-stale"]);
  assertNoCrash(validate, `${context} validate`);
  assert(validate.status === 0 || validate.status === 1,
    `${context} validate: expected exit 0/1, got ${validate.status}: ${validate.stderr.slice(0, 400)}`);
  if (validate.status === 0) {
    assert(validate.stdout.includes("OK:"), `${context} validate: exit 0 without OK line`);
    assertInvariants(mutated.snapshot ?? mutated, `${context} validator-passed candidate`);
  } else {
    assert(validate.stderr.includes("FAIL:"), `${context} validate: exit 1 without FAIL line: ${validate.stderr.slice(0, 300)}`);
  }
}

// 6 chunks x 6 cases = 36 mutated snapshots, each merged + validated.
// Chunked so no single test approaches bun's per-test timeout.
for (let chunk = 0; chunk < 6; chunk++) {
  test(`seeded malformed snapshots, chunk ${chunk} (seed ${0x5eed + chunk})`, () => {
    const rand = rng(0x5eed2026 + chunk);
    const mutate = mutators(rand);
    for (let i = 0; i < 6; i++) {
      const mutated = structuredClone(base);
      const applied = 1 + Math.floor(rand() * 4);
      for (let k = 0; k < applied; k++) {
        try { mutate[Math.floor(rand() * mutate.length)](mutated); }
        catch { /* a mutator tripping over its own earlier garbage is fine; the scripts still get the result */ }
        if (!mutated.snapshot || typeof mutated.snapshot !== "object") mutated.snapshot = {};
        if (!Array.isArray(mutated.snapshot.table)) mutated.snapshot.table = structuredClone(pub.table);
        if (!Array.isArray(mutated.snapshot.fixtures)) mutated.snapshot.fixtures = structuredClone(pub.fixtures);
      }
      runCase(mutated, `chunk ${chunk} case ${i}`);
    }
  }, 15000);
}

describe("top-level garbage", () => {
  test("validator rejects it, merge keeps published core", () => {
    for (const value of [null, 42, "x", [], {}, { snapshot: null }, { snapshot: [] },
                         { snapshot: { table: "x", fixtures: [null, 42], updates: {} } }]) {
      writeFileSync(incomingPath, JSON.stringify(value));
      const validate = run("validate-data.mjs", [incomingPath, publishedPath, "--allow-stale"]);
      assertNoCrash(validate, `garbage ${JSON.stringify(value)} validate`);
      expect(validate.status).toBe(1);
      const merge = run("merge-snapshot.mjs", [incomingPath, publishedPath, outPath]);
      assertNoCrash(merge, `garbage ${JSON.stringify(value)} merge`);
      expect(merge.status).toBe(0);
      expect(JSON.parse(merge.stdout).coreAccepted).toBe(false);
      assertInvariants(JSON.parse(readFileSync(outPath, "utf8")).snapshot,
        `garbage ${JSON.stringify(value)} merge output`);
    }
  }, 15000);

  test("garbage published file: merge fails cleanly, output untouched", () => {
    writeFileSync(outPath, "sentinel");
    for (const value of [null, {}, { snapshot: { table: [] } }, { snapshot: { table: [null] } }]) {
      writeFileSync(incomingPath, JSON.stringify(value));
      const merge = run("merge-snapshot.mjs", [incomingPath, incomingPath, outPath]);
      assertNoCrash(merge, `garbage published ${JSON.stringify(value)}`);
      expect(merge.status).toBe(1);
      expect(readFileSync(outPath, "utf8")).toBe("sentinel");
    }
  }, 15000);
});
