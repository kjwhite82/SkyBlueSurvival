// v1.18.12 Contract category (Kevin, 31 Dec 2026): Sakamoto
// new-deal talks are CONTRACT, not Club voice/Transfer. Own-club
// contract talks/deals get their own kicker; expiry + move link
// stays Transfer; six Latest filters unchanged.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { latestKicker, latestKickerLabel, LATEST_KICKERS } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const item = (over) => ({ date: "31 Dec 2026", headline: "x", detail: "y", impact: "watch",
  category: "Contract", sourceLabel: "Sky Sports", sourceUrl: "https://example.com", ...over });

describe("Contract category (v1.18.12)", () => {
  test("Sakamoto new-deal talks = Contract kicker", () => {
    const sakamoto = item({ headline: "Sakamoto in new-deal talks",
      detail: "Vital Sakamoto is in contract talks with us. Tie down our hero." });
    expect(LATEST_KICKERS).toContain("Contract");
    expect(latestKicker(sakamoto)).toBe("Contract");
    expect(latestKickerLabel(sakamoto)).toBe("Contract");
    // Stored feed audit: the one true contract story maps Contract.
    const data = JSON.parse(read("data.json"));
    const stored = data.snapshot.latest.find((u) => /Sakamoto in new-deal/.test(u.headline));
    expect(stored).toBeTruthy();
    expect(latestKicker(stored)).toBe("Contract");
  });
  test("own-club deals Contract; expiry+link Transfer; club voice intact", () => {
    expect(latestKicker(item({ category: "Club voice", headline: "Rudoni signs new deal",
      detail: "Rudoni has signed a new deal, contract extension agreed." }))).toBe("Contract");
    expect(latestKicker(item({ headline: "Mateta open to United move",
      detail: "Contract up in summer, United interest in a move." }))).toBe("Transfer");
    expect(latestKicker(item({ category: "Contract expiry", headline: "Simms left out amid West Ham link",
      detail: "Left out amid West Ham interest, contract up next summer." }))).toBe("Transfer");
    expect(latestKicker(item({ category: "Club voice", headline: "Lampard: budget is tight",
      detail: "Budget is tight." }))).toBe("Club voice");
  });
  test("prompt/validator/e2e carry Contract; filters stay six", () => {
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    expect(prompt).toContain("exactly one of seven story types");
    expect(prompt).toContain("`Contract` (contract/new-deal talks");
    expect(read("scripts/validate-data.mjs")).toContain("seven display kickers incl. Contract");
    expect(read("scripts/e2e-check.mjs")).toContain('"CONTRACT"');
    const app = read("src/App.tsx");
    expect(app).not.toContain('label: "Contracts"');
    expect(app).toContain('label: "Transfers"');
    expect(app).toContain('label: "Team news"');
  });
});
