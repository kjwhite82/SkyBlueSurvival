// v1.18.10 Games Left tile alignment (Kevin screenshot, 31 Dec 2026):
// text-balance wrapped "Next: Liverpool / (A) · Sat 2 Jan" on mobile,
// stranding the venue. Venue is bound to the team, date on its own
// line, deliberate left-aligned stack — no balanced wrap.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gamesLeftExtraModel } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");

describe("games left extra alignment (v1.18.10)", () => {
  test("venue bound to team, date bound internally", () => {
    const m = gamesLeftExtraModel({ phase: "round-complete", points: 16, gamesLeft: 20,
      nextFixture: { matchweek: 19, date: "Sat 2 Jan", kickoff: "15:00", opponent: "Liverpool", venue: "A", fdr: 5 } });
    expect(m.nextTeamLine).toBe("Next: Liverpool\u00a0(A)");
    expect(m.nextDateLine).toBe("Sat\u00a02\u00a0Jan");
    const palace = gamesLeftExtraModel({ phase: "round-complete", points: 16, gamesLeft: 20,
      nextFixture: { matchweek: 20, date: "Sat 9 Jan", kickoff: "15:00", opponent: "Crystal Palace", venue: "H", fdr: 3 } });
    expect(palace.nextTeamLine.endsWith("Palace\u00a0(H)")).toBe(true);
  });
  test("mobile renders stacked lines, no text-balance on the extra block", () => {
    expect(app).toContain('data-games-left-extra className="mb-1.5 space-y-0.5"');
    expect(app).toContain("{gamesLeftExtra.nextTeamLine}</p>");
    expect(app).toContain("{gamesLeftExtra.nextDateLine}</p>");
    expect(app).not.toContain("noOrphanHeadline(gamesLeftExtra.nextLine)");
  });
  test("PC keeps team+venue and date as unbreakable spans", () => {
    expect(app).toContain('<span className="whitespace-nowrap">{gamesLeftExtra.nextTeamLine}</span>');
    expect(app).toContain('<span className="whitespace-nowrap">{gamesLeftExtra.nextDateLine}</span>');
  });
});
