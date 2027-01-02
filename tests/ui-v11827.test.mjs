// v1.18.27 (Kevin, 2 Jan 2027): every Stats column except Team
// sorts. Synthetic rows only; nothing asserts live figures.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sortStatsRows } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rows = [
  { team: "Club 11", pos: 11, played: 18, points: 25, xPts: 16.4, xG: 19.4, xGA: 33.5, diff: 8.6 },
  { team: "Club 12", pos: 12, played: 18, points: 24, xPts: 28.9, xG: 30.9, xGA: 23.7, diff: -4.9 },
  { team: "Coventry City", pos: 17, played: 18, points: 16, xPts: 19.1, xG: 23.2, xGA: 33.0, diff: -3.1 },
  { team: "Club 18", pos: 18, played: 18, points: 13, xPts: 22.8, xG: 25.5, xGA: 28.8, diff: -9.8 },
  { team: "Club 19", pos: 19, played: 18, points: 13, xPts: 15.8, xG: 20.0, xGA: 37.0, diff: -2.8 },
];
const teams = (sorted) => sorted.map((r) => r.team);

describe("v1.18.27 sortable Stats columns", () => {
  test("Pts, xPts, xG and Gap sort both ways", () => {
    expect(teams(sortStatsRows(rows, "points", "descending")))
      .toEqual(["Club 11", "Club 12", "Coventry City", "Club 18", "Club 19"]);
    expect(teams(sortStatsRows(rows, "points", "ascending")))
      .toEqual(["Club 18", "Club 19", "Coventry City", "Club 12", "Club 11"]);
    expect(teams(sortStatsRows(rows, "xPts", "descending")))
      .toEqual(["Club 12", "Club 18", "Coventry City", "Club 11", "Club 19"]);
    expect(teams(sortStatsRows(rows, "xPts", "ascending")))
      .toEqual(["Club 19", "Club 11", "Coventry City", "Club 18", "Club 12"]);
    expect(teams(sortStatsRows(rows, "xG", "descending")))
      .toEqual(["Club 12", "Club 18", "Coventry City", "Club 19", "Club 11"]);
    expect(teams(sortStatsRows(rows, "xG", "ascending")))
      .toEqual(["Club 11", "Club 19", "Coventry City", "Club 18", "Club 12"]);
    expect(teams(sortStatsRows(rows, "diff", "descending")))
      .toEqual(["Club 11", "Club 19", "Coventry City", "Club 12", "Club 18"]);
    expect(teams(sortStatsRows(rows, "diff", "ascending")))
      .toEqual(["Club 18", "Club 12", "Coventry City", "Club 19", "Club 11"]);
  });

  test("xGA sorts both ways; ties keep league position", () => {
    expect(teams(sortStatsRows(rows, "xGA", "ascending")))
      .toEqual(["Club 12", "Club 18", "Coventry City", "Club 11", "Club 19"]);
    expect(teams(sortStatsRows(rows, "xGA", "descending")))
      .toEqual(["Club 19", "Club 11", "Coventry City", "Club 18", "Club 12"]);
    // Club 18 and Club 19 both have 13 points: 18th stays above
    // 19th whichever way Pts is sorted.
    for (const direction of ["ascending", "descending"]) {
      const sorted = teams(sortStatsRows(rows, "points", direction));
      expect(sorted.indexOf("Club 18")).toBeLessThan(sorted.indexOf("Club 19"));
    }
  });

  test("sorting does not mutate the model rows", () => {
    const before = teams(rows);
    sortStatsRows(rows, "xPts", "descending");
    expect(teams(rows)).toEqual(before);
  });

  test("App: sort buttons on numeric columns only, aria-sort wired", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    for (const key of ["points", "xPts", "xG", "xGA", "diff"])
      expect(app).toContain(`key: "${key}"`);
    expect(app).toContain("data-stats-sort={column.key}");
    expect(app).toContain('aria-sort={active ? sort.direction : "none"}');
    // Visible label leads the accessible name (axe
    // label-content-name-mismatch caught Pts/xPts abbreviations).
    expect(app).toContain("aria-label={`${column.label}: sort by ${column.name}, ${direction}`}");
    expect(app).toContain("Tap to sort.");
    // Team header is plain text, never a sort button.
    expect(app).toContain('<th scope="col" className="px-2 py-2.5 sm:px-4">Team</th>');
    expect(app).not.toContain('key: "team"');
    // xGA first tap is low-to-high; the rest high-to-low.
    expect(app).toContain('key: "xGA", label: "xGA", name: "expected goals against", firstDirection: "ascending"');
  });
});
