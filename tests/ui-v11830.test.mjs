import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const lib = readFileSync(join(root, "src/lib.ts"), "utf8");

describe("v1.18.30 next batch polish (Kevin, 2 Jan 2027)", () => {
  test("share copy drops the bravado while struggling", () => {
    expect(app).toContain("One tap — drop it in the group chat.");
    expect(app).not.toContain("watch them squirm");
    expect(app).not.toContain("Let them squirm");
    expect(lib).toContain('safe ? "Share & wind them up" : "Share it"');
  });
  test("Coventry in pos/pts lists, Sky Blues kept in copy", () => {
    expect(app).toContain("{shortTeam(r.team)}"); // Stats table
    expect(app).toContain("{shortTeam(club.team)}"); // Transfer Window
    expect(app).toContain("{shortTeam(o.team)}"); // Rivals list
    expect(app).toContain("from a Sky Blues point of view");
  });
  test("Expected points heading, compact transfer panel", () => {
    expect(app).toContain("Expected points");
    expect(app).not.toContain(">\n        Stats: expected points");
    expect(app).toContain("data-window-clock");
    expect(app).toContain("Done deals first. Credible rumours only. No clickbait.");
    expect(app).toContain("grid items-start gap-2 sm:grid-cols-2");
  });
});
