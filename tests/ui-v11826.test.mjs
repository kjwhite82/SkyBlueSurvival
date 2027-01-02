// v1.18.26 (Kevin, 2 Jan 2027): Stats tile — bottom-half expected
// points (10 rows in data.stats, hide on any mismatch) — plus
// post-match xG on the hero match-stats line, Sky Blues first.
// Synthetic fixtures only: nothing here asserts live table values.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { matchStatsLine, statsTileModel } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// 20-club synthetic table: Sky Blues 17th, played 18, 16 points.
const table = Array.from({ length: 20 }, (_, i) => {
  const pos = i + 1;
  return {
    pos,
    team: pos === 17 ? "Coventry City" : `Club ${pos}`,
    played: 18,
    gf: 40 - pos, ga: 10 + pos,
    points: pos === 17 ? 16 : pos > 17 ? 31 - pos : 36 - pos,
  };
});
const statsRows = (covXPts = 19.4) => table
  .filter((t) => t.pos >= 11)
  .map((t) => ({
    team: t.team, played: t.played, points: t.points,
    xPts: t.team === "Coventry City" ? covXPts : t.points - 0.5,
    xG: 20.1, xGA: 24.2,
  }));
const panel = (rows = statsRows()) => ({
  source: "Example xG", sourceUrl: "https://example.com/xg",
  asOf: "2 January 2027", rows,
});
const snapWith = (stats) => ({ table, stats });

describe("v1.18.26 stats tile model", () => {
  test("bottom half only: 10 rows, pos order, gap, Sky Blues lines", () => {
    const shuffled = [...statsRows()].reverse();
    const model = statsTileModel(snapWith(panel(shuffled)));
    expect(model.rows).toHaveLength(10);
    expect(model.rows.map((r) => r.pos)).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    const cov = model.rows.find((r) => r.team === "Coventry City");
    expect(cov.diff).toBeCloseTo(-3.4);
    expect(model.lines[0]).toContain("Sky Blues' chances have been worth 19.4 points");
    expect(model.lines[0]).toContain("3.4 short of that mark");
    expect(model.lines.join(" ")).not.toMatch(/of the three|Coventry City/);
    expect(model.source).toBe("Example xG");
  });

  test("fair and ahead reads; threat below named, else nobody hiding", () => {
    expect(statsTileModel(snapWith(panel(statsRows(16.2)))).lines[0])
      .toContain("About fair");
    expect(statsTileModel(snapWith(panel(statsRows(13.0)))).lines[0])
      .toContain("3.0 more than that mark");
    // Best below (Club 18, xPts 12.5) is nowhere near 19.4: no threat.
    expect(statsTileModel(snapWith(panel())).lines[1])
      .toContain("No one below Sky Blues is hiding much");
    const threatRows = statsRows().map((r) =>
      r.team === "Club 18" ? { ...r, xPts: 22.0 } : r);
    expect(statsTileModel(snapWith(panel(threatRows))).lines[1])
      .toContain("Club 18 below are the warning");
  });

  test("hides on any mismatch or malformed panel", () => {
    const rows = statsRows();
    const cases = [
      undefined,
      panel(rows.slice(0, 9)), // 9 rows
      panel([...rows, { ...rows[0], team: "Club 10" }]), // 11 rows
      panel(rows.map((r, i) => (i === 0 ? rows[1] : r))), // duplicate
      // top-half club swapped in for a bottom-half club
      panel(rows.map((r) => (r.team === "Club 11"
        ? { team: "Club 10", played: 18, points: 30, xPts: 29, xG: 20, xGA: 20 } : r))),
      panel(rows.map((r) => (r.team === "Club 18" ? { ...r, played: 19 } : r))),
      panel(rows.map((r) => (r.team === "Club 18" ? { ...r, points: r.points + 1 } : r))),
      panel(rows.map((r) => (r.team === "Coventry City" ? { ...r, xG: -1 } : r))),
      panel(rows.map((r) => (r.team === "Coventry City" ? { ...r, xPts: 99 } : r))),
      { ...panel(), sourceUrl: "http://example.com/xg" },
      { ...panel(), source: " " },
    ];
    for (const stats of cases)
      expect(statsTileModel(snapWith(stats))).toBeNull();
    // Sky Blues climbed out of the bottom half: no tile.
    const climbed = table.map((t) =>
      t.team === "Coventry City" ? { ...t, pos: 10 }
        : t.pos === 10 ? { ...t, pos: 17 } : t);
    const bottomRows = climbed.filter((t) => t.pos >= 11).map((t) => ({
      team: t.team, played: t.played, points: t.points,
      xPts: t.points - 0.5, xG: 20.1, xGA: 24.2,
    }));
    expect(statsTileModel({ table: climbed, stats: panel(bottomRows) })).toBeNull();
  });

  test("App renders the tile from the model, fan names, no stale copy", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).toContain("data-stats-tile");
    expect(app).toContain("statsTileModel(snap)");
    expect(app).toContain("Stats: expected points");
    expect(app).toContain("fanTeamName(r.team)");
    expect(app).not.toContain("best numbers of the three");
  });
});

describe("v1.18.26 post-match xG line", () => {
  const base = {
    homePossession: 41, awayPossession: 59, homeShots: 12, awayShots: 15,
    homeShotsOnTarget: 4, awayShotsOnTarget: 6,
    source: "FotMob", asOf: "2027-01-02",
  };
  const fixture = (home, away, matchStats) => ({ home, away, date: "Sat 2 Jan", matchStats });

  test("xG appended Sky Blues first, home and away", () => {
    const xg = { homeXg: 1.24, awayXg: 0.87, xgSource: "FotMob" };
    expect(matchStatsLine(fixture("Coventry City", "Club 5", { ...base, ...xg })))
      .toBe("Possession 41–59%\nShots 12–15 · On target 4–6 · xG 1.24–0.87");
    expect(matchStatsLine(fixture("Club 5", "Coventry City", { ...base, ...xg })))
      .toBe("Possession 59–41%\nShots 15–12 · On target 6–4 · xG 0.87–1.24");
  });

  test("no xG, partial xG, insane xG or unsourced xG: core line only", () => {
    const core = "Possession 41–59%\nShots 12–15 · On target 4–6";
    const home = (m) => matchStatsLine(fixture("Coventry City", "Club 5", m));
    expect(home(base)).toBe(core);
    expect(home({ ...base, homeXg: 1.24, xgSource: "FotMob" })).toBe(core);
    expect(home({ ...base, homeXg: 99, awayXg: 0.87, xgSource: "FotMob" })).toBe(core);
    expect(home({ ...base, homeXg: 1.24, awayXg: 0.87 })).toBe(core);
    expect(home({ ...base, homeXg: 0, awayXg: 0, xgSource: "FotMob" }))
      .toContain("xG 0.00–0.00");
  });
});

describe("v1.18.26 validator + merge plumbing", () => {
  const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
  const dir = mkdtempSync(join(tmpdir(), "v11826-"));
  const write = (name, obj) => {
    const p = join(dir, name);
    writeFileSync(p, JSON.stringify(obj));
    return p;
  };
  const validate = (path) => spawnSync("node",
    [join(root, "scripts/validate-data.mjs"), path, join(root, "data.json"),
      "--allow-stale", "--allow-spread"], { encoding: "utf8" });
  // Panel derived from whatever the current bottom half is.
  const livePanel = () => panel(data.snapshot.table
    .filter((t) => t.pos >= 11)
    .map((t) => ({
      team: t.team, played: t.played, points: t.points,
      xPts: Math.max(0, t.points - 1), xG: t.played * 1.1, xGA: t.played * 1.3,
    })));
  const scoredFixture = (snap) => snap.weekend.fixtures
    .find((f) => Number.isInteger(f.homeGoals) && Number.isInteger(f.awayGoals));

  test("validator: sane panel + xG pass; bad shape/xG fail; mismatch warns", () => {
    const good = structuredClone(data);
    good.snapshot.stats = livePanel();
    const f = scoredFixture(good.snapshot);
    expect(f).toBeTruthy();
    f.matchStats = {
      homePossession: 41, awayPossession: 59, homeShots: 12, awayShots: 15,
      homeShotsOnTarget: 4, awayShotsOnTarget: 6,
      homeXg: 1.24, awayXg: 0.87, xgSource: "FotMob",
      source: "FotMob", asOf: "2027-01-02",
    };
    expect(validate(write("good.json", good)).status).toBe(0);

    const badRows = structuredClone(good);
    badRows.snapshot.stats.rows = badRows.snapshot.stats.rows.slice(0, 9);
    const badRowsRun = validate(write("bad-rows.json", badRows));
    expect(badRowsRun.status).toBe(1);
    expect(badRowsRun.stderr).toContain("stats panel invalid");

    const badXg = structuredClone(good);
    delete scoredFixture(badXg.snapshot).matchStats.awayXg;
    const badXgRun = validate(write("bad-xg.json", badXg));
    expect(badXgRun.status).toBe(1);
    expect(badXgRun.stderr).toContain("matchStats xG invalid");

    const lagging = structuredClone(good);
    lagging.snapshot.stats.rows[0].points += 1;
    const laggingRun = validate(write("lagging.json", lagging));
    expect(laggingRun.status).toBe(0); // hides, never blocks core
    expect(laggingRun.stderr).toContain("stats tile hidden");
  });

  test("merge: sane stats accepted, absent/malformed keeps published; matchStats xG preserved", () => {
    const merge = (inc, pub, name) => {
      const out = join(dir, name);
      const run = spawnSync("node",
        [join(root, "scripts/merge-snapshot.mjs"),
          write(`${name}.inc.json`, inc), write(`${name}.pub.json`, pub), out],
        { encoding: "utf8" });
      expect(run.status).toBe(0);
      return { merged: JSON.parse(readFileSync(out, "utf8")), report: JSON.parse(run.stdout) };
    };

    const withStats = structuredClone(data);
    withStats.snapshot.stats = livePanel();
    const accepted = merge(withStats, data, "accepted.json");
    expect(accepted.merged.snapshot.stats.rows).toHaveLength(10);
    expect(accepted.report.fieldsAccepted).toContain("stats");

    const kept = merge(data, withStats, "kept.json");
    expect(kept.merged.snapshot.stats.source).toBe(data.snapshot.stats?.source ?? "Example xG");

    const malformed = structuredClone(data);
    malformed.snapshot.stats = { ...livePanel(), rows: livePanel().rows.slice(0, 9) };
    const keptBad = merge(malformed, withStats, "kept-bad.json");
    expect(keptBad.merged.snapshot.stats.rows).toHaveLength(10);

    // Published matchStats (with xG) survives a refresh without it.
    const pubXg = structuredClone(data);
    const target = pubXg.snapshot.weekend.fixtures[0];
    target.matchStats = {
      homePossession: 41, awayPossession: 59, homeShots: 12, awayShots: 15,
      homeShotsOnTarget: 4, awayShotsOnTarget: 6,
      homeXg: 1.24, awayXg: 0.87, xgSource: "FotMob",
      source: "FotMob", asOf: "2027-01-02",
    };
    const incNoStats = structuredClone(pubXg);
    delete incNoStats.snapshot.weekend.fixtures[0].matchStats;
    const preserved = merge(incNoStats, pubXg, "preserved.json");
    const outFixture = preserved.merged.snapshot.weekend.fixtures
      .find((x) => x.home === target.home && x.away === target.away);
    expect(outFixture.matchStats.homeXg).toBe(1.24);
    expect(outFixture.matchStats.xgSource).toBe("FotMob");
  });
});
