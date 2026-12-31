// v1.18.8 Games Left extra fill, conditional on FT hero tile
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gamesLeftExtraModel } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const liverpool = { matchweek: 19, date: "Sat 2 Jan", kickoff: "15:00", opponent: "Liverpool", venue: "A", fdr: 5 };

describe("games left extra fill (Kevin, 31 Dec 2026)", () => {
  test("shows next fixture + pace while hero is FT result tile", () => {
    for (const phase of ["round-live", "round-complete"]) {
      const m = gamesLeftExtraModel({ phase, nextFixture: liverpool, points: 16, gamesLeft: 20 });
      expect(m.nextLine).toBe("Next: Liverpool (A) · Sat 2 Jan");
      expect(m.paceLine).toBe("1.0 pts/game to 36");
    }
  });
  test("disappears when hero flips to next gameweek fixture", () => {
    for (const phase of ["upcoming", "matchday", "live", "result-pending", "season-complete"]) {
      expect(gamesLeftExtraModel({ phase, nextFixture: liverpool, points: 16, gamesLeft: 20 })).toBeNull();
    }
  });
  test("null without next fixture, games left, or points still needed", () => {
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: null, points: 16, gamesLeft: 20 })).toBeNull();
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: liverpool, points: 16, gamesLeft: 0 })).toBeNull();
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: liverpool, points: 36, gamesLeft: 5 })).toBeNull();
  });
  test("pace keeps two decimals when not a round tenth", () => {
    const m = gamesLeftExtraModel({ phase: "round-live", nextFixture: liverpool, points: 16, gamesLeft: 22 });
    expect(m.paceLine).toBe("0.91 pts/game to 36");
  });
  test("App renders extra only from the conditional model, mobile + PC", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("gamesLeftExtraModel({");
    expect(app).toContain("phase: focus.phase, nextFixture: unplayedFixture");
    expect(app.match(/data-games-left-extra/g)?.length).toBe(2);
    expect(app).toContain("gamesLeftExtra.paceLine");
    expect(app).toContain("gamesLeftExtra.nextTeamLine");
  });
});
