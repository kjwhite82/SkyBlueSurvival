// What's new page (23 Dec 2026): Kevin disliked the footer link
// dumping fans on the GitHub changelog. It must stay on-site.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("what's new page", () => {
  test("footer links on-site, never to the GitHub changelog", () => {
    const index = read("index.html");
    expect(index).toContain('href="./whats-new.html"');
    expect(index).toContain("What's new");
    expect(index).not.toContain("github.com/kjwhite82/SkyBlueSurvival/blob/main/CHANGELOG.md");
  });

  test("page is fan-facing features, links back, no GitHub", () => {
    const html = read("whats-new.html");
    expect(html).toContain("<title>What's new — Coventry City Survival Tracker</title>");
    for (const feature of ["The cushion", "Changed tune?", "Matchweek verdict",
      "Share &amp; stir it", "Countdown to kick-off", "Latest in the relegation battle"])
      expect(html).toContain(feature);
    expect(html).toContain('href="./"');
    expect(html).not.toContain("github.com");
    expect(html).toContain('rel="canonical" href="https://skybluesurvival.co.uk/whats-new.html"');
  });

  test("staging footer points at the live page; sitemap lists it", () => {
    expect(read("build.mjs")).toContain(
      ".replaceAll('href=\"./whats-new.html\"', 'href=\"../whats-new.html\"')",
    );
    expect(read("sitemap.xml")).toContain("https://skybluesurvival.co.uk/whats-new.html");
  });
});
