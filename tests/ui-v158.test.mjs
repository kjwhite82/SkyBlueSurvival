// v1.5.8 before-Chelsea fixes (deep dive 24 Dec 2026): X follow
// link, deploy stage guard, Weekend labels de-buttoned, responsive
// badge WebP, font <link> (no @import chain) + CLS reserves, honest
// freshness metadata, docs truth. E2E asserts the rendered side.
import { describe, expect, test } from "bun:test";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REQUIRED_PAGES, missingFromStage } from "../scripts/check-deploy-stage.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.8 before-Chelsea fixes", () => {
  test("X follow link in footer + share modal, tracked", () => {
    expect(read("index.html")).toContain(
      "https://x.com/skybluesurvival?utm_source=site&utm_medium=footer&utm_campaign=follow",
    );
    const app = read("src/App.tsx");
    expect(app).toContain("utm_medium=share&utm_campaign=follow");
    expect(app).toContain("Follow @skybluesurvival on X");
    expect(app).toContain('track("x-follow-click")');
  });
  test("deploy stage guard names missing pages, local stage complete", () => {
    expect(REQUIRED_PAGES).toContain("whats-new.html");
    expect(REQUIRED_PAGES).toContain("analytics-opt-out.html");
    // The exact regression: stage list without those two pages.
    const broken = "Stage site\n cp index.html data.json _site/";
    expect(missingFromStage(broken)).toContain("whats-new.html");
    expect(missingFromStage(broken)).toContain("analytics-opt-out.html");
    // Not asserted against the repo deploy.yml: Kevin pastes workflows
    // via the UI, so CI would read the old copy and go red until the
    // paste lands. The guard script (gate + CI step) reads the local
    // copy he pastes and fails closed there instead.
    expect(read("scripts/test-all.mjs")).toContain("check-deploy-stage.mjs");
  });
  test("Weekend BACK labels are labels, not button pills", () => {
    const app = read("src/App.tsx");
    const labels = app.match(/data-weekend-label/g) ?? [];
    expect(labels.length).toBe(2); // rooting + verdict faces
    expect(app).not.toContain("min-h-11 w-full shrink-0 items-center justify-center pill px-2.5 py-1.5");
  });
  test("hero badge responsive WebP, PNG only for share card", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("badge-160.webp");
    expect(app).toContain("badge-352.webp");
    expect(app).toContain("srcSet={badgeSrcSet}");
    const manifest = JSON.parse(read("src/assets/badge-responsive.json"));
    expect(manifest.variants.map((v) => v.width)).toEqual([160, 352]);
    for (const v of manifest.variants) {
      expect(v.bytes).toBeLessThan(20_000);
      expect(Buffer.from(v.base64, "base64").length).toBe(v.bytes);
    }
    expect(read("build.mjs")).toContain("badge-responsive.json");
    // Materialised by build (gate builds before tests).
    expect(statSync(join(root, "assets/badge-160.webp")).size).toBeLessThan(20_000);
    expect(statSync(join(root, "assets/badge-352.webp")).size).toBeLessThan(20_000);
  });
  test("fonts via link/preconnect, no @import chain; CLS reserves", () => {
    for (const f of ["index.html", "whats-new.html",
      "coventry-relegation-odds.html", "will-coventry-stay-up.html",
      "premier-league-relegation-predictor.html"]) {
      const html = read(f);
      expect(html).not.toContain("@import url");
      expect(html).toContain('rel="preconnect" href="https://fonts.googleapis.com"');
      expect(html).toContain('rel="preconnect" href="https://fonts.gstatic.com" crossorigin');
      expect(html).toContain("family=Archivo");
    }
    expect(read("src/theme.css")).not.toContain("@import url");
    const app = read("src/App.tsx");
    expect(app).toContain("width={160}");
    expect(app).toContain("width={352}");
    expect(read("index.html")).toContain("min-height:100svh");
  });
  test("metadata freshness honest: checked through the day, last change", () => {
    for (const f of ["index.html", "coventry-relegation-odds.html",
      "will-coventry-stay-up.html", "premier-league-relegation-predictor.html",
      "scripts/update-seo-pages.mjs", "src/App.tsx", "src/lib.ts"]) {
      expect(read(f)).not.toMatch(/[Uu]pdated every hour|[Rr]efreshes every hour/);
    }
    expect(read("index.html")).toContain("Checked through the day, hourly on matchdays; republished when something material changes.");
  });
  test("docs truth: PAT, deploy guard, tagging, no approval tap", () => {
    const readme = read("README.md");
    expect(readme).toContain("sky-blue-publisher");
    expect(readme).toContain("check-deploy-stage.mjs");
    expect(readme).toContain("Pressure is incumbent-only");
    expect(readme).not.toContain("Every 6-hour editorial");
    const bus = read("docs/BUS-FACTOR.md");
    expect(bus).toContain("5 public pages");
    expect(bus).toContain("Deploy keys");
    expect(bus).not.toContain("every push\n   needs Kevin's approval tap");
  });
  test("E2E checks rendered labels, X link, badge webp", () => {
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.5.8: weekend labels not button pills");
    expect(e2e).toContain("v1.5.8: X follow link footer + share modal");
    expect(e2e).toContain("v1.5.8: hero badge webp with dimensions");
  });
});
