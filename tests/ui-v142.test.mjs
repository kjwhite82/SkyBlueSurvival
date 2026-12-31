import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
describe("v1.4.2 simulator presets + filter grids", () => {
  test("simulator presets centred on mobile, left on desktop", () => {
    expect(app).toContain('data-simulator-presets className="flex flex-wrap justify-center gap-2 pt-1 lg:justify-start"');
  });
  test("chart brighter line, area fill, bigger dots, no redundant date row", () => {
    expect(app).toContain("data-sparkline-area");
    expect(app).toContain('stroke="#a8dcff" strokeWidth="3.5"');
    expect(app).toContain("h-3.5 w-3.5");
    expect(app).not.toContain("ml-11 mt-1.5 flex justify-between");
  });
  test("freshness wording: no frequency text, timestamp is last change", () => {
    expect(app).not.toMatch(/checked through the|hourly on/i);
    expect(app).not.toContain("checked every hour");
    expect(app).toContain("Last change {updatedLabel}");
    expect(app).not.toContain("refreshes every hour</span>");
  });
  test("Latest + Pundits filters are aligned grids on mobile", () => {
    expect(app.match(/data-filter-grid/g)?.length).toBe(2);
    // v1.4.3: Latest dropped 3-col mobile (text didn't fit) — both
    // grids are now 2-col mobile / 3-col sm. See ui-v143.test.mjs.
    // v1.5.0: Latest 8 filters = 2-col mobile / 4-col sm; Pundits unchanged 3-col sm.
    expect(app.match(/grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex/g)?.length).toBe(1); // Latest 6 filters v1.18.6
    expect(app.match(/grid w-full grid-cols-2 gap-2 sm:grid-cols-4 xl:flex/g)?.length).toBe(1); // Pundits 4
    // v1.5.4: Pundits Local orphan centred — its button class is
    // conditional, so only Latest matches the old literal.
    expect(app.match(/w-full items-center justify-center whitespace-nowrap pill/g)?.length).toBe(2); // both panels v1.18.6
  });
});
