// v1.5.6 bold red-line label in every lens (Kevin, 24 Dec 2026)
// The line showed in Risk/Form with no label, and the Table label
// was semibold. Now the label renders in all lenses at font-black,
// still as a zero-height overlay so panel height and row gaps
// cannot move. Risk is ordered by probability, so its line sits
// below the top three predicted down ("Predicted down — above
// line"); Table/Form keep it above 18th ("Red line — drop
// below"). E2E reads label text, weight and position per lens.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.6 bold red line label, all lenses", () => {
  test("label unconditional and font-black, overlay unchanged", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("Red line — drop below");
    expect(app).toContain("Predicted down — above line");
    expect(app).toContain('rivalLens === "risk"');
    expect(app).toContain("Math.min(3, rivalRows.length)");
    expect(app).toContain("text-xs font-black uppercase");
    expect(app).not.toContain('rivalLens === "table" ? (');
    expect(app).not.toContain('aria-hidden={rivalLens !== "table"}');
    expect(app).toContain("pointer-events-none absolute left-0 right-0 z-10 border-t-[3px]");
  });
  test("fixture cards one background shade, six-pointer border only", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("rounded-xl border bg-[var(--white-04)] px-4 py-3.5");
    expect(app).not.toContain('border-[var(--sky)]/70 bg-[var(--hero-chip)]');
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.6: fixture card background shade uniform");
  });
  test("E2E checks label + weight + position (Form none since v1.5.7)", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.7: red line bold, Risk after top 3, Table above 18th, Form none");
    expect(e2e).toContain("data-red-line");
  });
});
