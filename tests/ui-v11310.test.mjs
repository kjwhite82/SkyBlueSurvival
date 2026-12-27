// v1.13.10 (Kevin, 26 Dec 2026): So-far segments bold, cushion
// coloured arrow replaces the plain white →, "All to play for."
// no longer orphans alone on mobile.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.10 So-far polish", () => {
  test("So-far segments are bold (900, weight system)", () => {
    const app = read("src/App.tsx");
    expect(app).toContain(
      "grid grid-cols-3 gap-1.5 text-center text-xs font-black uppercase",
    );
  });
  test("cushion: coloured direction arrow, no white horizontal arrow", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-cushion-direction");
    expect(app).not.toContain("cushionBefore} →");
    // Colours unchanged: green up, red down, orange sideways.
    expect(app).toContain('"#4ade80"');
    expect(app).toContain('"var(--danger)"');
    expect(app).toContain('"#f59e0b"');
  });
  test("pending count and All to play for wrap as one unit", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-pending-line");
    expect(app).toContain("data-all-to-play");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.10: So-far segments bold");
    expect(e2e).toContain("segmentWeights");
    expect(e2e).toContain("pendingLineSingleLine");
  });
});
