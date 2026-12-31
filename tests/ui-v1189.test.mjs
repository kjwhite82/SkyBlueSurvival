// v1.18.9 publish-bug parity (31 Dec 2026 12:45 run)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { latestTags } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const item = (headline, detail, category = "Team news", tags = []) =>
  ({ date: "31 Dec 2026", headline, detail, category, impact: "watch", tags });

describe("Team news / Injury parity (six categories)", () => {
  test("Xhaka absence wording earns Injury under Team news", () => {
    expect(latestTags(item("Sunderland still miss Xhaka",
      "Le Bris cannot put a timeline on Granit Xhaka's return, with Sunderland missing a dozen players. Their captain staying out helps.")))
      .toContain("injury");
  });
  test("Mateta sweat/racing earns Injury under Team news", () => {
    expect(latestTags(item("Palace sweat on Mateta",
      "Mateta racing to face Arsenal Sunday. Not confirmed out."))).toContain("injury");
  });
  test("pure suspension under Team news never earns Injury", () => {
    expect(latestTags(item("Yirenkyi banned for Brentford",
      "Yirenkyi is suspended after his fifth yellow card. One fewer option as we defend the cushion.", "Team news", ["injury"])))
      .not.toContain("injury");
    expect(latestTags(item("Garner suspended v Sunderland",
      "Garner misses the game. Edge to Sunderland below us."))).not.toContain("injury");
  });
  test("suspension plus explicit injury keeps Injury", () => {
    expect(latestTags(item("Rival banned and injured",
      "He is suspended and out with a hamstring injury."))).toContain("injury");
  });
  test("lib, merge and validator carry identical evidence + exemption", () => {
    for (const f of ["src/lib.ts", "scripts/merge-snapshot.mjs", "scripts/validate-data.mjs"]) {
      const s = read(f);
      expect(s).toContain("timeline on .*return");
      expect(s).toContain("racing to (be fit|face)");
      expect(s).toContain("suspensionOnly");
      expect(s).toContain("explicitInjury");
    }
    expect(read("scripts/validate-data.mjs")).toContain("!suspensionOnly && !tags.includes(\"injury\")");
  });
  test("refresh prompt emits seven categories incl Contract, suspensions not Injury", () => {
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    for (const c of ["Result / odds", "Transfer", "Contract", "Team news", "Manager / boardroom", "Money", "Club voice"])
      expect(prompt).toContain(c);
    expect(prompt).toContain("Suspensions/bans are NOT Injury");
  });
});

describe("partial editorial error keeps hero freshness", () => {
  test("hero Last checked/change render regardless of refresh line", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("{checkedLabel ? <> · <span data-freshness-hero");
    expect(app).toContain("{updatedLabel ? <> · <span className=\"whitespace-nowrap\">Last change");
    expect(app).not.toContain("{!showRefreshLine && checkedLabel");
    expect(app).not.toContain("{!showRefreshLine && updatedLabel");
  });
  test("error alone does not brand fresh data stale", () => {
    const app = read("src/App.tsx");
    const stale = app.slice(app.indexOf("const isStale ="), app.indexOf("const isStale =") + 300);
    expect(stale).not.toContain("refreshStatus?.error");
    expect(stale).toContain("statusAgeHrs > 12");
  });
});
