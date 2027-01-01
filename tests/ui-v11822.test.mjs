// v1.18.22 (Kevin, 1 Jan 2027): official Coventry City site
// (ccfc.co.uk) monitored every refresh for comments/updates.
// Before this the prompt only mentioned club statements
// generically, so Kevin spotted Doug King's message first.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const prompt = readFileSync(
  join(root, "docs/LATEST-PANEL-REFRESH-PROMPT.md"), "utf8");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));

describe("v1.18.22 official club site monitoring", () => {
  test("refresh prompt mandates ccfc.co.uk check every refresh", () => {
    expect(prompt).toContain("ccfc.co.uk");
    expect(prompt).toContain("site:ccfc.co.uk/news");
    expect(prompt).toContain("ccfc.co.uk/sitemap.xml");
    expect(prompt).toContain("every refresh MUST check the official Coventry City");
    expect(prompt).toContain("comments and updates");
    expect(prompt).toContain("OFFICIAL CLUB SITE UNCHECKED ALERT");
    expect(prompt).toContain("official club site checked, nothing survival-relevant");
    // Survival-relevant only: routine filler stays out.
    expect(prompt).toContain("routine ticket, retail, community");
    // Club voices section and Sources both carry the rule.
    expect(prompt).toContain("check the official club site ccfc.co.uk every refresh");
    expect(prompt).toContain("Official Coventry City site — ccfc.co.uk");
    expect(prompt).toContain("checked EVERY refresh");
  });

  test("stored King's Speech tile is sourced to the club site", () => {
    const king = data.snapshot.latest.find(
      (u) => u.headline.includes("King's Speech"));
    expect(king?.sourceUrl).toContain("ccfc.co.uk/news/");
    expect(king?.category).toBe("Club voice");
  });
});
