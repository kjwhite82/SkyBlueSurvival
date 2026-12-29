// v1.17.1 (Kevin, 29 Dec 2026): hero verdict dynamic variants,
// share tile equal baseline, Latest teaser redesign.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { computedVerdict } from "../src/lib.ts";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const base = { pos: 16, points: 16, cushion: 3, gamesLeft: 21, optaSurvival: 60.5, bookiesSurvival: 48.1, bookiesOdds: "8/11" };
describe("hero verdict dynamic", () => {
  test("MW, cushion, opponent, last result all vary", () => {
    const focus = { phase: "upcoming", matchweek: 18 };
    expect(computedVerdict({ ...base, nextOpponent: "Brentford", nextVenue: "H", lastResult: "L", focus }).lead).toContain("MW18: Three clear");
    expect(computedVerdict({ ...base, nextOpponent: "Brentford", lastResult: "L", focus }).lead).toContain("Brentford");
    expect(computedVerdict({ ...base, cushion: 5, nextOpponent: "Arsenal", lastResult: "W", focus: { phase: "upcoming", matchweek: 20 } }).lead).toContain("MW20: Five clear");
    expect(computedVerdict({ ...base, cushion: 5, nextOpponent: "Arsenal", lastResult: "W" }).rest).toContain("a win");
    expect(computedVerdict({ ...base, lastResult: "D" }).rest).toContain("point banked");
    expect(computedVerdict({ ...base, lastResult: "L" }).rest).toContain("Last time out hurt");
  });
  test("level, in drop, no opponent", () => {
    expect(computedVerdict({ ...base, cushion: 0 }).lead).toContain("Level with the drop");
    expect(computedVerdict({ ...base, pos: 19, cushion: -2 }).lead).toContain("In the drop");
    const none = computedVerdict({ ...base });
    expect(none.lead).not.toContain("you're next");
    expect(none.rest).not.toContain("Beat them");
  });
});
describe("teaser + share tiles", () => {
  test("teaser bold chips fill width, link/tracking kept", () => {
    expect(app).toContain("Latest in the scrap");
    expect(app).toContain("data-teaser-item");
    expect(app).toContain("sm:grid-cols-3");
    expect(app).toContain('track("latest-teaser-click")');
    expect(app).toContain('href="#latest"');
    expect(app).not.toContain("min-w-0 flex-1 truncate\">{latestItems");
  });
  test("share tiles shared size and baselines", () => {
    expect(app).toContain("Equal weight/baseline");
    expect(app).toContain("boxY + 70");
    expect(app).toContain("boxY + 108");
    expect(app).toContain("boxY + 136");
  });
});
