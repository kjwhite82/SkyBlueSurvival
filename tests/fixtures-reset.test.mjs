// Duplicate fixtures Reset (Kevin screenshot, 23 Dec 2026): an empty
// filter combination showed the filter-bar "Reset" AND an empty-state
// "Reset filters" button at once. Exactly one fixtures reset control
// may exist in the source; the E2E flow drives a real empty
// combination and counts reset buttons in the browser.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("fixtures reset", () => {
  test("only one reset control for fixture filters", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).not.toContain("Reset filters");
    const resets = app.match(/Reset — clear fixture filters/g) ?? [];
    expect(resets.length).toBe(1);
    expect(app).toContain("No fixtures match that combination.");
  });

  // Kevin (24 Dec 2026): after scrolling the filter bar sideways to
  // Winnable/Scrap and pressing Reset, the bar stayed scrolled over
  // with "All" off-screen. Reset must scroll it back to the start
  // and land focus on the now-selected All button.
  test("Reset scrolls filter bar back to All and focuses it", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    expect(app).toContain("fixtureFilterBarRef");
    expect(app).toContain("data-fixtures-filter-bar");
    expect(app).toContain('data-fixture-filter={key}');
    expect(app).toContain(`bar?.scrollTo({ left: 0`);
    expect(app).toContain("prefers-reduced-motion: reduce");
    expect(app).toContain("allBtn?.focus({ preventScroll: true })");
  });

  test("filter bar edge padding clears the fade at both ends", () => {
    const css = readFileSync(join(root, "src/theme.css"), "utf8");
    const block = css.match(/\.filter-scroll \{[^}]+\}/)?.[0] ?? "";
    const pad = Number(block.match(/padding-inline: (\d+)px/)?.[1] ?? 0);
    const fade = Number(block.match(/black (\d+)px/)?.[1] ?? 0);
    expect(fade).toBeGreaterThan(0);
    expect(pad).toBeGreaterThan(fade);
  });
});
