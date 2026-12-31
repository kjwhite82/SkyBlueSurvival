// v1.18.4 teaser orphan fix (Kevin screenshot, 31 Dec 2026): PC
// headlines wrapped leaving 'Fernandez' / 'again, 1-3' / '4/6'
// alone on line two. v1.18.5 superseded the balance-on-wrapper
// approach: chip left the headline line entirely, headline is now
// a full-width balanced block. No-orphan join still applies.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const teaser = app.slice(app.indexOf("data-latest-teaser"), app.indexOf("Sticky mini-nav"));

describe("v1.18.4 teaser headline orphans", () => {
  test("headline is full-width balanced block, chip not on its line", () => {
    expect(teaser).toContain("mt-1.5 block text-balance");
    expect(teaser).not.toContain("align-middle");
  });
  test("headline last two words non-breaking joined", () => {
    expect(teaser).toContain("noOrphanHeadline(shortTeamNamesInText(u.headline))");
  });
  test("list-row layout otherwise preserved", () => {
    expect(teaser).toContain("sm:grid-cols-3");
    expect(teaser).toContain("data-teaser-chip");
    expect(teaser).toContain("data-teaser-source");
    expect(teaser).toContain('context="latest-teaser"');
  });
});
