// v1.13.3: SEO pages expanded distinctly + PAT expiry documented.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const pages = {
  "will-coventry-stay-up.html": "Three answers, not one",
  "coventry-relegation-odds.html": "Reading the price",
  "premier-league-relegation-predictor.html": "How the predictor works",
};

describe("SEO pages expanded distinctly (v1.13.3)", () => {
  for (const [page, heading] of Object.entries(pages)) {
    test(`${page}: substantial unique content, FAQ + breadcrumb schema`, () => {
      const html = read(page);
      expect(html).toContain(heading);
      const words = html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
      expect(words).toBeGreaterThan(600);
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
        .map((m) => JSON.parse(m[1]));
      expect(blocks.map((b) => b["@type"]).sort()).toEqual(["BreadcrumbList", "FAQPage"]);
      const faq = blocks.find((b) => b["@type"] === "FAQPage");
      expect(faq.mainEntity.length).toBeGreaterThanOrEqual(3);
      // Visible FAQ matches schema questions (no schema-only content).
      for (const q of faq.mainEntity) expect(html).toContain(q.name);
      expect(html).toContain('aria-label="breadcrumb"');
    });
    test(`${page}: internal links to sibling pages + tracker sections + cite snippet`, () => {
      const html = read(page);
      for (const other of Object.keys(pages).filter((p) => p !== page))
        expect(html).toContain(`href="./${other}"`);
      expect(html).toMatch(/href="\.\/index\.html#[a-z]+"/);
      expect(html).toContain("Linking to this page?");
      expect(html).toContain(`&lt;a href="https://skybluesurvival.co.uk/${page}"&gt;`);
    });
  }
  test("pages are not near-duplicates of each other", () => {
    const bodies = Object.keys(pages).map((p) =>
      new Set(read(p).replace(/<[^>]+>/g, " ").toLowerCase().split(/\s+/).filter((w) => w.length > 4)));
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const shared = [...bodies[i]].filter((w) => bodies[j].has(w)).length;
        expect(shared / Math.min(bodies[i].size, bodies[j].size)).toBeLessThan(0.75);
      }
  });
});

describe("PAT expiry documented (v1.13.3)", () => {
  test("BUS-FACTOR records exact expiry + reminder; roadmap item closed", () => {
    const bf = read("docs/BUS-FACTOR.md");
    expect(bf).toContain("expires Thursday 23 December 2027");
    expect(bf).toContain("23 November 2027");
    expect(read("ROADMAP.md")).not.toContain("confirm PAT exact expiry");
  });
});
