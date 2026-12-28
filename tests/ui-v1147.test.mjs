// v1.14.7 (Kevin, 28 Dec 2026): next batch Ops 51-53.
// 51 compact Weekend cards, 52 verdict copy cleanup,
// 53 hero match-stats line (dormant until API-Football key).
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchStatsLine } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const app = read("src/App.tsx");

describe("51 compact Weekend cards", () => {
  test("no fixed h-44 card height; compact padding both lists", () => {
    expect(app).not.toContain("flex h-44 flex-wrap");
    expect(app.match(/data-weekend-card/g)?.length).toBe(2);
    expect(app).not.toContain("justify-between gap-2");
  });
});

describe("52 verdict copy", () => {
  test("repeated wanted/got line gone; capitalised count segments", () => {
    expect(app.toLowerCase()).not.toContain("what we wanted, what we got");
    expect(app).toContain("data-verdict-counts");
    expect(app).toContain("how the round treated us");
    expect(app).toContain("weekendCushionLine(panelWeekend.cushionAfter, 0)");
  });
});

describe("53 match stats line", () => {
  const base = { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", homeGoals: 1, awayGoals: 3 };
  test("us first, xG + possession one line", () => {
    expect(matchStatsLine({ ...base, matchStats: {
      homeXg: 1.44, awayXg: 1.99, homePossession: 31, awayPossession: 69,
      source: "API-Football", asOf: "2026-12-28" } }))
      .toBe("xG 1.44–1.99 · Possession 31–69%");
    // Away game flips to us-first.
    expect(matchStatsLine({ ...base, home: "Liverpool", away: "Coventry City",
      matchStats: { homeXg: 2.1, awayXg: 0.8, homePossession: 65, awayPossession: 35,
        source: "API-Football", asOf: "2027-01-02" } }))
      .toBe("xG 0.80–2.10 · Possession 35–65%");
  });
  test("absent or partial stats hide the line entirely", () => {
    expect(matchStatsLine(base)).toBeUndefined();
    expect(matchStatsLine({ ...base, matchStats: {
      homeXg: 1.44, awayXg: null, homePossession: 31, awayPossession: 69,
      source: "API-Football", asOf: "2026-12-28" } })).toBeUndefined();
    expect(matchStatsLine({ ...base, matchStats: {
      homeXg: 1.44, awayXg: 1.99, homePossession: 31, awayPossession: 40,
      source: "API-Football", asOf: "2026-12-28" } })).toBeUndefined();
  });
  test("hero renders stats only when present; Method names source", () => {
    expect(app).toContain("data-hero-match-stats");
    expect(app).toContain("focus.result.statsLine ?");
    expect(app).toContain("xG and possession come from API-Football");
  });
  test("fetch script dormant without key, never prints key", () => {
    const script = read("scripts/fetch-match-stats.mjs");
    expect(script).toContain("process.env.API_FOOTBALL_KEY");
    expect(script).not.toMatch(/console\.(log|error)\(\s*key\s*\)/);
    let code = 0;
    try {
      execFileSync("node", ["scripts/fetch-match-stats.mjs"], {
        cwd: root, env: { ...process.env, API_FOOTBALL_KEY: "" }, stdio: "pipe" });
    } catch (e) { code = e.status; }
    expect(code).toBe(2);
  });
  test("merge preserves matchStats; validator fails closed", () => {
    expect(read("scripts/merge-snapshot.mjs"))
      .toContain("matchStats: f.matchStats ?? prev?.matchStats");
    expect(read("scripts/validate-data.mjs")).toContain("matchStats invalid");
  });
  test("live data carries no invented stats before key", () => {
    const data = JSON.parse(read("data.json"));
    for (const f of data.snapshot.weekend?.fixtures ?? [])
      if (f.matchStats) {
        expect(f.matchStats.source).toBeTruthy();
        expect(f.matchStats.asOf).toBeTruthy();
      }
  });
});

describe("54 Magic number PC compact, mobile unchanged", () => {
  test("panel self-starts on PC; tiles/rows stop stretching", () => {
    expect(app).toContain("data-magic-panel");
    expect(app).toContain("lg:h-auto lg:self-start");
    expect(app).toContain("lg:flex-none lg:content-start");
    // Mobile classes untouched: base flex-1/content-evenly remain.
    expect(app).toContain("grid flex-1 gap-2.5 lg:flex-none");
    expect(app).toContain("content-evenly gap-x-4 gap-y-2.5 pt-2 lg:flex-none");
  });
});
