// v1.5.0 money+pressure Latest (Kevin, 24 Dec 2026)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
describe("ui v1.5.0 money pressure", () => {
  test("filters, pills, colours in App", () => {
    // Superseded v1.18.6 impact-first: money/pressure are internal
    // tags only, no filters/pills (Kevin, 31 Dec 2026).
    const app = read("src/App.tsx");
    for (const s of ['label: "£ Money"', 'label: "Pressure"', "data-tag-pill"]) expect(app).not.toContain(s);
    expect(app).not.toContain("Why Helps");
  });
  test("lib tags many, impact whitelist", () => {
    const lib = read("src/lib.ts");
    expect(lib).toContain("export function latestTags");
    expect(lib).toContain("dressing-room confidence");
  });
  test("seed tiles tagged, one impact each", () => {
    const data = JSON.parse(read("data.json"));
    const tagged = data.snapshot.latest.filter((u) => u.tags?.length);
    expect(tagged.length).toBeGreaterThanOrEqual(8);
    expect(tagged.some((u) => u.tags.includes("money") && u.category === "Club voice")).toBe(true);
    for (const u of tagged) expect(["helps", "hurts", "watch"]).toContain(u.impact);
  });
  test("refresh prompt carries rules", () => {
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    for (const s of ["Money + Pressure", "sell-before-buy", "tags stack"]) expect(prompt).toContain(s);
  });
});
