// v1.13.6 (Kevin, 26 Dec 2026): Weekend importance ranking was
// recomputed from the live table on every render, so Boxing Day
// results reshuffled #2/#3 mid-round. Fix: fixture.rank frozen when
// the round becomes current (merge assigns from the table then,
// preserves thereafter), UI sorts by rank in both rooting and
// Verdict faces, validator requires unique ranks and forbids
// changing/stripping a published rank within the same matchweek.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const data = JSON.parse(read("data.json"));

describe("v1.13.6 frozen weekend ranking", () => {
  test("MW17 data carries pre-round ranks, not post-Boxing-Day order", () => {
    const byRank = [...data.snapshot.weekend.fixtures]
      .sort((a, b) => a.rank - b.rank)
      .map((f) => f.home);
    expect(byRank).toEqual([
      "Coventry City",
      "Manchester United", // #2 pre-round; live-table swing had dropped it to #3
      "Everton",
      "Crystal Palace",
      "Ipswich Town",
      "Fulham",
      "Tottenham Hotspur",
    ]);
  });
  test("UI sorts by frozen rank in rooting and Verdict faces", () => {
    expect(read("src/lib.ts")).toContain("Frozen ranks win over the live table");
    const app = read("src/App.tsx");
    expect(app).toContain("const verdictFixtures = sortRootingFixtures(panelWeekend.fixtures, panelTable)");
    expect(app).toContain("sortRootingFixtures(panelWeekend.fixtures, panelTable)");
    expect(read("src/api.ts")).toContain("rank?: number");
  });
  test("merge assigns once and preserves; validator guards ranks", () => {
    const merge = read("scripts/merge-snapshot.mjs");
    expect(merge).toContain("Frozen importance rank");
    expect(merge).toContain("validRank(prev?.rank)");
    const validate = read("scripts/validate-data.mjs");
    expect(validate).toContain("weekend fixtures missing frozen rank");
    expect(validate).toContain("frozen rank changed");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("never set or change");
  });
  test("merge round-trip: refresh cannot reshuffle or strip ranks", () => {
    const dir = mkdtempSync(join(tmpdir(), "sbs-rank-"));
    const incoming = structuredClone(data);
    // Simulate a mid-round refresh: no ranks, fixtures reversed.
    incoming.snapshot.weekend.fixtures = [...incoming.snapshot.weekend.fixtures]
      .reverse()
      .map(({ rank, ...f }) => f);
    const incPath = join(dir, "new.json");
    const outPath = join(dir, "merged.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath]);
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    const ranks = Object.fromEntries(
      merged.snapshot.weekend.fixtures.map((f) => [f.home, f.rank]),
    );
    expect(ranks).toEqual({
      Everton: 3, Fulham: 6, "Ipswich Town": 5, "Tottenham Hotspur": 7,
      "Coventry City": 1, "Manchester United": 2, "Crystal Palace": 4,
    });
  });
  test("So far summary: unbreakable segments, no orphan, hype line", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-weekend-partial-summary");
    expect(app).toContain("All to play for.");
    expect(app).toContain("whitespace-nowrap");
    expect(app).not.toContain("So far: {panelProgress.helps} helped us");
  });
  test("e2e rendered frozen-order check present", () => {
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.6: weekend order is the frozen rank order");
  });
});
