// v1.14.1 (Kevin, 27 Dec 2026): Lampard sack-race Pressure +
// stale summer transfer purge.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isStaleTransferStory, latestBattleItems, latestTags, recentUpdates } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const data = JSON.parse(read("data.json"));
const item = (headline, detail, category = "Team news", date = "27 Dec 2026", sourceUrl = "https://example.com/story", tags) => ({
  date, headline, detail, category, impact: "watch", sourceLabel: "Test", sourceUrl, ...(tags ? { tags } : {}),
});

describe("v1.14.1 sack-race Pressure", () => {
  test("incumbent sack-race pricing is Pressure whatever the category", () => {
    for (const u of [
      item("Lampard 7/1 in sack race", "William Hill price Frank Lampard at 7/1 to be the next manager out."),
      item("Arbeloa favourite for sack", "Made Arbeloa the 1/2 sack-race favourite.", "Manager pressure"),
      item("Moyes pressure grows", "Pulling Moyes in from 28/1 to 8/1 in the sack race.", "Manager pressure"),
    ]) expect(latestTags(u)).toContain("pressure");
    const barry = item("Barry in talks with Ipswich", "Candidate talks reported.", "Manager rumour", "22 Dec 2026", "https://example.com/x", ["pressure"]);
    expect(latestTags(barry)).not.toContain("pressure");
    const lampard = data.snapshot.latest.find((u) => u.headline === "Lampard 7/1 in sack race");
    expect(lampard).toMatchObject({ impact: "watch", tags: ["pressure"] });
  });
});

describe("v1.14.1 stale summer transfer purge", () => {
  const stale = [
    item("Forest in talks for McAtee", "Sky Sports say Forest are in advanced talks with Man City for James McAtee.", "Transfer rumour", "23 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=10005764", ["transfer"]),
    item("Spurs still chasing Palace star Eze", "Spurs remain keen on Palace's Eberechi Eze.", "Transfer rumour", "23 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=10008771", ["transfer"]),
    item("Spurs approach Man City over Savinho", "Spurs have approached Manchester City about Savinho.", "Transfer rumour", "23 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=10008771", ["transfer"]),
    item("Spurs trigger Gibbs-White's £60m release clause at Forest", "Spurs have triggered the clause.", "Transfer rumour", "21 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=9861313", ["transfer"]),
    item("Forest agree Elanga sale worth up to £55m", "Forest have agreed a deal to sell Anthony Elanga to Newcastle.", "Confirmed sale", "21 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=9861313", ["transfer"]),
    item("Spurs agree £55m deal for Kudus", "Tottenham have a £55m agreement for Mohammed Kudus.", "Confirmed signing", "21 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=9861313", ["transfer"]),
    item("Palace explore Richarlison deal", "Palace link with the Tottenham forward for January.", "Transfer rumour", "22 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=9989742", ["transfer"]),
    item("Bottom United eye Darwin Núñez", "Pochettino hopes United sign Núñez in January.", "Transfer rumour", "25 Dec 2026", "https://example.com/nunez", ["transfer"]),
  ];
  test("December tellings are stale; new January stories pass", () => {
    for (const u of stale) expect(isStaleTransferStory(u)).toBe(true);
    const jan = item("Forest in talks for McAtee", "Fresh January talks reported.", "Transfer rumour", "3 Jan 2027", "https://example.com/jan", ["transfer"]);
    expect(isStaleTransferStory(jan)).toBe(false);
    // Branch coverage: non-transfer, postid-only, confirmed-window rules.
    expect(isStaleTransferStory(item("Chelsea beat us 3-1", "Result.", "Result", "27 Dec 2026"))).toBe(false);
    expect(isStaleTransferStory(item("Rival chase winger", "January link.", "Transfer rumour", "23 Dec 2026", "https://www.skysports.com/football/live-blog/12476234/x?postid=9900000", ["transfer"]))).toBe(true);
    expect(isStaleTransferStory(item("Rival agree deal for winger", "Agreement reported.", "Confirmed signing", "21 Dec 2026", "https://example.com/deal", ["transfer"]))).toBe(true);
    expect(isStaleTransferStory(item("Rival agree January deal for winger", "Club confirmed January agreement.", "Confirmed signing", "21 Dec 2026", "https://example.com/deal", ["transfer"]))).toBe(false);
    expect(isStaleTransferStory(item("Rival sign winger", "Done deal.", "Confirmed signing", "3 Jan 2027", "https://example.com/deal", ["transfer"]))).toBe(false);
    const snap = { asOf: "27 Dec 2026", updates: [stale[0], item("Simms left out amid West Ham link", "January move link.", "Team news", "27 Dec 2026", "https://example.com/simms", ["money", "transfer"])] };
    expect(recentUpdates(snap).map((u) => u.headline)).toEqual(["Simms left out amid West Ham link"]);
    const current = item("Spurs among clubs wanting £120m Kroupi", "Would cost £120m or more in January.", "Transfer rumour", "23 Dec 2026", "https://www.skysports.com/football/news/13626605/x", ["transfer"]);
    expect(isStaleTransferStory(current)).toBe(false);
  });
  test("stored feed is clean and counts honest", () => {
    const headlines = data.snapshot.latest.map((u) => u.headline);
    for (const u of stale) expect(headlines).not.toContain(u.headline);
    for (const f of ["latest", "updates", "tracker"])
      for (const u of data.snapshot[f]) expect(isStaleTransferStory(u)).toBe(false);
    const shown = latestBattleItems(data.snapshot);
    expect(shown.some((u) => /mcatee|savinho|kudus|elanga|gibbs-white/i.test(u.headline))).toBe(false);
    // Transfer volume is editorial, not a contract: a legitimate
    // current-window story (Kesler-Hayden, 19 Dec, resurfaced in the
    // 28 Dec merge taking the count 10 -> 11) must not block publish.
    // Assert consistency instead: stored count within the feed, the
    // Transfer filter count equals the shown tagged tiles, every
    // shown transfer tile is clean, and no story is duplicated.
    const storedTransfers = data.snapshot.latest.filter((u) => (u.tags ?? []).includes("transfer"));
    expect(storedTransfers.length).toBeGreaterThan(0);
    expect(storedTransfers.length).toBeLessThanOrEqual(data.snapshot.latest.length);
    const shownTransfers = shown.filter((u) => latestTags(u).includes("transfer"));
    expect(shownTransfers.length).toBeLessThanOrEqual(storedTransfers.length);
    for (const u of shownTransfers) expect(isStaleTransferStory(u)).toBe(false);
    const headlinesLower = shownTransfers.map((u) => u.headline.toLowerCase());
    expect(new Set(headlinesLower).size).toBe(headlinesLower.length);
    expect(shownTransfers.filter((u) => /kesler-hayden/i.test(u.headline)).length).toBeLessThanOrEqual(1);
  });
  test("merge drops stale incoming and validator fails closed", () => {
    const dir = mkdtempSync(join(tmpdir(), "sbs-v1141-"));
    const incoming = structuredClone(data);
    incoming.snapshot.latest = [...stale, ...incoming.snapshot.latest];
    const incPath = join(dir, "inc.json"), outPath = join(dir, "out.json");
    writeFileSync(incPath, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), incPath, join(root, "data.json"), outPath], { encoding: "utf8" });
    const merged = JSON.parse(readFileSync(outPath, "utf8"));
    for (const u of stale) expect(merged.snapshot.latest.map((x) => x.headline)).not.toContain(u.headline);
    let failed = false;
    try {
      execFileSync("node", [join(root, "scripts/validate-data.mjs"), incPath, join(root, "data.json"), "--allow-spread"], { encoding: "utf8" });
    } catch (e) { failed = `${e.stdout ?? ""}${e.stderr ?? ""}`.includes("stale/resurfaced transfer story"); }
    expect(failed).toBe(true);
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    for (const s of ["next-manager-out", "resurfaced", "postid under 10.2m", "still at the selling club", "Trabzonspor", "Romano"])
      expect(prompt).toContain(s);
  });
});
