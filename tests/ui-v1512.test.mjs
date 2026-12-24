// v1.5.12 (Kevin, 24 Dec 2026): Form lens "4/15" was red but the
// "FORM PTS" label beside it stayed grey — then the same for the
// Risk "DOWN" and Table "PTS" labels. Metric labels now take the
// same lens colour as the metric and bar in every lens. E2E
// asserts the rendered colours match.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.12 metric label colours", () => {
  test("down/pts/form pts labels share the metric/bar colour", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-metric-label");
    expect(app).toContain('data-metric-label className="ml-1 font-sans text-xs font-semibold uppercase tracking-[0.04em] sm:tracking-[0.12em]" style={{ color: lensColour }}');
    expect(app).toContain("4/15 PTS same colour");
    expect(app).toContain('const metricLabel = rivalLens === "table" ? "pts" : rivalLens === "form" ? "form pts" : "down"');
  });
});
