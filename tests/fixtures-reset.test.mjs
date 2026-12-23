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
});
