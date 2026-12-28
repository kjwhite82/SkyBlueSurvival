// v1.13.7 (Kevin, 26 Dec 2026 batch): hero mobile alignment,
// dynamic post-results, share card dynamic each update + bookies
// label, hyped/varied weekend verdict labels, consistent Weekend
// tile heights on mobile.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.7 hero/share/weekend batch", () => {
  test("hero tiles flex-col with pinned bottom sections", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-hero-stat={stat.id}");
    expect(app).toContain("flex h-full min-w-0 flex-col");
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.7: hero stat tiles align mobile");
  });
  test("dynamic post-results + share card dynamic each update", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("effectiveNextFixture(snap.fixtures, snap.weekend)");
    expect(app).toContain("refetchInterval: 5 * 60_000");
    expect(app).toContain("const cardKey = JSON.stringify(card)");
    expect(read("src/lib.ts")).toContain("playedCoventryWeekendFixture");
  });
  test("share card bookies label names the % (simplified v1.13.8)", () => {
    expect(read("src/lib.ts")).toContain('bookiesLabel: "Bookmakers"');
    expect(read("src/App.tsx")).toContain("card.bookiesLabel.toUpperCase()");
    expect(read("src/App.tsx")).not.toContain("TO DROP`, card.bookiesPct");
  });
  test("verdict labels hyped, varied, seeded by matchweek", () => {
    const lib = read("src/lib.ts");
    for (const label of ["Get in", "Dreamland", "Damage limited", "No disaster", "Gut punch", "Sickener"])
      expect(lib).toContain(`"${label}"`);
    expect(read("src/App.tsx")).toContain("resultOutcomeLabel(impact, outcomeOccurrence, panelWeekend.matchweek)");
  });
  test("weekend tile heights consistent mobile", () => {
    const app = read("src/App.tsx");
    expect(app.match(/data-weekend-card/g)?.length).toBe(2); // compact, no fixed height v1.15.0
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.7: weekend tile heights consistent mobile");
  });
});
