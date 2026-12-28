// v1.14.0 (Kevin, 27 Dec 2026): MW hero label, score-only result
// tile, fan-voice weekend cushion line, Transfer/Injury Latest
// tags, confirmed-absence direction, incumbent Pressure, complete
// fixture odds, Opta Mood append.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyImpactRules, computedVerdict, formatFixtureOdds,
  heroGameweekFocus, latestTags, weekendCushionLine,
} from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const data = JSON.parse(read("data.json"));
const fixtures = [
  { matchweek: 17, date: "Sun 27 Dec", kickoff: "14:00", opponent: "Chelsea", venue: "H", fdr: 4 },
  { matchweek: 18, date: "Wed 30 Dec", kickoff: "19:30", opponent: "Brentford", venue: "H", fdr: 3 },
];
const weekend = { matchweek: 17, fixtures: [
  { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00", homeGoals: 1, awayGoals: 3 },
  { home: "Manchester United", away: "Nottingham Forest", date: "Sun 27 Dec", kickoff: "16:30" },
  { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", kickoff: "19:00" },
]};
const item = (headline, detail, category = "Team news", impact = "watch", tags) => ({
  date: "27 Dec 2026", headline, detail, category, impact,
  sourceLabel: "Test", sourceUrl: "https://example.com/story", ...(tags ? { tags } : {}),
});

describe("v1.14.0 hero/weekend fan voice", () => {
  test("MW17 verdict, score-only tile, cushion line", () => {
    const focus = heroGameweekFocus({ fixtures, weekend, gamesLeft: 21, nowMs: Date.UTC(2026, 11, 27, 17, 30) });
    expect(focus.phase).toBe("round-live");
    expect(focus.tileLabel).toBe("Full time");
    expect(focus.tileNote).toBeUndefined();
    const verdict = computedVerdict({ pos: 16, points: 16, cushion: 3, gamesLeft: 21, optaSurvival: 60.5, bookiesSurvival: 50.7, bookiesOdds: "10/11", focus });
    expect(verdict.lead.replaceAll("\u00a0", " ")).toBe("MW17: Beaten by Chelsea 1–3.");
    expect(weekendCushionLine(3, 2)).toBe("Three clear for now · Two games still to play.");
    expect(weekendCushionLine(3, 1)).toBe("Three clear for now · One game still to play.");
    expect(weekendCushionLine(0, 2)).toBe("Level with the drop for now · Two games still to play.");
    expect(weekendCushionLine(-2, 0)).toBe("Two short of safety.");
    const app = read("src/App.tsx");
    expect(app).toContain("data-weekend-cushion-line");
    expect(app).not.toContain("so far\n");
    expect(app).not.toContain("{focus.tileNote}");
    expect(app).toContain('lead: verdict.lead.replace(/^MW\\d+:\\s*/, "")');
  });
});

describe("v1.14.0 Latest tags and impact", () => {
  test("Kevin's examples tag and impact correctly", () => {
    const cases = [
      [item("Awoniyi out until February", "Lampard does not expect Awoniyi back before February. Losing a striker option makes our fight harder."), "hurts", ["injury"]],
      [item("Eccles out with ankle injury", "Josh Eccles is out with an ankle injury for our Chelsea clash."), "hurts", ["injury"]],
      [item("Simms left out amid West Ham link", "Ellis Simms was left out of our Chelsea squad amid unconfirmed West Ham interest in a January move.", "Team news", "watch", ["money"]), "watch", ["transfer"]],
      [item("Bottom United chase USMNT's Robinson", "Unconfirmed.", "Transfer rumour"), "watch", ["transfer"]],
      [item("Rudoni a doubt for our Chelsea clash", "Rudoni's a doubt after calf discomfort."), "watch", ["injury"]],
      [item("Pochettino's next two crucial at bottom United", "Owners unimpressed by one win in eight.", "Manager rumour"), "watch", ["pressure"]],
      [item("Barry in talks with Ipswich", "Candidate talks reported.", "Manager rumour", "watch", ["pressure"]), "watch", []],
      [item("Fulham pair suspended v Brighton", "Robinson and Charles miss Brighton. Rival weakened.", "Suspension", "helps"), "helps", []],
    ];
    for (const [u, impact, tags] of cases) {
      expect(applyImpactRules([u])[0].impact).toBe(impact);
      expect(latestTags(u).sort()).toEqual([...tags].sort());
    }
  });

  test("stored data backfilled, filters present", () => {
    const byHeadline = new Map(data.snapshot.latest.map((u) => [u.headline, u]));
    expect(byHeadline.get("Awoniyi out until February")).toMatchObject({ impact: "hurts", tags: ["injury"] });
    expect(byHeadline.get("Simms left out amid West Ham link").tags).toEqual(["transfer"]);
    expect(byHeadline.get("Simms left out amid West Ham link").tags).not.toContain("injury");
    for (const h of ["Bottom United chase USMNT's Robinson", "Rudoni could leave us for Leeds"])
      expect(byHeadline.get(h).tags).toContain("transfer");
    expect(byHeadline.get("Pochettino's next two crucial at bottom United").tags).toContain("pressure");
    const app = read("src/App.tsx");
    for (const s of ['key: "transfer", label: "Transfer"', 'key: "injury", label: "Injury"', "TRANSFER_COLOUR", "INJURY_COLOUR", "sm:grid-cols-5"])
      expect(app).toContain(s);
  });
});

describe("v1.14.0 fixture odds and Opta Mood", () => {
  test("complete fractional odds in Us/Draw/opponent order", () => {
    const brentford = data.snapshot.fixtures.find((f) => f.opponent === "Brentford");
    // Prices move between refreshes: assert shape/order, not the price.
    expect(formatFixtureOdds(brentford)).toMatch(/^Bookies: Us \d+\/\d+, Draw \d+\/\d+, Brentford \d+\/\d+$/);
    expect(formatFixtureOdds({ opponent: "Brentford", oddsNote: "Bookies: Brentford 17/20", drawOdds: "4.16" })).toBeNull();
    expect(formatFixtureOdds({ opponent: "Liverpool", oddsNote: "Bookies: us 17/2, Liverpool 4/13", drawOdds: "17/4" }))
      .toBe("Bookies: Us 17/2, Draw 17/4, Liverpool 4/13");
  });

  test("Mood last point is current Opta set, all 20 clubs", () => {
    expect(data.snapshot.opta).toHaveLength(20);
    expect(data.snapshot.opta.every((o) => typeof o.predictedPoints === "number")).toBe(true);
    const cov = data.snapshot.opta.find((o) => o.team === "Coventry City");
    expect(data.snapshot.optaTrend.at(-1)).toEqual({
      label: "25 Dec", predictedPoints: cov.predictedPoints, relegationPct: cov.relegationPct,
    });
    expect(data.snapshot.optaAsOf).toBe("25 December 2026");
  });

  test("merge appends Mood and normalises Latest/odds; validator fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "v1140-"));
    const incoming = structuredClone(data);
    incoming.snapshot.optaTrend = incoming.snapshot.optaTrend.slice(0, -1);
    incoming.snapshot.latest = [
      item("Awoniyi out until February", "Lampard does not expect Awoniyi back before February, our striker option gone."),
      item("Pochettino's next two crucial at bottom United", "Owners unimpressed.", "Manager rumour"),
    ];
    incoming.snapshot.fixtures[0].oddsNote = "Bookies: Brentford 17/20";
    incoming.snapshot.fixtures[0].drawOdds = "4.16";
    // One extra newest pundit on top of a full set must cap at 30.
    incoming.snapshot.pundits = [{ pundit: "Test Pundit", background: "Tester", outlet: "Test",
      date: "28 Dec 2026", sortDate: "2026-12-28", paraphrase: "Backs us to stay up.",
      sentiment: "backing", kicker: "Backs us", sourceUrl: "https://example.com/pundit" },
      ...incoming.snapshot.pundits];
    const published = structuredClone(data);
    published.snapshot.optaTrend = published.snapshot.optaTrend.slice(0, -1);
    const incPath = join(dir, "inc.json"), pubPath = join(dir, "pub.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    writeFileSync(pubPath, JSON.stringify(published));
    const report = JSON.parse(execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, pubPath, outPath], { encoding: "utf8" }));
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    expect(report.optaTrendAppended.label).toBe("25 Dec");
    expect(merged.snapshot.optaTrend.at(-1).predictedPoints).toBe(39.04);
    const awoniyi = merged.snapshot.latest.find((u) => u.headline.startsWith("Awoniyi"));
    expect(awoniyi).toMatchObject({ impact: "hurts", tags: ["injury"] });
    // Partial incoming odds keep the published complete set (price moves, so compare to published).
    expect(merged.snapshot.fixtures[0].oddsNote).toBe(published.snapshot.fixtures[0].oddsNote);
    // Pundit union-merge caps at 30 newest, never 31.
    expect(merged.snapshot.pundits.length).toBeLessThanOrEqual(30);

    const bad = structuredClone(data);
    bad.snapshot.fixtures[0].oddsNote = "Bookies: Brentford 17/20";
    bad.snapshot.fixtures[0].drawOdds = "4.16";
    const badPath = join(dir, "bad.json");
    writeFileSync(badPath, JSON.stringify(bad));
    expect(() => execFileSync("node", [join(root, "scripts/validate-data.mjs"), badPath, join(root, "data.json"), "--allow-spread"], { encoding: "utf8" }))
      .toThrow(/missing Coventry|not fractional/);
  });
});
