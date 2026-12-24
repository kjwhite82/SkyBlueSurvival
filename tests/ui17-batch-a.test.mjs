// UI17 Batch A static guards (24 Dec 2026, v1.0.1).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");

describe("UI17 Batch A", () => {
  test("panel subs are ≤15 words", () => {
    const subs = [...app.matchAll(/sub="([^"]+)"/g)].map((m) => m[1]);
    expect(subs.length).toBeGreaterThanOrEqual(5);
    for (const sub of subs)
      expect(sub.split(/\s+/).filter(Boolean).length, sub).toBeLessThanOrEqual(15);
    expect(app).not.toContain("blended expected points: half market");
    expect(app).toContain("Difficulty and swing: see Method.");
  });
  test("no glyph icons in rendered labels; inline SVG set present", () => {
    expect(app).not.toMatch(/label: "[▲▼●⌂⚽★]/);
    expect(app).not.toContain("★ Six-pointer ★");
    expect(app).toContain("data-inline-icon");
    expect(app).toContain('strokeWidth="1.9"');
  });
  test("filter title row wraps; heading tracking eased", () => {
    expect(app).toContain("data-filter-title-row");
    expect(app).not.toContain("lg:flex-nowrap");
    expect(app).not.toContain("tracking-[-0.04em]");
    expect(app).toContain("tracking-[-0.02em]");
  });
  test("hero frequency/delta and whole-percent rivals wired", () => {
    expect(app).toContain("data-hero-frequency");
    expect(app).toContain("data-hero-delta");
    expect(app).toContain("pctWhole(o.relegationPct)");
    expect(app).toContain("sortRootingFixtures(panelWeekend.fixtures, panelTable)");
  });
});
