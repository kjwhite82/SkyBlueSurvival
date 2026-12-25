// v1.11.1 Sentry error monitoring (Kevin signed up 25 Dec 2026).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("sentry error monitoring", () => {
  test("errors only, no PII/replay/tracing, live hostname guard", () => {
    const src = read("src/error-monitor.ts");
    expect(src).toContain("ingest.de.sentry.io/4512661259223120");
    expect(src).toContain('window.location.hostname === "skybluesurvival.co.uk"');
    expect(src).toContain('"/staging/"');
    expect(src).toContain("userInfo: false");
    expect(src).toContain("cookies: false");
    expect(src).toContain("tracesSampleRate: 0");
    expect(src).toContain("integrations: []");
    expect(src).toContain("delete event.user");
    expect(src).not.toContain("replayIntegration");
    expect(src).not.toContain("browserTracingIntegration");
    // Opt-out silences Sentry too.
    expect(src).toContain('window.localStorage.getItem("skipgc") !== "t"');
    // Exact-pinned SDK.
    expect(JSON.parse(read("package.json")).dependencies["@sentry/react"]).toMatch(/^\d+\.\d+\.\d+$/);
  });
  test("CSP allows EU ingest; privacy disclosed in footer", () => {
    expect(read("index.html")).toContain("https://o4512661251424256.ingest.de.sentry.io");
    expect(read("index.html")).toContain("analytics and error monitoring, no cookies");
    expect(read("analytics-opt-out.html")).toContain("silences error monitoring");
  });
});
