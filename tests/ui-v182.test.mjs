// v1.8.2 (Kevin, 24 Dec 2026): the Likely final total panel looked
// bad on PC — a huge empty gap between the bars and the tiles. The
// plot was fixed-height and the tiles were pinned to the card
// bottom (mt-auto), while the "What we need" card beside it sets a
// taller row height on PC. The plot now stretches (flex-1 with the
// old heights as min-height, so mobile is unchanged) and the tiles
// sit directly under the axis. E2E measures the rendered gap.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.8.2 distribution PC gap", () => {
  test("plot stretches to fill the card, tiles not pinned to bottom", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-distribution-plot");
    expect(app).toContain("min-h-44 flex-1 items-end");
    expect(app).toContain("sm:min-h-52");
    expect(app).not.toContain("flex h-44 items-end");
    expect(app).toContain('data-distribution-tiles className="grid grid-cols-3');
    expect(app).not.toContain("mt-auto grid grid-cols-3");
  });

  test("weekend BACK labels centred on PC and mobile", () => {
    const app = read("src/App.tsx");
    const centred = app.match(/data-weekend-label[^>]*text-center|text-center[^>]*data-weekend-label/g) ?? [];
    // Both faces (rooting + verdict) share the centred label class.
    expect(app.split("border-t-2 px-2 pb-0.5 pt-1.5 text-center").length - 1).toBe(2); // compact v1.15.0
    expect(app).not.toContain("border-l-4 py-1 pl-3 text-left");
    expect(centred.length).toBeGreaterThan(0);
  });

  test("form lens metric reads PTS, no FORM word", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('const metricLabel = rivalLens === "risk" ? "down" : "pts"');
    expect(app).not.toContain('"form pts"');
  });

  test("what's new gains no card — polish only", () => {
    expect(read("whats-new.html")).not.toContain("v1.8.2");
  });
});
