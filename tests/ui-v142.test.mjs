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
  test("freshness wording: checked hourly, timestamp is last change", () => {
    expect(app).toContain("checked every hour");
    expect(app).toContain("last change {updatedLabel}");
    expect(app).not.toContain("refreshes every hour</span>");
  });
  test("Latest + Pundits filters are aligned grids on mobile", () => {
    expect(app.match(/data-filter-grid/g)?.length).toBe(2);
    expect(app).toContain('grid w-full grid-cols-3 gap-2 sm:grid-cols-6 xl:flex');
    expect(app).toContain('grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex');
    expect(app.match(/w-full items-center justify-center whitespace-nowrap pill/g)?.length).toBe(2);
  });
});
