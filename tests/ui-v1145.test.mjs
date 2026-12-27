// v1.14.5 (27 Dec 2026): round-complete Weekend E2E regression.
// When MW17 finished, the cushion line became "Three clear."
// (no "for now") and verdict labels render uppercase; the E2E
// checks must accept both or every completed round blocks publish.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { weekendCushionLine } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const e2e = readFileSync(join(root, "scripts/e2e-check.mjs"), "utf8");

describe("v1.14.5 round-complete weekend checks", () => {
  test("cushion line drops 'for now' once the round is complete", () => {
    expect(weekendCushionLine(3, 0)).toBe("Three clear.");
    expect(weekendCushionLine(3, 1)).toBe("Three clear for now · One game still to play.");
    expect(e2e).toContain("clear( for now)?");
  });

  test("verdict outcome labels match uppercase rendering", () => {
    expect(e2e).toContain("Nightmare|Ugh) ✗$/i");
    const labels = /^(Got it|Magic) ✓$|^(No disaster|Half a favour)$|^(Painful|Nightmare|Ugh) ✗$/i;
    for (const label of ["MAGIC ✓", "NO DISASTER", "HALF A FAVOUR", "PAINFUL ✗"])
      expect(labels.test(label)).toBe(true);
  });
});
