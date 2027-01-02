// v1.14.2 (Kevin, 27 Dec 2026): Palace rival injuries Help us
// (gap wording "four behind us" must not flip impact), every
// Injury tile audited, fractional odds everywhere (-117/+127
// American prices converted to about 5/6 / about 5/4).
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { americanOddsToFractional, applyImpactRules, latestTags } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const data = JSON.parse(read("data.json"));
// Synthetic items date from the snapshot, not a hard-coded day:
// the merge's 14-day Latest window aged the fixed 27 Dec 2026
// date out on 2 Jan 2027 (via the legacy tracker copy of the
// Palace tile, dated 18 Dec) and blocked the publish gate.
const itemDate = (() => {
  const d = new Date(`${data.snapshot.asOf} UTC`);
  return Number.isNaN(d) ? "27 Dec 2026"
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
})();
const item = (headline, detail, category = "Injury", impact = "watch", tags) => ({
  date: itemDate, headline, detail, category, impact,
  sourceLabel: "Test", sourceUrl: "https://example.com/story", ...(tags ? { tags } : {}),
});

describe("v1.14.2 injury impact audit", () => {
  test("Kevin's Palace example and every stored Injury tile", () => {
    const cases = [
      [item("Palace lose three to injury", "Timber, Doucoure, Ahanor out until January. Palace squad thinned, four behind us.", "Injury", "hurts"), "helps"],
      [item("Fulham pair suspended v Brighton", "Robinson and Charles miss Brighton. Rival weakened, four behind us.", "Suspension", "hurts"), "helps"],
      [item("Garner suspended v Sunderland", "Garner misses Everton v Sunderland. Edge to Sunderland below us — points we would rather they did not get.", "Suspension", "helps"), "hurts"],
      [item("Kelleher banned at Ipswich", "Kelleher banned at Ipswich. Edge to side below us in game we need them to lose.", "Suspension", "helps"), "hurts"],
      [item("Awoniyi out until February", "Lampard does not expect Awoniyi back before February. Losing a striker option makes our fight harder.", "Team news"), "hurts"],
      [item("Eccles out with ankle injury", "Josh Eccles is out with an ankle injury for our Chelsea clash.", "Team news"), "hurts"],
      [item("Wright still heads our injured list", "Haji Wright, Taiwo Awoniyi and Luke Woolfenden remain on the injured list."), "hurts"],
      [item("Rudoni a doubt for our Chelsea clash", "Rudoni's a doubt after calf discomfort.", "Team news", "hurts"), "watch"],
      [item("Palace sweat on Mateta", "Mateta racing to face Arsenal Sunday. Not confirmed out.", "Injury", "helps"), "watch"],
      [item("Lampard sweating on Rudoni", "Rudoni monitored after a shoulder blow, Wright not in full training.", "Club voice", "hurts"), "watch"],
    ];
    for (const [u, impact] of cases) {
      expect(applyImpactRules([u])[0].impact).toBe(impact);
      if (u.category !== "Suspension") expect(latestTags(u)).toContain("injury");
    }
    // Stored tiles age out: assert the invariant on whatever Injury
    // tiles are currently stored, not a fixed headline list.
    const injuryTiles = data.snapshot.latest.filter((u) => (u.tags ?? []).includes("injury"));
    for (const u of injuryTiles) {
      expect(["helps", "hurts", "watch"]).toContain(u.impact);
      expect(applyImpactRules([u])[0].impact).toBe(u.impact);
    }
  });
});

describe("v1.14.2 Money tag audit", () => {
  test("contract expiry alone is not Money; SCR/budget/must-sell are", () => {
    const simms = item("Simms left out amid West Ham link",
      "Ellis Simms was left out amid unconfirmed West Ham interest in a January move, with his contract up next summer.",
      "Team news", "watch", ["money", "transfer"]);
    expect(latestTags(simms)).toEqual(["transfer"]);
    expect(latestTags(item("Palace may lose Mateta free",
      "Mateta is out of contract next summer and will not be sold in January.",
      "Contract expiry", "helps", ["money"]))).not.toContain("money");
    for (const [headline, detail, category] of [
      ["Fulham over the line", "Estimated at 93.0% squad cost, £18.9m over the threshold.", "Squad Cost Ratio"],
      ["Lampard: budget is tight", "Coventry work to a certain budget; £23.4m of squad-cost room.", "Club voice"],
      ["Ipswich must trim first", "Squad must be trimmed to create Squad Cost Ratio headroom.", "Must sell first"],
    ]) expect(latestTags(item(headline, detail, category, "watch", ["money"]))).toContain("money");
    // Stored tiles age out: every stored Money tile must earn the
    // tag under the rules, and contract-expiry-only tiles must not.
    for (const u of data.snapshot.latest) {
      if ((u.tags ?? []).includes("money")) expect(latestTags(u)).toContain("money");
      if (/contract/i.test(u.category) && !/budget|spend|trim|headroom|squad cost/i.test(`${u.headline} ${u.detail}`))
        expect(u.tags ?? []).not.toContain("money");
    }
  });
});

describe("v1.14.2 fractional odds everywhere", () => {
  test("American prices convert to nearest standard fraction", () => {
    expect(americanOddsToFractional("cut to -117 from +127")).toBe("cut to about 5/6 from about 5/4");
    expect(americanOddsToFractional("drift to +300")).toBe("drift to about 3/1");
    expect(americanOddsToFractional("already about -117")).toBe("already about 5/6");
    const [tile] = applyImpactRules([item(
      "Our relegation odds cut to -117",
      "Eight sportsbooks cut us to a best -117 from +127.",
      "Odds move", "hurts",
    )]);
    expect(tile.headline).toBe("Our relegation odds cut to about 5/6");
    expect(tile.detail).toContain("about 5/6 from about 5/4");
    // The original odds tile ages out of Latest; conversion is
    // covered synthetically above, stored feed just stays clean.
    for (const u of data.snapshot.latest)
      expect(`${u.headline} ${u.detail}`).not.toMatch(/(?<![\w/])[+-]\d{3,4}\b/);
  });

  test("merge normalises Palace/American odds; validator fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "v1142-"));
    const incoming = structuredClone(data);
    incoming.snapshot.latest = [
      item("Palace lose three to injury", "Timber, Doucoure, Ahanor out until January. Palace squad thinned, four behind us.", "Injury", "hurts", ["injury"]),
      item("Our relegation odds cut to -117", "Cut to a best -117 from +127.", "Odds move", "hurts"),
    ];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(merged.snapshot.latest.find((u) => u.headline === "Palace lose three to injury"))
      .toMatchObject({ impact: "helps", tags: ["injury"] });
    expect(merged.snapshot.latest.find((u) => u.headline.includes("relegation odds cut")).headline)
      .toBe("Our relegation odds cut to about 5/6");

    for (const mutate of [
      (bad) => { bad.snapshot.latest = [item("Palace lose three to injury", "Timber, Doucoure, Ahanor out until January. Palace squad thinned, four behind us.", "Injury", "hurts", ["injury"]), ...bad.snapshot.latest]; },
      (bad) => { bad.snapshot.latest[0].headline = "Our relegation odds cut to -117"; },
      (bad) => { bad.snapshot.latest[0].detail = "Bookies cut us to 1.85 to go down."; },
      (bad) => { bad.snapshot.latest = [item("Simms left out amid West Ham link", "Ellis Simms was left out amid unconfirmed West Ham interest in a January move, with his contract up next summer.", "Team news", "watch", ["money", "transfer"]), ...bad.snapshot.latest]; },
    ]) {
      const bad = structuredClone(data);
      mutate(bad);
      const badPath = join(dir, "bad.json");
      writeFileSync(badPath, JSON.stringify(bad));
      expect(() => execFileSync("node", [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"], { encoding: "utf8" }))
        .toThrow(/confirmed-absence impact|American odds|decimal odds|Money tag/);
    }
  });
});
