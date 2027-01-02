// Unit tests for src/lib.ts — the pure logic shipped in the bundle.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  applyImpactRules, fanHeadline, latestKickerLabel, fanTeamName, isRumourStory, formatFixtureOdds, blendedXPts, bookiesFair, cleanSourceLabel,
  computedVerdict, countdownState, distributionBand, distributionThreshold, distributionWindow, cushionBarModel, cushionTileModel, effectiveNextFixture, gamesLeftTileModel, gamesLeftExtraModel, heroGameweekFocus, weekendFixtureSettled, positionTileModel, rivalBarFill, decimalToFractional, dedupeUpdates, fanVoice, kickoffMs,
  fixturesCollapseLabel, fixturesExpandLabel, formatOddsNote, frequencyLine, pctWhole, sortRootingFixtures, impliedPct, isClubVoice, isLocalPundit, isStaleTransferStory, latestTags, latestKicker, LATEST_KICKERS, isLocalSource, isSixPointer, latestBattleItems, marketXPts, matchweekPhase, matchweekTiming, mulberry32,
  ordinal, parseDateLabel, effectiveWanted, resultImpact, resultOutcomeLabel, rootingSide, rootingWanted, roundVerdictHeadline, weekendProgress, cleanWeekendVerdict, weekendResultVerdict, punditArc, punditDateLabel, punditFlip, punditOutletLabel, punditTime, recentUpdates, scrapTeams, shortTeam, shortTeamNamesInText, noOrphanHeadline, latestStoryShirtTeam, shirtColours,
  shareCardModel, simulate, statsTileModel, matchStatsLine, simulateSteps, survivalColour, swingSignificance, type Snapshot,
} from "../src/lib";

const snap = (JSON.parse(readFileSync(new URL("../data.json", import.meta.url), "utf8")) as { snapshot: Snapshot }).snapshot;
const item = (over: Partial<Snapshot["updates"][number]> = {}): Snapshot["updates"][number] => ({
  date: "21 Dec 2026", headline: "Coventry City beat Chelsea", detail: "Detail.",
  impact: "helps", category: "Coventry result",
  sourceLabel: "BBC", sourceUrl: "https://example.com/x", ...over,
});

describe("short team names", () => {
  test("approved fan names, formal only table/SEO", () => {
    expect(shortTeam("AFC Bournemouth")).toBe("Bournemouth");
    expect(shortTeam("Tottenham Hotspur")).toBe("Spurs");
    expect(shortTeam("Aston Villa")).toBe("Villa");
    expect(shortTeam("Crystal Palace")).toBe("Palace");
    expect(shortTeam("Hull City")).toBe("Hull");
    expect(shortTeam("Ipswich Town")).toBe("Ipswich");
    expect(shortTeam("Leeds United")).toBe("Leeds");
    expect(shortTeam("Manchester City")).toBe("Man City");
    expect(shortTeam("Manchester United")).toBe("Man Utd");
    expect(shortTeam("Newcastle United")).toBe("Newcastle");
    expect(shortTeam("Nottingham Forest")).toBe("Forest");
    expect(shortTeam("Coventry City")).toBe("Coventry");
    expect(shortTeam("Arsenal")).toBe("Arsenal");
    expect(shortTeam("Unknown FC")).toBe("Unknown FC");
  });
  test("prose shortening keeps possessives", () => {
    expect(shortTeamNamesInText("Manchester United target Hall; Tottenham Hotspur v AFC Bournemouth"))
      .toBe("Man Utd target Hall; Spurs v Bournemouth");
    expect(shortTeamNamesInText("Sunderland interested in Manchester United's Amad Diallo"))
      .toBe("Sunderland interested in Man Utd's Amad Diallo");
    expect(shortTeamNamesInText("the exiled Tottenham forward")).toBe("the exiled Spurs forward");
    expect(formatOddsNote("Bookies: us 4.82, Manchester United 1.75")).toBe("Bookies: Sky Blues 15/4, Man Utd 3/4");
  });
});

describe("no-orphan teaser headline (v1.18.4)", () => {
  test("last two words joined so no single word wraps alone", () => {
    expect(noOrphanHeadline("Everton chase Fernandez")).toBe("Everton chase\u00a0Fernandez");
    expect(noOrphanHeadline("Coventry odds cut to 4/6")).toBe("Coventry odds cut to\u00a04/6");
    expect(noOrphanHeadline("Coventry beaten again, 1-3")).toBe("Coventry beaten again,\u00a01-3");
  });
  test("short headlines untouched", () => {
    expect(noOrphanHeadline("Lampard speaks")).toBe("Lampard speaks");
    expect(noOrphanHeadline("  Coventry win  ")).toBe("Coventry win");
  });
});

describe("latest teaser story shirt (v1.17.3)", () => {
  const shirt = (headline: string, detail = "Detail.") => latestStoryShirtTeam({ headline, detail });
  test("single-club headline gets that club, Coventry is sky blue", () => {
    expect(shirt("Fulham cut to 2/1 to go down")).toBe("Fulham");
    expect(shirt("Man Utd climb out of drop zone")).toBe("Manchester United");
    expect(shirt("Palace lose three to injury")).toBe("Crystal Palace");
    expect(shirt("Coventry City injury list grows")).toBe("Coventry City");
    expect(shirt("Lampard 7/1 in sack race")).toBe("Coventry City");
    expect(shirt("Our January budget is tight")).toBe("Coventry City");
    expect(shirtColours(shirt("Lampard 7/1 in sack race")!).body).toBe("#6cb4e4");
  });
  test("multi-club or ambiguous headline hides the shirt", () => {
    expect(shirt("Chelsea beat us 3-1")).toBeNull();
    expect(shirt("We lose to Chelsea, odds shorten")).toBeNull();
    expect(shirt("Palace draw with Arsenal")).toBeNull();
    expect(shirt("United climb out", "Man Utd beat Forest 2-0.")).toBeNull();
  });
  test("no club in headline: detail subject only", () => {
    // Possessive subject keeps its shirt with an opponent later.
    expect(shirt("Arbeloa favourite for sack",
      "Fulham's 4-0 home defeat by Brighton stretched their winless run.")).toBe("Fulham");
    // Coventry person subject keeps sky blue with an opponent later.
    expect(shirt("Awoniyi out until February",
      "Lampard does not expect Awoniyi back before February after the injury suffered against Palace."))
      .toBe("Coventry City");
    // Single-club first sentence.
    expect(shirt("Moyes pressure grows",
      "Everton have lost three straight and taken two points from six.")).toBe("Everton");
    // Coventry-owner evidence in the detail ("for our Chelsea
    // clash") names the owner even when buried late (Ops 66).
    expect(shirt("Eccles out with ankle injury",
      "The Football Faithful reports Josh Eccles is out with an ankle injury for our Chelsea clash."))
      .toBe("Coventry City");
    // No club anywhere, or empty detail.
    expect(shirt("Sack race hots up", "Something happened somewhere.")).toBeNull();
    expect(shirt("Sack race hots up", "")).toBeNull();
  });
  test("story owner, not opponent mentioned (Ops 64/66)", () => {
    // Our player banned for the next opponent: sky blue, not theirs.
    expect(shirt("Yirenkyi banned for Brentford",
      "Yirenkyi is suspended against Brentford after his fifth yellow card against Chelsea, Sports Mole reports. One fewer option as we defend a three-point cushion above the drop zone."))
      .toBe("Coventry City");
    expect(shirt("Rudoni a doubt for Brentford",
      "Rudoni is a doubt after a knock. Lose our key man and it gets harder."))
      .toBe("Coventry City");
    expect(shirt("Rudoni a doubt for our Chelsea clash",
      "Rudoni's a doubt for Chelsea after calf discomfort. Lose our key man Sunday."))
      .toBe("Coventry City");
    expect(shirt("Rudoni major Brentford doubt",
      "Lampard says Rudoni still has shoulder pain before Brentford. Lose our four-goal creator and staying clear gets harder."))
      .toBe("Coventry City");
    expect(shirt("Brentford lose Jensen for Wednesday",
      "Brentford midfielder Mathias Jensen misses Wednesday at our place with a knock. Their midfield is weaker."))
      .toBe("Brentford");
    // Rival player: owner club before the opponent in the detail.
    expect(shirt("Garner suspended v Sunderland",
      "Garner misses Everton v Sunderland on Boxing Day. Edge to Sunderland below us."))
      .toBe("Everton");
    // Opponent named, no owner evidence anywhere: hide, never guess.
    expect(shirt("Smith banned for Brentford",
      "Smith is suspended against Brentford after a red card.")).toBeNull();
    // Rival subject with bare gap wording stays the rival's shirt.
    expect(shirt("Palace lose three to injury",
      "Palace lose three to injury, four behind us.")).toBe("Crystal Palace");
    // Transfer destination is not the owner.
    expect(shirt("Simms could leave us for Leeds", "Leeds want Simms.")).toBeNull();
  });
});

describe("odds conversion", () => {
  test("decimal to nearest standard fractional", () => {
    expect(decimalToFractional(4.82)).toBe("15/4");
    expect(decimalToFractional(1.75)).toBe("3/4");
    expect(decimalToFractional(3.8)).toBe("14/5");
    expect(decimalToFractional(1.83)).toBe("5/6");
    expect(decimalToFractional(2)).toBe("1/1");
    expect(decimalToFractional(9.5)).toBe("17/2");
  });
  test("edge cases pass through, never crash", () => {
    expect(decimalToFractional(1)).toBe("1");
    expect(decimalToFractional(0.5)).toBe("0.5");
    expect(decimalToFractional(Number.NaN)).toBe("NaN");
    expect(decimalToFractional(1000)).toBe("100/1"); // ladder cap
  });
  test("odds notes convert decimals, keep fractional", () => {
    expect(formatOddsNote("Bookies: us 4.82, Chelsea 1.75")).toBe("Bookies: Sky Blues 15/4, Chelsea 3/4");
    expect(formatOddsNote("Bookies: us 17/2, Liverpool 4/13")).toBe("Bookies: Sky Blues 17/2, Liverpool 4/13");
    expect(formatFixtureOdds({ oddsNote: "Bookies: us 4.82, Chelsea 1.75", drawOdds: "10/3" } as never))
      .toBe("Bookies: Sky Blues 15/4, Draw 10/3, Chelsea 3/4");
    expect(formatFixtureOdds({ oddsNote: "Bookies: us 3.80, draw 3.70, Brentford 1.83" } as never))
      .toBe("Bookies: Sky Blues 14/5, Draw 11/4, Brentford 5/6");
    expect(formatFixtureOdds({} as never)).toBeNull();
  });
  test("implied percentage", () => {
    expect(impliedPct("10/11")).toBeCloseTo(52.381, 2);
    expect(impliedPct("2/5")).toBeCloseTo(71.429, 2);
    expect(impliedPct("1/1")).toBe(50);
  });
  test("bookies fair scaling on live data shape", () => {
    const fair = bookiesFair(snap);
    // Derive from the published price: hard-coding a past price (10/11
    // = 52.381) blocked the 20:45 publish on 27 Dec 2026 when the
    // market moved Coventry to about 8/11. impliedPct itself is
    // pinned by the fixed examples above.
    expect(fair.rawRelegation).toBeCloseTo(impliedPct(snap.odds.coventry), 6);
    expect(snap.odds.rivals["Coventry City"]).toBe(snap.odds.coventry);
    expect(fair.bookTotal).toBeGreaterThan(250);
    expect(fair.fairSurvival + fair.fairRelegation).toBeCloseTo(100, 6);
    expect(fair.fairRelegation).toBeGreaterThan(3);
    expect(fair.fairRelegation).toBeLessThan(97);
    // Regression: a moved Coventry price flows through, never stale.
    const moved = structuredClone(snap);
    moved.odds.coventry = "8/11";
    moved.odds.rivals["Coventry City"] = "8/11";
    expect(bookiesFair(moved).rawRelegation).toBeCloseTo(57.895, 2);
  });
  test("bookies fair power de-vigging (r/ccfc feedback, 1 Jan 2027)", () => {
    // Fixture: one book's priced market as published 31 Dec 2026.
    const fix = structuredClone(snap);
    fix.odds.coventry = "4/6";
    fix.odds.rivals = { "Ipswich Town": "1/4", "Manchester City": "8/13", "Coventry City": "4/6",
      "Crystal Palace": "11/8", "Fulham": "2/1", "Sunderland": "11/4", "Everton": "8/1",
      "Hull City": "10/1", "Manchester United": "14/1" };
    fix.opta = fix.opta.filter((o) => o.team in fix.odds.rivals || o.team === "Nottingham Forest");
    for (const o of fix.opta) if (o.team === "Nottingham Forest") o.relegationPct = 4.53;
    const fair = bookiesFair(fix);
    expect(fair.rawRelegation).toBeCloseTo(60, 6);
    expect(fair.fairRelegation).toBeGreaterThan(54);
    expect(fair.fairRelegation).toBeLessThan(57);
    expect(fair.fairSurvival).toBeGreaterThan(43);
    expect(fair.fairSurvival).toBeLessThan(46);
    // Gloomier than old proportional scaling (53.6 down / 46.4 up).
    expect(fair.fairRelegation).toBeGreaterThan((60 * (300 - fair.residual)) / (fair.bookTotal ?? 1));
    // No margin to remove: never invent one.
    const flat = structuredClone(fix);
    flat.odds.rivals = { "Coventry City": "4/6", A: "4/1", B: "4/1", C: "4/1", D: "4/1", E: "4/1" };
    flat.opta = [];
    expect(bookiesFair(flat).fairRelegation).toBeCloseTo(60, 6);
  });
  test("bookies fair falls back to raw with too few rivals", () => {
    const thin = structuredClone(snap);
    thin.odds.rivals = { "Coventry City": "10/11" };
    const fair = bookiesFair(thin);
    expect(fair.bookTotal).toBeNull();
    expect(fair.fairRelegation).toBeCloseTo(fair.rawRelegation, 6);
  });
});

describe("dates and ordinals", () => {
  test("parseDateLabel", () => {
    expect(parseDateLabel("20 Dec 2026")).toBe(Date.UTC(2026, 11, 20));
    expect(parseDateLabel("21 December 2026")).toBe(Date.UTC(2026, 11, 21));
    expect(parseDateLabel("December 2026")).toBe(Date.UTC(2026, 11, 1));
    expect(parseDateLabel("Sat 27 Dec")).toBeNull(); // no year: fixture label, not a date
    expect(parseDateLabel("garbage")).toBeNull();
    expect(parseDateLabel("")).toBeNull();
  });
  test("ordinal", () => {
    const cases: [number, string][] = [[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"],
      [11, "11th"], [12, "12th"], [13, "13th"], [15, "15th"], [21, "21st"], [22, "22nd"], [23, "23rd"]];
    for (const [n, want] of cases) expect(ordinal(n)).toBe(want);
  });
  test("punditTime prefers sortDate for ranges", () => {
    const p = { pundit: "X", outlet: "Y", date: "2–3 Dec 2026", sortDate: "2026-12-03",
      paraphrase: "p", sentiment: "backing" as const, sourceUrl: "https://example.com" };
    expect(punditTime(p)).toBe(Date.parse("2026-12-03"));
  });
  test("pundit receipts keep the arc and spot flips", () => {
    const take = (date: string, sentiment: "backing" | "worried" | "writing-off") => ({
      pundit: "Alan Shearer", outlet: "X", date, sortDate: date,
      paraphrase: "Take.", sentiment, kicker: "K", sourceUrl: "https://example.com",
    });
    const all = [take("2026-12-18", "worried"), take("2026-08-28", "writing-off"),
      { ...take("2026-12-11", "backing"), pundit: "Someone Else" }];
    const arc = punditArc(all, "alan shearer");
    expect(arc.map((p) => p.sortDate)).toEqual(["2026-08-28", "2026-12-18"]);
    expect(punditFlip(arc)).toBe("warmer");
    expect(punditFlip([take("2026-08-28", "backing"), take("2026-12-18", "writing-off")])).toBe("colder");
    expect(punditFlip([take("2026-08-28", "backing"), take("2026-12-18", "backing")])).toBeNull();
    expect(punditFlip(arc.slice(0, 1))).toBeNull();
    // Live data: Shearer's August write-off is kept behind his December take.
    const live = punditArc(snap.pundits ?? [], "Alan Shearer");
    expect(live.length).toBeGreaterThanOrEqual(2);
    expect(live[0].sentiment).toBe("writing-off");
  });
  test("pundit attribution is one standard format", () => {
    expect(punditOutletLabel("Betfair via Wales Gazette")).toBe("Betfair");
    expect(punditOutletLabel("Football Insider via Gunners")).toBe("Football Insider");
    expect(punditOutletLabel("Football Insider")).toBe("Football Insider");
    const p = { pundit: "X", outlet: "Y via Z", date: "2–3 Dec 2026", sortDate: "2026-12-03",
      paraphrase: "p", sentiment: "backing" as const, sourceUrl: "https://example.com" };
    expect(punditDateLabel(p)).toBe("3 Dec 2026");
    expect(punditDateLabel({ ...p, date: "18 December 2026", sortDate: "2026-12-18" })).toBe("18 Dec 2026");
  });
});

describe("scrap and six-pointers", () => {
  test("scrap is bottom nine by position, derived not frozen", () => {
    const scrap = scrapTeams(snap);
    expect(scrap).toHaveLength(9);
    expect(scrap).toContain("Coventry City");
    const moved = structuredClone(snap);
    moved.table = moved.table.map((t) => t.team === "Coventry City" ? { ...t, pos: 5 } : t);
    expect(scrapTeams(moved)).not.toContain("Coventry City");
  });
  test("six-pointer only against scrap rivals", () => {
    expect(isSixPointer(snap, "Coventry City")).toBe(false);
    expect(isSixPointer(snap, "Arsenal")).toBe(false);
    const rival = scrapTeams(snap).find((t) => t !== "Coventry City")!;
    expect(isSixPointer(snap, rival)).toBe(true);
  });
});

describe("xPts accessors", () => {
  test("market aliases, blend is fixtures-only midpoint", () => {
    const f = snap.fixtures[0]!;
    expect(marketXPts(f)).toBe(f.marketXPts ?? f.xPts ?? 0);
    expect(blendedXPts(f)).toBeCloseTo(((f.marketXPts ?? 0) + (f.formXPts ?? 0)) / 2, 2);
    expect(blendedXPts({ ...f, blendedXPts: null, formXPts: null })).toBe(marketXPts(f));
  });
});

describe("editorial rules", () => {
  test("rumours forced to Watch and labelled once", () => {
    // RUMOUR tag is the label (v1.18.11): no "(rumour)" suffix ever.
    const [r] = applyImpactRules([item({ category: "Transfer rumour", headline: "Coventry eye striker (rumour)", impact: "helps" })]);
    expect(r!.impact).toBe("watch");
    expect(r!.headline).toBe("Coventry eye striker");
    const [again] = applyImpactRules([r!]);
    expect(again!.headline).toBe("Coventry eye striker");
    // Category does not say rumour: still no bracket — tag labels it.
    const [t] = applyImpactRules([item({ category: "Transfer", headline: "Coventry eye striker", impact: "helps" })]);
    expect(t!.headline).toBe("Coventry eye striker");
    expect(t!.impact).toBe("watch");
  });
  test("fan naming: Sky Blues headlines/cards, rumour tag detection (v1.18.11)", () => {
    expect(fanTeamName("Coventry City")).toBe("Sky Blues");
    expect(fanTeamName("Crystal Palace")).toBe("Palace");
    expect(fanHeadline("Coventry beaten again, 1-3")).toBe("Sky Blues beaten again, 1-3");
    expect(fanHeadline("Coventry City eye Vagiannidis (rumour)")).toBe("Sky Blues eye Vagiannidis");
    expect(fanHeadline("Coventry's Rudoni wanted")).toBe("Sky Blues' Rudoni wanted");
    expect(fanHeadline("BBC Coventry & Warwickshire: Lampard")).toBe("BBC Coventry & Warwickshire: Lampard");
    expect(fanHeadline("CoventryLive: team news")).toBe("CoventryLive: team news");
    expect(isRumourStory(item({ category: "Transfer", headline: "Everton chase Fernandez", detail: "Unconfirmed." }))).toBe(true);
    expect(isRumourStory(item({ category: "Transfer", headline: "Sky Blues sign striker", detail: "Confirmed signing." }))).toBe(false);
    expect(isRumourStory(item({ category: "Result / odds", headline: "Sky Blues beaten", detail: "Full time." }))).toBe(false);
    expect(latestKickerLabel(item({ category: "Transfer", headline: "Everton chase Fernandez", detail: "Unconfirmed." }))).toBe("Transfer rumour");
    expect(latestKicker(item({ category: "Contract", headline: "Sakamoto in new-deal talks", detail: "In contract talks with us, tie him down." }))).toBe("Contract");
    expect(latestKicker(item({ category: "Team news", headline: "Palace face 14 games in 45 days", detail: "14 matches in 45 days." }))).toBe("Manager / boardroom");
  });
  test("manager changes forced to Watch", () => {
    const [r] = applyImpactRules([item({ category: "Managerial", headline: "Ipswich sack Gary O'Neil", impact: "helps" })]);
    expect(r!.impact).toBe("watch");
  });
  test("confirmed signing keeps its impact", () => {
    const [r] = applyImpactRules([item({ category: "Confirmed signing", headline: "Coventry sign striker", impact: "helps" })]);
    expect(r!.impact).toBe("helps");
  });
  test("dedupe keeps the newest telling of the same story", () => {
    const a = item({ detail: "Newest telling." });
    const b = item({ detail: "A much longer older detail of the same story." });
    const kept = dedupeUpdates([a, b]);
    expect(kept).toHaveLength(1);
    expect(kept[0]!.detail).toContain("Newest");
  });
  test("recentUpdates windows to last week and caps", () => {
    const s = structuredClone(snap);
    s.asOf = "22 December 2026";
    s.updates = [
      item({ date: "22 Dec 2026", headline: "Coventry City beat Chelsea" }),
      item({ date: "1 Dec 2026", headline: "Arsenal beat Liverpool in a thriller" }),
      item({ date: "25 Dec 2026", headline: "Future story about Everton" }),
    ];
    const recent = recentUpdates(s);
    expect(recent.map((u) => u.headline)).toEqual(["Coventry City beat Chelsea"]);
  });
  test("latestBattleItems merges fields, dedupes, windows 14 days, caps 100", () => {
    const s = structuredClone(snap);
    s.asOf = "23 December 2026";
    const story = item({ date: "22 Dec 2026", headline: "Man Utd fans protest at training ground", category: "Fan unrest", impact: "helps" });
    s.latest = [story];
    s.updates = [story, item({ date: "10 Dec 2026", headline: "Arsenal beat Liverpool in a thriller", category: "Result" })];
    s.tracker = [item({ date: "8 Dec 2026", headline: "Everton takeover talks collapse", category: "Takeover", impact: "helps" })];
    const latest = latestBattleItems(s);
    // 10 Dec is within 14 days of 23 Dec; 8 Dec is not. Duplicate story once.
    expect(latest.map((u) => u.headline)).toEqual([
      "Man Utd fans protest at training ground",
      "Arsenal beat Liverpool in a thriller",
    ]);
    // Fan unrest is Watch however extraction tagged it.
    expect(latest[0]!.impact).toBe("watch");
    const many = structuredClone(snap);
    many.asOf = "23 December 2026";
    many.latest = Array.from({ length: 130 }, (_, i) =>
      item({ date: "23 Dec 2026", headline: `Story${i} alpha${i} bravo${i} charlie${i}`, category: "Team news", impact: "watch" }));
    many.updates = []; many.tracker = [];
    expect(latestBattleItems(many)).toHaveLength(100);
  });
  test("Helps/Hurts whitelist: only results, confirmed deals, injuries, suspensions, deductions, odds moves, congestion", () => {
    const cases: [string, string, string][] = [
      ["Result", "Leeds beat Fulham", "helps"],
      ["Confirmed signing", "Coventry sign striker", "helps"],
      ["Confirmed sale", "Ipswich sell top scorer", "helps"],
      ["Injury", "Palace lose striker to injury", "helps"],
      ["Suspension", "Everton midfielder suspended", "helps"],
      ["Points deduction", "Man City deducted ten points", "helps"],
      ["Fan unrest", "Ipswich fans call for manager to go", "watch"],
      ["Boardroom", "Board give manager vote of confidence", "watch"],
      ["Takeover", "Everton takeover completed", "watch"],
      ["PSR charge", "Forest charged over PSR breach", "watch"],
      ["Postponement", "Fulham game postponed", "watch"],
      ["International call-up", "Sunderland lose two to AFCON", "watch"],
      ["Contract", "Hull striker out of contract in June", "watch"],
      ["Dressing room", "United fallout after training bust-up", "watch"],
      ["Fixture congestion", "Palace face 14 games in 45 days", "helps"],
      ["Odds move", "Bookies ease our relegation odds", "helps"],
      ["Manager rumour", "Ipswich manager facing the sack", "watch"],
      ["Team news", "Rudoni fit for Chelsea", "watch"],
    ];
    for (const [category, headline, expected] of cases) {
      const [r] = applyImpactRules([item({ category, headline, impact: "helps" })]);
      expect(r!.impact).toBe(expected);
    }
  });
  test("odds moves keep their tagged direction (Kevin, 23 Dec 2026)", () => {
    // Our odds easing helps; a rival's odds easing (market expects
    // them to climb, dragging us in) hurts; no direction = Watch.
    const [ease] = applyImpactRules([item({ category: "Odds move", headline: "Bookies ease our relegation odds", impact: "helps" })]);
    expect(ease!.impact).toBe("helps");
    const [rival] = applyImpactRules([item({ category: "Odds move", headline: "Bottom United only 5/1 to go down", impact: "hurts" })]);
    expect(rival!.impact).toBe("hurts");
    const [flat] = applyImpactRules([item({ category: "Odds move", headline: "Relegation odds round-up", impact: "watch" })]);
    expect(flat!.impact).toBe("watch");
  });
  test("fixture congestion keeps its tagged direction (Kevin, 23 Dec 2026)", () => {
    // A rival's congestion helps us; ours hurts; no direction = Watch.
    const [rival] = applyImpactRules([item({ category: "Fixture congestion", headline: "Palace face 14 games in 45 days", impact: "helps" })]);
    expect(rival!.impact).toBe("helps");
    const [ours] = applyImpactRules([item({ category: "Fixture congestion", headline: "We face four games in ten days", impact: "hurts" })]);
    expect(ours!.impact).toBe("hurts");
    const [flat] = applyImpactRules([item({ category: "Fixture congestion", headline: "Festive fixture pile-up looms", impact: "watch" })]);
    expect(flat!.impact).toBe("watch");
  });
  test("same suspension told twice dedupes (Kelleher, Kevin 23 Dec 2026)", () => {
    const a = item({ category: "Suspension", date: "20 Dec 2026", headline: "Kelleher banned at Ipswich",
      detail: "Kelleher banned at Ipswich. Edge to side below us in game we need them to lose.", impact: "hurts" });
    const b = item({ category: "Suspension", date: "19 Dec 2026", headline: "Kelleher suspended for Brentford",
      detail: "Kelleher sent off, misses Ipswich trip. Boosts rival below us — hurts us.", impact: "hurts" });
    expect(dedupeUpdates([a, b])).toHaveLength(1);
    // A different player's ban in the same game is a different story.
    const c = item({ category: "Suspension", date: "20 Dec 2026", headline: "Garner suspended v Sunderland",
      detail: "Garner out v Sunderland Boxing Day.", impact: "hurts" });
    expect(dedupeUpdates([a, c])).toHaveLength(2);
    // Garner x3 / Mateta x3 (Kevin, 23 Dec 2026): one story each,
    // whatever the headline, date or impact tagging.
    const garner = [
      item({ category: "Suspension", date: "22 Dec 2026", headline: "Garner suspended v Sunderland", detail: "Garner misses Everton v Sunderland on Boxing Day.", impact: "watch" }),
      item({ category: "Suspension", date: "20 Dec 2026", headline: "James Garner suspended for Everton", detail: "Garner banned until 29 Dec, misses Sunderland.", impact: "helps" }),
      item({ category: "Suspension", date: "20 Dec 2026", headline: "Everton lose Garner to ban", detail: "Garner out v Sunderland Boxing Day.", impact: "hurts" }),
    ];
    expect(dedupeUpdates(garner)).toHaveLength(1);
    const mateta = [
      item({ category: "Injury", date: "20 Dec 2026", headline: "Mateta doubtful for Palace", detail: "Mateta doubtful, thigh problem.", impact: "watch" }),
      item({ category: "Injury", date: "20 Dec 2026", headline: "Mateta hamstring doubt", detail: "Mateta limped off at Sunderland, hamstring. Palace losing their talisman helps us.", impact: "watch" }),
      item({ category: "Injury", date: "20 Dec 2026", headline: "Palace sweat on Mateta", detail: "Mateta racing to face Arsenal Sunday.", impact: "watch" }),
    ];
    expect(dedupeUpdates(mateta)).toHaveLength(1);
    // Same match, two result headlines; same transfer target, two
    // headlines from one source page.
    expect(dedupeUpdates([
      item({ category: "Result", date: "20 Dec 2026", headline: "Palace blow 2-0 lead at Sunderland", detail: "Palace let a lead slip at Sunderland.", impact: "helps" }),
      item({ category: "Weekend result", date: "20 Dec 2026", headline: "Sunderland 2-2 Crystal Palace", detail: "Sunderland nick a point off Palace.", impact: "helps" }),
    ])).toHaveLength(1);
    expect(dedupeUpdates([
      item({ category: "Transfer rumour", date: "22 Dec 2026", headline: "United target Robinson, Simakan", detail: "United want Robinson or Hall, Simakan and a striker.", impact: "watch" }),
      item({ category: "Transfer rumour", date: "22 Dec 2026", headline: "United target Hall and Robinson", detail: "United want Hall or Robinson plus Simakan.", impact: "watch" }),
    ])).toHaveLength(1);
    // Odds arc is not a duplicate: cut one day, ease the next.
    expect(dedupeUpdates([
      item({ category: "Odds move", date: "21 Dec 2026", headline: "Bookies ease our relegation odds", detail: "Our price drifted from 8/15 to 8/11.", impact: "helps" }),
      item({ category: "Odds move", date: "20 Dec 2026", headline: "Bookies cut our relegation odds", detail: "Our price cut from 4/5 to 8/15.", impact: "hurts" }),
    ])).toHaveLength(2);
    // The same player banned again weeks later is a new story.
    const d = item({ category: "Suspension", date: "20 Jan 2027", headline: "Kelleher suspended for Brentford",
      detail: "Kelleher sent off again, misses Ipswich trip.", impact: "hurts" });
    expect(dedupeUpdates([a, d])).toHaveLength(2);
  });
  test("fan voice and source label cleanup", () => {
    expect(fanVoice("Coventry City are 15th. Coventry's form is poor."))
      .toBe("We are 15th. our form is poor.");
    // Outlet names are not the team (Kevin screenshot, 23 Dec 2026:
    // "BBC us & Warwickshire say…").
    expect(fanVoice("BBC Coventry & Warwickshire say Coventry are in talks."))
      .toBe("BBC Coventry & Warwickshire say We are in talks.");
    expect(fanVoice("Coventry Telegraph reckon Coventry City have a chance."))
      .toBe("Coventry Telegraph reckon We have a chance.");
    expect(fanVoice("CoventryLive: Coventry's next game."))
      .toBe("CoventryLive: our next game.");
    expect(cleanSourceLabel("Reuters")).toBe("Reuters");
    // Standard Latest attribution: plain outlet only (23 Dec 2026 bug:
    // "EPL News reporting Sky Sports News · 22 Dec 2026" on live).
    expect(cleanSourceLabel("EPL News reporting Sky Sports News, 22 Dec 2026")).toBe("EPL News");
    expect(cleanSourceLabel("Football League World via Yardbarker")).toBe("Football League World");
    expect(cleanSourceLabel("The Hard Tackle citing Football Insider")).toBe("The Hard Tackle");
    expect(cleanSourceLabel("Oddschecker relegation odds, 21 Dec 2026")).toBe("Oddschecker");
    expect(cleanSourceLabel("Premier League News Now injury list, updated 21 Dec 2026"))
      .toBe("Premier League News Now");
    expect(cleanSourceLabel("ESPN transfer rumours, 22 Dec 2026")).toBe("ESPN");
    expect(cleanSourceLabel("The Precedent, 22 Dec 2026")).toBe("The Precedent");
    expect(cleanSourceLabel("Last Man Standing HQ")).toBe("Last Man Standing HQ");
  });
});

describe("model sanity", () => {
  test("mulberry32 deterministic and in range", () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
  test("simulate deterministic, sane, monotonic in scenario", () => {
    const base = simulate(snap, {}, false, 2000);
    expect(simulate(snap, {}, false, 2000).survivalPct).toBe(base.survivalPct);
    expect(base.survivalPct).toBeGreaterThan(5);
    expect(base.survivalPct).toBeLessThan(95);
    expect(base.medianPoints).toBeGreaterThan(25);
    expect(base.medianPoints).toBeLessThan(55);
    expect(base.p10Points).toBeLessThanOrEqual(base.medianPoints);
    expect(base.medianPoints).toBeLessThanOrEqual(base.p90Points);
    // v1.6.0 distribution: bins sum to all seasons, conditional
    // survival rises with the total, mean sits near the median.
    expect(base.distribution.reduce((sum, bin) => sum + bin.pct, 0)).toBeCloseTo(100, 6);
    expect(base.meanPoints).toBeGreaterThan(base.medianPoints - 3);
    expect(base.meanPoints).toBeLessThan(base.medianPoints + 3);
    const coinFlip = distributionThreshold(base.distribution, 50);
    const likelySafe = distributionThreshold(base.distribution, 75);
    expect(coinFlip).not.toBeNull();
    expect(likelySafe).not.toBeNull();
    expect(likelySafe!).toBeGreaterThanOrEqual(coinFlip!);
    const window = distributionWindow(base.distribution, [base.meanPoints]);
    expect(window.length).toBeGreaterThanOrEqual(11);
    expect(window.length).toBeLessThan(base.distribution.length);
    expect(window[0]!.points).toBeLessThanOrEqual(Math.floor(base.meanPoints));
    expect(window[window.length - 1]!.points).toBeGreaterThanOrEqual(Math.ceil(base.meanPoints));
    const nextFive = snap.fixtures.slice(0, 5);
    const winAll = simulate(snap, Object.fromEntries(nextFive.map((f) => [f.matchweek, "W"])), false, 2000);
    const loseAll = simulate(snap, Object.fromEntries(nextFive.map((f) => [f.matchweek, "L"])), false, 2000);
    expect(winAll.survivalPct).toBeGreaterThan(base.survivalPct);
    expect(loseAll.survivalPct).toBeLessThan(base.survivalPct);
  });
  test("chunked simulateSteps returns identical fixed-seed results", () => {
    // The worker/chunked-fallback path must never change a published
    // figure: same seed, same RNG order, byte-identical result.
    const nextMw = snap.fixtures[0]!.matchweek;
    for (const [scenario, city] of [
      [{}, false],
      [{}, true],
      [{ [nextMw]: "W" as const }, false],
    ] as const) {
      const expected = simulate(snap, scenario, city, 1500);
      const steps = simulateSteps(snap, scenario, city, 1500, 200);
      const progress: number[] = [];
      let step = steps.next();
      while (!step.done) {
        progress.push(step.value);
        step = steps.next();
      }
      expect(step.value).toEqual(expected);
      expect(progress).toEqual([200, 400, 600, 800, 1000, 1200, 1400]);
    }
    // Chunk larger than the run: no yields, same answer.
    const steps = simulateSteps(snap, {}, false, 300, 6000);
    const first = steps.next();
    expect(first.done).toBe(true);
    expect(first.value).toEqual(simulate(snap, {}, false, 300));
  });
  test("distribution bands: red / amber / green / dark green", () => {
    expect(distributionBand(0).key).toBe("likely-down");
    expect(distributionBand(49.9).key).toBe("likely-down");
    expect(distributionBand(50).key).toBe("coin-flip");
    expect(distributionBand(74.9).key).toBe("coin-flip");
    expect(distributionBand(75).key).toBe("likely-safe");
    expect(distributionBand(89.9).key).toBe("likely-safe");
    expect(distributionBand(90).key).toBe("very-likely-safe");
    expect(distributionWindow([], [])).toEqual([]);
    expect(distributionThreshold([], 50)).toBeNull();
  });
  test("city deduction never hurts us", () => {
    const off = simulate(snap, {}, false, 2000);
    const on = simulate(snap, {}, true, 2000);
    expect(on.survivalPct).toBeGreaterThanOrEqual(off.survivalPct);
  });
  test("scenario beyond next five is ignored by design", () => {
    const far = snap.fixtures[10]!;
    const base = simulate(snap, {}, false, 1000);
    expect(simulate(snap, { [far.matchweek]: "W" }, false, 1000).survivalPct).toBe(base.survivalPct);
  });
  test("survival colour scale endpoints and clamping", () => {
    expect(survivalColour(0).text).toContain("hsl(4 ");
    expect(survivalColour(50).text).toContain("hsl(40 ");
    expect(survivalColour(100).text).toContain("hsl(150 ");
    expect(survivalColour(-20).text).toBe(survivalColour(0).text);
    expect(survivalColour(140).text).toBe(survivalColour(100).text);
  });
  test("swing significance label text and heat colour", () => {
    expect(swingSignificance("Big swing")).toEqual({ text: "Big", colour: "hsl(40 90% 70%)" });
    expect(swingSignificance("Huge swing")).toEqual({ text: "Huge", colour: "hsl(24 96% 68%)" });
    expect(swingSignificance("Season-defining swing")).toEqual({ text: "Season-defining", colour: "hsl(4 92% 74%)" });
    expect(swingSignificance("Odd label")).toEqual({ text: "Odd label", colour: "#ffffff" });
  });
  test("computed verdict branches", () => {
    const base = { points: 16, gamesLeft: 22, optaSurvival: 60.8, bookiesSurvival: 49, bookiesOdds: "10/11" };
    expect(computedVerdict({ ...base, pos: 19, cushion: -2 }).lead).toContain("In the drop");
    expect(computedVerdict({ ...base, pos: 15, cushion: 4, nextOpponent: "Chelsea", nextVenue: "H", nextDate: "Sun 27 Dec", lastResult: "D", daysToNext: 4 }).lead)
      .toBe("Four clear, doubters rattled — Chelsea,\u00a0you're\u00a0next!");
    expect(computedVerdict({ ...base, pos: 15, cushion: 4 }).rest).toContain("60.8%");
    expect(computedVerdict({ ...base, pos: 15, cushion: 4, nextOpponent: "Chelsea", nextVenue: "H", nextDate: "Sun 27 Dec", daysToNext: 4 }).rest).toContain("Chelsea at home Sunday. Beat them, and watch them panic\u00a0below\u00a0us.");
    expect(computedVerdict({ ...base, pos: 15, cushion: 7, nextOpponent: "Brentford", daysToNext: 1, lastResult: "W" }).rest).toContain("tomorrow. Beat them, and watch them panic\u00a0below\u00a0us.");
    expect(computedVerdict({ ...base, pos: 15, cushion: 7, nextOpponent: "Brentford", daysToNext: 0 }).rest).toContain("today. Beat them");
  });
  test("share card model carries live figures and UTM share link", () => {
    const card = shareCardModel({
      season: "2026/27 Premier League",
      lead: "Four clear, doubters rattled — Chelsea, you're next!",
      optaSurvival: 60.8, modelSurvival: 53.4, bookiesSurvival: 50.6,
      bookiesOdds: "10/11", pos: 15, points: 16, cushion: 4, gamesLeft: 22,
      nextOpponent: "Chelsea", nextVenue: "H", nextDate: "Sun 27 Dec",
      nextKickoff: "14:00", asOf: "23 December 2026",
    });
    expect(card.optaPct).toBe("60.8%");
    expect(card.modelPct).toBe("53.4%");
    expect(card.position).toBe("15th");
    expect(card.cushion).toBe("+4");
    expect(card.nextLabel).toBe("Next up · home · Sun 27 Dec · 14:00");
    expect(card.strap).toBe("Beat them, and watch them panic below us.");
    expect(card.chanceHeading).toBe("Opta back us to stay up");
    expect(card.positionLabel).toBe("16 pts banked");
    expect(card.cushionLabel).toBe("Clear of the drop");
    expect(card.bookiesLabel).toBe("Bookmakers");
    expect(card.shareText).toContain("bookies still price us at 10/11 to go down. PUSB!");
    expect(card.shareText).toContain("60.8% to stay up");
    expect(card.shareUrl).toContain("utm_source=share-card");
    expect(card.filename).toBe("sky-blue-survival-2026-12-23.png");
    // Pending model + formal opponent name still produce an honest card.
    const pending = shareCardModel({
      season: "2026/27 Premier League", lead: "In the drop, doubters circling.",
      optaSurvival: 40, modelSurvival: null, bookiesSurvival: 38,
      bookiesOdds: "4/6", pos: 19, points: 12, cushion: -2, gamesLeft: 20,
      nextOpponent: "Tottenham Hotspur", nextVenue: "A", asOf: "23 December 2026",
    });
    expect(pending.modelPct).toBe("––.–%");
    expect(pending.nextValue).toBe("Spurs");
    expect(pending.cushionLabel).toBe("Short of safety");
    expect(pending.strap).toBe("Beat them. Start the climb.");
    expect(pending.chanceHeading).toBe("Opta say we're in trouble");
    expect(pending.state).toBe("in-drop");
    expect(card.buttonLabel).toBe("Share & stir it");
    expect(card.modalTitle).toBe("Ready to share the survival card?");
    const base = { season: "2026/27 Premier League", lead: "x", optaSurvival: 0, modelSurvival: 0, bookiesSurvival: 0, bookiesOdds: "1/100", points: 30, asOf: "24 May 2027" };
    const down = shareCardModel({ ...base, pos: 19, cushion: -4, gamesLeft: 0 });
    expect(down.state).toBe("relegated");
    expect(down.strap).toContain("Down, not done");
    expect(down.shareText).not.toContain("to go down");
    const safe = shareCardModel({ ...base, optaSurvival: 100, pos: 14, cushion: 10, gamesLeft: 2 });
    expect(safe.state).toBe("safe");
    expect(safe.modalTitle).toBe("Ready to share the survival card?");
  });
  test("effective next fixture rolls on once our weekend score lands", () => {
    const fixtures = [
      { matchweek: 17, date: "Sun 27 Dec", opponent: "Chelsea", venue: "H" as const, fdr: 4 },
      { matchweek: 18, date: "Wed 30 Dec", opponent: "Brentford", venue: "H" as const, fdr: 3 },
    ];
    const pending = { matchweek: 17, fixtures: [{ home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec" }] };
    const played = { matchweek: 17, fixtures: [{ home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", homeGoals: 2, awayGoals: 1 }] };
    expect(effectiveNextFixture(fixtures, pending)?.opponent).toBe("Chelsea");
    expect(effectiveNextFixture(fixtures, played)?.opponent).toBe("Brentford");
    // Refresh already rolled fixtures on: first remaining game wins.
    expect(effectiveNextFixture(fixtures.slice(1), played)?.opponent).toBe("Brentford");
    expect(effectiveNextFixture(fixtures, undefined)?.opponent).toBe("Chelsea");
  });
  test("hero gameweek focus phases and rollover (v1.13.13)", () => {
    const fx = [
      { matchweek: 17, date: "Sun 27 Dec", kickoff: "14:00", opponent: "Chelsea", venue: "H" as const, fdr: 4 },
      { matchweek: 18, date: "Wed 30 Dec", kickoff: "19:30", opponent: "Brentford", venue: "H" as const, fdr: 3 },
    ];
    const ko = Date.UTC(2026, 11, 27, 14, 0);
    const mk = (cov: object, a: object, b: object) => ({ matchweek: 17, fixtures: [
      { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec", kickoff: "14:00", ...cov },
      { home: "Manchester United", away: "Nottingham Forest", date: "Sun 27 Dec", ...a },
      { home: "Crystal Palace", away: "Arsenal", date: "Sun 27 Dec", ...b },
    ]});
    const played = { homeGoals: 2, awayGoals: 1 };
    const run = (w: ReturnType<typeof mk>, now = ko, gamesLeft = 22, fixtures = fx) =>
      heroGameweekFocus({ fixtures, weekend: w, gamesLeft, nowMs: now });
    expect(run(mk({}, {}, {}), ko - 3_600_000).phase).toBe("matchday");
    expect(run(mk({}, {}, {}), ko + 60_000).phase).toBe("live");
    expect(run(mk({}, {}, {}), ko + 5 * 3_600_000).phase).toBe("result-pending");
    const roundLive = run(mk(played, {}, {}), ko + 3 * 3_600_000);
    expect(roundLive.phase).toBe("round-live");
    expect(roundLive.opponent).toBe("Chelsea");
    expect(roundLive.result?.outcome).toBe("W");
    expect(computedVerdict({ pos: 15, points: 19, cushion: 6, gamesLeft: 21, optaSurvival: 70, bookiesSurvival: 55, bookiesOdds: "6/4", focus: roundLive }).rest).toContain("six clear for now with two games still to play");
    expect(shareCardModel({ season: "2026/27", lead: "x", optaSurvival: 70, modelSurvival: 60, bookiesSurvival: 55, bookiesOdds: "6/4", pos: 15, points: 19, cushion: 6, gamesLeft: 21, nextOpponent: "Chelsea", asOf: "27 December 2026", focus: roundLive }).nextLabel).toBe("Full time v Chelsea");
    // Halfway rollover: Sun night still Chelsea, after halfway Brentford.
    const held = run(mk(played, played, played), ko + 8 * 3_600_000);
    expect(held.phase).toBe("round-complete");
    expect(held.opponent).toBe("Chelsea");
    expect(held.flipsAtMs).toBeGreaterThan(ko + 24 * 3_600_000);
    expect(run(mk(played, played, played), held.flipsAtMs! + 60_000).opponent).toBe("Brentford");
    expect(run(mk(played, played, { status: "postponed" as const }), ko + 8 * 3_600_000).phase).toBe("round-complete");
    expect(run(mk(played, played, { status: "postponed" as const }), held.flipsAtMs! + 60_000).opponent).toBe("Brentford");
    expect(run(mk(played, played, { status: "delayed" as const }), ko + 8 * 3_600_000).phase).toBe("round-live");
    expect(run(mk(played, played, { status: "abandoned" as const }), ko + 8 * 3_600_000).phase).toBe("round-live");
    expect(run(mk({ status: "postponed" as const }, played, played), ko + 3_600_000).opponent).toBe("Brentford");
    expect(run(mk({ homeGoals: 0, awayGoals: 0 }, {}, {}), ko + 3 * 3_600_000).result?.outcome).toBe("D");
    expect(run(mk({ homeGoals: 0, awayGoals: 2 }, {}, {}), ko + 3 * 3_600_000).result?.outcome).toBe("L");
    const finalDay = run(mk(played, played, played), ko + 8 * 3_600_000, 0, []);
    expect(finalDay.phase).toBe("season-complete");
    expect(computedVerdict({ pos: 19, points: 30, cushion: -4, gamesLeft: 0, optaSurvival: 0, bookiesSurvival: 0, bookiesOdds: "1/100", focus: finalDay }).lead).toContain("Down, not done");
    expect(weekendFixtureSettled({ home: "A", away: "B", date: "Sun 27 Dec", status: "postponed" })).toBe(true);
    expect(weekendFixtureSettled({ home: "A", away: "B", date: "Sun 27 Dec", status: "delayed" })).toBe(false);
    // No round data: fall back to next fixture; live verdict branch.
    const noRound = heroGameweekFocus({ fixtures: fx, weekend: undefined, gamesLeft: 22, nowMs: ko + 60_000 });
    expect(noRound.phase).toBe("live");
    expect(computedVerdict({ pos: 16, points: 16, cushion: 3, gamesLeft: 22, optaSurvival: 60, bookiesSurvival: 50, bookiesOdds: "10/11", focus: noRound }).lead).toContain("Live against Chelsea");
  });
  test("next-fixture countdown phases", () => {
    // Chelsea at home, Sun 27 Dec 2026, 14:00 UK (GMT in December).
    const ko = Date.UTC(2026, 11, 27, 14, 0);
    expect(kickoffMs("Sun 27 Dec", "14:00", Date.UTC(2026, 11, 23, 13, 30))).toBe(ko);
    // BST kick-off converts from Europe/London, not UTC.
    expect(kickoffMs("Sat 15 Aug", "15:00", Date.UTC(2026, 7, 10))).toBe(Date.UTC(2026, 7, 15, 14, 0));
    // Dec→Jan year roll.
    expect(kickoffMs("Sat 2 Jan", "15:00", Date.UTC(2026, 11, 23))).toBe(Date.UTC(2027, 0, 2, 15, 0));
    expect(countdownState("Sun 27 Dec", "14:00", ko - (3 * 86_400 + 32 * 60 + 10) * 1000))
      .toEqual({
        phase: "countdown",
        text: "3d 00h 32m 10s",
        units: [
          { value: "3", label: "D" },
          { value: "00", label: "H" },
          { value: "32", label: "M" },
          { value: "10", label: "S" },
        ],
      });
    const matchday = countdownState("Sun 27 Dec", "14:00", ko - 5 * 3_600_000);
    expect(matchday?.phase).toBe("matchday");
    expect(matchday?.units?.map((u) => u.label)).toEqual(["D", "H", "M", "S"]);
    expect(countdownState("Sun 27 Dec", "14:00", ko + 60_000)?.phase).toBe("live");
    expect(countdownState("Sun 27 Dec", "14:00", ko + 3 * 3_600_000)?.phase).toBe("pending");
    // Date-only fixture (no confirmed kick-off): no countdown.
    expect(countdownState("Sat 6 Mar", undefined, ko)).toBeNull();
  });
});

describe("matchweek timing wording", () => {
  const fx = (...dates: string[]) => dates.map((date) => ({ date }));
  test("Sat/Sun round is a weekend, Fri/Mon shoulders included", () => {
    expect(matchweekTiming(fx("Sat 26 Dec", "Sun 27 Dec")))
      .toEqual({ title: "What matters this weekend", nav: "Weekend" });
    expect(matchweekTiming(fx("Fri 8 Jan", "Sat 9 Jan", "Mon 11 Jan")).nav).toBe("Weekend");
  });
  test("Tue/Wed/Thu round is midweek", () => {
    expect(matchweekTiming(fx("Tue 29 Dec", "Wed 30 Dec", "Thu 31 Dec")))
      .toEqual({ title: "What matters in midweek", nav: "Midweek" });
  });
  test("mixed, shoulder-only, unknown and empty fall back to matchweek", () => {
    expect(matchweekTiming(fx("Sat 26 Dec", "Tue 29 Dec")).nav).toBe("Matchweek");
    expect(matchweekTiming(fx("Mon 28 Dec")).nav).toBe("Matchweek");
    expect(matchweekTiming(fx("TBC")).nav).toBe("Matchweek");
    expect(matchweekTiming([]).nav).toBe("Matchweek");
    expect(matchweekTiming(null).title).toBe("What matters this matchweek");
  });
  test("ISO and full dates parse by weekday", () => {
    expect(matchweekTiming(fx("2026-12-29", "2026-12-30")).nav).toBe("Midweek"); // Tue/Wed
    expect(matchweekTiming(fx("26 December 2026")).nav).toBe("Weekend"); // Saturday
  });
});

describe("matchweek results verdicts", () => {
  const fx = (home: string, away: string, homeGoals: number, awayGoals: number, wanted: "home" | "draw" | "away" | "none") =>
    ({ home, away, date: "Sat 26 Dec", homeGoals, awayGoals, wanted });
  test("green got it, yellow neutral, red opposite", () => {
    expect(resultImpact(fx("Everton", "Sunderland", 2, 0, "home"))).toBe("helps");
    expect(resultImpact(fx("Ipswich Town", "Brentford", 1, 1, "away"))).toBe("neutral");
    expect(resultImpact(fx("Manchester United", "Nottingham Forest", 2, 0, "away"))).toBe("hurts");
    // Wanted a draw, someone won: one rival still dropped points.
    expect(resultImpact(fx("Sunderland", "Manchester United", 1, 0, "draw"))).toBe("neutral");
    expect(resultImpact(fx("Sunderland", "Manchester United", 0, 0, "draw"))).toBe("helps");
    expect(resultImpact(fx("Arsenal", "Liverpool", 3, 0, "none"))).toBe("neutral");
  });
  test("Coventry win green, draw yellow, defeat red; unplayed null", () => {
    expect(resultImpact(fx("Coventry City", "Chelsea", 2, 1, "home"))).toBe("helps");
    expect(resultImpact(fx("Coventry City", "Chelsea", 1, 1, "home"))).toBe("neutral");
    expect(resultImpact(fx("Chelsea", "Coventry City", 2, 0, "away"))).toBe("hurts");
    expect(resultImpact({ home: "Everton", away: "Sunderland", date: "Sat 26 Dec" })).toBeNull();
  });
  test("outcome labels rotate within each result type, seeded by round", () => {
    // Ten hyped variants each (v1.13.7); seed = matchweek shifts the
    // starting label so rounds do not all open Got it / Hurt us.
    for (const impact of ["helps", "neutral", "hurts"] as const) {
      const labels = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => resultOutcomeLabel(impact, i));
      expect(new Set(labels).size).toBe(10);
      expect(resultOutcomeLabel(impact, 10)).toBe(labels[0]);
      expect(resultOutcomeLabel(impact, 0, 17)).toBe(labels[7]);
      expect(resultOutcomeLabel(impact, 0, 17)).not.toBe(labels[0]);
    }
    expect(resultOutcomeLabel("neutral", 0, 17)).toBe("No disaster");
  });
  test("partial round: played counted, pending kept, impacts tallied", () => {
    // Boxing Day 26 Dec 2026 regression: 4 played, Coventry/Chelsea
    // etc still pending — panel must flip played cards, not wait.
    const fixtures = [
      fx("Everton", "Sunderland", 0, 2, "home"),
      fx("Fulham", "Brighton", 0, 4, "away"),
      fx("Ipswich Town", "Brentford", 0, 0, "away"),
      fx("Tottenham Hotspur", "AFC Bournemouth", 1, 0, "away"),
      { home: "Coventry City", away: "Chelsea", date: "Sun 27 Dec" },
    ];
    expect(weekendProgress(fixtures)).toEqual(
      { played: 4, pending: 1, partial: true, helps: 1, neutral: 1, hurts: 2 });
    expect(weekendProgress(fixtures.slice(4)).partial).toBe(false);
    expect(weekendProgress(fixtures.slice(0, 4)).partial).toBe(false);
    expect(weekendProgress([])).toEqual(
      { played: 0, pending: 0, partial: false, helps: 0, neutral: 0, hurts: 0 });
    expect(weekendProgress(null).partial).toBe(false);
  });
  test("results hold until halfway, then next round", () => {
    const round = {
      matchweek: 17,
      fixtures: [{ ...fx("Everton", "Sunderland", 2, 0, "home"), kickoffAt: "2026-12-27T19:00:00Z" }],
      next: { matchweek: 18, fixtures: [{ home: "Sunderland", away: "Manchester United", date: "Tue 29 Dec", kickoffAt: "2026-12-29T19:45:00Z" }] },
    };
    expect(matchweekPhase(round, Date.parse("2026-12-28T09:00:00Z"))).toBe("results");
    expect(matchweekPhase(round, Date.parse("2026-12-29T09:00:00Z"))).toBe("next");
    // Explicit flipsAt wins; no next round keeps results up.
    expect(matchweekPhase({ ...round, flipsAt: "2026-12-28T00:00:00Z" }, Date.parse("2026-12-28T09:00:00Z"))).toBe("next");
    expect(matchweekPhase({ matchweek: 17, fixtures: round.fixtures }, Date.parse("2027-01-05T09:00:00Z"))).toBe("results");
    // No kickoffAt stamps (29 Dec 2026 stored data): date+kickoff
    // labels still flip at halfway instead of sticking on results.
    const unstamped = {
      matchweek: 17,
      fixtures: [{ ...fx("Crystal Palace", "Arsenal", 1, 1, "away"), date: "Sun 27 Dec", kickoff: "19:00" }],
      next: { matchweek: 18, fixtures: [{ home: "Everton", away: "Manchester City", date: "Tue 29 Dec", kickoff: "20:15" }] },
    };
    expect(matchweekPhase(unstamped, Date.parse("2026-12-28T09:00:00Z"))).toBe("results");
    expect(matchweekPhase(unstamped, Date.parse("2026-12-29T09:00:00Z"))).toBe("next");
    // Unplayed fixture: still the rooting guide.
    expect(matchweekPhase({ matchweek: 17, fixtures: [{ home: "Everton", away: "Sunderland", date: "Sat 26 Dec" }] }, Date.now())).toBe("upcoming");
  });
  test("cushion bar zones, marker and tone switches", () => {
    const now = cushionBarModel({ cushion: 4, pos: 15, gamesLeft: 22 });
    expect(now.zone).toBe("clear");
    expect(now.headline).toBe("+4 clear of the drop");
    expect(now.verdict).toContain("Clear, not safe");
    expect(now.markerPct).toBeCloseTo(62.5);
    expect(cushionBarModel({ cushion: 0, pos: 17, gamesLeft: 20 }).zone).toBe("danger");
    expect(cushionBarModel({ cushion: 2, pos: 16, gamesLeft: 20 }).zone).toBe("tight");
    expect(cushionBarModel({ cushion: 8, pos: 14, gamesLeft: 20 }).zone).toBe("breathing");
    expect(cushionBarModel({ cushion: -9, pos: 20, gamesLeft: 20 }).markerPct).toBe(0);
    expect(cushionBarModel({ cushion: 14, pos: 12, gamesLeft: 20 }).markerPct).toBe(100);
    expect(cushionBarModel({ cushion: -4, pos: 19, gamesLeft: 0 }).zone).toBe("relegated");
    expect(cushionBarModel({ cushion: 10, pos: 14, gamesLeft: 2 }).zone).toBe("safe");
  });
  test("rival bar fill: small probabilities stay visible (Spurs 2.5% dot bug)", () => {
    // Regression, 23 Dec 2026: Spurs 2.5% down rendered as a dot.
    expect(rivalBarFill(2.5)).toEqual({ widthPct: 2.5, minWidthPx: 28 });
    expect(rivalBarFill(0.1).minWidthPx).toBe(28);
    expect(rivalBarFill(39.2)).toEqual({ widthPct: 39.2, minWidthPx: 28 });
    expect(rivalBarFill(0)).toEqual({ widthPct: 0, minWidthPx: 0 });
    expect(rivalBarFill(null)).toEqual({ widthPct: 0, minWidthPx: 0 });
    expect(rivalBarFill(undefined)).toEqual({ widthPct: 0, minWidthPx: 0 });
    expect(rivalBarFill(140).widthPct).toBe(100);
  });
});


describe("local press angle", () => {
  test("Telegraph and BBC C&W count, aggregators and national BBC do not", () => {
    expect(isLocalSource("Coventry Telegraph")).toBe(true);
    expect(isLocalSource("BBC Coventry & Warwickshire")).toBe(true);
    expect(isLocalSource("CoventryLive")).toBe(true);
    expect(isLocalSource("Sky Sports", "https://www.coventrytelegraph.net/x")).toBe(true);
    expect(isLocalSource("BBC Sport")).toBe(false);
    expect(isLocalSource("coventrycitynews.co.uk")).toBe(false);
    expect(isLocalSource("Football Insider")).toBe(false);
    expect(isLocalSource("CovFeed")).toBe(true);
  });
  test("named local voices count even in national outlets (Kevin's list)", () => {
    for (const name of ["Steve Ogrizovic", "Rob Gurney", "Clive Eakin",
      "Dave Bennett", "Danny Fox", "Geoff Foster", "Andy Turner",
      "Jim Brown", "Bobby Gould", "Micky Quinn", "Dion Dublin",
      "Clinton Morrison", "John Hartson", "Gary McAllister",
      "Gordon Strachan", "Kevin Kilbane"])
      expect(isLocalPundit(name, "Daily Mail")).toBe(true);
    expect(isLocalPundit("Stuart Pearce", "Coventry Telegraph")).toBe(true);
    expect(isLocalPundit("Alan Shearer", "Betfair")).toBe(false);
    // Club staff are not pundits, however local.
    expect(isLocalPundit("Frank Lampard", "Coventry Telegraph")).toBe(true); // outlet only
    expect(isLocalPundit("Frank Lampard", "Sky Sports")).toBe(false);
  });
  test("club voices are a Latest category, not a pundit tag", () => {
    expect(isClubVoice("Club voice")).toBe(true);
    expect(isClubVoice("club voice")).toBe(true);
    expect(isClubVoice("Team news")).toBe(false);
    expect(isClubVoice("Manager rumour")).toBe(false);
  });
});

describe("games left tile pace", () => {
  test("current picture: 16 pts, 22 left", () => {
    const m = gamesLeftTileModel({ points: 16, gamesLeft: 22 });
    expect(m.needed).toBe(20);
    expect(m.headline).toBe("20 more to 36 pts");
    expect(m.sub).toBe("0.91/game needed\n6W · 2D gets us there");
    expect(m.progressPct).toBeCloseTo(44.44, 1);
  });
  test("exact wins, already there, season done", () => {
    expect(gamesLeftTileModel({ points: 15, gamesLeft: 10 }).sub).toContain("7W gets us there");
    expect(gamesLeftTileModel({ points: 36, gamesLeft: 3 }).headline).toBe("36 banked. Feet up.");
    expect(gamesLeftTileModel({ points: 40, gamesLeft: 0 }).progressPct).toBe(100);
    expect(gamesLeftTileModel({ points: 30, gamesLeft: 0 }).sub).toBe("Season done");
  });
  test("extra fill only while hero FT, gone after flip (v1.18.8)", () => {
    const next = { matchweek: 19, date: "Sat 2 Jan", kickoff: "15:00", opponent: "Liverpool", venue: "A" as const, fdr: 5 };
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: next, points: 16, gamesLeft: 20 }))
      .toEqual({ nextLine: "Next: Liverpool (A) · Sat 2 Jan", nextTeamLine: "Next: Liverpool\u00a0(A)", nextDateLine: "Sat\u00a02\u00a0Jan", paceLine: "1.0 pts/game to 36" });
    expect(gamesLeftExtraModel({ phase: "round-live", nextFixture: next, points: 16, gamesLeft: 22 })?.paceLine)
      .toBe("0.91 pts/game to 36");
    for (const phase of ["upcoming", "matchday", "live", "result-pending", "season-complete"] as const) {
      expect(gamesLeftExtraModel({ phase, nextFixture: next, points: 16, gamesLeft: 20 })).toBeNull();
    }
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: null, points: 16, gamesLeft: 20 })).toBeNull();
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: next, points: 16, gamesLeft: 0 })).toBeNull();
    expect(gamesLeftExtraModel({ phase: "round-complete", nextFixture: next, points: 36, gamesLeft: 5 })).toBeNull();
  });
});

describe("hero cushion + position tile fills", () => {
  test("current picture: +4, Palace 18th, five below", () => {
    const m = cushionTileModel({ cushion: 4, pos: 15, gamesLeft: 22,
      eighteenthTeam: "Crystal Palace", eighteenthPoints: 12 });
    expect(m.zone).toBe("clear");
    expect(m.headline).toBe("Clear, not safe.");
    expect(m.sub).toBe("Palace 18th on 12 pts\n5 clubs below us");
    expect(m.markerPct).toBeCloseTo(62.5);
  });
  test("danger, safe and relegated tone switches", () => {
    expect(cushionTileModel({ cushion: -2, pos: 19, gamesLeft: 10 }).headline).toBe("In the drop.");
    expect(cushionTileModel({ cushion: -2, pos: 19, gamesLeft: 10 }).sub).toBe("1 club below us");
    expect(cushionTileModel({ cushion: 0, pos: 17, gamesLeft: 10 }).headline)
      .toBe("One bad weekend and we're in it.");
    expect(cushionTileModel({ cushion: 10, pos: 14, gamesLeft: 2 }).headline).toBe("Safe. Feet up.");
    expect(cushionTileModel({ cushion: -4, pos: 19, gamesLeft: 0 }).headline).toBe("Down, not done.");
    expect(cushionTileModel({ cushion: 2, pos: 20, gamesLeft: 10 }).sub).toBe("Nobody below us");
  });
  test("position fill: form points and gap above", () => {
    const m = positionTileModel({ pos: 15, points: 16, form: ["L", "W", "L", "L", "D"],
      aboveTeam: "Everton", abovePoints: 18 });
    expect(m.formPoints).toBe(4);
    expect(m.headline).toBe("4 pts from last five");
    expect(m.sub).toBe("2 pts behind Everton");
    expect(positionTileModel({ pos: 1, points: 40, form: ["W"] }).sub).toBe("Top of the pile");
    expect(positionTileModel({ pos: 16, points: 16, form: [],
      aboveTeam: "Coventry City", abovePoints: 16 }).sub).toBe("Level with Coventry");
    expect(positionTileModel({ pos: 16, points: 16 }).headline).toBe("Form unavailable");
  });
});

describe("UI17 Batch A", () => {
  test("whole percent + frequency line", () => {
    expect(pctWhole(60.8)).toBe("61%");
    expect(pctWhole(2.4)).toBe("2%");
    expect(pctWhole(null)).toBe("––%");
    expect(frequencyLine(60.8)).toBe("~6 in 10 seasons like this, we stay up");
    expect(frequencyLine(4)).toBe("~0 in 10 seasons like this, we stay up");
    expect(frequencyLine(96)).toBe("~10 in 10 seasons like this, we stay up");
  });
  test("rooting guide ranked by swing, not kick-off", () => {
    const table = [
      { team: "Arsenal", pos: 1, points: 37 },
      { team: "Everton", pos: 14, points: 18 },
      { team: "Coventry City", pos: 15, points: 16 },
      { team: "Sunderland", pos: 16, points: 14 },
      { team: "Fulham", pos: 17, points: 13 },
      { team: "Crystal Palace", pos: 18, points: 12 },
      { team: "Ipswich Town", pos: 19, points: 12 },
      { team: "Manchester United", pos: 20, points: 11 },
    ];
    const fixtures = [
      { home: "Arsenal", away: "Crystal Palace", date: "Sat" },
      { home: "Everton", away: "Sunderland", date: "Sat" },
      { home: "Coventry City", away: "Chelsea", date: "Sun" },
      { home: "Ipswich Town", away: "Fulham", date: "Sat" },
    ];
    const ordered = sortRootingFixtures(fixtures, table).map((f) => f.home);
    expect(ordered[0]).toBe("Coventry City");
    expect(ordered[1]).toBe("Ipswich Town"); // scrap v scrap, both near drop
    expect(ordered[ordered.length - 1]).toBe("Arsenal");
  });
  test("frozen rank: order set pre-round survives mid-round table change (v1.13.6)", () => {
    // Boxing Day MW17: pre-round Man Utd v Forest (266) edged
    // Everton v Sunderland (264); after Sunderland won, recomputing
    // from the live table swapped them. Stored ranks must win.
    const fixtures = [
      { home: "Everton", away: "Sunderland", date: "Sat", rank: 3, homeGoals: 0, awayGoals: 2 },
      { home: "Coventry City", away: "Chelsea", date: "Sun", rank: 1 },
      { home: "Manchester United", away: "Nottingham Forest", date: "Sun", rank: 2 },
    ];
    const liveTable = [
      { team: "Everton", pos: 14, points: 18 },
      { team: "Sunderland", pos: 15, points: 17 },
      { team: "Coventry City", pos: 16, points: 16 },
      { team: "Nottingham Forest", pos: 13, points: 18 },
      { team: "Manchester United", pos: 20, points: 11 },
    ];
    expect(sortRootingFixtures(fixtures, liveTable).map((f) => f.home))
      .toEqual(["Coventry City", "Manchester United", "Everton"]);
    // Partial ranks are not trusted: swing fallback for the whole set.
    const partial = fixtures.map((f, i) => (i === 0 ? { ...f, rank: undefined } : f));
    expect(sortRootingFixtures(partial, liveTable)[1]?.home).toBe("Everton");
  });
});

describe("fixtures filter labels (v1.13.0)", () => {
  test("dynamic count + filter name, plain when unfiltered", () => {
    expect(fixturesExpandLabel("all", null, 22)).toBe("Show all 22 fixtures");
    expect(fixturesCollapseLabel("all", null)).toBe("Show next five only");
    expect(fixturesExpandLabel("home", null, 11)).toBe("Show all 11 home fixtures");
    expect(fixturesCollapseLabel("six", 2)).toBe("Show next five six-pointer winnable only");
    expect(fixturesExpandLabel("away", 5, 2)).toBe("Show all 2 away free hit fixtures");
  });
});

describe("stale transfer + sack-race guards (v1.14.1)", () => {
  test("December summer tellings stale, January/current pass", () => {
    const stale = item({ category: "Transfer rumour", headline: "Forest in talks for McAtee", date: "23 Dec 2026", tags: ["transfer"], sourceUrl: "https://www.skysports.com/football/live-blog/12476234/x?postid=10005764" });
    expect(isStaleTransferStory(stale)).toBe(true);
    expect(isStaleTransferStory({ ...stale, date: "3 Jan 2027", sourceUrl: "https://example.com/jan" })).toBe(false);
    expect(isStaleTransferStory(item({ category: "Result", headline: "Chelsea beat us 3-1" }))).toBe(false);
    expect(isStaleTransferStory(item({ category: "Transfer rumour", headline: "Rival chase winger", date: "23 Dec 2026", tags: ["transfer"], sourceUrl: "https://www.skysports.com/football/live-blog/12476234/x?postid=9900000" }))).toBe(true);
    expect(isStaleTransferStory(item({ category: "Confirmed signing", headline: "Rival agree deal", date: "21 Dec 2026", tags: ["transfer"] }))).toBe(true);
    expect(isStaleTransferStory(item({ category: "Confirmed signing", headline: "Rival agree January deal", detail: "Club confirmed January agreement.", date: "21 Dec 2026", tags: ["transfer"] }))).toBe(false);
    expect(isStaleTransferStory(item({ category: "Confirmed signing", headline: "Rival sign winger", date: "3 Jan 2027", tags: ["transfer"] }))).toBe(false);
    const feed = { ...snap, asOf: "27 Dec 2026", updates: [stale, item({ category: "Team news", headline: "Simms left out amid West Ham link", date: "27 Dec 2026", tags: ["money", "transfer"] })] };
    expect(recentUpdates(feed).map((u) => u.headline)).toEqual(["Simms left out amid West Ham link"]);
  });
  test("sack-race pricing is Pressure, candidate talks are not", () => {
    expect(latestTags(item({ category: "Team news", headline: "Lampard 7/1 in sack race", detail: "Priced to be the next manager out." }))).toContain("pressure");
    expect(latestTags(item({ category: "Manager rumour", headline: "Barry in talks with Ipswich", detail: "Candidate talks.", tags: ["pressure"] }))).not.toContain("pressure");
  });
});

describe("weekend result verdicts specific (v1.14.4)", () => {
  // Synthetic table/fixtures (30 Dec 2026): reading the live round
  // broke once the weekend flipped past MW17 — expectations below
  // are for this fixed shape, not today's data.
  const table = [
    { team: "Sunderland", pos: 15, points: 17 },
    { team: "Coventry City", pos: 16, points: 16 },
    { team: "Manchester United", pos: 17, points: 14 },
    { team: "Fulham", pos: 18, points: 13 },
    { team: "Ipswich Town", pos: 20, points: 13 },
    { team: "Chelsea", pos: 8, points: 26 },
    { team: "Nottingham Forest", pos: 13, points: 19 },
    { team: "Brighton", pos: 3, points: 34 },
    { team: "Brentford", pos: 6, points: 29 },
    { team: "Everton", pos: 14, points: 19 },
  ];
  const fx = (home: string, away: string, verdict: string) =>
    ({ home, away, date: "Sun 27 Dec", homeGoals: 1, awayGoals: 3, wanted: "home" as const, verdict });
  test("stored specific lines, tails cleaned, generic rejected", () => {
    expect(weekendResultVerdict(fx("Coventry City", "Chelsea", "Chelsea too strong; cushion down to three."), table, 3))
      .toBe("Chelsea too strong; cushion down to three.");
    expect(weekendResultVerdict(fx("Manchester United", "Nottingham Forest", "United climb out, two behind us."), table, 3))
      .toBe("United climb out, two behind us.");
    expect(cleanWeekendVerdict("Sunderland leapfrog us — hurts.")).toBe("Sunderland leapfrog us.");
    expect(cleanWeekendVerdict("That hurts us.")).toBeNull();
    expect(cleanWeekendVerdict(undefined)).toBeNull();
    expect(cleanWeekendVerdict("Spurs pull clear of us")).toBe("Spurs pull clear of us.");
  });
  test("missing verdicts derive from score + table", () => {
    const base = { date: "Sun 27 Dec", wanted: "home" as const };
    expect(weekendResultVerdict({ ...base, home: "Coventry City", away: "Chelsea", homeGoals: 2, awayGoals: 0 }, table, 6))
      .toBe("We take the points. 16th on 16 points.");
    expect(weekendResultVerdict({ ...base, home: "Chelsea", away: "Coventry City", homeGoals: 1, awayGoals: 1 }, table, 4))
      .toBe("A point apiece. 16th on 16 points.");
    expect(weekendResultVerdict({ ...base, home: "Coventry City", away: "Chelsea", homeGoals: 1, awayGoals: 3 }, table, 3))
      .toBe("Chelsea too strong. Cushion at three.");
    expect(weekendResultVerdict({ ...base, home: "Coventry City", away: "Chelsea", homeGoals: 1, awayGoals: 3 }, table, 3, undefined, 3))
      .toBe("Chelsea too strong. Cushion held at three.");
    expect(weekendResultVerdict({ ...base, home: "Coventry City", away: "Chelsea", homeGoals: 1, awayGoals: 3 }, table, 2, undefined, 4))
      .toBe("Chelsea too strong. Cushion down to two.");
    expect(weekendResultVerdict({ ...base, home: "Coventry City", away: "Chelsea", homeGoals: 0, awayGoals: 1 }, table, null))
      .toBe("Chelsea too strong. 16th on 16 points.");
    expect(weekendResultVerdict({ ...base, home: "Manchester United", away: "Nottingham Forest", homeGoals: 2, awayGoals: 0, wanted: "away", verdict: "That hurts us." }, table, 3))
      .toBe("Man Utd 17th, two behind us.");
    expect(weekendResultVerdict({ ...base, home: "Fulham", away: "Brighton", homeGoals: 0, awayGoals: 4, wanted: "away" }, table, 3))
      .toBe("Fulham 18th, three behind us.");
    expect(weekendResultVerdict({ ...base, home: "Sunderland", away: "Everton", homeGoals: 1, awayGoals: 0, wanted: "away" }, table, 3))
      .toBe("Sunderland 15th, one ahead of us.");
    expect(weekendResultVerdict({ ...base, home: "Ipswich Town", away: "Brentford", homeGoals: 0, awayGoals: 0, wanted: "away" }, table, 3))
      .toMatch(/drop two|point each|Honours even|Stalemate/);
    expect(weekendResultVerdict({ ...base, home: "Crystal Palace", away: "Arsenal" }, table, 3))
      .toBe("Still to play.");
    expect(weekendResultVerdict({ ...base, home: "Unknown FC", away: "Other Town", homeGoals: 1, awayGoals: 0 }, table, 3))
      .toBe("Unknown FC take the points.");
    expect(weekendResultVerdict({ ...base, home: "Unknown FC", away: "Other Town", homeGoals: 0, awayGoals: 0 }, table, 3))
      .toMatch(/^(Both drop two points\.|A point each|Honours even|Stalemate\.)/);
    const level = table.map((t) => t.team === "Manchester United" ? { ...t, points: 16 } : t);
    expect(weekendResultVerdict({ ...base, home: "Manchester United", away: "Nottingham Forest", homeGoals: 2, awayGoals: 0, wanted: "away" }, level, 3))
      .toBe("Man Utd level with us, 17th.");
  });
});

// v1.18.1 verdict/rooting fix (Kevin, 31 Dec 2026): MW18 headline
// said "Good round for us" after losing 1-3; Man Utd 2-0 Sunderland
// and Palace 0-2 Bournemouth both stored wanted=draw and graded
// neutral. Synthetic tables only — no live positions/counts.
describe("v1.18.1 verdict headline and rooting wanted", () => {
  // Post-round table shape: Coventry 16 pts, Utd leapfrogged to 17,
  // Sunderland 17, Palace 13 below, Bournemouth 26 (ten clear).
  const table = [
    { team: "AFC Bournemouth", pos: 10, points: 26, gd: 1, gf: 23 },
    { team: "Manchester United", pos: 15, points: 17, gd: -10, gf: 25 },
    { team: "Sunderland", pos: 16, points: 17, gd: -11, gf: 16 },
    { team: "Coventry City", pos: 17, points: 16, gd: -21, gf: 19 },
    { team: "Fulham", pos: 18, points: 13, gd: -13, gf: 16 },
    { team: "Crystal Palace", pos: 19, points: 13, gd: -18, gf: 23 },
    { team: "Brentford", pos: 6, points: 29, gd: 14, gf: 32 },
  ];
  const round = [
    { home: "Coventry City", away: "Brentford", date: "Wed 30 Dec", homeGoals: 1, awayGoals: 3, wanted: "home" as const },
    { home: "Manchester United", away: "Sunderland", date: "Wed 30 Dec", homeGoals: 2, awayGoals: 0, wanted: "draw" as const },
    { home: "Crystal Palace", away: "AFC Bournemouth", date: "Wed 30 Dec", homeGoals: 0, awayGoals: 2, wanted: "draw" as const },
  ];
  test("rooting rival: below us, or above within six; further above is no threat", () => {
    const cov = { team: "Coventry City", pos: 17, points: 16 };
    expect(rootingSide({ team: "Crystal Palace", pos: 19, points: 13 }, cov)).toBe("below");
    expect(rootingSide({ team: "Sunderland", pos: 16, points: 22 }, cov)).toBe("above-threat");
    expect(rootingSide({ team: "AFC Bournemouth", pos: 10, points: 23 }, cov)).toBe("none");
    expect(rootingSide({ team: "Tottenham Hotspur", pos: 12, points: 24 }, cov)).toBe("none");
  });
  test("wanted: keep below-clubs below, back no-threat side, draw only same-side", () => {
    const pre = [
      { team: "AFC Bournemouth", pos: 13, points: 23 },
      { team: "Sunderland", pos: 15, points: 17 },
      { team: "Coventry City", pos: 16, points: 16 },
      { team: "Manchester United", pos: 17, points: 14 },
      { team: "Crystal Palace", pos: 19, points: 13 },
      { team: "Fulham", pos: 18, points: 13 },
      { team: "Nottingham Forest", pos: 14, points: 18 },
      { team: "Arsenal", pos: 1, points: 38 },
      { team: "Tottenham Hotspur", pos: 12, points: 24 },
      { team: "Manchester City", pos: 2, points: 34 },
    ];
    // Below v above-threat: back the side above, never a draw.
    expect(rootingWanted("Manchester United", "Sunderland", pre)).toBe("away");
    // Below v no-threat (Bournemouth seven clear pre-round): back them.
    expect(rootingWanted("Crystal Palace", "AFC Bournemouth", pre)).toBe("away");
    expect(rootingWanted("Fulham", "Manchester United", pre)).toBe("draw");
    expect(rootingWanted("Sunderland", "Nottingham Forest", pre)).toBe("draw");
    expect(rootingWanted("Nottingham Forest", "Fulham", pre)).toBe("home");
    expect(rootingWanted("Sunderland", "Arsenal", pre)).toBe("away");
    expect(rootingWanted("Manchester City", "Tottenham Hotspur", pre)).toBe("none");
    expect(rootingWanted("Coventry City", "Arsenal", pre)).toBe("home");
  });
  test("stored wanted=draw cannot contradict the grade (MW18 regression)", () => {
    expect(effectiveWanted(round[1]!, table, round)).toBe("away");
    expect(effectiveWanted(round[2]!, table, round)).toBe("away");
    expect(resultImpact(round[1]!, table, round)).toBe("hurts");
    expect(resultImpact(round[2]!, table, round)).toBe("helps");
    expect(weekendResultVerdict(round[1]!, table, 3, round, 3))
      .toBe("Man Utd jump above us. Sunderland getting nothing is no consolation.");
    expect(weekendResultVerdict(round[2]!, table, 3, round, 3))
      .toMatch(/Palace/); // copy variants v1.18.2 — exact line in ui-v1182
    const progress = weekendProgress(round, table);
    expect(progress).toEqual({ played: 3, pending: 0, partial: false, helps: 1, neutral: 0, hurts: 2 });
  });
  test("headline: Coventry result x cushion, never good after a loss", () => {
    const fx = (hg: number, ag: number) => [
      { home: "Coventry City", away: "Brentford", date: "Wed 30 Dec", homeGoals: hg, awayGoals: ag, wanted: "home" as const },
    ];
    const head = (hg: number, ag: number, before: number, after: number) =>
      roundVerdictHeadline({ fixtures: fx(hg, ag), cushionBefore: before, cushionAfter: after, table });
    expect(head(2, 0, 3, 5)).toBe("Great round for us.");
    expect(head(2, 0, 3, 3)).toBe("Good round for us.");
    expect(head(2, 0, 4, 3)).toBe("We won, but ground lost below us.");
    expect(head(1, 1, 3, 4)).toBe("Good round for us.");
    expect(head(1, 1, 3, 3)).toBe("A point, and no ground lost.");
    expect(head(1, 1, 3, 2)).toBe("We drew, but ground lost below us.");
    expect(head(1, 3, 2, 3)).toBe("Beaten, but the cushion still grew.");
    expect(head(1, 3, 3, 3)).toBe("Could've been worse. Beaten, but the cushion held.");
    expect(head(1, 3, 4, 3)).toBe("Rough round for us.");
    for (const [before, after] of [[3, 5], [3, 3], [5, 3], [0, 0], [-2, -1]])
      expect(head(0, 2, before, after)).not.toContain("Good round");
  });
});

describe("latestKicker impact-first taxonomy (v1.18.6, Contract v1.18.12)", () => {
  test("legacy categories map deterministically to seven kickers", () => {
    const cases: [string, string][] = [
      ["Result", "Result / odds"], ["Weekend result", "Result / odds"],
      ["Odds move", "Result / odds"], ["Coventry result", "Result / odds"],
      ["Transfer rumour", "Transfer"], ["Confirmed signing", "Transfer"],
      ["Contract expiry", "Transfer"], ["Injury", "Team news"],
      ["Suspension", "Team news"], ["Fixture congestion", "Manager / boardroom"],
      ["Manager pressure", "Manager / boardroom"], ["Manager rumour", "Manager / boardroom"],
      ["Boardroom", "Manager / boardroom"], ["PSR charge", "Money"],
      ["Squad Cost Ratio", "Money"], ["Spending headroom", "Money"],
      ["Club voice", "Club voice"], ["Contract", "Contract"],
      // New seven pass through unchanged.
      ["Result / odds", "Result / odds"], ["Transfer", "Transfer"],
      ["Manager / boardroom", "Manager / boardroom"], ["Money", "Money"],
    ];
    for (const [category, kicker] of cases)
      expect(latestKicker(item({ category }))).toBe(kicker as never);
  });
  test("team-news sub-types follow internal tags", () => {
    expect(latestKicker(item({ category: "Team news", headline: "Lampard 7/1 in sack race", detail: "Sack race pricing.", tags: ["pressure"] }))).toBe("Manager / boardroom");
    expect(latestKicker(item({ category: "Team news", headline: "Simms left out amid West Ham link", detail: "Left out amid a link.", tags: ["transfer"] }))).toBe("Transfer");
    expect(latestKicker(item({ category: "Team news", headline: "Rudoni a doubt", detail: "Injury doubt.", tags: ["injury"] }))).toBe("Team news");
    expect(latestKicker(item({ category: "Club voice", headline: "Lampard: budget is tight", detail: "Budget is tight, £0 to spend.", tags: ["money"] }))).toBe("Club voice");
  });
  test("every stored latest item maps to a kicker", () => {
    for (const u of snap.latest ?? []) expect(LATEST_KICKERS).toContain(latestKicker(u));
  });
  test("new Transfer category: rumour watch, confirmed signing allowed", () => {
    const [rumour] = applyImpactRules([item({ category: "Transfer", headline: "Coventry eye striker", detail: "Unconfirmed link.", impact: "helps" })]);
    expect(rumour!.impact).toBe("watch");
    expect(rumour!.headline).not.toContain("(rumour)");
    const [done] = applyImpactRules([item({ category: "Transfer", headline: "Coventry sign striker", detail: "Confirmed signing announced by the club.", impact: "helps" })]);
    expect(done!.impact).toBe("helps");
  });
});

describe("statsTileModel (v1.18.26)", () => {
  const clone = () => structuredClone(snap);
  test("real panel renders, rows sorted, lines present", () => {
    const m = statsTileModel(clone());
    expect(m?.rows).toHaveLength(10);
    expect(m?.rows.map(r => r.pos)).toEqual([11,12,13,14,15,16,17,18,19,20]);
    expect(m?.lines.length).toBeGreaterThan(0);
    expect(m?.source).toBeTruthy();
  });
  test("hides when absent, short, unsourced, mismatched, duplicate, insane", () => {
    const a = clone(); delete (a as any).stats; expect(statsTileModel(a)).toBeNull();
    const b = clone(); b.stats!.rows.pop(); expect(statsTileModel(b)).toBeNull();
    const c = clone(); c.stats!.sourceUrl = "http://x"; expect(statsTileModel(c)).toBeNull();
    const d = clone(); d.stats!.rows[0]!.points += 1; expect(statsTileModel(d)).toBeNull();
    const e = clone(); e.stats!.rows[1] = { ...e.stats!.rows[0]! }; expect(statsTileModel(e)).toBeNull();
    const f = clone(); f.stats!.rows[0]!.xG = 999; expect(statsTileModel(f)).toBeNull();
    const g = clone(); g.stats!.rows = g.stats!.rows.map(r => r.team === "Coventry City" ? { ...r, team: "Arsenal" } : r);
    expect(statsTileModel(g)).toBeNull();
  });
  test("fair, ahead and no-threat-below lines", () => {
    const fair = clone();
    for (const r of fair.stats!.rows) r.xPts = r.points;
    expect(statsTileModel(fair)?.lines[0]).toContain("About fair");
    const ahead = clone();
    for (const r of ahead.stats!.rows) r.xPts = Math.max(0, r.points - 5);
    expect(statsTileModel(ahead)?.lines.join(" ")).toContain("more than that mark");
    expect(statsTileModel(ahead)?.lines.join(" ")).toContain("No one below");
  });
});

describe("matchStatsLine xG (v1.18.26)", () => {
  const base = { home: "Coventry City", away: "Brentford", homeScore: 1, awayScore: 3,
    matchStats: { homePossession: 29, awayPossession: 71, homeShots: 14, awayShots: 17,
      homeShotsOnTarget: 5, awayShotsOnTarget: 8, source: "FotMob", asOf: "2026-12-30",
      homeXg: 1.45, awayXg: 2.16, xgSource: "FootballData.io" } } as any;
  test("xG appended, Sky Blues first home and away", () => {
    expect(matchStatsLine(base)).toContain("xG 1.45");
    const away = { ...base, home: "Liverpool", away: "Coventry City" };
    expect(matchStatsLine(away)).toContain("xG 2.16");
  });
  test("partial or insane xG drops xG only", () => {
    const partial = structuredClone(base); delete partial.matchStats.awayXg;
    expect(matchStatsLine(partial)).not.toContain("xG");
    const insane = structuredClone(base); insane.matchStats.homeXg = 99;
    expect(matchStatsLine(insane)).not.toContain("xG");
    const noStats = { ...base, matchStats: undefined };
    expect(matchStatsLine(noStats)).toBeUndefined();
  });
});
