// v1.14.4 (27 Dec 2026): Weekend duplicate descriptions (Kevin
// screenshot) — Coventry/Man Utd cards showed generic "That hurts
// us." above WANTED · PAINFUL/NIGHTMARE labels because no verdict was
// stored. Verdicts must be specific: stored tails ("— hurts.") are
// cleaned, missing/generic lines derive from score + table.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanWeekendVerdict, weekendResultVerdict } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
const table = data.snapshot.table;
const fx = (home, away) =>
  data.snapshot.weekend.fixtures.find((f) => f.home === home && f.away === away);

describe("v1.14.4 weekend verdicts are specific, never duplicative", () => {
  test("current round: every played card has a specific line", () => {
    const cushion = data.snapshot.weekend.cushionAfter;
    expect(weekendResultVerdict(fx("Coventry City", "Chelsea"), table, cushion))
      .toBe("Chelsea too strong; cushion down to three.");
    expect(weekendResultVerdict(fx("Manchester United", "Nottingham Forest"), table, cushion))
      .toBe("United climb out, two behind us.");
    for (const f of data.snapshot.weekend.fixtures) {
      if (f.homeGoals == null) continue;
      const line = weekendResultVerdict(f, table, cushion);
      expect(line).not.toMatch(/^(that )?(helps|hurts)/i);
      expect(line).not.toMatch(/[—–-]\s*(helps|hurts)/i);
      expect(line.length).toBeGreaterThan(12);
    }
    // No two played cards share the same description.
    const lines = data.snapshot.weekend.fixtures
      .filter((f) => f.homeGoals != null)
      .map((f) => weekendResultVerdict(f, table, cushion));
    expect(new Set(lines).size).toBe(lines.length);
  });

  test("missing/generic verdicts derive from score + table", () => {
    const cov = { ...fx("Coventry City", "Chelsea") };
    delete cov.verdict;
    expect(weekendResultVerdict(cov, table, 3))
      .toBe("Chelsea too strong; cushion down to three.");
    const utd = { ...fx("Manchester United", "Nottingham Forest"), verdict: "That hurts us." };
    expect(weekendResultVerdict(utd, table, 3)).toBe("Man Utd 17th, two behind us.");
    const fulham = { ...fx("Fulham", "Brighton") };
    delete fulham.verdict;
    expect(weekendResultVerdict(fulham, table, 3)).toBe("Fulham 18th, three behind us.");
    const draw = { ...fx("Ipswich Town", "Brentford") };
    delete draw.verdict;
    expect(weekendResultVerdict(draw, table, 3)).toContain("Both drop two.");
    expect(cleanWeekendVerdict("Sunderland leapfrog us — hurts."))
      .toBe("Sunderland leapfrog us.");
    expect(cleanWeekendVerdict("That helps us.")).toBeNull();
  });

  test("derived verdict branches: ours win/draw, gaps, pending, no table", () => {
    const base = { date: "Sun 27 Dec", wanted: "home" };
    expect(weekendResultVerdict(
      { ...base, home: "Coventry City", away: "Chelsea", homeGoals: 2, awayGoals: 0 }, table, 6))
      .toBe("We take the points; 16th on 16.");
    expect(weekendResultVerdict(
      { ...base, home: "Chelsea", away: "Coventry City", homeGoals: 1, awayGoals: 1 }, table, 4))
      .toBe("A point apiece; 16th on 16.");
    expect(weekendResultVerdict(
      { ...base, home: "Coventry City", away: "Chelsea", homeGoals: 0, awayGoals: 1 }, table, null))
      .toBe("Chelsea too strong; 16th on 16.");
    expect(weekendResultVerdict(
      { ...base, home: "Crystal Palace", away: "Arsenal" }, table, 3)).toBe("Still to play.");
    // Winner ahead of us / level with us / unknown clubs.
    expect(weekendResultVerdict(
      { ...base, home: "Sunderland", away: "Everton", homeGoals: 1, awayGoals: 0, wanted: "away" }, table, 3))
      .toBe("Sunderland 15th, one ahead of us.");
    const levelTable = table.map((t) =>
      t.team === "Manchester United" ? { ...t, points: 16 } : t);
    expect(weekendResultVerdict(
      { ...base, home: "Manchester United", away: "Nottingham Forest", homeGoals: 2, awayGoals: 0, wanted: "away" },
      levelTable, 3)).toBe("Man Utd level with us, 17th.");
    expect(weekendResultVerdict(
      { ...base, home: "Unknown FC", away: "Other Town", homeGoals: 1, awayGoals: 0 }, table, 3))
      .toBe("Unknown FC take the points.");
    expect(weekendResultVerdict(
      { ...base, home: "Unknown FC", away: "Other Town", homeGoals: 0, awayGoals: 0 }, table, 3))
      .toBe("Both drop two.");
    expect(cleanWeekendVerdict(undefined)).toBeNull();
    expect(cleanWeekendVerdict("Spurs pull clear of us")).toBe("Spurs pull clear of us.");
  });

  test("App uses the specific verdict in both Weekend panels", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).not.toContain('"That hurts us."');
    expect(app).not.toContain('"That helps us."');
    expect(app.match(/weekendResultVerdict\(f, panelTable/g)).toHaveLength(2);
  });

  test("merge cleans generic/duplicative verdicts, validator fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "v1144-"));
    const incoming = structuredClone(data);
    for (const f of incoming.snapshot.weekend.fixtures) {
      if (f.home === "Coventry City") f.verdict = "That hurts us.";
      if (f.home === "Everton") f.verdict = "Sunderland leapfrog us — hurts.";
    }
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node",
      [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath],
      { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    const byHome = new Map(merged.snapshot.weekend.fixtures.map((f) => [f.home, f]));
    // Generic incoming falls back to the published specific line.
    expect(byHome.get("Coventry City").verdict)
      .toBe("Chelsea too strong; cushion down to three.");
    expect(byHome.get("Everton").verdict).toBe("Sunderland leapfrog us.");

    const bad = structuredClone(data);
    bad.snapshot.weekend.fixtures[0].verdict = "That hurts us.";
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node",
      [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
      { encoding: "utf8" })).toThrow(/verdict generic\/duplicative/);
  });
});
