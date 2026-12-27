// v1.8.0 (Kevin, 24 Dec 2026): recommended opponent-only shirts
// (preview option A) in Fixtures, Simulator and next-fixture spots,
// plus Sunderland rival-header wrap fix. E2E asserts rendered
// contexts/counts and one-line headers in the Form lens.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.8.0 shirts beyond Rival risk", () => {
  test("opponent-only shirt in fixtures, simulator, next fixture", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('<ShirtIcon team={f.opponent} context="fixture" />');
    // One-line fixture titles keep card heights even under CI fallback fonts.
    expect(app).toContain("flex flex-nowrap items-center gap-2 whitespace-nowrap");
    expect(app).toContain('<ShirtIcon team={f.opponent} context="simulator" />');
    expect(app).toContain('context="next-fixture"');
    expect(app).toContain("shirtTeam: focus.phase === \"season-complete\" ? undefined : nextFixture?.opponent");
    // Weekend shirt removed in v1.8.1 (lone shirt looked odd);
    // hero next-fixture tile keeps the opponent shirt.
    expect(app).not.toContain('ours ? <ShirtIcon');
    // No repeated Coventry shirt in fixture/simulator rows.
    expect(app).not.toContain('<ShirtIcon team="Coventry City" context="fixture"');
    expect(app).not.toContain('<ShirtIcon team="Coventry City" context="simulator"');
  });

  test("Sunderland header cannot wrap meta under the name", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-rival-header");
    expect(app).toContain("flex min-w-0 flex-nowrap items-center");
    expect(app).toContain("data-rival-meta");
    expect(app).toContain("max-[430px]:text-sm");
    expect(app).not.toContain("flex flex-wrap items-center gap-x-1.5 gap-y-0.5");
  });

  test("PROJECT carries the release test-plan rule", () => {
    const project = read("PROJECT.md");
    expect(project).toContain("test plan for mobile and PC");
    expect(project).toContain("exactly what to check and where on each");
  });

  test("what's new carries the functionality card", () => {
    const whatsNew = read("whats-new.html");
    expect(whatsNew).toContain("Shirts in Fixtures and Simulator");
    expect(whatsNew).toContain("v1.8.0");
  });
});
