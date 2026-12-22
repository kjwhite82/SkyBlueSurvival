// Black-box tests for the publish pipeline scripts: merge, form xPts,
// leverage, validator, SEO bake. Each runs the real CLI on temp copies
// (workspace scratch — /tmp can be small/full on this machine).
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    const r = run("validate-data.mjs", [join(root, "data.json"), join(root, "data.json")]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("OK:");
  });
  test("regressed played count fails closed", () => {
    const { path } = tmpData((d) => { d.snapshot.table[0].played -= 1; d.snapshot.table[0].won -= 1; });
    const r = run("validate-data.mjs", [path, join(root, "data.json")]);
    expect(r.status).toBe(1);
  });
  test("played spread fails without --allow-spread", () => {
    const { path } = tmpData((d) => {
      const t = d.snapshot.table.find((x) => x.team === "Chelsea");
      t.played -= 1; t.lost -= 1; // arithmetic stays valid, spread = 1
    });
    expect(run("validate-data.mjs", [path]).status).toBe(1);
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
      d.snapshot.pundits = Array.from({ length: 31 }, (_, i) =>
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
  test("pundit cap 30 and dedupe on merge", () => {
    const incoming = tmpData((d) => {
      d.snapshot.pundits = Array.from({ length: 35 }, (_, i) =>
        ({ ...d.snapshot.pundits[0], pundit: `New Pundit ${i}`, sortDate: "2026-12-22" }));
    });
    const out = join(scratch, `merged-${seq++}.json`);
    expect(run("merge-snapshot.mjs", [incoming.path, join(root, "data.json"), out]).status).toBe(0);
    expect(readJson(out).snapshot.pundits.length).toBe(30);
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
