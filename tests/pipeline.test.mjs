// Black-box tests for the publish pipeline scripts: merge, form xPts,
// leverage, validator, SEO bake. Each runs the real CLI on temp copies
// (workspace scratch — /tmp can be small/full on this machine).
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const scratch = join(root, "tests", ".tmp");
mkdirSync(scratch, { recursive: true });
let seq = 0;
function tmpData(mutator) {
  const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
  if (mutator) mutator(data);
  const path = join(scratch, `data-${seq++}.json`);
  writeFileSync(path, JSON.stringify(data, null, 2));
  return { path, data };
}
const run = (script, args, opts = {}) =>
  spawnSync("node", [join(root, "scripts", script), ...args], { encoding: "utf8", ...opts });
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

describe("validate-data gate", () => {
  test("current data passes against itself", () => {
    // --allow-stale: on a quiet day the hourly check finds nothing
    // material for 12h+, so status.asOf (honest last-change time)
    // ages past the strict limit without anything being wrong.
    // Strict staleness failure is covered in "provenance / stale
    // checks" below; data publishes stay strict via publish.mjs.
    const r = run("validate-data.mjs", [join(root, "data.json"), join(root, "data.json"), "--allow-stale", "--allow-spread"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("OK:");
  });
  test("exact rounded leverage tie at rank 1/2 passes regardless of fixture order", () => {
    const { path } = tmpData((d) => {
      const fixtures = d.snapshot.fixtures;
      const rank1 = fixtures.find((f) => f.leverage.rank === 1);
      const rank2 = fixtures.find((f) => f.leverage.rank === 2);
      // Reproduce 27 Dec 2026: Ipswich appeared before Fulham in
      // fixture order, both rounded to 21.6pp, Fulham rank 1 on the
      // unrounded swing and Ipswich rank 2. Validator must not pick
      // the first tied fixture and demand it be rank 1.
      const tied = fixtures.find((f) => f.leverage.rank === 3);
      expect(tied).toBeTruthy();
      // Put the tied fixture before rank 1 in fixture order (the
      // 27 Dec 2026 shape) whatever today's ranks happen to be, so
      // this test never depends on live leverage ordering.
      fixtures.splice(fixtures.indexOf(tied), 1);
      fixtures.splice(fixtures.indexOf(rank1), 0, tied);
      const oldRank = tied.leverage.rank;
      tied.leverage.rank = 2;
      rank2.leverage.rank = oldRank;
      for (const f of [tied, rank2]) {
        f.leverage.label = f.leverage.rank <= 5 ? "Season-defining swing"
          : f.leverage.rank <= 12 ? "Huge swing" : "Big swing";
      }
      const baseline = d.snapshot.leverageModel.baselineSurvivalPct;
      tied.leverage.swingPp = rank1.leverage.swingPp;
      tied.leverage.winSurvivalPct = Math.round(
        (tied.leverage.lossSurvivalPct + tied.leverage.swingPp) * 10,
      ) / 10;
      tied.leverage.drawSurvivalPct = Math.min(
        tied.leverage.winSurvivalPct,
        Math.max(tied.leverage.lossSurvivalPct, tied.leverage.drawSurvivalPct),
      );
      tied.leverage.winDeltaPp = Math.round((tied.leverage.winSurvivalPct - baseline) * 10) / 10;
      tied.leverage.drawDeltaPp = Math.round((tied.leverage.drawSurvivalPct - baseline) * 10) / 10;
    });
    const r = run("validate-data.mjs", [path, path, "--allow-stale", "--allow-spread"]);
    expect(r.stderr).not.toContain("biggest leverage swing");
    expect(r.status).toBe(0);
  });
  test("regressed played count fails closed", () => {
    const { path } = tmpData((d) => { d.snapshot.table[0].played -= 1; d.snapshot.table[0].won -= 1; });
    const r = run("validate-data.mjs", [path, join(root, "data.json")]);
    expect(r.status).toBe(1);
  });
  test("refresh prompt treats provisional FPL full-times as finished", () => {
    const prompt = readFileSync(join(root, "docs/LATEST-PANEL-REFRESH-PROMPT.md"), "utf8");
    expect(prompt).toContain("finished_provisional: true");
    expect(prompt).toContain("never wait for `finished` alone");
  });
  test("played spread fails without --allow-spread", () => {
    const { path } = tmpData((d) => {
      // Normalise first: live data may already carry a legitimate
      // spread 1 mid-round (MW19, 1 Jan 2027: Leeds/Everton on 19,
      // the rest on 18), and decrementing from there made spread 2.
      const maxPlayed = Math.max(...d.snapshot.table.map((x) => x.played));
      for (const x of d.snapshot.table) {
        const diff = maxPlayed - x.played;
        x.played += diff; x.lost += diff; // arithmetic stays valid
      }
      const t = d.snapshot.table.find((x) => x.lost > 0);
      t.played -= 1; t.lost -= 1; // arithmetic stays valid, spread = 1
      // A genuinely in-progress round legitimately allows spread 1;
      // settle BOTH rounds so this test isolates the no-flag failure.
      // Settling only weekend.fixtures broke once weekend.next kicked
      // off (MW19, Leeds v Everton 20:00 1 Jan 2027): the 20:45
      // publish data had checkedAt inside the next-round window, the
      // validator rightly allowed spread 1, and this test blocked
      // the publish gate.
      const rounds = [d.snapshot.weekend.fixtures,
        d.snapshot.weekend.next?.fixtures ?? []];
      for (const fixtures of rounds) {
        for (const f of fixtures) {
          f.homeGoals ??= 0; f.awayGoals ??= 0;
          f.homeScore ??= f.homeGoals; f.awayScore ??= f.awayGoals;
        }
      }
    });
    const r = run("validate-data.mjs", [path]);
    expect(r.stderr).toContain("played spread is 1");
    expect(r.status).toBe(1);
  });
  test("played spread 1 passes while weekend.next round window is open", () => {
    const { path } = tmpData((d) => {
      // Relative to the live table (30 Dec 2026: hard-coded MW17/18
      // targets broke once Coventry played 18 and fixtures shrank).
      // Coventry played stays live so fixture count stays valid;
      // two other clubs sit one game behind for a spread of 1.
      const cov = d.snapshot.table.find((x) => x.team === "Coventry City");
      let behind = 0;
      for (const t of d.snapshot.table) {
        const target = t.team !== "Coventry City" && behind < 2 && t.lost > 0
          ? (behind++, cov.played - 1) : cov.played;
        t.lost += target - t.played; t.played = target;
      }
      // Settling a pending fixture here makes its stored rooting
      // pick a played-fixture claim, and the derived pick moves
      // with the live table (Man City v Spurs, 2 Jan 2027: Spurs
      // eight clear, derived "none" vs stored "home"). Drop the
      // pick on fixtures this test settles; this test is about
      // the played spread, not rooting.
      for (const f of d.snapshot.weekend.fixtures) {
        if (f.homeGoals == null || f.awayGoals == null) delete f.wanted;
        f.homeGoals ??= 0; f.awayGoals ??= 0;
      }
      d.snapshot.weekend.matchweek = cov.played;
      const now = Date.now();
      const label = d.snapshot.weekend.fixtures[0];
      d.snapshot.weekend.next = { matchweek: cov.played + 1, fixtures: [
        { home: label.home, away: label.away, date: label.date, kickoff: label.kickoff,
          kickoffAt: new Date(now - 3_600_000).toISOString(), wanted: "away" },
        { home: "Coventry City", away: d.snapshot.table.find((x) => x.team !== "Coventry City").team, date: label.date, kickoff: label.kickoff,
          kickoffAt: new Date(now + 3_600_000).toISOString(), wanted: "home" },
      ] };
      // Pin both status times inside the next-round window: pinning
      // checkedAt alone breaks once live status.asOf (last material
      // change) advances past it (22:45 publish, 29 Dec 2026).
      d.status.checkedAt = new Date(now).toISOString();
      d.status.asOf = d.status.checkedAt;
      d.snapshot.provenance.mergedAt = d.status.checkedAt;
    });
    const r = run("validate-data.mjs", [path, path, "--allow-stale"]);
    expect(r.status).toBe(0);
  });
  test("stripped kick-off fails", () => {
    const { path } = tmpData((d) => { delete d.snapshot.fixtures[0].kickoff; });
    const r = run("validate-data.mjs", [path, join(root, "data.json")]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("kick-off stripped");
  });
  test("non-https source URL fails (security)", () => {
    const { path } = tmpData((d) => { d.snapshot.updates[0].sourceUrl = "javascript:alert(1)"; });
    const r = run("validate-data.mjs", [path]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("not https");
  });
  test("pundits stripped or over cap fails", () => {
    const stripped = tmpData((d) => { d.snapshot.pundits = []; });
    expect(run("validate-data.mjs", [stripped.path, join(root, "data.json")]).status).toBe(1);
    const over = tmpData((d) => {
      d.snapshot.pundits = Array.from({ length: 101 }, (_, i) =>
        ({ ...d.snapshot.pundits[0], pundit: `Pundit ${i}` }));
    });
    expect(run("validate-data.mjs", [over.path]).status).toBe(1);
  });
  test("bad JSON and missing arg fail", () => {
    const bad = join(scratch, "bad.json");
    writeFileSync(bad, "{nope");
    expect(run("validate-data.mjs", [bad]).status).toBe(1);
    expect(run("validate-data.mjs", []).status).toBe(2);
  });
});

describe("merge-snapshot monotonicity", () => {
  test("regressed core rejected, editorial still merges", () => {
    const incoming = tmpData((d) => {
      const villa = d.snapshot.table.find((x) => x.team === "Aston Villa");
      villa.played -= 1; villa.won -= 1; villa.points -= 3; villa.gf -= 2; villa.gd -= 2;
      d.snapshot.updates = [{ date: "22 Dec 2026", headline: "Fresh editorial story for merge test",
        detail: "x", impact: "watch", category: "News", sourceLabel: "BBC",
        sourceUrl: "https://example.com/fresh" }, ...d.snapshot.updates];
    });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.coreAccepted).toBe(false);
    const merged = readJson(out);
    const published = readJson(join(root, "data.json"));
    expect(merged.snapshot.table).toEqual(published.snapshot.table); // last good core kept
    expect(merged.snapshot.updates.some((u) => u.headline.includes("Fresh editorial"))).toBe(true);
  });
  test("valid advance accepted; pundits preserved when omitted", () => {
    const incoming = tmpData((d) => { delete d.snapshot.pundits; });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).coreAccepted).toBe(true);
    expect(readJson(out).snapshot.pundits.length).toBeGreaterThan(0);
  });
  test("incoming round promotes once Coventry have played it, even with a late fixture pending", () => {
    // 30 Dec 2026: Coventry's MW18 result was in but Ipswich v
    // Chelsea (20:15) was still pending, so merge wrapped MW18 as
    // weekend.next, weekend stayed MW17 behind Coventry played 18,
    // and validation blocked the 21:45 publish. Relative to the
    // live table so the test survives the season moving on.
    const published = tmpData((d) => {
      const cov = d.snapshot.table.find((x) => x.team === "Coventry City");
      const others = d.snapshot.table.filter((x) => x.team !== "Coventry City");
      d.snapshot.weekend = { matchweek: cov.played - 1, fixtures: [
        { home: "Coventry City", away: others[0].team, date: "Sat 1 Jan", kickoff: "15:00",
          wanted: "home", homeGoals: 0, awayGoals: 0 },
      ] };
    });
    const incoming = tmpData((d) => {
      const cov = d.snapshot.table.find((x) => x.team === "Coventry City");
      const others = d.snapshot.table.filter((x) => x.team !== "Coventry City");
      d.snapshot.weekend = { matchweek: cov.played, fixtures: [
        { home: "Coventry City", away: others[0].team, date: "Wed 30 Dec", kickoff: "19:30",
          wanted: "home", homeGoals: 1, awayGoals: 3 },
        { home: others[1].team, away: others[2].team, date: "Wed 30 Dec", kickoff: "20:15",
          wanted: "draw" },
      ] };
    });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, published.path, out]);
    expect(r.status).toBe(0);
    const merged = readJson(out);
    const cov = merged.snapshot.table.find((x) => x.team === "Coventry City");
    expect(merged.snapshot.weekend.matchweek).toBe(cov.played);
    expect(merged.snapshot.weekend.fixtures[0].homeGoals).toBe(1);
  });
  test("quiet merge advances checkedAt, preserves last change; material merge advances both", () => {
    const published = readJson(join(root, "data.json"));
    const quiet = tmpData((d) => {
      d.status = { ...d.status, asOf: new Date().toISOString(), attemptedAt: new Date().toISOString() };
      d.snapshot.asOf = "27 December 2026";
    });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [quiet.path, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    const merged = readJson(out);
    expect(report.materialChanged).toBe(false);
    expect(merged.status.asOf).toBe(published.status.asOf);
    expect(Date.parse(merged.status.checkedAt)).toBeGreaterThan(Date.parse(published.status.checkedAt ?? published.status.asOf));
    expect(run("validate-data.mjs", [out, join(root, "data.json"), "--allow-spread"]).status).toBe(0);

    const material = tmpData((d) => {
      d.snapshot.updates = [{ date: "27 Dec 2026", headline: "Material checkedAt merge story",
        detail: "x", impact: "watch", category: "News", sourceLabel: "BBC",
        sourceUrl: "https://example.com/material" }, ...d.snapshot.updates];
      d.status = { ...d.status, asOf: new Date().toISOString(), attemptedAt: new Date().toISOString() };
    });
    const out2 = join(scratch, `merged-${seq++}.json`);
    const r2 = run("merge-snapshot.mjs", [material.path, join(root, "data.json"), out2]);
    expect(r2.status).toBe(0);
    expect(JSON.parse(r2.stdout).materialChanged).toBe(true);
    expect(Date.parse(readJson(out2).status.asOf)).toBeGreaterThan(Date.parse(published.status.asOf));
  });
  test("pundit cap 30 and dedupe on merge", () => {
    const incoming = tmpData((d) => {
      d.snapshot.pundits = Array.from({ length: 135 }, (_, i) =>
        ({ ...d.snapshot.pundits[0], pundit: `New Pundit ${i}`, sortDate: "2026-12-22" }));
    });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    expect(readJson(out).snapshot.pundits.length).toBe(30);
  });
  test("overlong pundit kicker/background never blocks merge (26 Dec 2026 Space tags)", () => {
    // Space re-sent Mick Brown / Stuart Pearce / Micah Richards takes
    // with kickers over 24 chars; published data had shortened tags.
    // Merge must keep the published tag, and shorten a brand-new
    // overlong tag at a word boundary, so validation passes.
    const published = readJson(join(root, "data.json"));
    const existing = published.snapshot.pundits[0];
    const incoming = tmpData((d) => {
      d.snapshot.pundits = [
        { ...existing, kicker: "A very long kicker that will not fit", background: "An equally long background tag here" },
        { ...existing, pundit: "Brand New Pundit", sourceUrl: "https://example.com/new-pundit",
          kicker: "Writing Coventry off completely now", background: "Former Premier League manager" },
      ];
    });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    const merged = readJson(out);
    for (const p of merged.snapshot.pundits) {
      expect((p.kicker ?? "").length).toBeLessThanOrEqual(24);
      expect((p.background ?? "").length).toBeLessThanOrEqual(24);
    }
    const kept = merged.snapshot.pundits.find((p) => p.pundit === existing.pundit && p.sourceUrl === existing.sourceUrl);
    expect(kept.kicker).toBe(existing.kicker);
    const fresh = merged.snapshot.pundits.find((p) => p.pundit === "Brand New Pundit");
    expect(fresh.kicker).toBe("Writing Coventry off");
    expect(run("validate-data.mjs", [out, join(root, "data.json"), "--allow-stale", "--allow-spread"]).status).toBe(0);
  });
  test("editorial source labels normalised to plain outlet on merge", () => {
    const incoming = tmpData((d) => {
      d.snapshot.latest = [{ date: "30 Dec 2026", headline: "Source label merge test story",
        detail: "x", impact: "watch", category: "Transfer rumour",
        sourceLabel: "EPL News reporting Sky Sports News, 30 Dec 2026",
        sourceUrl: "https://example.com/source-label" }, ...d.snapshot.latest];
    });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    const merged = readJson(out);
    const item = merged.snapshot.latest.find((u) => u.headline.includes("Source label merge"));
    expect(item.sourceLabel).toBe("EPL News");
    // No stored label anywhere keeps syndication clutter or a date.
    for (const field of ["latest", "updates", "tracker"])
      for (const u of merged.snapshot[field])
        expect(u.sourceLabel).not.toMatch(/\b(reporting|citing|via)\b|,\s*\d{1,2}\s+\w{3,9}\s+\d{4}$/i);
  });
  test("same suspension told twice dedupes on merge (Kelleher, 23 Dec 2026)", () => {
    const dup = [
      { date: "20 Dec 2026", headline: "Kelleher banned at Ipswich", impact: "hurts",
        category: "Suspension", sourceLabel: "Last Man Standing HQ",
        detail: "Kelleher banned at Ipswich. Edge to side below us.",
        sourceUrl: "https://example.com/kelleher-a" },
      { date: "19 Dec 2026", headline: "Kelleher suspended for Brentford", impact: "hurts",
        category: "Suspension", sourceLabel: "The Precedent",
        detail: "Kelleher sent off, misses Ipswich trip. Hurts us.",
        sourceUrl: "https://example.com/kelleher-b" },
    ];
    const incoming = tmpData((d) => { d.snapshot.latest = [...dup, ...d.snapshot.latest]; });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    const merged = readJson(out);
    for (const field of ["latest", "tracker"])
      expect(merged.snapshot[field].filter((u) => u.headline.includes("Kelleher"))).toHaveLength(1);
  });
  test("Garner/Mateta duplicates dedupe on merge, validator fails stored duplicates", () => {
    const dup = [
      { date: "22 Dec 2026", headline: "Garner suspended v Sunderland", impact: "hurts",
        category: "Suspension", sourceLabel: "The Precedent",
        detail: "Garner misses Everton v Sunderland on Boxing Day.",
        sourceUrl: "https://example.com/garner-a" },
      { date: "20 Dec 2026", headline: "James Garner suspended for Everton", impact: "helps",
        category: "Suspension", sourceLabel: "FPL Cat",
        detail: "Garner banned until 29 Dec, misses Sunderland.",
        sourceUrl: "https://example.com/garner-b" },
      { date: "20 Dec 2026", headline: "Everton lose Garner to ban", impact: "hurts",
        category: "Suspension", sourceLabel: "Last Man Standing HQ",
        detail: "Garner out v Sunderland Boxing Day.",
        sourceUrl: "https://example.com/garner-c" },
      { date: "20 Dec 2026", headline: "Mateta doubtful for Palace", impact: "watch",
        category: "Injury", sourceLabel: "FPL Cat",
        detail: "Mateta doubtful, thigh problem.",
        sourceUrl: "https://example.com/mateta-a" },
      { date: "20 Dec 2026", headline: "Palace sweat on Mateta", impact: "watch",
        category: "Injury", sourceLabel: "SoccerNews",
        detail: "Mateta racing to face Arsenal Sunday.",
        sourceUrl: "https://example.com/mateta-b" },
    ];
    const incoming = tmpData((d) => { d.snapshot.latest = [...dup, ...d.snapshot.latest]; });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    const merged = readJson(out);
    expect(merged.snapshot.latest.filter((u) => u.headline.includes("Garner"))).toHaveLength(1);
    expect(merged.snapshot.latest.filter((u) => u.headline.includes("Mateta")
      && u.category === "Injury")).toHaveLength(1);
    // Validator fails closed if duplicates reach storage anyway.
    const stored = tmpData((d) => { d.snapshot.latest = [...dup, ...d.snapshot.latest]; });
    const r = run("validate-data.mjs", [stored.path, join(root, "data.json"), "--allow-stale"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("latest duplicate story");
  });
  test("normalised incoming categories dedupe vs legacy stored, removals survive (1 Jan 2027)", () => {
    // Published carries legacy labels + a manual recategorisation;
    // incoming Space copy carries normalised labels for same stories,
    // plus a stale unseen item that was manually removed.
    const published = tmpData((d) => {
      d.snapshot.latest = [
        { date: "31 Dec 2026", headline: "Zebedee banned at Ipswich", impact: "helps",
          category: "Suspension", sourceLabel: "Test",
          detail: "Zebedee banned at Ipswich. Edge to side below us.",
          sourceUrl: "https://example.com/zeb-a" },
        { date: "31 Dec 2026", headline: "Palace sweat on Zebedee", impact: "watch",
          category: "Injury", sourceLabel: "Test", tags: ["injury"],
          detail: "Zebedee racing to face Arsenal Sunday.",
          sourceUrl: "https://example.com/zeb-b" },
        { date: "31 Dec 2026", headline: "Everton odds cut for the drop", impact: "helps",
          category: "Odds move", sourceLabel: "Test",
          detail: "Bookies cut Everton to 4/6 for relegation.",
          sourceUrl: "https://example.com/zeb-c" },
        { date: "31 Dec 2026", headline: "Manual correction headline", impact: "watch",
          category: "Contract", sourceLabel: "Test",
          detail: "Manually recategorised; Space copy says Transfer.",
          sourceUrl: "https://example.com/zeb-d" },
      ];
      d.snapshot.updates = []; d.snapshot.tracker = [];
    });
    const incoming = tmpData((d) => {
      d.snapshot.asOf = "2027-01-01T06:30:00.000Z";
      d.snapshot.latest = [
        { date: "31 Dec 2026", headline: "Zebedee suspended for Brentford", impact: "helps",
          category: "Team news", sourceLabel: "Test",
          detail: "Zebedee sent off, misses Ipswich trip.",
          sourceUrl: "https://example.com/zeb-a2" },
        { date: "31 Dec 2026", headline: "Zebedee doubtful for Palace", impact: "watch",
          category: "Team news", sourceLabel: "Test",
          detail: "Zebedee doubtful, thigh problem.",
          sourceUrl: "https://example.com/zeb-b2" },
        { date: "31 Dec 2026", headline: "Everton relegation odds shorten", impact: "helps",
          category: "Result / odds", sourceLabel: "Test",
          detail: "Everton odds shorten to 4/6 for the drop.",
          sourceUrl: "https://example.com/zeb-c2" },
        { date: "31 Dec 2026", headline: "Manual correction headline", impact: "watch",
          category: "Transfer", sourceLabel: "Test",
          detail: "Manually recategorised; Space copy says Transfer.",
          sourceUrl: "https://example.com/zeb-d" },
        { date: "19 Dec 2026", headline: "Stale removed story resurfaces", impact: "watch",
          category: "Contract", sourceLabel: "Test",
          detail: "Manually removed; stored Space copy only.",
          sourceUrl: "https://example.com/zeb-e" },
      ];
      d.snapshot.updates = []; d.snapshot.tracker = [];
    });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, published.path, out]).status).toBe(0);
    const merged = readJson(out);
    const latest = merged.snapshot.latest;
    expect(latest.filter((u) => u.headline.includes("Zebedee"))).toHaveLength(2);
    expect(latest.filter((u) => /Everton.*odds/i.test(u.headline))).toHaveLength(1);
    expect(latest.find((u) => u.headline === "Manual correction headline").category).toBe("Contract");
    expect(latest.some((u) => u.headline.includes("Stale removed"))).toBe(false);
    // Validator agrees normalised duplicates are duplicates.
    const stored = tmpData((d) => {
      d.snapshot.latest = [
        { date: "31 Dec 2026", headline: "Zebedee banned at Ipswich", impact: "helps",
          category: "Suspension", sourceLabel: "Test",
          detail: "Zebedee banned at Ipswich. Edge to side below us.",
          sourceUrl: "https://example.com/zeb-a" },
        { date: "31 Dec 2026", headline: "Zebedee suspended for Brentford", impact: "helps",
          category: "Team news", sourceLabel: "Test",
          detail: "Zebedee sent off, misses Ipswich trip.",
          sourceUrl: "https://example.com/zeb-a2" },
      ];
    });
    const r = run("validate-data.mjs", [stored.path, join(root, "data.json"), "--allow-stale"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("latest duplicate story");
  });
  test("kick-offs preserved when incoming omits them", () => {
    const incoming = tmpData((d) => { for (const f of d.snapshot.fixtures) delete f.kickoff; });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    const merged = readJson(out);
    const published = readJson(join(root, "data.json"));
    const pubK = new Map(published.snapshot.fixtures.filter((f) => f.kickoff).map((f) => [f.matchweek, f.kickoff]));
    for (const f of merged.snapshot.fixtures)
      if (pubK.has(f.matchweek)) expect(f.kickoff).toBe(pubK.get(f.matchweek));
  });
});

describe("kick-off guard (verified Dec-Feb, March 2027 onwards date-only)", () => {
  const marchFixture = (d) => d.snapshot.fixtures.find((f) => / Mar$/.test(f.date));
  const febFixture = (d) => d.snapshot.fixtures.find((f) => / Feb$/.test(f.date) && f.kickoff);

  test("validator fails a changed verified kick-off, even with --allow-stale", () => {
    const { path } = tmpData((d) => { d.snapshot.fixtures[0].kickoff = "17:30"; });
    const r = run("validate-data.mjs", [path, join(root, "data.json"), "--allow-stale"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("verified kick-off changed");
  });
  test("validator fails a new March onwards kick-off, with or without published", () => {
    const { path } = tmpData((d) => { marchFixture(d).kickoff = "15:00"; });
    for (const args of [[path, join(root, "data.json")], [path]]) {
      const r = run("validate-data.mjs", [...args, "--allow-stale"]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("March 2027 onwards");
    }
    // Relabelling the season/date cannot smuggle it past the cutoff.
    const relabelled = tmpData((d) => {
      d.snapshot.season = "2020/21 Premier League";
      marchFixture(d).date = "Wed 3 Mar";
      marchFixture(d).kickoff = "15:00";
    });
    expect(run("validate-data.mjs", [relabelled.path, "--allow-stale"]).status).toBe(1);
    // Nor can moving a March fixture's date into February.
    const moved = tmpData((d) => {
      const f = marchFixture(d);
      f.date = "Wed 24 Feb";
      f.kickoff = "19:45";
    });
    const r = run("validate-data.mjs", [moved.path, join(root, "data.json"), "--allow-stale"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("changed fixture date");
  });
  test("validator accepts a legitimate new Feb kick-off", () => {
    const published = tmpData((d) => { delete febFixture(d).kickoff; });
    const candidate = tmpData();
    const r = run("validate-data.mjs", [candidate.path, published.path, "--allow-stale", "--allow-spread"]);
    expect(r.status).toBe(0);
  });
  test("merge preserves a changed verified kick-off and reports it", () => {
    const incoming = tmpData((d) => { d.snapshot.fixtures[0].kickoff = "17:30"; });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.kickoffWarnings.join(" ")).toContain("published time preserved");
    expect(report.kickoffGuard.preserved).toHaveLength(1);
    expect(report.kickoffGuard.preserved[0].reason).toBe("changed-verified-kickoff");
    const published = readJson(join(root, "data.json"));
    expect(readJson(out).snapshot.fixtures[0].kickoff)
      .toBe(published.snapshot.fixtures[0].kickoff);
  });
  test("merge strips a new March onwards kick-off and reports it", () => {
    const incoming = tmpData((d) => { marchFixture(d).kickoff = "15:00"; });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.kickoffGuard.rejected).toHaveLength(1);
    expect(report.kickoffGuard.rejected[0].reason).toBe("march-onwards-kickoff");
    expect(report.warnings.join(" ")).toContain("date-only until TV picks");
    const mergedMarch = readJson(out).snapshot.fixtures.find((f) => / Mar$/.test(f.date));
    expect(mergedMarch.kickoff).toBeUndefined();
  });
  test("merge accepts a legitimate new Feb kick-off", () => {
    const published = tmpData((d) => { delete febFixture(d).kickoff; });
    const incoming = tmpData();
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, published.path, out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.kickoffWarnings).toEqual([]);
    expect(report.kickoffGuard.acceptedNew).toHaveLength(1);
    expect(report.kickoffGuard.acceptedNew[0].kickoff).toBe(febFixture(incoming.data).kickoff);
    expect(readJson(out).snapshot.fixtures.find((f) => / Feb$/.test(f.date) && f.kickoff)).toBeTruthy();
  });
  test("merge strips a March weekend kick-off with no published counterpart", () => {
    const published = tmpData((d) => { delete d.snapshot.weekend; });
    const incoming = tmpData((d) => {
      d.snapshot.weekend.fixtures[0].date = "Sat 6 Mar 2027";
      d.snapshot.weekend.fixtures[0].kickoff = "15:00";
    });
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, published.path, out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.kickoffGuard.rejected.some((x) => x.scope === "weekend")).toBe(true);
    expect(readJson(out).snapshot.weekend.fixtures[0].kickoff).toBeUndefined();
  });
});

describe("provenance / stale checks", () => {
  // Re-date a candidate to today so strict-mode staleness assertions do
  // not depend on how old the committed data.json has become.
  const fmt = (t) => new Date(t).toLocaleDateString("en-GB",
    { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const freshen = (d, optaAgeDays = 0, editorialAgeDays = 0) => {
    const now = Date.now();
    d.snapshot.asOf = fmt(now);
    d.status.asOf = new Date(now).toISOString();
    d.status.checkedAt = new Date(now).toISOString();
    d.snapshot.odds.asOf = fmt(now);
    d.snapshot.marketStrengthAsOf = fmt(now);
    d.snapshot.optaAsOf = fmt(now - optaAgeDays * 86400e3);
    // Stagger editorial dates (newest = editorialAgeDays old) so
    // freshening does not collapse distinct stories onto one day
    // and trip the duplicate-story validator.
    [...(d.snapshot.latest ?? []), ...d.snapshot.updates, ...d.snapshot.tracker]
      .forEach((i, idx) => { i.date = fmt(now - (editorialAgeDays + idx) * 86400e3); });
  };
  test("stale Opta asOf fails, --allow-stale downgrades to a warning", () => {
    const { path } = tmpData((d) => freshen(d, 30));
    const strict = run("validate-data.mjs", [path, path]);
    expect(strict.status).toBe(1);
    expect(strict.stderr).toContain("Opta as of");
    expect(strict.stderr).toContain("over 14 days");
    const relaxed = run("validate-data.mjs", [path, path, "--allow-stale", "--allow-spread"]);
    expect(relaxed.status).toBe(0);
    expect(relaxed.stderr).toContain("--allow-stale: warning only");
    const fresh = tmpData((d) => freshen(d));
    const r = run("validate-data.mjs", [fresh.path, join(root, "data.json"), "--allow-spread"]);
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain("optaAsOf missing");
    expect(r.stdout).toContain("optaAsOf");
  });
  test("editorial newest date lagging the snapshot fails closed", () => {
    const { path } = tmpData((d) => freshen(d, 0, 30));
    const strict = run("validate-data.mjs", [path, join(root, "data.json")]);
    expect(strict.status).toBe(1);
    expect(strict.stderr).toContain("newest editorial item");
    const relaxed = run("validate-data.mjs", [path, join(root, "data.json"), "--allow-stale", "--allow-spread"]);
    expect(relaxed.status).toBe(0); // downgraded, but visible
    expect(relaxed.stderr).toContain("--allow-stale: warning only");
  });
  test("editorial stale alert fires when newest Latest over 36h old (29 Dec incident)", () => {
    const stale = tmpData((d) => freshen(d, 0, 3));
    const r = run("validate-data.mjs", [stale.path, join(root, "data.json"), "--allow-spread"]);
    expect(r.stderr).toContain("EDITORIAL STALE ALERT");
    const fresh = tmpData((d) => freshen(d, 0, 1));
    const r2 = run("validate-data.mjs", [fresh.path, join(root, "data.json"), "--allow-spread"]);
    expect(r2.stderr).not.toContain("EDITORIAL STALE ALERT");
  });
  test("pundits stale alert fires when newest take over 72h old (Warnock miss)", () => {
    const stale = tmpData((d) => {
      freshen(d);
      const old = Date.now() - 5 * 86400e3;
      d.snapshot.pundits.forEach((p, idx) => {
        const t = new Date(old - idx * 86400e3);
        p.date = fmt(t.getTime()); p.sortDate = t.toISOString().slice(0, 10);
      });
    });
    const r = run("validate-data.mjs", [stale.path, join(root, "data.json"), "--allow-spread"]);
    expect(r.stderr).toContain("PUNDITS STALE ALERT");
    const fresh = tmpData((d) => {
      freshen(d);
      d.snapshot.pundits[0].date = fmt(Date.now());
      d.snapshot.pundits[0].sortDate = new Date().toISOString().slice(0, 10);
    });
    const r2 = run("validate-data.mjs", [fresh.path, join(root, "data.json"), "--allow-spread"]);
    expect(r2.stderr).not.toContain("PUNDITS STALE ALERT");
  });
  test("sources: undated warn, none dated fails, garbage explicit date fails", () => {
    const current = run("validate-data.mjs",
      [join(root, "data.json"), join(root, "data.json"), "--allow-stale", "--allow-spread"]);
    expect(current.status).toBe(0);
    expect(current.stderr).toContain("sources have no date");
    expect(current.stdout).toContain("dated");
    const undated = tmpData((d) => {
      d.snapshot.sources = d.snapshot.sources.map((s) => ({ label: "A source", url: s.url }));
    });
    const r = run("validate-data.mjs", [undated.path, join(root, "data.json"), "--allow-stale", "--allow-spread"]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("none of the");
    const garbage = tmpData((d) => { d.snapshot.sources[0].date = "not a date"; });
    expect(run("validate-data.mjs", [garbage.path, "--allow-stale", "--allow-spread"]).status).toBe(1);
  });
  test("snapshot/status staleness: error strict, warning with --allow-stale", () => {
    const { path } = tmpData((d) => {
      d.snapshot.asOf = "1 December 2026";
      d.status.asOf = "2026-12-01T00:00:00.000Z";
      d.status.checkedAt = "2026-12-01T00:00:00.000Z";
    });
    expect(run("validate-data.mjs", [path, join(root, "data.json")]).status).toBe(1);
    const r = run("validate-data.mjs", [path, "--allow-stale", "--allow-spread"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("over 36h old (--allow-stale: warning only)");
    expect(r.stderr).toContain("over 12h old");
  });
  test("merge preserves optaAsOf monotonically (never dropped/regressed)", () => {
    const published = tmpData((d) => { d.snapshot.optaAsOf = "20 December 2026"; });
    const incoming = tmpData((d) => { delete d.snapshot.optaAsOf; if (d.snapshot.provenance) delete d.snapshot.provenance.optaAsOf; }); // kept-stored set, no date of its own
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [incoming.path, published.path, out]);
    expect(r.status).toBe(0);
    const report = JSON.parse(r.stdout);
    expect(report.optaAsOf).toBe("20 December 2026");
    expect(readJson(out).snapshot.optaAsOf).toBe("20 December 2026");
    const older = tmpData((d) => { d.snapshot.optaAsOf = "18 December 2026"; });
    const outOld = join(scratch, `merged-${seq++}.json`);
    expect(JSON.parse(run("merge-snapshot.mjs", [older.path, published.path, outOld]).stdout).optaAsOf)
      .toBe("20 December 2026");
    const dated = tmpData((d) => { d.snapshot.optaAsOf = d.snapshot.asOf; });
    const out2 = join(scratch, `merged-${seq++}.json`);
    const r2 = run("merge-snapshot.mjs", [dated.path, join(root, "data.json"), out2]);
    expect(JSON.parse(r2.stdout).optaAsOf).toBe(dated.data.snapshot.asOf);
    expect(readJson(out2).snapshot.optaAsOf).toBe(dated.data.snapshot.asOf);
  });
  test("garbage incoming merges safely; garbage published fails cleanly", () => {
    const garbage = join(scratch, `garbage-${seq++}.json`);
    writeFileSync(garbage, "null");
    const out = join(scratch, `merged-${seq++}.json`);
    const r = run("merge-snapshot.mjs", [garbage, join(root, "data.json"), out]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).coreAccepted).toBe(false);
    expect(readJson(out).snapshot.table)
      .toEqual(readJson(join(root, "data.json")).snapshot.table);
    const bad = run("merge-snapshot.mjs", [join(root, "data.json"), garbage, out]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).not.toContain("TypeError");
    expect(run("validate-data.mjs", [garbage]).status).toBe(1);
  });
});

describe("compute-form-xpts", () => {
  test("idempotent on current data; xPts stays market alias", () => {
    const { path, data: input } = tmpData();
    // Expected totals are computed from the fixture rows, never pinned
    // to a price snapshot: market xPts move whenever bookmaker prices
    // move (22.13 -> 22.53 on 22 Dec 2026 broke a hard-coded total and
    // blocked a valid publish). The script must preserve the market
    // figures it was given and total them faithfully.
    const round2 = (n) => Math.round(n * 100) / 100;
    const expectedMarketTotal = round2(input.snapshot.fixtures
      .reduce((sum, f) => sum + (f.marketXPts ?? f.xPts), 0));
    expect(run("compute-form-xpts.mjs", [path]).status).toBe(0);
    const once = readFileSync(path, "utf8");
    expect(run("compute-form-xpts.mjs", [path]).status).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(once);
    const d = readJson(path);
    for (const f of d.snapshot.fixtures) {
      expect(f.xPts).toBe(f.marketXPts);
      expect(f.blendedXPts).toBeCloseTo((f.marketXPts + f.formXPts) / 2, 2);
      expect(f.fdr).toBeGreaterThanOrEqual(1);
      expect(f.fdr).toBeLessThanOrEqual(5);
    }
    expect(d.snapshot.formModel.available).toBe(true);
    const totals = d.snapshot.formModel.totals;
    expect(totals.fixtures).toBe(d.snapshot.fixtures.length);
    expect(totals.marketXPts).toBe(expectedMarketTotal);
    expect(totals.formXPts).toBe(round2(d.snapshot.fixtures
      .reduce((sum, f) => sum + f.formXPts, 0)));
    expect(totals.blendedXPts).toBe(round2(d.snapshot.fixtures
      .reduce((sum, f) => sum + f.blendedXPts, 0)));
  });
  test("totals match rounded rows at a .xx5 boundary (18.425 regression)", () => {
    // Unrounded market values whose stored 3dp rows sum across a
    // rounding boundary: totals must equal the rounded-row sums,
    // and a re-run (which only sees rounded rows) must not move.
    const { path } = tmpData((d) => {
      for (const f of d.snapshot.fixtures) { f.marketXPts = 1.0049; f.xPts = 1.0049; }
    });
    expect(run("compute-form-xpts.mjs", [path]).status).toBe(0);
    const once = readFileSync(path, "utf8");
    expect(run("compute-form-xpts.mjs", [path]).status).toBe(0);
    expect(readFileSync(path, "utf8")).toBe(once);
    const d = readJson(path);
    const round2 = (n) => Math.round(n * 100) / 100;
    for (const field of ["marketXPts", "formXPts", "blendedXPts"]) {
      expect(d.snapshot.formModel.totals[field]).toBe(round2(
        d.snapshot.fixtures.reduce((sum, f) => sum + f[field], 0)));
    }
  });
  test("missing form data falls back to market, does not crash", () => {
    const { path } = tmpData((d) => { for (const t of d.snapshot.table) { delete t.gf; delete t.ga; } });
    const r = run("compute-form-xpts.mjs", [path]);
    expect(r.status).toBe(0);
    const d = readJson(path);
    expect(d.snapshot.formModel.available).toBe(false);
    for (const f of d.snapshot.fixtures) expect(f.blendedXPts).toBe(f.marketXPts);
  });
  test("bad JSON exits 1, file unchanged", () => {
    const bad = join(scratch, "bad-form.json");
    writeFileSync(bad, "{nope");
    expect(run("compute-form-xpts.mjs", [bad]).status).toBe(1);
    expect(readFileSync(bad, "utf8")).toBe("{nope");
  });
});

describe("compute-leverage", () => {
  test("deterministic, monotonic, ranks are a permutation", () => {
    const a = tmpData(), b = tmpData();
    expect(run("compute-leverage.mjs", [a.path, "3000"]).status).toBe(0);
    expect(run("compute-leverage.mjs", [b.path, "3000"]).status).toBe(0);
    expect(readFileSync(a.path, "utf8")).toBe(readFileSync(b.path, "utf8"));
    const d = readJson(a.path);
    const ranks = d.snapshot.fixtures.map((f) => f.leverage.rank).sort((x, y) => x - y);
    expect(ranks).toEqual(d.snapshot.fixtures.map((_, i) => i + 1));
    for (const f of d.snapshot.fixtures) {
      expect(f.leverage.winSurvivalPct).toBeGreaterThanOrEqual(f.leverage.drawSurvivalPct);
      expect(f.leverage.drawSurvivalPct).toBeGreaterThanOrEqual(f.leverage.lossSurvivalPct);
      expect(f.leverage.swingPp).toBeCloseTo(f.leverage.winSurvivalPct - f.leverage.lossSurvivalPct, 0);
    }
  });
  test("too few runs is a usage error", () => {
    const { path } = tmpData();
    expect(run("compute-leverage.mjs", [path, "10"]).status).toBe(2);
  });
});

describe("update-seo-pages", () => {
  function seoDir() {
    const dir = join(scratch, `seo-${seq++}`);
    mkdirSync(dir, { recursive: true });
    for (const f of ["coventry-relegation-odds.html", "will-coventry-stay-up.html",
      "premier-league-relegation-predictor.html", "sitemap.xml"])
      copyFileSync(join(root, f), join(dir, f));
    return dir;
  }
  test("bakes current figures and is idempotent", () => {
    const dir = seoDir();
    const { path, data } = tmpData();
    expect(run("update-seo-pages.mjs", [path, dir]).status).toBe(0);
    const html = readFileSync(join(dir, "coventry-relegation-odds.html"), "utf8");
    // Computed from the data, not pinned: the Opta figure moves with
    // every refresh and a hard-coded percentage would block publishing.
    const covOpta = data.snapshot.opta.find((o) => o.team === "Coventry City");
    expect(html).toContain(`${(100 - covOpta.relegationPct).toFixed(1)}% Survival Chance`);
    const second = run("update-seo-pages.mjs", [path, dir]);
    expect(second.stdout).toContain("0 page(s) changed");
  });
  test("missing page leaves every page unchanged (no partial write)", () => {
    const dir = seoDir();
    rmSync(join(dir, "premier-league-relegation-predictor.html"));
    const before = readFileSync(join(dir, "coventry-relegation-odds.html"), "utf8");
    const { path } = tmpData((d) => { d.snapshot.opta.find((o) => o.team === "Coventry City").relegationPct = 10; });
    expect(run("update-seo-pages.mjs", [path, dir]).status).toBe(1);
    expect(readFileSync(join(dir, "coventry-relegation-odds.html"), "utf8")).toBe(before);
  });
  test("$-patterns in data cannot corrupt output", () => {
    const dir = seoDir();
    const { path } = tmpData((d) => { d.snapshot.odds.coventry = "$&$'$$"; });
    expect(run("update-seo-pages.mjs", [path, dir]).status).toBe(0);
    expect(readFileSync(join(dir, "coventry-relegation-odds.html"), "utf8")).toContain("$&amp;$'$$");
  });
  test("sitemap lastmod is the snapshot calendar date in BST too", () => {
    const dir = seoDir();
    const { path } = tmpData((d) => { d.snapshot.asOf = "22 June 2026"; });
    const r = run("update-seo-pages.mjs", [path, dir], { env: { ...process.env, TZ: "Europe/London" } });
    expect(r.status).toBe(0);
    expect(readFileSync(join(dir, "sitemap.xml"), "utf8")).toContain("<lastmod>2026-06-22</lastmod>");
  });
  test("invalid data exits 1, pages unchanged", () => {
    const dir = seoDir();
    const before = readFileSync(join(dir, "will-coventry-stay-up.html"), "utf8");
    const { path } = tmpData((d) => { d.snapshot.table = []; });
    expect(run("update-seo-pages.mjs", [path, dir]).status).toBe(1);
    expect(readFileSync(join(dir, "will-coventry-stay-up.html"), "utf8")).toBe(before);
  });
});
