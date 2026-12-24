// v1.6.0 (Kevin, 24 Dec 2026): the points-pace chart was hard to
// read on PC and mobile. It is replaced by the coloured
// likely-final-total distribution he picked from preview (variant
// A): bar height = how often we finish on that total in the site
// model's 6,000 seasons, bar colour = what that total would mean
// (red likely down, amber coin flip, green likely safe, dark green
// very likely safe). Position strips were trialled and dropped as
// mobile clutter. E2E asserts the rendered bars/colours/tiles.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.6.0 coloured distribution replaces pace", () => {
  test("pace chart gone, distribution in its place, anchor kept", () => {
    const app = read("src/App.tsx");
    expect(app).not.toContain("PaceChart");
    expect(app).not.toContain("Points pace vs the survival lines");
    expect(app).toContain("function DistributionChart");
    expect(app).toContain("Likely final total");
    expect(app).toContain('["Outlook", "#pace"]');
    expect(app).toContain('id="pace"');
    expect(app).toContain("data-distribution-chart");
    expect(app).toContain("data-distribution-bar");
    expect(app).toContain("data-distribution-mean");
    expect(app).toContain("data-distribution-opta");
    expect(app).toContain("Model avg");
    expect(app).toContain("Read this as the pessimistic end.");
  });

  test("bands and thresholds come from the simulation, not hard-coded totals", () => {
    const lib = read("src/lib.ts");
    expect(lib).toContain("export function distributionBand");
    expect(lib).toContain('"likely-down"');
    expect(lib).toContain('"coin-flip"');
    expect(lib).toContain('"likely-safe"');
    expect(lib).toContain('"very-likely-safe"');
    expect(lib).toContain("smoothed over");
    expect(lib).toContain("distribution: PointsDistributionBin[]");
    expect(lib).toContain("meanPoints:");
    const app = read("src/App.tsx");
    expect(app).toContain("distributionThreshold(sim.distribution, 50)");
    expect(app).toContain("distributionThreshold(sim.distribution, 75)");
    expect(app).toContain("distributionWindow(sim.distribution");
  });

  test("what's new carries the functionality card", () => {
    const whatsNew = read("whats-new.html");
    expect(whatsNew).toContain("Likely final total");
    expect(whatsNew).toContain("v1.6.0");
  });
});
