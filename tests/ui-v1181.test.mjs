// v1.18.1 verdict/rooting fix (Kevin, 31 Dec 2026): headline takes
// Coventry's result into account, wanted/grade agree, Palace losing
// to a non-threat is good. UI wiring checks; logic in lib.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { roundVerdictHeadline } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const app = read("src/App.tsx");
const lib = read("src/lib.ts");

describe("v1.18.1 verdict/rooting", () => {
  test("headline from roundVerdictHeadline, not helps-vs-hurts count", () => {
    expect(app).toContain("roundVerdictHeadline({ fixtures: panelWeekend.fixtures");
    expect(app).not.toContain('count("helps") > count("hurts") ? "Good round for us."');
    expect(lib).toContain("Could've been worse. Beaten, but the cushion held.");
    const lost = [{ home: "Coventry City", away: "Brentford", date: "Wed 30 Dec", homeGoals: 1, awayGoals: 3, wanted: "home" }];
    expect(roundVerdictHeadline({ fixtures: lost, cushionBefore: 3, cushionAfter: 3 }))
      .toBe("Could've been worse. Beaten, but the cushion held.");
  });

  test("wanted label, grade and counts all use effectiveWanted with the round", () => {
    expect(app).toContain("effectiveWanted(f, panelTable, panelWeekend.fixtures)");
    expect(app).toContain("resultImpact(f, panelTable, panelWeekend.fixtures)");
    expect(app).toContain("weekendProgress(panelWeekend?.fixtures, snap.table)");
    expect(app).not.toContain('f.wanted === "draw" ? "Wanted: a draw"');
  });

  test("pending rooting uses rootingWanted, no scrap-set branch", () => {
    expect(app).toContain("rootingWanted(f.home, f.away, panelTable)");
    expect(lib).toContain("ROOTING_THREAT_GAP = 6");
    expect(lib).toContain("pulling away costs us nothing");
    expect(lib).toContain("getting nothing is no consolation");
  });

  test("merge and validator derive wanted deterministically", () => {
    expect(read("scripts/merge-snapshot.mjs")).toContain("effectiveWantedFor(f, out.table, fixtures)");
    expect(read("scripts/validate-data.mjs")).toContain("contradicts rooting logic");
    expect(read("scripts/weekend-next.mjs")).toContain("ROOTING_THREAT_GAP = 6");
  });
});
