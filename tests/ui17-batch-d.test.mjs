import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
describe("UI17 Batch D", () => {
  test("fixtures default to next five with show-all expand", () => {
    expect(app).toContain("const [fixturesExpanded, setFixturesExpanded] = useState(false)");
    expect(app).toContain("fixturesExpanded ? visible : visible.slice(0, 5)");
    expect(app).toContain("data-fixtures-expand");
    expect(app).toContain("fixturesCollapseLabel(fixtureFilter, difficultyFilter)");
    expect(app).toContain("aria-expanded={fixturesExpanded}");
  });
  test("fixtures grouped by matchweek, not month", () => {
    expect(app).toContain("data-fixture-matchweek={group.matchweek}");
    expect(app).toContain("Matchweek {group.matchweek}");
    expect(app).not.toContain("groups: { month: string");
  });
  test("method and history are collapsed accordions", () => {
    expect(app.match(/<details data-method-accordion>/g)?.length).toBe(2);
    expect(app).not.toContain("<details data-method-accordion open");
    expect(app).toContain("The model, in plain English");
    expect(app).toContain("Survival totals through history");
  });
});
