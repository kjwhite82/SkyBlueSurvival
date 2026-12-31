// v1.17.3 (Kevin, 29 Dec 2026): generic club shirts on Latest
// teaser cards — appropriate colours (sky blue for Coventry),
// hidden when the story club is ambiguous/multi-club. Logic is
// unit-tested in tests/lib.test.ts; E2E asserts rendered shirts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const teaser = app.slice(app.indexOf("Latest teaser (Kevin"), app.indexOf("Sticky mini-nav"));
describe("latest teaser shirts", () => {
  test("shirt from latestStoryShirtTeam, teaser context, hidden if null", () => {
    expect(teaser).toContain("const shirtTeam = latestStoryShirtTeam(u);");
    expect(teaser).toContain('{shirtTeam ? <ShirtIcon team={shirtTeam} context="latest-teaser" /> : null}');
    // Same generic ShirtIcon as elsewhere: no crests/badges.
    expect(app).toContain("function ShirtIcon");
    expect(teaser).not.toContain("crest");
  });
  test("chip inline, shirt right of headline (v1.18.3 list row)", () => {
    expect(teaser).toContain("data-teaser-headline");
    expect(teaser.indexOf("data-teaser-headline")).toBeLessThan(teaser.indexOf('context="latest-teaser"'));
    expect(teaser).toContain("data-teaser-chip");
    expect(teaser).not.toContain("truncate");
  });
});
