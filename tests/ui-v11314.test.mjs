// v1.13.14: live hero/share copy must not duplicate
// "come on, City!" (verdict lead + share strap), and the E2E
// verdict orphan check must work in every gameweek phase, not
// only when the verdict ends "panic below us".
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computedVerdict, heroGameweekFocus, shareCardModel } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.14 live copy fix", () => {
  test("live verdict + share headline: one exclamation, no duplicate", () => {
    const fixtures = [
      { matchweek: 17, date: "Sun 27 Dec", kickoff: "14:00", opponent: "Chelsea", venue: "H", fdr: 4 },
      { matchweek: 18, date: "Wed 30 Dec", kickoff: "19:30", opponent: "Brentford", venue: "H", fdr: 3 },
    ];
    const weekend = { matchweek: 17, fixtures: [
      { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00" },
      { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", kickoff: "19:00" },
    ]};
    const focus = heroGameweekFocus({ fixtures, weekend, gamesLeft: 22, nowMs: Date.UTC(2026, 11, 27, 14, 45) });
    expect(focus.phase).toBe("live");
    const verdict = computedVerdict({ pos: 16, points: 16, cushion: 3, gamesLeft: 22, optaSurvival: 60.5, bookiesSurvival: 52, bookiesOdds: "10/11", focus });
    expect(verdict.lead.replaceAll("\u00a0", " ")).toBe("MW17: Live against Chelsea — PUSB!");
    // Orphan guard: lead and rest tails bound with nbsp.
    expect(verdict.lead).toContain("—\u00a0PUSB!");
    expect(verdict.rest).toMatch(/\u00a0\S+\.$/);
    const card = shareCardModel({ season: "2026/27", lead: verdict.lead, optaSurvival: 60.5, modelSurvival: 55, bookiesSurvival: 52, bookiesOdds: "10/11", pos: 16, points: 16, cushion: 3, gamesLeft: 22, nextOpponent: focus.opponent, nextVenue: focus.venue, nextDate: focus.date, asOf: "27 December 2026", focus });
    const headline = `${card.lead} ${card.strap}`.replaceAll("\u00a0", " ");
    expect(headline.match(/!/g)).toHaveLength(1);
    expect(headline.match(/PUSB/gi)).toHaveLength(1);
    expect(headline).not.toMatch(/come on, City/i);
    expect(card.strap).toBe("Every point matters now.");
  });

  test("E2E checks are phase-aware, verdict element marked", () => {
    expect(read("src/App.tsx")).toContain("data-hero-verdict");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("data-hero-verdict");
    expect(e2e).toContain("share card headline one exclamation, no duplicate live line");
    expect(e2e).not.toContain("includes('below\\u00a0us')");
    // Live green glow untouched.
    expect(read("src/theme.css")).toContain("@keyframes live-tile-breathe");
  });
});
