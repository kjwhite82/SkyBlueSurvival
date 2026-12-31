// v1.9.0 (Kevin, 24-25 Dec 2026): queued next batch — honest
// refresh wording site-wide, go-down-with-us, coloured form
// letters, aligned/centred tiles, per-game orphan, H/A, icons,
// floating Show fewer, capitalised pundit tags, wildcard/Method
// text accuracy. E2E measures the rendered layout + floating pill.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const app = read("src/App.tsx");

describe("ui v1.9.0 queued batch", () => {
  test("no hourly-frequency wording on current surfaces", () => {
    for (const f of ["src/App.tsx", "src/lib.ts", "index.html", "whats-new.html",
      "coventry-relegation-odds.html", "will-coventry-stay-up.html",
      "premier-league-relegation-predictor.html", "scripts/update-seo-pages.mjs",
      "PROJECT.md", "README.md", "docs/BUS-FACTOR.md"]) {
      expect(read(f)).not.toMatch(/checked every hour|Updated hourly|refreshes every hour/i);
    }
    expect(app).not.toMatch(/checked through the|hourly on/i);
    expect(read("PROJECT.md")).toContain("06:30, 12:30 and 18:30");
    expect(read("PROJECT.md")).toContain("nothing 23:00–06:00");
    // OG image travels as base64 text and is materialised by build.
    expect(read("build.mjs")).toContain("src/assets/og.json");
    expect(JSON.parse(read("src/assets/og.json")).bytes).toBeGreaterThan(10_000);
  });
  test("rival subtitle, form letters, orphan, H/A", () => {
    expect(app).toContain("or go down with us.");
    expect(app).toContain("data-form-letter={r}");
    expect(app).toContain('survivalColour(r === "W" ? 82 : r === "D" ? 50 : 14).text');
    expect(app).toContain("points per\\u00a0game");
    expect(app).toContain("sixPointers.map((f) => ");
    expect(app).toContain("(${f.venue})");
    expect(app).not.toContain('({f.venue === "H" ? "home" : "away"})');
  });
  test("aligned centred tiles", () => {
    expect(app).toContain("data-table-stat-tile");
    expect(app).toContain("data-outlook-tile");
    expect(app).toContain("flex h-12 items-start justify-center");
    expect(app).toContain("whitespace-nowrap font-[family-name:var(--font-display)] text-2xl");
  });
  test("icons: eye Watch, pressure, shield Club, pundits, All bare", () => {
    // v1.18.6: Pressure/Club filters gone; Transfers/Team news icons.
    expect(app).toContain('icon: "eye" as const');
    expect(app).toContain('icon: "swap" as const');
    expect(app).toContain('icon: "injury" as const');
    expect(app).toContain('backing: "thumbs-up", worried: "worried", "writing-off": "thumbs-down"');
    expect(app).toContain("{ key: \"all\", label: \"All\", icon: null, colour: null }");
    expect(app).toContain("capitaliseTag(p.background)");
  });
  test("floating Show fewer in Latest and Pundits", () => {
    expect(app).toContain("data-floating-show-fewer={sectionId}");
    expect(app).toContain('<FloatingShowFewer sectionId="latest"');
    expect(app).toContain('<FloatingShowFewer sectionId="pundits"');
    expect(app).toContain("r.top < -240 && r.bottom > window.innerHeight + 120");
  });
  test("wildcard and Method text accurate, no gauge", () => {
    expect(app).not.toContain("The gauge");
    expect(app).toContain("Every site-model figure now uses that higher number");
    expect(app).toContain("Last checked, last change.");
  });
  test("what's new has the functionality card", () => {
    expect(read("whats-new.html")).toContain("v1.9.0");
  });
});
