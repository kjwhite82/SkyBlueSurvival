// v1.18.7 hero match stats Brentford miss
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchStatsLine } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
describe("hero match stats capture guard", () => {
  test("Brentford stats present and render us-first", () => {
    const data = JSON.parse(read("data.json"));
    const f = data.snapshot.weekend.fixtures.find(x => x.home === "Coventry City" && x.away === "Brentford");
    if (f?.homeGoals === 1 && f?.awayGoals === 3) {
      expect(f.matchStats).toMatchObject({homePossession:29,awayPossession:71,homeShots:14,awayShots:17,homeShotsOnTarget:5,awayShotsOnTarget:8,source:"FotMob"});
      expect(matchStatsLine(f)).toContain("Possession 29–71%");
      expect(matchStatsLine(f)).toContain("Shots 14–17");
    }
  });
  test("missing Coventry FT stats alert in validator, merge and prompt", () => {
    expect(read("scripts/validate-data.mjs")).toContain("MATCH STATS MISSING ALERT");
    expect(read("scripts/merge-snapshot.mjs")).toContain("report.matchStatsMissing");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("never silent omission");
  });
});
