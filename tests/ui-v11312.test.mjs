// v1.13.12 (Kevin, 27 Dec 2026): honest footer freshness — last
// checked advances on quiet checks, last change only on material
// change; Bournemouth wording agreed in all Rival Risk lenses.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.12 last checked footer and Bournemouth wording", () => {
  test("footer and hero show last checked plus last change, London time", () => {
    const app = read("src/App.tsx");
    const index = read("index.html");
    expect(index).toContain("data-freshness");
    expect(app).toContain("data-freshness-hero");
    expect(app).toContain("Last checked {checkedLabel}");
    expect(app).toContain("Last change {updatedLabel}");
    expect(app).toContain('timeZone: tz');
    expect(app).toContain('"Europe/London"');
    expect(app).toContain("yesterday ${time}");
    expect(app).toContain("whitespace-nowrap");
    expect(read("src/api.ts")).toContain("checkedAt?: string | null");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.12 freshness: footer + hero last checked and last change");
  });

  test("Bournemouth: risk labels model %, table/form plain Opta total", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("down is our model");
    expect(app).toContain('rivalLens === "risk"');
    expect(app).not.toContain("down % our model");
    expect(app).not.toContain("no Opta down % yet");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.12: rival notes clear in risk lens");
    expect(e2e).toContain("v1.13.12: rival notes plain Opta total in table lens");
    expect(e2e).toContain("v1.13.12: rival notes plain Opta total in form lens");
  });

  test("merge advances checkedAt only, validator gates on checkedAt", () => {
    const merge = read("scripts/merge-snapshot.mjs");
    expect(merge).toContain("report.materialChanged = materialChanged");
    expect(merge).toContain("checkedAt: new Date(checkedAtMs).toISOString()");
    expect(merge).toContain("delete copy.provenance");
    const validate = read("scripts/validate-data.mjs");
    expect(validate).toContain("status.checkedAt regressed vs published");
    expect(validate).toContain("Freshness gate is on last CHECK, not last change");
  });
});
