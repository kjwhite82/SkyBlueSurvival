// v1.17.6 (Kevin, 29 Dec 2026): Yirenkyi banned for Brentford
// shipped as Helps us — he is OUR player, so Hurts us. Root cause:
// confirmed-absence direction defaulted to Helps when no Coventry
// signal matched ("one fewer option as we defend…" matched none).
// Now: Coventry absence Hurts, rival absence Helps, doubt Watch,
// ambiguous owner Watch (never guess Helps).
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyImpactRules } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
const item = (headline, detail, category = "Suspension", impact = "helps") => ({
  date: "29 Dec 2026", headline, detail, category, impact,
  sourceLabel: "Test", sourceUrl: "https://example.com/story",
});

describe("v1.17.6 confirmed-absence direction", () => {
  test("Coventry hurts, rival helps, doubt watch, ambiguous watch", () => {
    const cases = [
      // Kevin's exact tile.
      [item("Yirenkyi banned for Brentford",
        "Yirenkyi is suspended against Brentford after his fifth yellow card against Chelsea, Sports Mole reports. One fewer option as we defend a three-point cushion above the drop zone."), "hurts"],
      [item("Brentford lose Jensen for Wednesday",
        "Brentford midfielder Mathias Jensen misses Wednesday at our place with a knock. Their midfield is weaker — that helps us.", "Team news", "hurts"), "helps"],
      [item("Fulham pair suspended v Brighton",
        "Robinson and Charles miss Brighton. Rival weakened — exactly the break we need."), "helps"],
      [item("Garner suspended v Sunderland",
        "Garner misses Everton v Sunderland. Edge to Sunderland below us — points we would rather they did not get."), "hurts"],
      [item("Kelleher banned at Ipswich",
        "Kelleher banned at Ipswich. Edge to side below us in game we need them to lose."), "hurts"],
      [item("Awoniyi out until February",
        "Lampard does not expect Awoniyi back before February. Losing a striker option makes our fight harder.", "Team news"), "hurts"],
      [item("Palace lose three to injury",
        "Timber, Doucoure, Ahanor out until January. Palace squad thinned, four behind us.", "Injury", "hurts"), "helps"],
      [item("Rudoni major Brentford doubt",
        "Lampard says Rudoni still has shoulder pain and will be assessed before Brentford.", "Team news", "hurts"), "watch"],
      [item("Palace sweat on Mateta",
        "Mateta racing to face Arsenal Sunday. Not confirmed out.", "Injury"), "watch"],
      // No club signal at all: never guess Helps.
      [item("Smith banned for Saturday",
        "Smith is suspended for Saturday after his fifth yellow card."), "watch"],
      [item("Smith out with hamstring injury",
        "Smith is out with a hamstring injury for a month.", "Injury"), "watch"],
    ];
    for (const [u, impact] of cases)
      expect(applyImpactRules([u])[0].impact).toBe(impact);
  });

  test("stored Latest absence tiles all match the rules", () => {
    for (const u of data.snapshot.latest) {
      if (/injur|suspension|suspended|team news|club voice/i.test(u.category))
        expect(applyImpactRules([u])[0].impact).toBe(u.impact);
    }
    const yirenkyi = data.snapshot.latest.find((u) => u.headline.startsWith("Yirenkyi"));
    if (yirenkyi) expect(yirenkyi.impact).toBe("hurts");
  });

  test("merge normalises; validator fails closed on Helps", () => {
    const dir = mkdtempSync(join(tmpdir(), "v1176-"));
    const incoming = structuredClone(data);
    incoming.snapshot.latest = [
      item("Newman ruled out of Saturday trip",
        "Newman is suspended for Saturday. One fewer option as we defend a three-point cushion.", "Team news"),
      item("Smith banned for Saturday",
        "Smith is suspended for Saturday after his fifth yellow card."),
    ];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(merged.snapshot.latest.find((u) => u.headline.startsWith("Newman")).impact).toBe("hurts");
    expect(merged.snapshot.latest.find((u) => u.headline.startsWith("Smith banned")).impact).toBe("watch");

    const bad = structuredClone(data);
    bad.snapshot.latest = [item("Yirenkyi banned for Brentford",
      "Yirenkyi is suspended against Brentford. One fewer option as we defend a three-point cushion."),
      ...bad.snapshot.latest.filter((u) => !u.headline.startsWith("Yirenkyi"))];
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node",
      [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
      { encoding: "utf8" })).toThrow(/confirmed-absence impact should be hurts, got helps/);
  });
});
