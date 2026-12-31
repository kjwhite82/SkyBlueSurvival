// v1.13.4 (Kevin, 26 Dec 2026): partial weekend round — played
// fixtures show score + verdict immediately, pending keep BACK.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const lib = readFileSync(join(root, "src/lib.ts"), "utf8");
const e2e = readFileSync(join(root, "scripts/e2e-check.mjs"), "utf8");

describe("v1.13.4 partial weekend panel", () => {
  test("played cards flip to score + verdict, BACK only pending", () => {
    expect(lib).toContain("export function weekendProgress");
    expect(app).toContain("data-weekend-played");
    expect(app).toContain("data-weekend-pending");
    expect(app).toContain("data-weekend-partial-summary");
    expect(app).toContain("results so far, plus who we still need");
    expect(app).toContain("${fanTeamName(f.home)} ${f.homeGoals}–${f.awayGoals} ${fanTeamName(f.away)}");
    // v1.14.4: specific verdict, never generic "That hurts us."
    expect(app).toContain("why = weekendResultVerdict(f, panelTable");
  });
  test("e2e rendered partial-round check present", () => {
    expect(e2e).toContain("partial weekend: played show verdict, pending keep BACK");
  });
});
