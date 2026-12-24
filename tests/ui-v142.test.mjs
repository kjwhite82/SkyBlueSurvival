import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
describe("v1.4.2 simulator presets + filter grids", () => {
  test("simulator presets centred on mobile, left on desktop", () => {
    expect(app).toContain('data-simulator-presets className="flex flex-wrap justify-center gap-2 pt-1 lg:justify-start"');
  });
  test("Latest + Pundits filters are aligned grids on mobile", () => {
    expect(app.match(/data-filter-grid/g)?.length).toBe(2);
    expect(app).toContain('grid w-full grid-cols-3 gap-2 lg:flex');
    expect(app).toContain('grid w-full grid-cols-2 gap-2 sm:grid-cols-3 lg:flex');
    expect(app.match(/w-full items-center justify-center whitespace-nowrap pill/g)?.length).toBe(2);
  });
});
