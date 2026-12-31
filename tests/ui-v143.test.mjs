import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const e2e = readFileSync(new URL("../scripts/e2e-check.mjs", import.meta.url), "utf8");
describe("v1.4.3 filter button text fit (Kevin screenshot 24 Dec)", () => {
  test("Latest filters 2-col mobile, 3-col sm — 3-col cells were ~93px at 360px", () => {
    expect(app).not.toContain("grid-cols-3 gap-2 sm:grid-cols-6");
    // Latest and Pundits now share the same grid shape
    // v1.5.0: Latest 8 filters = 2-col mobile / 4-col sm; Pundits unchanged 3-col sm.
    expect(app.match(/grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex/g)?.length).toBe(1); // Latest 6 v1.18.6
    expect(app.match(/grid w-full grid-cols-2 gap-2 sm:grid-cols-4 xl:flex/g)?.length).toBe(1); // Pundits 4
  });
  test("filter buttons tightened so longest labels fit with headroom", () => {
    expect(app.match(/pill px-1\.5 py-2 font-\[family-name:var\(--font-display\)\] text-xs font-black uppercase tracking-normal/g)?.length).toBe(2);
    expect(app.match(/gap-1">\{f\.icon/g)?.length).toBe(2);
  });
  test("simulator preset highlight derived from picks, persists until change/reset", () => {
    expect(app).toContain("nextFive.every((f) => scenario[f.matchweek] === preset.result)");
    expect(app).toContain("data-simulator-preset={preset.result}");
    expect(app).toContain("aria-pressed={active}");
    expect(e2e).toContain("Win-all preset stays highlighted");
    expect(e2e).toContain("changing a pick clears preset highlight");
    expect(e2e).toContain("Reset clears preset highlight");
  });
  test("sparkline labels clamped with headroom, frequency centred mobile, share PUSB!", () => {
    expect(app).toContain('data-survival-sparkline className="mt-7 pt-1"');
    expect(app).toContain("top: `max(${m.y}%, 30px)`");
    expect(app).toContain('variant === "mobile" ? "justify-center text-center"');
    expect(app).toContain("Unofficial fan site · PUSB!`");
    expect(app).not.toContain("Unofficial fan site · PUSB!!!");
    expect(e2e).toContain("sparkline value labels clear of mood chips");
    expect(e2e).toContain("hero frequency/delta centred on mobile");
  });
  test("E2E fails if filter text sits edge-to-edge in its pill", () => {
    expect(e2e).toContain("inset<4");
    expect(e2e).toContain("filter buttons flex row desktop, text fits");
  });
});
