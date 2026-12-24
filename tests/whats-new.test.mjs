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
    expect(html).not.toMatch(/[⌂⚽▲▼●★]/);
    expect(html).toContain('rel="canonical" href="https://skybluesurvival.co.uk/whats-new.html"');
  });

  test("staging footer points at the live page; sitemap lists it", () => {
    expect(read("build.mjs")).toContain(
      ".replaceAll('href=\"./whats-new.html\"', 'href=\"../whats-new.html\"')",
    );
    expect(read("sitemap.xml")).toContain("https://skybluesurvival.co.uk/whats-new.html");
  });
});

describe("what's new cards (Kevin, 23 Dec 2026)", () => {
  test("every card uses bullets, no body paragraphs", () => {
    const html = read("whats-new.html");
    const cards = html.split('<div class="card">').slice(1)
      .map((c) => c.split("</div>")[0]);
    expect(cards.length).toBeGreaterThanOrEqual(8);
    for (const card of cards) {
      expect(card).toContain("<ul>");
      expect(card).toContain("<li>");
      // Only paragraph allowed in a card is the date line.
      const body = card.replace(/<p class="date">[^<]*<\/p>/, "");
      expect(body).not.toContain("<p>");
      expect(body).not.toContain("<p ");
    }
  });

  test("functionality only — no fix/polish cards (Kevin, 24 Dec 2026)", () => {
    const html = read("whats-new.html");
    for (const gone of ["Housekeeping fix", "Final polish", "Tidy pundit filters",
      "Steady rival panel", "Calmer, cleaner type", "Filter buttons that fit"])
      expect(html).not.toContain(gone);
    // Full detail lives in the changelog instead.
    const changelog = read("CHANGELOG.md");
    for (const v of ["v1.5.4", "v1.5.3", "v1.5.2", "v1.5.1"]) expect(changelog).toContain(v);
    expect(read("README.md")).toContain("functionality only");
  });

  test("card titles never shrink below body text (UI17 #16)", () => {
    const html = read("whats-new.html");
    const h2 = [...html.matchAll(/(?:^|[\s,])h2 \{[^}]*\}/g)].map((m) => m[0]).join(" ");
    expect(h2).not.toContain("white-space: nowrap");
    expect(h2).toContain("clamp(1.125rem");
    expect(h2).toContain("text-wrap: balance");
    expect((html.match(/23 December 2026/g) ?? []).length).toBe(1);
    expect(html).toContain("date-heading");
    expect(html).toContain("border-radius: 20px");
  });
});
