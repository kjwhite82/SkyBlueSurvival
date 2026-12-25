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
    // v1.12.0: minimal envelope, no SDK, no PII fields at all.
    expect(src).not.toContain("@sentry/");
    expect(src).toContain("application/x-sentry-envelope");
    expect(src).toContain('credentials: "omit"');
    expect(src).not.toContain("replayIntegration");
    expect(src).not.toContain("browserTracingIntegration");
    // Opt-out silences Sentry too.
    expect(src).toContain('window.localStorage.getItem("skipgc") !== "t"');
    expect(JSON.parse(read("package.json")).dependencies["@sentry/react"]).toBeUndefined();
  });
  test("CSP allows EU ingest; privacy disclosed in footer", () => {
    expect(read("index.html")).toContain("https://o4512661251424256.ingest.de.sentry.io");
    expect(read("index.html")).toContain("analytics and error monitoring, no cookies");
    expect(read("analytics-opt-out.html")).toContain("silences error monitoring");
  });
});
