// v1.5.10 (Kevin, 24 Dec 2026): Weekend rank numbers on both
// faces; PROJECT.md benchmark rule for UI suggestions.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
describe("ui v1.5.10 weekend ranks + benchmark rule", () => {
  test("rank badge on rooting and verdict cards", () => {
    const app = read("src/App.tsx");
    expect((app.match(/data-weekend-rank/g) ?? []).length).toBe(2);
    expect(app).toContain("#{fi + 1}");
  });
  test("PROJECT.md: UI suggestions benchmarked vs quality sites", () => {
    expect(read("PROJECT.md")).toContain("benchmarked against quality sites");
  });
});
