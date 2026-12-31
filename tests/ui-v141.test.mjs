import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { computedVerdict } from "../src/lib.ts";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const visual = readFileSync(new URL("../scripts/visual-check.mjs", import.meta.url), "utf8");
describe("v1.4.1 remaining UI recommendations", () => {
  test("a11y link: collapsed-details links counted by textContent, sources labelled", () => {
    expect(visual).toContain("a.textContent");
    expect(app).toContain("aria-label={s.label}");
  });
  test("hero mobile one-liners, full fills lg only", () => {
    expect(app.match(/data-hero-oneliner/g)?.length).toBe(3);
    expect(app).toContain("lg:hidden\">{positionTile.headline}");
    expect(app).toContain("lg:hidden\">{cushionTile.headline}");
    // v1.18.8: games-left one-liner is a block (conditional extra + headline)
    expect(app).toContain("data-hero-oneliner className=\"mt-auto border-t border-[var(--border)] pt-2 lg:hidden\"");
    expect(app).toContain("{gamesLeftTile.headline}");
  });
  test("verdict orphan: tail words bound with nbsp", () => {
    const v = computedVerdict({ pos:15, points:16, cushion:4, gamesLeft:22, optaSurvival:60.8, bookiesSurvival:53, bookiesOdds:"10/11", nextOpponent:"Chelsea", nextVenue:"H", nextDate:"Sun 27 Dec", daysToNext:3 });
    expect(v.rest).toContain("panic\u00a0below\u00a0us.");
    expect(v.lead).toContain("you're\u00a0next!");
    expect(v.rest).not.toContain("below us.");
  });
  test("feed de-emphasis: smaller title/icon than core panels", () => {
    expect(app).toContain("data-feed-title");
    expect(app).toContain("<SectionIcon name={icon} small />");
    expect(app).toContain('text-xl font-black uppercase leading-[0.95] tracking-[-0.02em] text-white/90 sm:text-2xl lg:text-base');
  });
});
