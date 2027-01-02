// v1.14.7 (Kevin, 28 Dec 2026): next batch Ops 51-53.
// 51 compact Weekend cards, 52 verdict copy cleanup,
// 53 hero match stats: possession/shots/on target, no xG.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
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

describe("53 match stats line (no xG)", () => {
  const base = { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", homeGoals: 1, awayGoals: 3 };
  const stats = { homePossession: 28, awayPossession: 72, homeShots: 11, awayShots: 13,
    homeShotsOnTarget: 4, awayShotsOnTarget: 4, source: "FotMob", asOf: "2026-12-28" };
  test("us first, possession + shots + on target one line", () => {
    expect(matchStatsLine({ ...base, matchStats: stats }))
      .toBe("Possession 28–72%\nShots 11–13 · On target 4–4");
    expect(matchStatsLine({ ...base, home: "Liverpool", away: "Coventry City",
      matchStats: { homePossession: 65, awayPossession: 35, homeShots: 18, awayShots: 9,
        homeShotsOnTarget: 7, awayShotsOnTarget: 3, source: "FotMob", asOf: "2027-01-02" } }))
      .toBe("Possession 35–65%\nShots 9–18 · On target 3–7");
  });
  test("absent or partial stats hide the line entirely", () => {
    expect(matchStatsLine(base)).toBeUndefined();
    expect(matchStatsLine({ ...base, matchStats: { ...stats, homeShots: null } })).toBeUndefined();
    expect(matchStatsLine({ ...base, matchStats: { ...stats, awayPossession: 40 } })).toBeUndefined();
    expect(matchStatsLine({ ...base, matchStats: { ...stats, homeShotsOnTarget: 99 } })).toBeUndefined();
  });
  test("hero renders stats only when present; Method names FotMob, no xG/API-Football", () => {
    expect(app).toContain("data-hero-match-stats");
    expect(app).toContain("focus.result.statsLine ?");
    expect(app).toContain("come from FotMob (Opta data)");
    expect(app).not.toContain("API-Football");
    expect(read("src/lib.ts")).toContain("homeXg"); // xG added v1.18.26
  });
  test("merge preserves matchStats; validator fails closed", () => {
    expect(read("scripts/merge-snapshot.mjs"))
      .toContain("matchStats: f.matchStats ?? prev?.matchStats");
    expect(read("scripts/validate-data.mjs")).toContain("matchStats invalid");
  });
  test("stored match stats, when present, are complete with source+date, no xG", () => {
    // The seeded Chelsea fixture ages out with the round; assert
    // the invariant on any stored stats instead.
    const data = JSON.parse(read("data.json"));
    for (const f of data.snapshot.weekend.fixtures) {
      if (!f.matchStats) continue;
      expect(matchStatsLine(f)).toBeTruthy();
      expect(f.matchStats.source).toBeTruthy();
      expect(f.matchStats.asOf).toBeTruthy();
      expect(JSON.stringify(f.matchStats)).not.toContain("Xg");
    }
  });
  test("API-Football fetch script retired; publish can delete repo files", () => {
    expect(existsSync(join(root, "scripts/fetch-match-stats.mjs"))).toBe(false);
    expect(read("scripts/publish.mjs")).toContain("--delete-paths");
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
