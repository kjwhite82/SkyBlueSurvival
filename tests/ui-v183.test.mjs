// v1.8.3 (Kevin, 24 Dec 2026): the Likely final total legend keys
// looked ragged on PC, and on mobile too. The legend was a wrapping
// flex row, so unequal label lengths ("Coin flip" vs "Very likely
// safe") put the keys at uneven intervals. It is now an even grid:
// 2x2 on mobile, four equal columns on PC. E2E measures the
// rendered key positions at both widths.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.8.3 distribution legend alignment", () => {
  test("legend is an even grid: 2 cols mobile, 4 cols PC", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('aria-label="Bar colour legend"');
    expect(app).toContain("mb-4 grid grid-cols-2 gap-x-3 gap-y-2 xl:grid-cols-4");
    expect(app).not.toContain("mb-4 flex flex-wrap gap-x-4 gap-y-2");
  });

  test("keys fill their column, swatch fixed, label one line", () => {
    const app = read("src/App.tsx");
    expect(app).toContain(
      'data-distribution-legend={band.key} className="flex min-w-0 items-center gap-2',
    );
    expect(app).toContain('className="h-3 w-5 shrink-0 rounded"');
    expect(app).toContain('<span className="whitespace-nowrap">{band.label}</span>');
  });

  test("what's new gains no card — polish only", () => {
    expect(read("whats-new.html")).not.toContain("v1.8.3");
  });
});
