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
// Synthetic MW17-shaped table/fixtures: the stored round flips to
// the next matchweek, so verdict expectations must not read it.
const table = [
  { team: "Sunderland", pos: 15, points: 17 },
  { team: "Coventry City", pos: 16, points: 16 },
  { team: "Manchester United", pos: 17, points: 14 },
  { team: "Fulham", pos: 18, points: 13 },
  { team: "Crystal Palace", pos: 19, points: 13 },
  { team: "Ipswich Town", pos: 20, points: 10 },
  { team: "Chelsea", pos: 5, points: 30 },
  { team: "Nottingham Forest", pos: 14, points: 18 },
  { team: "Brighton", pos: 10, points: 24 },
  { team: "Brentford", pos: 7, points: 27 },
  { team: "Arsenal", pos: 1, points: 40 },
  { team: "Everton", pos: 12, points: 21 },
];
const round = [
  { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", homeGoals: 1, awayGoals: 3, wanted: "home", verdict: "Chelsea too strong; cushion down to three." },
  { home: "Manchester United", away: "Nottingham Forest", date: "Sun 27 Dec", homeGoals: 2, awayGoals: 0, wanted: "away", verdict: "United climb out, two behind us." },
  { home: "Fulham", away: "Brighton", date: "Sat 26 Dec", homeGoals: 0, awayGoals: 4, wanted: "away" },
  { home: "Ipswich Town", away: "Brentford", date: "Sat 26 Dec", homeGoals: 0, awayGoals: 0, wanted: "away" },
];
const fx = (home, away) => round.find((f) => f.home === home && f.away === away);

describe("v1.14.4 weekend verdicts are specific, never duplicative", () => {
  test("current round: every played card has a specific line", () => {
    const cushion = 3;
    expect(weekendResultVerdict(fx("Coventry City", "Chelsea"), table, cushion))
      .toBe("Chelsea too strong; cushion down to three.");
    expect(weekendResultVerdict(fx("Manchester United", "Nottingham Forest"), table, cushion))
      .toBe("United climb out, two behind us.");
    for (const f of round) {
      if (f.homeGoals == null) continue;
      const line = weekendResultVerdict(f, table, cushion);
      expect(line).not.toMatch(/^(that )?(helps|hurts)/i);
      expect(line).not.toMatch(/[—–-]\s*(helps|hurts)/i);
      expect(line.length).toBeGreaterThan(12);
    }
    // No two played cards share the same description.
    const lines = round
      .filter((f) => f.homeGoals != null)
      .map((f) => weekendResultVerdict(f, table, cushion));
    expect(new Set(lines).size).toBe(lines.length);
    // Whatever round is stored, played cards stay specific.
    for (const f of data.snapshot.weekend.fixtures) {
      if (f.homeGoals == null) continue;
      const line = weekendResultVerdict(f, data.snapshot.table, data.snapshot.weekend.cushionAfter);
      expect(line).not.toMatch(/^(that )?(helps|hurts)/i);
      expect(line.length).toBeGreaterThan(12);
    }
  });

  test("missing/generic verdicts derive from score + table", () => {
    const cov = { ...fx("Coventry City", "Chelsea") };
    delete cov.verdict;
    expect(weekendResultVerdict(cov, table, 3))
      .toBe("Chelsea too strong. Cushion at three.");
    const utd = { ...fx("Manchester United", "Nottingham Forest"), verdict: "That hurts us." };
    expect(weekendResultVerdict(utd, table, 3)).toBe("Man Utd 17th, two behind us.");
    const fulham = { ...fx("Fulham", "Brighton") };
    delete fulham.verdict;
    expect(weekendResultVerdict(fulham, table, 3)).toBe("Fulham 18th, three behind us.");
    const draw = { ...fx("Ipswich Town", "Brentford") };
    delete draw.verdict;
    expect(weekendResultVerdict(draw, table, 3)).toMatch(/drop two|point each|Honours even|Stalemate/);
    expect(cleanWeekendVerdict("Sunderland leapfrog us — hurts."))
      .toBe("Sunderland leapfrog us.");
    expect(cleanWeekendVerdict("That helps us.")).toBeNull();
  });

  test("derived verdict branches: ours win/draw, gaps, pending, no table", () => {
    const base = { date: "Sun 27 Dec", wanted: "home" };
    expect(weekendResultVerdict(
      { ...base, home: "Coventry City", away: "Chelsea", homeGoals: 2, awayGoals: 0 }, table, 6))
      .toBe("We take the points. 16th on 16 points.");
    expect(weekendResultVerdict(
      { ...base, home: "Chelsea", away: "Coventry City", homeGoals: 1, awayGoals: 1 }, table, 4))
      .toBe("A point apiece. 16th on 16 points.");
    expect(weekendResultVerdict(
      { ...base, home: "Coventry City", away: "Chelsea", homeGoals: 0, awayGoals: 1 }, table, null))
      .toBe("Chelsea too strong. 16th on 16 points.");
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
      .toMatch(/^(Both drop two points\.|A point each|Honours even|Stalemate\.)/);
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
    // Synthetic published verdicts (30 Dec 2026): the stored round
    // flips, so which fixtures carry verdicts must not be assumed.
    const published = structuredClone(data);
    const covFixture = published.snapshot.weekend.fixtures
      .find((f) => f.home === "Coventry City" || f.away === "Coventry City");
    const otherFixture = published.snapshot.weekend.fixtures
      .find((f) => f !== covFixture);
    covFixture.verdict = "Specific published line for our game.";
    otherFixture.verdict = "Specific published line for theirs.";
    const incoming = structuredClone(published);
    for (const f of incoming.snapshot.weekend.fixtures) {
      if (f.home === covFixture.home && f.away === covFixture.away) f.verdict = "That hurts us.";
      if (f.home === otherFixture.home && f.away === otherFixture.away) f.verdict = "Sunderland leapfrog us — hurts.";
    }
    const incPath = join(dir, "inc.json"), pubPath = join(dir, "pub.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    writeFileSync(pubPath, JSON.stringify(published));
    execFileSync("node",
      [join(root, "scripts/merge-snapshot.mjs"), incPath, pubPath, outPath],
      { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    const byPair = new Map(merged.snapshot.weekend.fixtures
      .map((f) => [`${f.home}|${f.away}`, f]));
    // Generic incoming falls back to the published specific line.
    expect(byPair.get(`${covFixture.home}|${covFixture.away}`).verdict)
      .toBe("Specific published line for our game.");
    expect(byPair.get(`${otherFixture.home}|${otherFixture.away}`).verdict)
      .toBe("Sunderland leapfrog us.");

    const bad = structuredClone(data);
    bad.snapshot.weekend.fixtures[0].verdict = "That hurts us.";
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node",
      [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
      { encoding: "utf8" })).toThrow(/verdict generic\/duplicative/);
  });
});
