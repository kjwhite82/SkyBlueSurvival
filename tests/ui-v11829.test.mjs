// v1.18.29 (Kevin, 2 Jan 2027): Transfer Window Latest panel.
// Synthetic snapshot only — no volatile live figures.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isStrictWindowSource, transferWindowCountdown, transferWindowModel,
} from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const table = Array.from({ length: 20 }, (_, i) => {
  const pos = i + 1;
  const names = { 13: "Nottingham Forest", 14: "Everton", 15: "Sunderland",
    16: "Manchester United", 17: "Coventry City", 18: "Fulham",
    19: "Crystal Palace", 20: "Ipswich Town" };
  return { pos, team: names[pos] ?? `Club ${pos}`, played: 18,
    points: pos === 17 ? 16 : 32 - pos, gf: 20, ga: 25 };
});
const item = (over) => ({
  date: "2 Jan 2027", headline: "Story", detail: "Detail.",
  impact: "watch", category: "Transfer", sourceLabel: "The Times",
  sourceUrl: "https://example.com/story", ...over,
});
const snap = (latest) => ({ asOf: "2 Jan 2027", table, latest, updates: [], tracker: [] });
const JAN = Date.UTC(2027, 0, 2, 17);

describe("v1.18.29 Transfer Window Latest model", () => {
  test("bottom eight only, strict sources, done first, plain empty", () => {
    const model = transferWindowModel(snap([
      item({ headline: "Milan eye Diallo",
        detail: "AC Milan have opened talks over Manchester United winger Amad Diallo, unconfirmed." }),
      item({ headline: "Everton chase Fernandez", sourceLabel: "Everything Everton",
        detail: "Everton could trigger a release clause, unconfirmed." }),
      item({ headline: "Coventry eye Vagiannidis", sourceLabel: "SportFusion",
        detail: "Coventry City are keen, unconfirmed." }),
      item({ headline: "Sakamoto signs new deal", category: "Contract",
        sourceLabel: "CCFC", date: "31 Dec 2026",
        detail: "Tatsuhiro Sakamoto has signed a new contract with the Sky Blues." }),
      item({ headline: "Ipswich appoint Benitez", category: "Manager / boardroom",
        detail: "Ipswich Town have appointed Rafa Benitez." }),
      item({ headline: "Man Utd boss wants signings", sourceLabel: "Sky Sports",
        detail: "Mauricio Pochettino wants Manchester United signings in fast." }),
      item({ headline: "Fulham boss favourite for sack", category: "Manager / boardroom",
        detail: "Fulham boss is favourite for the sack at 2/5." }),
    ]), JAN);
    expect(model.clubs.map((c) => c.pos)).toEqual([13, 14, 15, 16, 17, 18, 19, 20]);
    const byTeam = Object.fromEntries(model.clubs.map((c) => [c.team, c.items]));
    expect(byTeam["Manchester United"]).toEqual([
      expect.objectContaining({ headline: "Milan eye Diallo", status: "rumour", impact: "watch" })]);
    expect(byTeam["Everton"]).toEqual([]);
    expect(byTeam["Coventry City"]).toEqual([
      expect.objectContaining({ status: "done", impact: "helps" })]);
    expect(byTeam["Ipswich Town"]).toEqual([
      expect.objectContaining({ status: "done", impact: "hurts" })]);
    expect(byTeam["Fulham"]).toEqual([]);
    expect(byTeam["Nottingham Forest"]).toEqual([]);
  });

  test("rumours expire after seven days; done deals stay", () => {
    const model = transferWindowModel({ ...snap([
      item({ headline: "Everton chase Fernandez", date: "31 Dec 2026",
        detail: "Everton are chasing Fernandez, unconfirmed." }),
      item({ headline: "Everton sign Alvarez", date: "31 Dec 2026",
        detail: "Everton have confirmed the signing of Alvarez in January." }),
    ]), asOf: "8 Jan 2027" }, Date.UTC(2027, 0, 8, 12));
    const everton = model.clubs.find((c) => c.team === "Everton");
    expect(everton.items.map((i) => i.status)).toEqual(["done"]);
  });

  test("outside the window the model is null (teaser returns)", () => {
    expect(transferWindowModel(snap([]), Date.UTC(2026, 11, 31))).toBeNull();
    expect(transferWindowModel(snap([]), Date.UTC(2027, 1, 1, 23))).toBeNull();
    expect(transferWindowModel(snap([]), Date.UTC(2027, 1, 1, 22, 59))).not.toBeNull();
  });

  test("strict source allowlist", () => {
    expect(isStrictWindowSource("BBC Sport")).toBe(true);
    expect(isStrictWindowSource("Sky Sports")).toBe(true);
    expect(isStrictWindowSource("CCFC", "https://www.ccfc.co.uk/news/x")).toBe(true);
    expect(isStrictWindowSource("Sports Mole")).toBe(false);
    expect(isStrictWindowSource("West Ham Zone")).toBe(false);
    expect(isStrictWindowSource("Bookies.com")).toBe(false);
  });

  test("countdown format", () => {
    expect(transferWindowCountdown(Date.UTC(2027, 1, 1, 23), Date.UTC(2027, 0, 2, 16, 45, 35)))
      .toBe("30d 06:14:25");
  });

  test("App: panel replaces teaser, one-line title, per-team toggle", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).toContain("data-transfer-window");
    expect(app).toContain("Transfer Window Latest");
    expect(app).toContain("whitespace-nowrap");
    expect(app).toContain("No credible move yet");
    expect(app).toContain('expanded ? "Show less"');
    expect(app).not.toContain("Expand all");
    expect(app).toContain("windowModel ? <TransferWindowPanel");
    expect(app.indexOf('["Window", "#window"]'))
      .toBeLessThan(app.indexOf('[timing.nav, "#weekend"]'));
  });
});

describe("v1.18.29 window branches", () => {
  const clubs = (latest, now = JAN) =>
    Object.fromEntries(transferWindowModel(snap(latest), now).clubs.map((c) => [c.team, c.items]));

  test("manager rumour, manager departure, contract rumour", () => {
    const by = clubs([
      item({ headline: "Fulham linked with Dyche", category: "Manager / boardroom",
        detail: "Fulham are linked with Sean Dyche, unconfirmed." }),
      item({ headline: "Palace boss resigns", category: "Manager / boardroom",
        detail: "Crystal Palace manager has resigned." }),
      item({ headline: "Sky Blues in talks over extension", category: "Contract",
        sourceLabel: "Coventry Telegraph",
        detail: "Coventry City are in talks over a contract extension." }),
      item({ headline: "Everton boardroom update", category: "Manager / boardroom",
        detail: "Everton board met this week." }),
    ]);
    expect(by.Fulham[0]).toMatchObject({ status: "rumour", impact: "watch" });
    expect(by["Crystal Palace"][0]).toMatchObject({ status: "done", impact: "helps" });
    expect(by["Coventry City"][0]).toMatchObject({ status: "rumour", impact: "watch" });
    expect(by.Everton).toEqual([]);
  });

  test("rival sale helps, Sky Blues sale hurts, undated rumour dropped", () => {
    const by = clubs([
      item({ headline: "Fulham sell Wilson", detail: "Fulham have confirmed the sale of Wilson, who leaves for a fee." }),
      item({ headline: "Sky Blues sell Torp", sourceLabel: "BBC Sport",
        detail: "Coventry City have confirmed Torp leaves the club." }),
      item({ headline: "Everton chase Fernandez", date: "",
        detail: "Everton are chasing Fernandez, unconfirmed." }),
      item({ headline: "Forest chase striker", detail: "Nottingham Forest and Fulham both chase a striker, unconfirmed." }),
    ]);
    expect(by.Fulham[0]).toMatchObject({ status: "done", impact: "helps" });
    expect(by["Coventry City"][0]).toMatchObject({ status: "done", impact: "hurts" });
    expect(by.Everton).toEqual([]);
  });

  test("club-official source label passes; short table returns null", () => {
    expect(isStrictWindowSource("Everton", undefined, "Everton")).toBe(true);
    expect(isStrictWindowSource("premierleague.com", "https://www.premierleague.com/news/x")).toBe(true);
    const short = { ...snap([]), table: table.slice(0, 15) };
    expect(transferWindowModel(short, JAN)).toBeNull();
    expect(transferWindowModel(snap([]), JAN).clubs).toHaveLength(8);
  });
});
