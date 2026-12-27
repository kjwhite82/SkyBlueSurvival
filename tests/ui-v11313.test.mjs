// v1.13.13 (Kevin, 27 Dec 2026): hero gameweek focus + live glow.
// Current round owns hero tile/verdict/share card until every stored
// round fixture is full-time or postponed; then next opponent owns it.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { computedVerdict, heroGameweekFocus, shareCardModel } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

const fixtures = [
  { matchweek: 17, date: "Sun 27 Dec", kickoff: "14:00", opponent: "Chelsea", venue: "H", fdr: 4 },
  { matchweek: 18, date: "Wed 30 Dec", kickoff: "19:30", opponent: "Brentford", venue: "H", fdr: 3 },
];
const ko = Date.UTC(2026, 11, 27, 14, 0);
const round = (cov, others) => ({
  matchweek: 17,
  fixtures: [
    { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00", ...cov },
    { home: "Manchester United", away: "Nottingham Forest", date: "Sun 27 Dec", kickoff: "16:30", ...others[0] },
    { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", kickoff: "19:00", ...others[1] },
  ],
});
const played = { homeGoals: 2, awayGoals: 1 };
const pending = {};
const focus = (weekend, nowMs = ko - 3_600_000, gamesLeft = 22, fx = fixtures) =>
  heroGameweekFocus({ fixtures: fx, weekend, gamesLeft, nowMs });

describe("v1.13.13 hero gameweek focus", () => {
  test("pre-match matchday and live phases feature Coventry game", () => {
    const md = focus(round(pending, [pending, pending]), ko - 2 * 3_600_000);
    expect(md.phase).toBe("matchday");
    expect(md.opponent).toBe("Chelsea");
    const live = focus(round(pending, [pending, pending]), ko + 60_000);
    expect(live.phase).toBe("live");
    expect(live.opponent).toBe("Chelsea");
    const stale = focus(round(pending, [pending, pending]), ko + 5 * 3_600_000);
    expect(stale.phase).toBe("result-pending");
    expect(stale.opponent).toBe("Chelsea");
  });

  test("Coventry result but round incomplete stays on current round", () => {
    const f = focus(round(played, [pending, pending]), ko + 3 * 3_600_000);
    expect(f.phase).toBe("round-live");
    expect(f.opponent).toBe("Chelsea");
    expect(f.result).toEqual({ coventryGoals: 2, opponentGoals: 1, outcome: "W", scoreLabel: "Coventry 2–1 Chelsea" });
    expect(f.remaining).toBe(2);
    expect(f.tileLabel).toContain("Full time");
    expect(f.tileNote).toBeUndefined(); // score-only tile v1.14.0
    const verdict = computedVerdict({ pos: 15, points: 19, cushion: 6, gamesLeft: 21, optaSurvival: 70, bookiesSurvival: 55, bookiesOdds: "6/4", focus: f });
    expect(verdict.lead.replaceAll("\u00a0", " ")).toContain("Chelsea 2–1");
    expect(verdict.lead.replaceAll("\u00a0", " ")).not.toContain("round still live");
    expect(verdict.rest).toContain("six clear for now with two games still to play");
    expect(verdict.rest).not.toContain("provisional");
    expect(verdict.lead).not.toContain("Brentford");
    const card = shareCardModel({ season: "2026/27", lead: verdict.lead, optaSurvival: 70, modelSurvival: 60, bookiesSurvival: 55, bookiesOdds: "6/4", pos: 15, points: 19, cushion: 6, gamesLeft: 21, nextOpponent: f.opponent, nextVenue: f.venue, nextDate: f.date, asOf: "27 December 2026", focus: f });
    expect(card.nextValue).toBe("2–1");
    expect(card.nextLabel).toContain("Full time v Chelsea");
    expect(card.nextLabel).toBe("Full time v Chelsea");
    expect(card.cushionLabel).toBe("Clear for now");
    expect(card.strap).toBe("Six clear for now.");
  });

  test("round complete holds 24h, then rolls to next opponent", () => {
    const held = focus(round(played, [played, played]), ko + 8 * 3_600_000);
    expect(held.roundComplete).toBe(true);
    expect(held.phase).toBe("round-complete");
    expect(held.opponent).toBe("Chelsea");
    // MW17 last game Sun 19:00 (+2h15 = 21:15) +24h = Mon 21:15.
    expect(new Date(held.flipsAtMs).toISOString()).toBe("2026-12-28T21:15:00.000Z");
    const before = focus(round(played, [played, played]), held.flipsAtMs - 60_000);
    expect(before.phase).toBe("round-complete");
    const after = focus(round(played, [played, played]), held.flipsAtMs + 60_000);
    expect(after.opponent).toBe("Brentford");
    expect(after.phase).toBe("upcoming");
    const verdict = computedVerdict({ pos: 15, points: 19, cushion: 6, gamesLeft: 21, optaSurvival: 70, bookiesSurvival: 55, bookiesOdds: "6/4", focus: held });
    expect(verdict.lead.replaceAll("\u00a0", " ")).not.toContain("round complete");
    expect(verdict.rest).not.toContain("provisional");
    // Congestion guard: next kick-off within 48h rolls at halfway.
    const congested = focus(
      { matchweek: 17, fixtures: [
        { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00", ...played },
        { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", kickoff: "19:00", ...played },
      ]},
      ko + 8 * 3_600_000, 21,
      [fixtures[0], { matchweek: 18, date: "Tue 29 Dec", kickoff: "19:30", opponent: "Brentford", venue: "H", fdr: 3 }],
    );
    expect(congested.flipsAtMs).toBeLessThan(held.flipsAtMs + 24 * 3_600_000);
    expect(new Date(congested.flipsAtMs).toISOString()).toBe("2026-12-28T20:22:30.000Z");
    // Refresh already rolled fixtures on before rollover: still Chelsea.
    expect(focus(round(played, [played, played]), ko + 8 * 3_600_000, 21, fixtures.slice(1)).opponent).toBe("Chelsea");
  });

  test("postponed settles, delayed/abandoned hold the round", () => {
    const postponed = focus(round(played, [played, { status: "postponed" }]), ko + 8 * 3_600_000);
    expect(postponed.roundComplete).toBe(true);
    expect(postponed.phase).toBe("round-complete");
    expect(focus(round(played, [played, { status: "postponed" }]), postponed.flipsAtMs + 60_000).opponent).toBe("Brentford");
    for (const status of ["delayed", "abandoned"]) {
      const held = focus(round(played, [played, { status }]), ko + 8 * 3_600_000);
      expect(held.phase).toBe("round-live");
      expect(held.opponent).toBe("Chelsea");
    }
    // Coventry game itself postponed: roll to next matchweek.
    const covPostponed = focus(round({ status: "postponed" }, [played, played]), ko + 3_600_000);
    expect(covPostponed.opponent).toBe("Brentford");
  });

  test("Coventry last: result completes round, holds 24h", () => {
    const f = focus(round(played, [played, played]), ko + 2.5 * 3_600_000);
    expect(f.phase).toBe("round-complete");
    expect(f.opponent).toBe("Chelsea");
  });

  test("final day season verdict, no next opponent", () => {
    const f = focus(round(played, [played, played]), ko + 8 * 3_600_000, 0, []);
    expect(f.phase).toBe("season-complete");
    const verdict = computedVerdict({ pos: 16, points: 40, cushion: 4, gamesLeft: 0, optaSurvival: 100, bookiesSurvival: 99, bookiesOdds: "1/100", focus: f });
    expect(verdict.lead).toContain("Safe");
    expect(verdict.rest).toContain("Final table");
    const card = shareCardModel({ season: "2026/27", lead: verdict.lead, optaSurvival: 100, modelSurvival: 100, bookiesSurvival: 99, bookiesOdds: "1/100", pos: 16, points: 40, cushion: 4, gamesLeft: 0, asOf: "24 May 2027", focus: f });
    expect(card.nextLabel).toBe("Final table settled");
  });

  test("live glow green, reduced motion static; app wires one focus", () => {
    const css = read("src/theme.css");
    expect(css).toContain("@keyframes live-tile-breathe");
    expect(css).toContain('[data-hero-stat="next-fixture"]:has([data-countdown-phase="live"])');
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*data-countdown-phase="live"[\s\S]*animation: none/);
    const app = read("src/App.tsx");
    expect(app).toContain("heroGameweekFocus({ fixtures: snap.fixtures");
    expect(app).toContain("data-hero-focus-phase={focus.phase}");
    expect(app).toContain("data-hero-result-score");
    expect(app).toContain("const nextFive = remainingFixtures.slice(0, 5)");
    expect(read("scripts/e2e-check.mjs")).toContain("v1.13.13: hero gameweek focus");
  });

  test("merge/validator postponed rollover guard", () => {
    const merge = read("scripts/merge-snapshot.mjs");
    expect(merge).toContain("allSettled");
    expect(merge).toContain('f.status === "postponed"');
    expect(merge).toContain("!allSettled(pubFs)");
    const validate = read("scripts/validate-data.mjs");
    expect(validate).toContain('["postponed", "delayed", "abandoned"]');
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain('status: "postponed"');
  });
});
