// v1.18.21 (Kevin, 1 Jan 2027): Doug King's New Year rallying
// call in Latest as Club voice / Helps us. Other club voices
// stay Watch; the signal lives in lib/merge/validator.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { applyImpactRules } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
const KING = {
  date: "1 Jan 2027", headline: "The King's Speech",
  detail: "Owner Doug King has issued a New Year message urging Sky Blues fans to stick together and stay with the team to the end through this tough run, rather than turning on them. Exactly the unity we need with Liverpool away next and the drop zone below us.",
  category: "Club voice", impact: "watch",
  sourceLabel: "Coventry City",
  sourceUrl: "https://www.ccfc.co.uk/news/2027/january/01/executive-chairman-doug-king-issues-message-to-supporters/",
};

describe("v1.18.21 The King's Speech", () => {
  test("rallying call helps, plain club voice watch, stored tile helps", () => {
    expect(applyImpactRules([KING])[0].impact).toBe("helps");
    expect(applyImpactRules([{ ...KING, headline: "Lampard on January",
      detail: "Lampard says January will be busy and the squad needs help." }])[0].impact).toBe("watch");
    const stored = data.snapshot.latest.find((u) => u.headline.includes("King's Speech"));
    expect(stored?.impact).toBe("helps");
    expect(stored?.category).toBe("Club voice");
    for (const u of data.snapshot.latest) {
      if (/injur|suspension|suspended|team news|club voice/i.test(u.category))
        expect(applyImpactRules([u])[0].impact).toBe(u.impact);
    }
  });

  test("merge normalises to helps; validator fails closed on Watch", () => {
    const dir = mkdtempSync(join(tmpdir(), "v11821-"));
    const incoming = structuredClone(data);
    incoming.snapshot.latest = [KING];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(merged.snapshot.latest.find((u) => u.headline.includes("King's Speech")).impact).toBe("helps");

    const bad = structuredClone(data);
    bad.snapshot.latest = bad.snapshot.latest.map((u) =>
      u.headline.includes("King's Speech") ? { ...u, impact: "watch" } : u);
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node",
      [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"],
      { encoding: "utf8" })).toThrow(/confirmed-absence impact should be helps, got watch/);
  });
});
