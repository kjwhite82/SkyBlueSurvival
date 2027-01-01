// v1.18.15 (1 Jan 2027): Bookmakers % power de-vigging.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
describe("v1.18.15 bookmakers de-vigging", () => {
  test("methodology copy is honest and current", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("power de-vigging");
    expect(app).toContain("single book");
    expect(app).toContain("margin-adjusted estimate");
    expect(app).toContain("Man City legal risk");
    expect(app).not.toContain("best prices across books");
  });
  test("what's new card and prompt rule present", () => {
    expect(read("whats-new.html")).toContain("v1.18.15");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("never a best-price composite");
  });
});
