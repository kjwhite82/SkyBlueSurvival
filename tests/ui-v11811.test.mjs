// v1.18.11 rumour tag + Sky Blues naming (Kevin, 31 Dec 2026):
// "(rumour)" brackets leave headlines, small RUMOUR tag sits beside
// impact (teaser) / kicker (panel); fan-voice spots (verdict cards,
// Latest headlines) say Sky Blues, table/fixtures/SEO keep Coventry.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fanHeadline, fanTeamName, isRumourStory, applyImpactRules, formatFixtureOdds, latestKicker, latestKickerLabel } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const item = (over) => ({ date: "31 Dec 2026", headline: "x", detail: "y", impact: "watch",
  category: "Transfer", sourceLabel: "Sky Sports", sourceUrl: "https://example.com", ...over });

describe("rumour tag + Sky Blues naming (v1.18.11)", () => {
  test("fanHeadline: Sky Blues, clean of (rumour), outlets protected", () => {
    expect(fanHeadline("Coventry beaten again, 1-3")).toBe("Sky Blues beaten again, 1-3");
    expect(fanHeadline("Coventry odds cut to 4/6")).toBe("Sky Blues odds cut to 4/6");
    expect(fanHeadline("Coventry City eye Vagiannidis (rumour)")).toBe("Sky Blues eye Vagiannidis");
    expect(fanHeadline("Coventry's Rudoni wanted by Leeds")).toBe("Sky Blues' Rudoni wanted by Leeds");
    expect(fanHeadline("Coventry Telegraph: Lampard verdict")).toBe("Coventry Telegraph: Lampard verdict");
    expect(fanHeadline("Everton chase Fernandez")).toBe("Everton chase Fernandez");
  });
  test("fanTeamName only renames us", () => {
    expect(fanTeamName("Coventry City")).toBe("Sky Blues");
    expect(fanTeamName("Brentford")).toBe("Brentford");
    expect(fanTeamName("Crystal Palace")).toBe("Palace");
  });
  test("isRumourStory: unconfirmed transfer yes, confirmed/result no", () => {
    expect(isRumourStory(item({ headline: "Everton chase Fernandez", detail: "Unconfirmed link." }))).toBe(true);
    expect(isRumourStory(item({ headline: "Sky Blues sign striker", detail: "Confirmed signing announced." }))).toBe(false);
    expect(isRumourStory(item({ category: "Result / odds", headline: "Sky Blues beaten again, 1-3", detail: "Full time." }))).toBe(false);
    expect(isRumourStory(item({ category: "Manager / boardroom", headline: "Ipswich still managerless", detail: "No appointment yet." }))).toBe(false);
  });
  test("applyImpactRules strips bracket, never adds it", () => {
    const [a] = applyImpactRules([item({ headline: "Coventry eye striker (rumour)", impact: "helps" })]);
    expect(a.headline).toBe("Coventry eye striker");
    expect(a.impact).toBe("watch");
  });
  test("App: RUMOUR tag teaser + panel, fan names on cards/headlines", () => {
    const app = read("src/App.tsx");
    expect(app.match(/data-rumour-tag/g)?.length).toBe(1); // teaser only; panel kicker carries it
    expect(app).toContain("latestKickerLabel(u)");
    expect(app).toContain("fanHeadline(u.headline)");
    expect(app).toContain("{fanTeamName(f.home)} {f.homeGoals}–{f.awayGoals} {fanTeamName(f.away)}");
    expect(app).not.toContain("{shortTeam(f.home)} {f.homeGoals}");
  });
  test("merge strips bracket always, validator fails closed, prompt synced", () => {
    expect(read("scripts/merge-snapshot.mjs")).toContain("RUMOUR tag in the UI");
    expect(read("scripts/validate-data.mjs")).toContain('headline carries "(rumour)" bracket');
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    expect(prompt).toContain('headlines name us "Sky Blues", never "Coventry"');
    expect(prompt).toContain("kicker appends RUMOUR");
    expect(prompt).toContain("contract/new-deal talks");
  });
  test("kicker appends RUMOUR; contract talks are Contract not Transfer", () => {
    expect(latestKickerLabel(item({ headline: "Everton chase Fernandez", detail: "Unconfirmed link." }))).toBe("Transfer rumour");
    expect(latestKickerLabel(item({ category: "Result / odds", headline: "Sky Blues beaten again, 1-3", detail: "Full time." }))).toBe("Result / odds");
    const sakamoto = item({ category: "Contract", headline: "Sakamoto in new-deal talks",
      detail: "Vital Sakamoto is in contract talks with us. Tie down our hero." });
    expect(latestKicker(sakamoto)).toBe("Contract");
    expect(latestKickerLabel(sakamoto)).toBe("Contract");
    // Contract expiry + move link stays Transfer.
    expect(latestKicker(item({ category: "Contract", headline: "Mateta open to United move",
      detail: "Contract up in summer, United interest in a move." }))).toBe("Transfer");
  });
  test("fixture congestion is Manager/boardroom, not Team news", () => {
    expect(latestKicker(item({ category: "Team news", headline: "Palace face 14 games in 45 days",
      detail: "Frank irritated as Palace face 14 matches in 45 days." }))).toBe("Manager / boardroom");
    expect(latestKicker(item({ category: "Fixture congestion", headline: "Rivals face pile-up",
      detail: "Schedule load bites." }))).toBe("Manager / boardroom");
    expect(latestKicker(item({ category: "Team news", headline: "Xhaka still missing",
      detail: "Injury doubt for Saturday." }))).toBe("Team news");
  });
  test("Rivals list (Risk/Table/Form) says Coventry in the table-like list, never Us", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("{shortTeam(o.team)}");
    expect(app).not.toContain('isCov ? "Us"');
    // Odds-note club list likewise; sentences keep us/we.
    expect(formatFixtureOdds({ matchweek: 19, date: "Sat 2 Jan", opponent: "Liverpool", venue: "A", fdr: 5,
      oddsNote: "Bookies: us 17/2, Draw 17/4, Liverpool 4/13" }))
      .toBe("Bookies: Sky Blues 17/2, Draw 17/4, Liverpool 4/13");
  });
  test("table/fixtures/SEO keep Coventry", () => {
    const app = read("src/App.tsx");
    // League table + fixtures still render formal/short Coventry names.
    expect(app).toContain("League table, bottom half");
    expect(app).not.toContain("fanTeamName(row.team)");
    expect(read("will-coventry-stay-up.html")).toContain("Coventry");
  });
});
