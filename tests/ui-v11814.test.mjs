// v1.18.14 (1 Jan 2027): normalised Latest categories (Team news,
// Result / odds) must dedupe against legacy stored labels
// (Suspension, Injury, Odds move) — classification is not identity.
import { describe, expect, test } from "bun:test";
import { isSameStory } from "../src/lib.ts";

const item = (headline, detail, category, date = "31 Dec 2026", tags) => ({
  headline, detail, category, date, impact: "watch",
  sourceLabel: "Test", sourceUrl: "https://example.com/x",
  ...(tags ? { tags } : {}),
});

describe("normalised vs legacy category dedupe", () => {
  test("Team news suspension = legacy Suspension (Kelleher)", () => {
    expect(isSameStory(
      item("Kelleher banned at Ipswich", "Kelleher banned at Ipswich. Edge to side below us.", "Suspension", "30 Dec 2026"),
      item("Kelleher suspended for Brentford", "Kelleher sent off, misses Ipswich trip.", "Team news", "31 Dec 2026"),
    )).toBe(true);
  });
  test("Team news injury doubt = legacy Injury (Mateta)", () => {
    expect(isSameStory(
      item("Mateta doubtful for Palace", "Mateta doubtful, thigh problem.", "Injury"),
      item("Palace sweat on Mateta", "Mateta racing to face Arsenal Sunday.", "Team news"),
    )).toBe(true);
  });
  test("Result / odds odds-move = legacy Odds move (Garner club odds)", () => {
    expect(isSameStory(
      item("Everton odds cut for the drop", "Bookies cut Everton to 4/6 for relegation.", "Odds move"),
      item("Everton relegation odds shorten", "Everton odds shorten to 4/6 for the drop.", "Result / odds"),
    )).toBe(true);
  });
  test("opposite odds directions stay two stories", () => {
    expect(isSameStory(
      item("Everton odds cut for the drop", "Bookies cut Everton to 4/6 for relegation.", "Odds move", "30 Dec 2026"),
      item("Everton relegation odds ease", "Everton odds ease to 8/11 for the drop.", "Result / odds", "31 Dec 2026"),
    )).toBe(false);
  });
  test("result story is not an odds story", () => {
    expect(isSameStory(
      item("Palace blow lead at Sunderland", "Sunderland 2-2 Crystal Palace late draw.", "Result / odds"),
      item("Palace relegation odds shorten", "Palace odds shorten to 4/6 for the drop.", "Result / odds"),
    )).toBe(false);
  });
});
