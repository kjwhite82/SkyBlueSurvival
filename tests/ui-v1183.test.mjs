// v1.18.3 item 69 teaser redesign (Kevin picked BBC/Sky list row,
// 31 Dec 2026): compact list rows, no tall/empty PC cards.
// v1.18.5: chip moved to its own top row (inline chip squeezed
// headlines into silly wraps) — layout assertions updated.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const teaser = app.slice(app.indexOf("data-latest-teaser"), app.indexOf("Sticky mini-nav"));

describe("v1.18.3 teaser list rows", () => {
  test("list container, natural height, 3 PC columns / 2 mobile rows", () => {
    expect(teaser).toContain("data-teaser-list");
    expect(teaser).toContain("items-start");
    expect(teaser).toContain("sm:grid-cols-3");
    expect(teaser).toContain('i === 2 ? "hidden sm:block"');
  });
  test("row layout: chip+shirt top row, headline full width, source under", () => {
    expect(teaser).toContain("data-teaser-top");
    expect(teaser).toContain("data-teaser-headline");
    expect(teaser).toContain("data-teaser-source");
    expect(teaser).toContain("data-teaser-chip");
    // chip NOT inline with headline any more (v1.18.5)
    expect(teaser).not.toContain("align-middle");
    // order: top row (chip, shirt) -> headline -> source
    expect(teaser.indexOf("data-teaser-chip")).toBeLessThan(teaser.indexOf("data-teaser-headline"));
    expect(teaser.indexOf('context="latest-teaser"')).toBeLessThan(teaser.indexOf("data-teaser-headline"));
    expect(teaser.indexOf("data-teaser-headline")).toBeLessThan(teaser.indexOf("data-teaser-source"));
  });
  test("compact: smaller headline/padding", () => {
    expect(teaser).not.toContain("text-lg font-black leading-tight");
    expect(teaser).toContain("px-3 py-2.5");
    expect(teaser).toContain("text-base font-black leading-snug");
  });
  test("owner shirt logic preserved, balanced headline (no orphans)", () => {
    expect(teaser).toContain("latestStoryShirtTeam(u)");
    expect(teaser).toContain("text-balance");
  });
});
