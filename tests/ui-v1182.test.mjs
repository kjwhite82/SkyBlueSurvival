// v1.18.2 copy variants (Kevin, 31 Dec 2026): verdict templates
// repeated down the panel; "YES, CITY" unclear for non-Coventry.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RESULT_OUTCOME_LABELS, resultOutcomeLabel, sortRootingFixtures, weekendResultVerdict } from "../src/lib.ts";
import data from "../data.json";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const lib = readFileSync(join(root, "src/lib.ts"), "utf8");

describe("v1.18.2 verdict copy variants", () => {
  test("no YES, CITY label; GET IN / YES! instead", () => {
    expect(lib).not.toContain("Yes, City");
    expect(RESULT_OUTCOME_LABELS.helps).toContain("Get in");
    expect(RESULT_OUTCOME_LABELS.helps).toContain("Yes!");
    for (let i = 0; i < 20; i++) expect(resultOutcomeLabel("helps", i, 18)).not.toContain("City");
  });
  test("live panel: no identical adjacent verdict lines, deterministic", () => {
    const w = data.snapshot.weekend;
    const lines = sortRootingFixtures(w.fixtures, data.snapshot.table)
      .filter((f) => f.homeGoals != null)
      .map((f) => weekendResultVerdict(f, data.snapshot.table, w.cushionAfter, w.fixtures, w.cushionBefore));
    for (let i = 1; i < lines.length; i++) {
      // Template = line with team names stripped is hard; exact-line
      // and shared-prefix checks catch the robotic repeat Kevin saw.
      expect(lines[i]).not.toBe(lines[i - 1]);
      const prefix = (s) => s.replace(/^[A-Za-z ]+?(?= stay| get| jump| close| take| pull| drop)/, "X");
      expect(prefix(lines[i])).not.toBe(prefix(lines[i - 1]));
    }
    const again = sortRootingFixtures(w.fixtures, data.snapshot.table)
      .filter((f) => f.homeGoals != null)
      .map((f) => weekendResultVerdict(f, data.snapshot.table, w.cushionAfter, w.fixtures, w.cushionBefore));
    expect(again).toEqual(lines);
  });
  test("variants exist per outcome category", () => {
    for (const cat of ["draw", "below-none", "below-threat", "below-jump", "both-below", "both-threat"])
      expect(lib).toContain(`verdictVariant("${cat}"`);
  });
});
