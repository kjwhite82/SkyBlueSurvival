// v1.5.5 rival row gaps + fixture card height/font (Kevin, 24 Dec 2026)
// Rival: justify-between stretched rows to the table panel height,
// the reserved red-line slot moved with lens order, and Spurs' long
// unpublished note wrapped to two lines — bigger gaps whose place
// changed between Risk/Form. Now equal grid tracks (1fr), red line
// overlays the gap (zero layout height), notes are one line.
// Fixtures: odds/six-pointer lines sized cards to content so heights
// jumped on filter; details font shrank at lg (text-sm) then grew
// at xl. Now fixed date/details slots, uniform min-height, one
// text-base size. E2E measures row-top spacing per lens and card
// height/font across All -> Six-pointers, PC + mobile.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.5 even gaps, stable cards", () => {
  test("rival rows equal tracks, no justify-between stretch", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-rival-rows");
    expect(app).toContain("[grid-auto-rows:1fr]");
    expect(app).not.toContain("flex flex-1 flex-col justify-between gap-3");
  });
  test("red line overlays gap, rival panel attr on rival panel", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("pointer-events-none absolute left-0 right-0");
    expect(app).not.toContain("data-red-line-slot");
    const rivals = app.slice(app.indexOf('id="rivals"'));
    expect(rivals.indexOf("data-rival-panel")).toBeLessThan(rivals.indexOf("Rival risk"));
    expect(app).toContain("data-weekend-panel");
  });
  test("rival note one line", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('data-rival-note className="mt-1 whitespace-nowrap');
    expect(app).toContain("down is our model · no Opta total yet");
    expect(app).not.toContain("down % ours");
    expect(app).not.toContain("Opta predicted total not published");
  });
  test("fixture cards uniform height and font", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("min-h-[16rem]");
    expect(app).toContain('data-fixture-date className="mt-1.5 min-h-11');
    expect(app).toContain('data-fixture-details className="mt-2.5 h-[4.5rem]');
    expect(app).toContain("tracking-[-0.05em]"); // uniform, not lg-only
    expect(app).not.toContain("lg:text-sm xl:text-base");
    expect(app).not.toContain("lg:whitespace-nowrap lg:tracking-[-0.065em]");
  });
  test("E2E measures gaps and card uniformity", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.5: rival row gaps even in every lens");
    expect(e2e).toContain("v1.5.5: fixture card height/font stable across filters");
  });
});
