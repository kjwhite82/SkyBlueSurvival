import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
describe("UI17 Batch C", () => {
  test("Chance panel merged into hero, mood is a strip", () => {
    expect(app).not.toContain('id="chance"');
    expect(app).not.toContain('["Chance", "#chance"]');
    expect(app).toContain("data-mood-strip");
    expect(app).toContain("Why three numbers?");
  });
  test("mood chips one row on mobile (3-col grid, no wrap)", () => {
    expect(app).toContain('className="mt-2 grid w-full grid-cols-3 gap-1.5"');
    expect(app).not.toContain('flex flex-wrap items-center gap-1.5" role="group" aria-label="Opta mood snapshots"');
    expect(app).toContain('pt.label.replace(/^After /, "")');
  });
  test("mobile hero trimmed: tile fills large-screen only", () => {
    expect(app.match(/data-hero-fill className="mt-auto hidden[^"]*lg:block"/g)?.length).toBe(3);
  });
});
