// v1.5.7 Form lens has no red line (Kevin, 24 Dec 2026)
// Form order is not table order, so the line above 18th landed
// mid-list (above Palace, with Us/Man Utd below it) and read as a
// cut-off that is not there. Risk keeps its line below the top
// three predicted down, Table keeps it above 18th, Form none.
// E2E asserts the label is absent in Form, present/bold/placed in
// Risk and Table, PC + mobile.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.7 no red line in Form lens", () => {
  test("redIdx: risk top-3, table above 18th, form -1", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('rivalLens === "table"');
    expect(app).toContain(": -1;");
    expect(app).toContain("Form has no");
    expect(app).not.toContain("Table/Form keep it above 18th");
  });
  test("E2E checks Form label absent, Risk/Table placed", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain(
      "v1.5.7: red line bold, Risk after top 3, Table above 18th, Form none",
    );
    expect(e2e).toContain('if (lens === "form") return l === null;');
  });
});
