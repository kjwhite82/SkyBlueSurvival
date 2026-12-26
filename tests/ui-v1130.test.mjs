// v1.13.0 fixtures filters default to five per filter (Kevin,
// 26 Dec 2026) + widened Latest/Pundits sources.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixturesCollapseLabel, fixturesExpandLabel } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("fixtures filter expand/collapse labels", () => {
  test("dynamic counts and filter names", () => {
    expect(fixturesExpandLabel("all", null, 22)).toBe("Show all 22 fixtures");
    expect(fixturesCollapseLabel("all", null)).toBe("Show next five only");
    expect(fixturesExpandLabel("home", null, 11)).toBe("Show all 11 home fixtures");
    expect(fixturesCollapseLabel("home", null)).toBe("Show next five home only");
    expect(fixturesExpandLabel("away", null, 11)).toBe("Show all 11 away fixtures");
    expect(fixturesExpandLabel("six", null, 8)).toBe("Show all 8 six-pointer fixtures");
    expect(fixturesCollapseLabel("six", null)).toBe("Show next five six-pointer only");
    expect(fixturesExpandLabel("all", 2, 7)).toBe("Show all 7 winnable fixtures");
    expect(fixturesCollapseLabel("all", 2)).toBe("Show next five winnable only");
    expect(fixturesExpandLabel("home", 2, 6)).toBe("Show all 6 home winnable fixtures");
    expect(fixturesCollapseLabel("home", 2)).toBe("Show next five home winnable only");
    expect(fixturesExpandLabel("all", 5, 2)).toBe("Show all 2 free hit fixtures");
  });
  test("every filter defaults to five; switching resets; pill any filter", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("const displayed = fixturesExpanded ? visible : visible.slice(0, 5);");
    expect(app).toContain("{visible.length > 5 ? (");
    expect(app).toContain("setFixtureFilter(key); setFixturesExpanded(false);");
    // Difficulty facet also resets expansion.
    expect(app).toContain("setDifficultyFilter(active ? null : n);\n                        setFixturesExpanded(false);");
    expect(app).toContain("expanded={fixturesExpanded && visible.length > 5}");
    expect(app).not.toContain("anyFilter || fixturesExpanded");
    expect(app).not.toContain("expanded={fixturesExpanded && !anyFilter}");
  });
});

describe("widened sources", () => {
  test("refresh prompt names xScout context-only, X journalists, category sources", () => {
    const doc = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    for (const needle of [
      "xScout", "never\n  the sole source", "@JacobsBen", "@FabrizioRomano",
      "@David_Ornstein", "@TomCollomosse", "@PeteO'Rourke",
      "BBC Sport + local reporters", "Opta Analyst / The Athletic",
      "Oddschecker", "Club statements", "Companies House",
      "paraphrase and attribute", "never scrape around a paywall",
      "X feeds by category", "@KieranMaguire", "@SwissRamble",
      "official club X accounts", "explicit dated survival prediction",
    ]) expect(doc).toContain(needle);
  });
});
