// v1.14.3 (27 Dec 2026): 19:45 gate blocked — merge dropped
// snapshot.optaAsOf when extraction kept the stored Opta set, and
// suspension tiles (Garner/Fulham pair/Kelleher) arrived from the
// Space tagged Injury. Suspensions keep impact, never Injury
// unless also injured; optaAsOf is monotonic; directional odds
// moves filed as Team news get Odds move + directional impact
// (Fulham cut Helps, our odds shortening Hurts, fractional only).
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyImpactRules, latestTags } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
const item = (headline, detail, category = "Team news", impact = "watch", tags) => ({
  date: "27 Dec 2026", headline, detail, category, impact,
  sourceLabel: "Test", sourceUrl: "https://example.com/story", ...(tags ? { tags } : {}),
});

describe("v1.14.3 suspensions are not Injury", () => {
  test("lib strips stored Injury from bans, keeps impact", () => {
    const cases = [
      [item("Garner suspended v Sunderland", "Garner misses Everton v Sunderland. Edge to Sunderland below us.", "Suspension", "hurts", ["injury"]), "hurts"],
      [item("Fulham pair suspended v Brighton", "Robinson and Charles miss Brighton. Rival weakened.", "Suspension", "helps", ["injury"]), "helps"],
      [item("Kelleher banned at Ipswich", "Kelleher banned at Ipswich. Edge to side below us.", "Suspension", "hurts", ["injury"]), "hurts"],
      [item("Eccles out with ankle injury", "Josh Eccles is out with an ankle injury for our Chelsea clash.", "Team news", "watch", ["injury"]), "hurts"],
    ];
    for (const [u, impact] of cases) {
      expect(applyImpactRules([u])[0].impact).toBe(impact);
      if (u.category === "Suspension") expect(latestTags(u)).not.toContain("injury");
      else expect(latestTags(u)).toContain("injury");
    }
    for (const u of data.snapshot.latest)
      if (/suspend|banned/i.test(`${u.category} ${u.headline}`))
        expect(u.tags ?? []).not.toContain("injury");
  });

  test("merge strips suspension Injury + odds Pressure, validator fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "v1143-"));
    const incoming = structuredClone(data);
    delete incoming.snapshot.optaAsOf;
    incoming.snapshot.latest = [
      item("Garner suspended v Sunderland", "Garner misses Everton v Sunderland. Edge to Sunderland below us.", "Suspension", "hurts", ["injury"]),
      item("Fulham cut to 2/1 to go down", "Oddschecker says Fulham were cut from 7/2 to 2/1 for the drop zone. A side below us priced likelier to fall eases the pressure on us.", "Team news", "watch", ["pressure"]),
      item("Le Bris pressure eases", "Sunderland win pushed Le Bris from 13/8 to 6/1 in the sack race, four clear of the drop zone.", "Manager pressure", "watch", ["pressure"]),
      item("We lose to Chelsea, odds shorten", "Oddschecker says our defeat left us about 8/11 for the drop zone, shorter than earlier this week.", "Team news", "watch"),
    ];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    const report = JSON.parse(execFileSync("node",
      [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" }));
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(report.optaAsOf).toBe(data.snapshot.optaAsOf);
    expect(merged.snapshot.optaAsOf).toBe(data.snapshot.optaAsOf);
    const byHeadline = new Map(merged.snapshot.latest.map((u) => [u.headline, u]));
    expect(byHeadline.get("Garner suspended v Sunderland").tags ?? []).not.toContain("injury");
    expect(byHeadline.get("Garner suspended v Sunderland").impact).toBe("hurts");
    expect(byHeadline.get("Fulham cut to 2/1 to go down"))
      .toMatchObject({ category: "Odds move", impact: "helps" });
    expect(byHeadline.get("Fulham cut to 2/1 to go down").tags ?? []).not.toContain("pressure");
    expect(byHeadline.get("Le Bris pressure eases"))
      // Published manual category wins exact headline+date (v1.18.14).
      .toMatchObject({ category: "Manager / boardroom", impact: "watch", tags: ["pressure"] });
    expect(byHeadline.get("We lose to Chelsea, odds shorten"))
      .toMatchObject({ category: "Odds move", impact: "hurts" });

    for (const mutate of [
      (bad) => { bad.snapshot.latest = [item("Garner suspended v Sunderland", "Garner misses Everton v Sunderland. Edge to Sunderland below us.", "Suspension", "hurts", ["injury"]), ...bad.snapshot.latest]; },
      (bad) => { delete bad.snapshot.optaAsOf; if (bad.snapshot.provenance) delete bad.snapshot.provenance.optaAsOf; },
      // Pressure mutation needs an item where Pressure is not allowed:
      // latest[0] can legitimately be a manager/boardroom story (Benitez
      // appointment, 2 Jan 2027), where the validator allows the tag.
      (bad) => {
        const target = bad.snapshot.latest.find((u) =>
          !/^(manager change|manager \/ boardroom|boardroom|dressing room|fan unrest|dressing-room confidence|board confidence)$/i.test(u.category ?? "")
          && !/\bsack(s|ed|ing)?\b/i.test(u.headline ?? "")
          && !/sack race|next manager out|favourite for (the )?sack/i.test(`${u.headline ?? ""} ${u.detail ?? ""}`));
        expect(target).toBeTruthy();
        target.tags = ["pressure"];
      },
    ]) {
      const bad = structuredClone(data);
      mutate(bad);
      const badPath = join(dir, "bad.json");
      writeFileSync(badPath, JSON.stringify(bad));
      expect(() => execFileSync("node",
        [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
        { encoding: "utf8" })).toThrow(/suspension wrongly tagged Injury|optaAsOf dropped|Pressure tag without/);
    }
  });
});
