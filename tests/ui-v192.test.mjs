// v1.10.0 (Kevin, 25 Dec 2026): no update-frequency text anywhere
// public (last change only); share card image carries the X handle.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.10.0 frequency text dropped, share handle", () => {
  test("no frequency wording on public surfaces", () => {
    for (const f of ["src/App.tsx", "src/lib.ts", "index.html", "whats-new.html",
      "coventry-relegation-odds.html", "will-coventry-stay-up.html",
      "premier-league-relegation-predictor.html", "scripts/update-seo-pages.mjs"]) {
      expect(read(f)).not.toMatch(/checked through the day|hourly on matchdays|republished (when|on)|how often is/i);
    }
    // Last-change honesty stays; schedule stays in internal docs.
    expect(read("src/App.tsx")).toContain("last change {updatedLabel}");
    expect(read("PROJECT.md")).toContain("06:30, 12:30 and 18:30");
    expect(read("index.html")).toContain("og.png?v=handle");
  });
  test("share card footer: domain + handle, one exclamation", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('const domain = "skybluesurvival.co.uk";');
    expect(app).toContain('const handle = " · @skybluesurvival";');
    expect(app).toContain("const small = `${card.asOf} · Unofficial fan site · PUSB!`;");
    expect(read("whats-new.html")).toContain("v1.10.0");
  });
});
