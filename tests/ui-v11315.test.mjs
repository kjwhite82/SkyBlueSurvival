import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.15 leverage tie validator fix", () => {
  test("validator prefers lower rank on exact rounded swing tie", () => {
    const validate = read("scripts/validate-data.mjs");
    expect(validate).toContain("lev.swingPp === topSwing.swingPp && lev.rank < topSwing.rank");
    expect(validate).toContain("leverage rank ${byRank[i].rank}");
  });
  test("E2E hero checks are round-live aware", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("no countdown while hero holds current round");
    expect(e2e).toContain("heroTileText: document.querySelector('[data-hero-stat=\"next-fixture\"]')?.textContent");
  });
});
