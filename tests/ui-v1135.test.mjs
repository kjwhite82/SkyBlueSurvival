// v1.13.5 (Kevin, 26 Dec 2026): Bournemouth dropped to 12th into the
// scrap with "Site model % — no Opta figure yet" because Opta capture
// only covered the relegation section. Fix: predicted points for all
// 20 clubs, relegation % null where unpublished (site-model %
// labelled), merge union per team, validator scrap coverage.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const data = JSON.parse(read("data.json"));

describe("v1.13.5 Opta figure for new scrap teams", () => {
  test("data carries Opta predicted points for all 20, Bournemouth included", () => {
    const opta = data.snapshot.opta;
    expect(opta.length).toBe(20);
    const bournemouth = opta.find((o) => o.team === "AFC Bournemouth");
    expect(Number.isFinite(bournemouth.predictedPoints)).toBe(true);
    // Not published in the Christmas source section: null, not invented.
    expect(bournemouth.relegationPct).toBeNull();
    for (const t of data.snapshot.table)
      expect(opta.some((o) => o.team === t.team && Number.isFinite(o.predictedPoints))).toBe(true);
  });
  test("UI keeps Opta total and labels site-model % fallback", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("siteModelPct: true");
    expect(app).toContain("down is our model");
    expect(app).not.toContain("down % ours");
    expect(read("src/api.ts")).toContain("relegationPct: number | null");
  });
  test("merge unions per team and validator requires scrap coverage", () => {
    expect(read("scripts/merge-snapshot.mjs")).toContain("Per-team union");
    expect(read("scripts/validate-data.mjs")).toContain("opta has no predictedPoints for scrap club");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("all 20 clubs");
  });
  test("e2e rendered rival-note check present", () => {
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.5: every rival row has Opta total");
  });
});
