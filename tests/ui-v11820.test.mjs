// v1.18.20 (Kevin, 1 Jan 2027): Onyeka banned shipped Watch —
// "Our Frank Onyeka is banned … we head to Liverpool without him"
// is a Coventry absence, so Hurts. Kerkez back for Liverpool
// (next opponent strengthening) also Hurts; a doubt stays Watch.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyImpactRules } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
const item = (headline, detail, category = "Team news", impact = "watch") => ({
  date: "1 Jan 2027", headline, detail, category, impact,
  sourceLabel: "Test", sourceUrl: "https://example.com/story",
});
const ONYEKA = item("Onyeka banned for Liverpool",
  "Our Frank Onyeka is banned after his dismissal in Wednesday's home loss to Brentford, so we head to Liverpool without him on Saturday. One less shield for a side clinging on above the drop zone.");
const KERKEZ = item("Kerkez back for Liverpool",
  "Liverpool get Milos Kerkez back from a one-match ban after he missed their 5-2 win at Aston Villa, strengthening them for Saturday. We need every break going while we hover above the drop zone.");

describe("v1.18.20 Coventry ban + opponent return direction", () => {
  test("Onyeka hurts, Kerkez hurts, doubt watch, ambiguous watch", () => {
    const cases = [
      [ONYEKA, "hurts"],
      [KERKEZ, "hurts"],
      [item("Liverpool sweat on Barcola",
        "Liverpool's Bradley Barcola faces a late fitness assessment before Saturday's game against us. He is a doubt, not confirmed out."), "watch"],
      [item("Liverpool sweat on Kerkez return",
        "Liverpool hope Kerkez could be back strengthening them for Saturday, but he is a doubt."), "watch"],
      [item("Smith banned for Saturday",
        "Smith is suspended for Saturday after his fifth yellow card.", "Suspension"), "watch"],
      [item("Palace lose three to injury",
        "Timber, Doucoure, Ahanor out until January. Palace squad thinned, four behind us.", "Injury", "hurts"), "helps"],
    ];
    for (const [u, impact] of cases)
      expect(applyImpactRules([u])[0].impact).toBe(impact);
  });

  test("stored Latest absence/return tiles all match the rules", () => {
    for (const u of data.snapshot.latest) {
      if (/injur|suspension|suspended|team news|club voice/i.test(u.category))
        expect(applyImpactRules([u])[0].impact).toBe(u.impact);
    }
    expect(data.snapshot.latest.find((u) => u.headline.startsWith("Onyeka"))?.impact).toBe("hurts");
    expect(data.snapshot.latest.find((u) => u.headline.startsWith("Kerkez"))?.impact).toBe("hurts");
  });

  test("merge normalises both; validator fails closed on Watch", () => {
    const dir = mkdtempSync(join(tmpdir(), "v11820-"));
    const incoming = structuredClone(data);
    incoming.snapshot.latest = [ONYEKA, KERKEZ];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(merged.snapshot.latest.find((u) => u.headline.startsWith("Onyeka")).impact).toBe("hurts");
    expect(merged.snapshot.latest.find((u) => u.headline.startsWith("Kerkez")).impact).toBe("hurts");

    const bad = structuredClone(data);
    bad.snapshot.latest = bad.snapshot.latest.map((u) =>
      u.headline.startsWith("Onyeka") || u.headline.startsWith("Kerkez")
        ? { ...u, impact: "watch" } : u);
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node",
      [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
      { encoding: "utf8" })).toThrow(/confirmed-absence impact should be hurts, got watch/);
  });
});
