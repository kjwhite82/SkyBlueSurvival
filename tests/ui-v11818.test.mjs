import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { computedVerdict } from "../src/lib.ts";
const base = { pos:17, points:16, cushion:3, gamesLeft:20, optaSurvival:42.9, bookiesSurvival:44.6, bookiesOdds:"4/6", nextOpponent:"Liverpool", nextVenue:"A", nextDate:"Sat 2 Jan", daysToNext:1, focus:{phase:"upcoming",matchweek:19} };
describe("v1.18.18 hero tone + perf", () => {
  test("poor form exact Kevin copy, no bravado", () => {
    const v = computedVerdict({ ...base, lastResult:"L", recentForm:["L","L","D","L","L"] });
    expect(v.lead.replaceAll("\u00a0"," ")).toContain("MW19: Cushion intact, form alarming — Liverpool away next.");
    expect(v.rest).toContain("17th on 16 points, 20 games left. Time to respond.");
    expect(v.lead+v.rest).not.toMatch(/doubters rattled|you're next|Beat them/);
  });
  test("good form keeps bravado; in-drop poor form honest", () => {
    expect(computedVerdict({ ...base, recentForm:["W","W","D","W","L"] }).lead).toContain("doubters rattled");
    const v = computedVerdict({ ...base, pos:19, cushion:-2, recentForm:["L","L","L","D","L"] });
    expect(v.lead).toContain("In the drop, form alarming");
    expect(v.lead).not.toContain("you're next");
  });
  test("self-hosted font, deferred sims, SECURITY.md", () => {
    expect(readFileSync("index.html","utf8")).not.toContain("fonts.g");
    expect(readFileSync("src/theme.css","utf8")).toContain("data:font/woff2;base64,");
    const app = readFileSync("src/App.tsx","utf8");
    expect(app).toContain("requestIdleCallback");
    expect(app).toContain("recentForm: cov.form");
    expect(readFileSync("SECURITY.md","utf8")).toContain("hello@skybluesurvival.co.uk");
    expect(readFileSync("build.mjs","utf8")).toContain("Cushion intact, form alarming");
  });
});
