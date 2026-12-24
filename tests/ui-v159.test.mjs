// v1.5.9 (Kevin, 24 Dec 2026): predicted points on ALL mood
// snapshots; Table lens position coloured by zone. E2E asserts
// the rendered side.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.9 mood predicted points + table position colour", () => {
  test("every optaTrend snapshot carries predicted points", () => {
    const data = JSON.parse(read("data.json"));
    for (const t of data.snapshot.optaTrend) {
      expect(typeof t.predictedPoints).toBe("number");
    }
    const byLabel = Object.fromEntries(data.snapshot.optaTrend.map((t) => [t.label, t.predictedPoints]));
    expect(byLabel["13 Dec"]).toBe(39.65);
    expect(byLabel["After MW15"]).toBe(38.42);
  });
  test("mood chips + sparkline aria show predicted points", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-mood-predicted");
    expect(app).toContain("predicted ${t.predictedPoints.toFixed(1)} points");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("predicted points on all mood snapshots");
  });
  test("no rival row lacks an Opta predicted total (Everton/Spurs filled)", () => {
    const data = JSON.parse(read("data.json"));
    for (const o of data.snapshot.opta) expect(typeof o.predictedPoints).toBe("number");
    const byTeam = Object.fromEntries(data.snapshot.opta.map((o) => [o.team, o.predictedPoints]));
    expect(byTeam["Everton"]).toBe(46.75);
    expect(byTeam["Tottenham Hotspur"]).toBe(50.05);
    expect(read("src/App.tsx")).not.toContain("Opta total not published");
  });
  test("Form lens: pts x/15, coloured by form strength", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("`${fp}/15`");
    // Thresholds retuned v1.5.11 to survival pace (see ui-v1511):
    // green 8+, amber 5-7, red 4 or fewer.
    expect(app).toContain('fp >= 8 ? "strong" : fp >= 5 ? "mixed" : "poor"');
    expect(app).toContain("background: lensColour");
  });
  test("Table lens position coloured by zone, other lenses plain", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('rivalLens === "table" ? <span data-table-pos');
    expect(app).toContain('row.pos >= 18 ? "drop" : row.pos >= 15 ? "danger" : "clear"');
  });
});
