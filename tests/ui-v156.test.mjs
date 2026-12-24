// v1.5.6 bold red-line label in every lens (Kevin, 24 Dec 2026)
// The line showed in Risk/Form with no label, and the Table label
// was semibold. Now "Red line — drop below" renders unconditionally
// (all lenses) at font-black, still as a zero-height overlay so
// panel height and row gaps cannot move. E2E reads the label text
// and computed weight in Risk, Table and Form, PC + mobile.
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
    expect(app).toContain("text-xs font-black uppercase");
    expect(app).not.toContain('rivalLens === "table" ? (');
    expect(app).not.toContain('aria-hidden={rivalLens !== "table"}');
    expect(app).toContain("pointer-events-none absolute left-0 right-0 z-10 border-t-[3px]");
  });
  test("E2E checks label + weight in every lens", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.6: red line label bold in every lens");
    expect(e2e).toContain("data-red-line");
  });
});
