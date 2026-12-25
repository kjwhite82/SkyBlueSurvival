// Hardening batch (22 Dec 2026): error monitoring, cache-busting,
// prerendered hero, staging mirror, bus-factor doc.
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const snap = JSON.parse(read("data.json")).snapshot;
const hash = (f) => createHash("sha256").update(readFileSync(join(root, f))).digest("hex").slice(0, 10);

describe("error monitoring (privacy-friendly)", () => {
  test("monitor installed, sanitised slug, staging excluded, capped", () => {
    const src = read("src/error-monitor.ts");
    expect(src).toContain("js-error-");
    expect(src).toContain("/staging/");
    expect(src).toContain("unhandledrejection");
    expect(read("src/main.tsx")).toContain("installErrorMonitor()");
    expect(read("src/main.tsx")).toContain("ErrorBoundary");
    // Stack frames go to Sentry only (v1.11.1+); never cookies.
    expect(src).toContain("parseStack(err.stack)");
    expect(src).not.toContain("document.cookie");
  });
});

describe("cache-busting", () => {
  test("index asset URLs carry the current content hash", () => {
    const html = read("index.html");
    expect(html).toContain(`./assets/app.js?v=${hash("assets/app.js")}`);
    expect(html).toContain(`./assets/app.css?v=${hash("assets/app.css")}`);
  });
});

describe("prerendered hero", () => {
  test("headline facts baked into index.html match data.json", () => {
    const html = read("index.html");
    const cov = snap.table.find((t) => t.team === "Coventry City");
    const opta = snap.opta.find((o) => o.team === "Coventry City");
    expect(html).toContain("data-prerendered-hero");
    expect(html).toContain(`${cov.points} points from ${cov.played} games`);
    expect(html).toContain(`${(100 - opta.relegationPct).toFixed(1)}% survival chance`);
    expect(html).toContain(snap.asOf);
  });
});

describe("staging mirror", () => {
  test("staging is noindex, analytics-free, same bundle, robots-disallowed", () => {
    const html = read("staging/index.html");
    expect(html).toContain('content="noindex,nofollow"');
    expect(html).not.toContain("goatcounter");
    expect(html).toContain("(staging)");
    expect(read("staging/assets/app.js")).toBe(read("assets/app.js"));
    expect(read("staging/assets/app.css")).toBe(read("assets/app.css"));
    // Publish pipeline: a data-only publish must rebuild, so staging data
    // is byte-identical to live data and both prerenders carry it.
    expect(read("staging/data.json")).toBe(read("data.json"));
    const cov = snap.table.find((t) => t.team === "Coventry City");
    expect(html).toContain("data-prerendered-hero");
    expect(html).toContain(`${cov.points} points from ${cov.played} games`);
    expect(html).toContain(snap.asOf);
    expect(read("robots.txt")).toContain("Disallow: /staging/");
    expect(read("sitemap.xml")).not.toContain("staging");
  });
});

describe("bus factor", () => {
  test("handover doc exists and covers accounts, pipeline, rollback", () => {
    expect(existsSync(join(root, "docs/BUS-FACTOR.md"))).toBe(true);
    const doc = read("docs/BUS-FACTOR.md");
    for (const needle of ["Porkbun", "GoatCounter", "test:all", "Rollback", "staging"])
      expect(doc).toContain(needle);
    // No secret-shaped values in the doc.
    expect(doc).not.toMatch(/(password|secret|token)\s*[:=]\s*\S+/i);
  });
});

describe("single-file preview (embedded data fallback)", () => {
  test("api falls back to window.__DATA__ when data.json cannot load", () => {
    const src = read("src/api.ts");
    expect(src).toContain("window.__DATA__");
    expect(src).toContain("embeddedSnapshot()");
    // Fetch is still attempted first; embedded is only the fallback.
    expect(src.indexOf('fetch("./data.json"')).toBeLessThan(src.indexOf("embeddedSnapshot();"));
  });

  test("make-preview embeds data, CSS, JS and badge; no external assets", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const out = join(mkdtempSync(join(tmpdir(), "preview-")), "preview.html");
    execFileSync("node", [join(root, "scripts/make-preview.mjs"), out], { stdio: "pipe" });
    const html = readFileSync(out, "utf8");
    expect(html).toContain("window.__DATA__=");
    expect(html).toContain(snap.asOf);
    expect(html).toContain("<style>");
    expect(html).toContain("data:image/png;base64,");
    expect(html).not.toContain('src="./assets/app.js');
    expect(html).not.toContain('href="./assets/app.css');
    // Analytics script stripped (the word goatcounter remains in bundle code).
    expect(html).not.toContain("data-goatcounter");
    expect(html).not.toContain("gc.zgo.at");
    // Embedded payload parses back to the current snapshot.
    const m = html.match(/window\.__DATA__=(\{[\s\S]*?\});<\/script>/);
    expect(m).not.toBeNull();
    expect(JSON.parse(m[1]).snapshot.table).toHaveLength(20);
  });
});
