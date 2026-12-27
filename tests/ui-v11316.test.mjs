// v1.13.16 (Kevin, 27 Dec 2026): fan-voice hero/share cleanup,
// tidy result tile, Simulator long-name fit.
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
const weekend = { matchweek: 17, fixtures: [
  { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00", homeGoals: 1, awayGoals: 3 },
  { home: "Manchester United", away: "Nottingham Forest", date: "Sun 27 Dec", kickoff: "16:30" },
  { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", kickoff: "19:00" },
]};

describe("v1.13.16 fan-voice cleanup", () => {
  test("Chelsea result hero, verdict and share card", () => {
    const focus = heroGameweekFocus({ fixtures, weekend, gamesLeft: 21, nowMs: Date.UTC(2026, 11, 27, 17, 30) });
    expect(focus.phase).toBe("round-live");
    expect(focus.tileLabel).toBe("Full time");
    expect(focus.tileNote).toBeUndefined(); // score-only tile v1.14.0
    const verdict = computedVerdict({ pos: 16, points: 16, cushion: 3, gamesLeft: 21, optaSurvival: 60.5, bookiesSurvival: 50.7, bookiesOdds: "10/11", focus });
    expect(verdict.lead.replaceAll("\u00a0", " ")).toBe("MW17: Beaten by Chelsea 1–3.");
    expect(verdict.rest).toContain("16th on 16 points, three clear for now with two games still to play.");
    expect(`${verdict.lead} ${verdict.rest}`).not.toMatch(/round still live|provisional/i);
    const card = shareCardModel({ season: "2026/27", lead: verdict.lead, optaSurvival: 60.5, modelSurvival: 46.4, bookiesSurvival: 50.7, bookiesOdds: "10/11", pos: 16, points: 16, cushion: 3, gamesLeft: 21, nextOpponent: "Chelsea", asOf: "27 December 2026", focus });
    expect(card.strap).toBe("Three clear for now.");
    expect(card.cushionLabel).toBe("Clear for now");
    expect(card.nextValue).toBe("1–3");
    expect(card.nextLabel).toBe("Full time v Chelsea");
  });

  test("result tile is opponent, full time, big score only", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-hero-result-score");
    expect(app).toContain("{focus.result.coventryGoals}–{focus.result.opponentGoals}");
    expect(app).not.toContain("cushion{focus.phase");
    expect(app).not.toContain("Clear for now · provisional");
  });

  test("simulator long names have a fitted mobile size and e2e overlap guard", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-simulator-name");
    expect(app).toContain("data-simulator-name className=\"flex min-w-0 items-center gap-1.5");
    expect(app).toContain("text-sm font-black uppercase");
    expect(app).toContain("sm:text-lg");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.16: simulator long names fit");
    expect(e2e).toContain("v1.13.16: share card fan voice");
  });
});
