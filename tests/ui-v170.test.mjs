// v1.7.0 (Kevin, 24 Dec 2026): muted generic shirt icons beside
// Rival Risk names — preview B (24px, desaturated), chosen over
// full colour as tasteful, not overkill. Broad colours/patterns
// only; no crests, badges, sponsors or exact kit details.
// E2E asserts every rendered row carries one decorative shirt.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SHIRT_COLOURS, SHORT_TEAM_NAMES, shirtColours } from "../src/lib.ts";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.7.0 muted rival shirts", () => {
  test("every club has broad colours; unknown clubs fall back safely", () => {
    expect(Object.keys(SHIRT_COLOURS).sort()).toEqual(Object.keys(SHORT_TEAM_NAMES).sort());
    for (const colours of Object.values(SHIRT_COLOURS)) {
      expect(colours.body).toMatch(/^#[0-9a-f]{6}$/i);
      expect(colours.accent).toMatch(/^#[0-9a-f]{6}$/i);
      expect(["solid", "stripes", "halves", "sleeves"]).toContain(colours.pattern);
    }
    expect(shirtColours("Coventry City").body).toBe("#6cb4e4");
    expect(shirtColours("Sunderland").pattern).toBe("stripes");
    expect(shirtColours("Crystal Palace").pattern).toBe("halves");
    expect(shirtColours("Unknown FC").pattern).toBe("solid");
  });

  test("muted, small, decorative, generic — no club IP", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("function ShirtIcon");
    expect(app).toContain("data-shirt-icon={team}");
    expect(app).toContain("saturate(0.55)");
    expect(app).toContain("h-[22px] w-[22px]");
    expect(app).toContain("sm:h-6 sm:w-6");
    expect(app).toContain('aria-hidden="true" className="grid shrink-0');
    expect(app).toContain("<ShirtIcon team={o.team} />");
    const lib = read("src/lib.ts");
    expect(lib).toContain("no crests, badges, sponsors, manufacturer marks");
  });

  test("quiet-day data does not block code publishes; data stays strict", () => {
    const publish = read("scripts/publish.mjs");
    expect(publish).toContain('paths.includes("data.json") ? [] : ["--allow-stale"]');
    const testAll = read("scripts/test-all.mjs");
    expect(testAll).toContain('args.includes("--allow-stale")');
  });

  test("what's new carries the functionality card", () => {
    const whatsNew = read("whats-new.html");
    expect(whatsNew).toContain("Shirts in Rival risk");
    expect(whatsNew).toContain("v1.7.0");
  });
});
