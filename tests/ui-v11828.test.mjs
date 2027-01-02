// v1.18.28 (Kevin, 2 Jan 2027): actual GF/GA join the Stats
// tile on PC only, sortable like the rest. Synthetic rows only.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { sortStatsRows, statsTileModel } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rows = [
  { team: "Club 11", pos: 11, played: 18, points: 25, gf: 23, ga: 22, xPts: 16.4, xG: 19.4, xGA: 33.5, diff: 8.6 },
  { team: "Club 12", pos: 12, played: 18, points: 24, gf: 19, ga: 18, xPts: 28.9, xG: 30.9, xGA: 23.7, diff: -4.9 },
  { team: "Coventry City", pos: 17, played: 18, points: 16, gf: 19, ga: 40, xPts: 19.1, xG: 23.2, xGA: 33.0, diff: -3.1 },
  { team: "Club 18", pos: 18, played: 18, points: 13, gf: 16, ga: 29, xPts: 22.8, xG: 25.5, xGA: 28.8, diff: -9.8 },
];
const teams = (sorted) => sorted.map((r) => r.team);

describe("v1.18.28 GF/GA on Stats tile", () => {
  test("GF sorts both ways, ties keep league position", () => {
    expect(teams(sortStatsRows(rows, "gf", "descending")))
      .toEqual(["Club 11", "Club 12", "Coventry City", "Club 18"]);
    expect(teams(sortStatsRows(rows, "gf", "ascending")))
      .toEqual(["Club 18", "Club 12", "Coventry City", "Club 11"]);
  });

  test("GA sorts both ways", () => {
    expect(teams(sortStatsRows(rows, "ga", "ascending")))
      .toEqual(["Club 12", "Club 11", "Club 18", "Coventry City"]);
    expect(teams(sortStatsRows(rows, "ga", "descending")))
      .toEqual(["Coventry City", "Club 18", "Club 11", "Club 12"]);
  });

  test("model takes GF/GA from the live table, hides on bad figures", () => {
    const table = Array.from({ length: 20 }, (_, i) => {
      const pos = i + 1;
      return { pos, team: pos === 17 ? "Coventry City" : `Club ${pos}`,
        played: 18, points: pos === 17 ? 16 : 30 - pos,
        gf: 40 - pos, ga: 10 + pos };
    });
    const panel = { source: "Example xG", sourceUrl: "https://example.com/xg",
      asOf: "2 January 2027",
      rows: table.filter((t) => t.pos >= 11).map((t) => ({
        team: t.team, played: t.played, points: t.points,
        xPts: 15, xG: 20, xGA: 25 })) };
    const model = statsTileModel({ table, stats: panel });
    expect(model.rows.find((r) => r.team === "Coventry City"))
      .toMatchObject({ gf: 23, ga: 27 });
    const bad = structuredClone(table);
    bad[16].gf = -1;
    expect(statsTileModel({ table: bad, stats: panel })).toBeNull();
    const missing = structuredClone(table);
    delete missing[16].ga;
    expect(statsTileModel({ table: missing, stats: panel })).toBeNull();
  });

  test("App: GF/GA columns are PC-only, GA first tap low-to-high", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).toContain('key: "gf", label: "GF", name: "goals for", firstDirection: "descending", className: "hidden px-0.5 lg:table-cell lg:px-2"');
    expect(app).toContain('key: "ga", label: "GA", name: "goals against", firstDirection: "ascending", className: "hidden px-0.5 lg:table-cell lg:px-2"');
    expect(app).toContain('className="hidden px-1.5 py-3 text-right text-base lg:table-cell lg:px-2">{r.gf}');
    expect(app).toContain('className="hidden px-1.5 py-3 text-right text-base lg:table-cell lg:px-2">{r.ga}');
    // Column order pairs actual with expected: GF, xG, GA, xGA.
    const order = ['key: "gf"', 'key: "xG"', 'key: "ga"', 'key: "xGA"']
      .map((k) => app.indexOf(k));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
