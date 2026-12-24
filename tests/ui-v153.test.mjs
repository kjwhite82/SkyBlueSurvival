// v1.5.3 PC fixtures grid + Pressure incumbent-only (Kevin, 24 Dec 2026)
// - PC fixtures: each matchweek group was its own lg 3-col grid with
//   one Coventry card, leaving 2/3 dead space. Groups now flow
//   3-across on lg; mobile stacked as before. E2E checks card tops.
// - Pressure tag: incumbent manager/board/unrest only. Candidate
//   rumours ("Manager rumour", Barry in talks with Ipswich) were
//   inferred as pressure by /manager/ substring; now excluded and
//   stripped even if explicitly tagged, Barry retagged in data,
//   refresh prompt updated.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { latestTags } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const tile = (category, tags) => ({ category, tags, headline: "x", detail: "", date: "", impact: "watch", sourceLabel: "", sourceUrl: "https://example.com" });

describe("ui v1.5.3 fixtures grid + pressure", () => {
  test("PC fixtures groups flow 3-across", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('data-fixtures-grid className="grid lg:grid-cols-3');
    expect(app).toContain("data-fixture-card");
    expect(read("scripts/e2e-check.mjs")).toContain("v1.5.3: PC fixtures grid 3-across, mobile stacked");
  });
  test("Pressure incumbent-only, candidate rumours excluded", () => {
    expect(latestTags(tile("Manager rumour"))).not.toContain("pressure");
    expect(latestTags(tile("Manager rumour", ["pressure"]))).not.toContain("pressure");
    expect(latestTags(tile("Manager change"))).toContain("pressure");
    expect(latestTags(tile("Manager pressure"))).toContain("pressure");
    expect(latestTags(tile("Boardroom"))).toContain("pressure");
    expect(latestTags(tile("Board confidence"))).toContain("pressure");
    expect(latestTags(tile("Dressing-room confidence"))).toContain("pressure");
    expect(latestTags(tile("Transfer rumour"))).not.toContain("pressure");
  });
  test("Barry tile retagged, refresh rules updated", () => {
    const data = JSON.parse(read("data.json"));
    for (const key of ["updates", "latest"]) {
      const barry = data.snapshot[key].find((u) => u.headline === "Barry in talks with Ipswich");
      if (barry) expect(latestTags(barry)).not.toContain("pressure");
    }
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    expect(prompt).toContain("INCUMBENT only");
    expect(prompt).toContain("Barry in talks with Ipswich");
    expect(prompt).toContain("NOT pressure: candidate rumours");
  });
});
