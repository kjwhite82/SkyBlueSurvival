// Analytics opt-out (23 Dec 2026): Kevin/Hugo visits and Hugo
// automation must not pollute GoatCounter stats.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("analytics opt-out page", () => {
  test("idempotently sets skipgc, loads no analytics, is noindex", () => {
    const html = read("analytics-opt-out.html");
    expect(html).toContain('localStorage.setItem("skipgc", "t")');
    expect(html).toContain("setOptOut(true)");
    expect(html).toContain('content="noindex,nofollow"');
    expect(html).not.toContain("gc.zgo.at");
    expect(html).not.toContain("data-goatcounter");
    // Reversible from the same page.
    expect(html).toContain('localStorage.removeItem("skipgc")');
  });

  test("footer-linked from homepage; staging link points at live page", () => {
    expect(read("index.html")).toContain('href="./analytics-opt-out.html"');
    expect(read("index.html")).toContain("Opt out of analytics");
    expect(read("build.mjs")).toContain(
      ".replaceAll('href=\"./analytics-opt-out.html\"', 'href=\"../analytics-opt-out.html\"')",
    );
  });

  test("custom events and error events respect skipgc", () => {
    expect(read("src/App.tsx")).toContain(
      'window.localStorage.getItem("skipgc") === "t"',
    );
    expect(read("src/error-monitor.ts")).toContain(
      'window.localStorage.getItem("skipgc") === "t"',
    );
  });

  test("Hugo automation never counts", () => {
    // Browser checks block the GoatCounter script outright.
    for (const f of ["scripts/visual-check.mjs", "scripts/e2e-check.mjs", "scripts/a11y-perf-check.mjs"]) {
      expect(read(f)).toContain("gc.zgo.at");
    }
    // Previews and staging strip the analytics script.
    expect(read("scripts/make-preview.mjs")).toContain("data-goatcounter");
    expect(read("build.mjs")).toContain("data-goatcounter");
    expect(read("staging/index.html")).not.toContain("data-goatcounter");
    // Smoke check is a plain fetch (no JS execution, so no pageview).
    expect(read("scripts/smoke-check.mjs")).not.toContain("gc.zgo.at");
  });
});
