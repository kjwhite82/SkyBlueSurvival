// v1.18.3 item 69 teaser redesign (Kevin picked BBC/Sky list row,
// 31 Dec 2026): compact list rows, no tall/empty PC cards.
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
    expect(teaser).toContain('i === 2 ? "hidden sm:flex"');
  });
  test("row layout: headline left, shirt right, source under, chip inline", () => {
    expect(teaser).toContain("data-teaser-headline");
    expect(teaser).toContain("data-teaser-source");
    expect(teaser).toContain("data-teaser-chip");
    // chip inline with headline (align-middle), not its own header row
    expect(teaser).toContain("align-middle");
    expect(teaser).not.toContain("justify-between gap-3\">\n                    <span data-teaser-chip");
    // shirt after headline block = right side of row
    expect(teaser.indexOf("data-teaser-headline")).toBeLessThan(teaser.indexOf('context="latest-teaser"'));
    expect(teaser.indexOf("data-teaser-source")).toBeLessThan(teaser.indexOf('context="latest-teaser"'));
  });
  test("compact: no flex-1 headline stretch, smaller headline/padding", () => {
    // v1.18.4: balance moved to chip+headline block (orphan fix).
    expect(teaser).not.toContain("text-lg font-black leading-tight");
    expect(teaser).toContain("px-3 py-2.5");
    expect(teaser).toContain("text-base font-black leading-snug");
  });
  test("owner shirt logic preserved, balanced headline (no orphans)", () => {
    expect(teaser).toContain("latestStoryShirtTeam(u)");
    expect(teaser).toContain("text-balance");
  });
});
