// v1.18.5 teaser chip-above-headline (Kevin screenshot, 31 Dec
// 2026): v1.18.4 still looked silly PC+mobile — inline impact chip
// forced "Everton / chase Fernandez" style wraps. Chip + shirt now
// sit on their own top row, headline gets the full card width.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const teaser = app.slice(app.indexOf("data-latest-teaser"), app.indexOf("Sticky mini-nav"));

describe("v1.18.5 teaser chip above headline", () => {
  test("top row: chip left, shirt right, space between", () => {
    expect(teaser).toContain('data-teaser-top className="flex items-center justify-between gap-3"');
    const top = teaser.slice(teaser.indexOf("data-teaser-top"), teaser.indexOf("data-teaser-headline"));
    expect(top).toContain("data-teaser-chip");
    expect(top).toContain('context="latest-teaser"');
    expect(top.indexOf("data-teaser-chip")).toBeLessThan(top.indexOf('context="latest-teaser"'));
  });
  test("headline full width below top row, balanced, no orphan", () => {
    expect(teaser).toContain(
      'data-teaser-headline className="mt-1.5 block text-balance font-[family-name:var(--font-display)] text-base font-black leading-snug tracking-tight"',
    );
    expect(teaser).toContain("noOrphanHeadline(shortTeamNamesInText(u.headline))");
    expect(teaser).not.toContain("align-middle");
  });
  test("source under headline, compact card, 3 PC / 2 mobile", () => {
    expect(teaser.indexOf("data-teaser-headline")).toBeLessThan(teaser.indexOf("data-teaser-source"));
    expect(teaser).toContain("px-3 py-2.5");
    expect(teaser).toContain("sm:grid-cols-3");
    expect(teaser).toContain('i === 2 ? "hidden sm:block"');
    expect(teaser).not.toContain("truncate");
  });
});
