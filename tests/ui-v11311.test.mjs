// v1.13.11 (Kevin, 27 Dec 2026): matchday tile glow + filled pill,
// capitalised So-far tiles, clear Bournemouth/model wording in every
// Rival Risk lens, clearer hero delta.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.11 matchday glow and queued batch", () => {
  test("matchday: whole tile breathes, filled pill, reduced motion static", () => {
    const app = read("src/App.tsx");
    const css = read("src/theme.css");
    expect(app).toContain("data-matchday-pill");
    expect(app).toContain("bg-[var(--sky)] px-2 py-0.5 text-xs font-black uppercase");
    expect(app).toContain('text-[#07182c]');
    expect(app).not.toContain("motion-safe:animate-pulse");
    expect(css).toContain("@keyframes matchday-tile-breathe");
    expect(css).toContain('[data-hero-stat="next-fixture"]:has([data-countdown-phase="matchday"])');
    expect(css).toContain("animation: matchday-tile-breathe 2.8s ease-in-out infinite");
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*matchday[\s\S]*animation: none/);
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.11: matchday tile glow and filled pill");
    expect(e2e).toContain("matchdayPill");
  });
  test("So-far coloured tiles are capitalised", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("font-black uppercase leading-tight");
    expect(read("scripts/e2e-check.mjs")).toContain("segmentTransforms");
  });
  test("Bournemouth/model wording clear in risk, table and form lenses", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('rivalLens === "risk"');
    expect(app).toContain("down is our model");
    expect(app).not.toContain("no Opta down % yet");
    expect(app).toContain("down is our model · no Opta total yet");
    expect(app).not.toContain("down % ours");
    expect(app).not.toContain("Opta predicted final total:");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.12: rival notes plain Opta total in table lens");
    expect(e2e).toContain("v1.13.12: rival notes plain Opta total in form lens");
  });
  test("hero delta visible copy clear, precise meaning accessible", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("percentage points");
    expect(app).toContain('deltaLabel.replace(/^after\\s+/i, "")');
    expect(app).not.toContain("}% pts{deltaLabel");
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.11: hero delta clear");
  });
});
