// Stuck MW17 verdict regression (29 Dec 2026): weekend.next must be
// buildable deterministically from FPL-shaped data. Synthetic table
// only — no live positions/counts.
import { describe, expect, test } from "bun:test";
import { buildNextRound, effectiveWantedFor, flipsAtFor, rootingSide, stampKickoffAt, wantedFor } from "../scripts/weekend-next.mjs";
import { rootingWanted } from "../src/lib.ts";

const table = [
  { pos: 1, team: "Arsenal", points: 40 },
  { pos: 11, team: "Tottenham Hotspur", points: 24 },
  { pos: 12, team: "AFC Bournemouth", points: 23 },
  { pos: 13, team: "Nottingham Forest", points: 18 },
  { pos: 16, team: "Coventry City", points: 16 },
  { pos: 17, team: "Manchester United", points: 14 },
  { pos: 18, team: "Fulham", points: 13 },
  { pos: 20, team: "Ipswich Town", points: 13 },
];
const teams = [
  { id: 1, name: "Arsenal" }, { id: 2, name: "Spurs" },
  { id: 3, name: "Bournemouth" }, { id: 4, name: "Nott'm Forest" },
  { id: 5, team: undefined, name: "Coventry City" },
  { id: 6, name: "Man Utd" }, { id: 7, name: "Fulham" },
  { id: 8, name: "Ipswich Town" }, { id: 9, name: "Brentford" },
  { id: 10, name: "Sunderland" },
];
const fixtures = [
  // Neither club in scrap (11th v 1st): excluded.
  { event: 18, team_h: 2, team_a: 1, kickoff_time: "2026-12-29T19:30:00Z", team_h_score: null, team_a_score: null },
  // Coventry game: included, wanted home.
  { event: 18, team_h: 5, team_a: 9, kickoff_time: "2026-12-30T19:30:00Z", team_h_score: null, team_a_score: null },
  // Scrap v top: back the top side (away).
  { event: 18, team_h: 7, team_a: 1, kickoff_time: "2026-12-30T19:30:00Z", team_h_score: null, team_a_score: null },
  // Scrap above us v scrap below us: back the side above (home).
  { event: 18, team_h: 4, team_a: 8, kickoff_time: "2026-12-30T20:15:00Z", team_h_score: null, team_a_score: null },
  // Both below us: draw. Score already in: carried.
  { event: 18, team_h: 6, team_a: 7, kickoff_time: "2026-12-29T20:15:00Z", team_h_score: 2, team_a_score: 1 },
  // Wrong round: ignored.
  { event: 19, team_h: 5, team_a: 1, kickoff_time: "2027-01-02T15:00:00Z", team_h_score: null, team_a_score: null },
];

describe("weekend next round builder", () => {
  test("scrap fixtures only, site names, wanted captured, kickoffAt set", () => {
    const next = buildNextRound({ fixtures, teams, table, matchweek: 17 });
    expect(next.matchweek).toBe(18);
    expect(next.fixtures.map((f) => `${f.home} v ${f.away}`)).toEqual([
      "Manchester United v Fulham",
      "Coventry City v Brentford",
      "Fulham v Arsenal",
      "Nottingham Forest v Ipswich Town",
    ]);
    const byHome = Object.fromEntries(next.fixtures.map((f) => [f.home, f]));
    expect(byHome["Coventry City"].wanted).toBe("home");
    expect(byHome.Fulham.wanted).toBe("away");
    expect(byHome["Nottingham Forest"].wanted).toBe("home");
    expect(byHome["Manchester United"].wanted).toBe("draw");
    expect(byHome["Manchester United"].homeGoals).toBe(2);
    expect(next.fixtures.every((f) => f.kickoffAt && f.date && f.kickoff)).toBe(true);
  });

  test("no fixtures for next round returns null, never invents", () => {
    expect(buildNextRound({ fixtures: [], teams, table, matchweek: 17 })).toBeNull();
    expect(buildNextRound({ fixtures, teams, table, matchweek: 30 })).toBeNull();
  });

  test("rooting rival is points-based, not bottom-nine scrap (31 Dec 2026)", () => {
    const cov = { team: "Coventry City", pos: 16, points: 16 };
    // Bournemouth 12th on 23: bottom-nine "scrap" but seven clear, no threat.
    expect(rootingSide({ team: "AFC Bournemouth", pos: 12, points: 23 }, cov)).toBe("none");
    expect(rootingSide({ team: "Sunderland", pos: 15, points: 22 }, cov)).toBe("above-threat");
    expect(rootingSide({ team: "Crystal Palace", pos: 19, points: 13 }, cov)).toBe("below");
    // Below v above-threat backs the side above; below v no-threat backs them too.
    const pre = [
      { pos: 13, team: "AFC Bournemouth", points: 23 },
      { pos: 15, team: "Sunderland", points: 17 },
      { pos: 16, team: "Coventry City", points: 16 },
      { pos: 17, team: "Manchester United", points: 14 },
      { pos: 19, team: "Crystal Palace", points: 13 },
      { pos: 12, team: "Tottenham Hotspur", points: 24 },
      { pos: 2, team: "Manchester City", points: 34 },
    ];
    expect(wantedFor("Manchester United", "Sunderland", pre)).toBe("away");
    expect(wantedFor("Crystal Palace", "AFC Bournemouth", pre)).toBe("away");
    expect(wantedFor("Manchester City", "Tottenham Hotspur", pre)).toBe("none");
    // Parity with src/lib.ts rootingWanted on the same cases.
    for (const [h, a] of [["Manchester United", "Sunderland"],
      ["Crystal Palace", "AFC Bournemouth"], ["Manchester City", "Tottenham Hotspur"],
      ["Sunderland", "Crystal Palace"], ["Crystal Palace", "Manchester United"]])
      expect(wantedFor(h, a, pre)).toBe(rootingWanted(h, a, pre));
  });

  test("effective wanted derives from pre-round table, stored draw corrected", () => {
    const post = [
      { pos: 10, team: "AFC Bournemouth", points: 26, gd: 1, gf: 23 },
      { pos: 15, team: "Manchester United", points: 17, gd: -10, gf: 25 },
      { pos: 16, team: "Sunderland", points: 17, gd: -11, gf: 16 },
      { pos: 17, team: "Coventry City", points: 16, gd: -21, gf: 19 },
      { pos: 19, team: "Crystal Palace", points: 13, gd: -18, gf: 23 },
      { pos: 6, team: "Brentford", points: 29, gd: 14, gf: 32 },
    ];
    const round = [
      { home: "Coventry City", away: "Brentford", homeGoals: 1, awayGoals: 3, wanted: "home" },
      { home: "Manchester United", away: "Sunderland", homeGoals: 2, awayGoals: 0, wanted: "draw" },
      { home: "Crystal Palace", away: "AFC Bournemouth", homeGoals: 0, awayGoals: 2, wanted: "draw" },
    ];
    expect(effectiveWantedFor(round[1], post, round)).toBe("away");
    expect(effectiveWantedFor(round[2], post, round)).toBe("away");
  });

  test("wanted mirrors rooting logic", () => {
    expect(wantedFor("Coventry City", "Arsenal", table)).toBe("home");
    expect(wantedFor("Arsenal", "Coventry City", table)).toBe("away");
    expect(wantedFor("AFC Bournemouth", "Fulham", table)).toBe("home");
    expect(wantedFor("Fulham", "Ipswich Town", table)).toBe("draw");
    expect(wantedFor("Arsenal", "Tottenham Hotspur", table)).toBe("none");
  });

  test("flipsAt is halfway from last full-time to next kick-off", () => {
    const flipsAt = flipsAtFor(
      [{ kickoffAt: "2026-12-27T19:00:00.000Z" }],
      [{ kickoffAt: "2026-12-29T19:30:00.000Z" }],
    );
    expect(flipsAt).toBe("2026-12-28T20:15:00.000Z");
    expect(flipsAtFor([{ date: "Sun 27 Dec" }], [])).toBeUndefined();
  });

  test("stampKickoffAt fills missing ISO stamps by pair", () => {
    const stored = [{ home: "Coventry City", away: "Brentford", date: "Wed 30 Dec" }];
    stampKickoffAt(stored, fixtures, teams);
    expect(stored[0].kickoffAt).toBe("2026-12-30T19:30:00.000Z");
  });
});
