// v1.5.2 rival lens panel height stable (Kevin, 24 Dec 2026)
// Table lens rendered the "Red line" label only in that lens, so
// switching Risk/Form -> Table grew the Rival Risk panel ~31px
// (and shrank it back), PC and mobile. The slot is now reserved
// in every lens (invisible + aria-hidden outside Table), and the
// metric column has a fixed min-width so "form pts" vs "down"
// cannot rewrap a row header. E2E measures panel height across
// risk/table/form/risk at PC 1440 + mobile 390 (<=1px spread).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.2 rival lens height", () => {
  test("red line zero layout height, bold label Risk/Table, none Form (v1.5.7)", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-rival-panel");
    // v1.5.5: overlay in the gap, not a reserved flow slot (the slot
    // moved with lens order and made one gap bigger than the rest).
    expect(app).not.toContain("data-red-line-slot");
    expect(app).not.toContain('rivalLens === "table" ? (');
    expect(app).toContain('data-red-line className="absolute right-0 top-0 -translate-y-1/2 whitespace-nowrap bg-[#0b2a4a] pl-2 text-xs font-black');
    expect(app).not.toContain('rivalLens === "table" && row?.pos === 18 ? <p data-red-line');
  });
  test("metric column fixed width, no rewrap between lenses", () => {
    const app = read("src/App.tsx");
    // v1.7.0: narrower fixed column on mobile so shirt + name +
    // meta stay on one line; still fixed per breakpoint, so lens
    // switching cannot rewrap a row header.
    expect(app).toContain("min-w-[5.2rem] shrink-0 whitespace-nowrap text-right sm:min-w-[7.5rem]");
  });
  test("market paragraph collapsed under run-in detail (v1.13.1)", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-run-in-detail");
    expect(app).toContain('data-market-paragraph className="pb-2');
  });
  test("E2E measures panel height across all lenses", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.2: rival panel height stable across lenses");
    expect(e2e).toContain("data-rival-panel");
  });
});
