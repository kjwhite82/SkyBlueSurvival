// v1.12.0 floating fixtures pill + Sentry trim (Kevin, 25 Dec 2026).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("floating Show next five only in Fixtures", () => {
  test("pill wired to fixtures, expanded only (any filter since v1.13.0)", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('<FloatingShowFewer sectionId="fixtures" expanded={fixturesExpanded && visible.length > 5}');
    expect(app).toContain("text={fixturesCollapseLabel(fixtureFilter, difficultyFilter)}");
    expect(app).toContain('track("fixtures-show-next-five-floating")');
    // Hides near ends: same scroll window as Latest/Pundits pill.
    expect(app).toContain("r.top < -240 && r.bottom > window.innerHeight + 120");
  });
});

describe("sentry minimal envelope", () => {
  test("envelope shape, scrubbed url, parsed frames, no user", async () => {
    const { buildSentryEnvelope, parseStack } = await import("../src/error-monitor.ts");
    const err = new TypeError("boom");
    err.stack = "TypeError: boom\n    at render (https://skybluesurvival.co.uk/assets/app.js?v=1:10:5)\n    at main (https://skybluesurvival.co.uk/assets/app.js:20:1)";
    const body = buildSentryEnvelope(err, "https://skybluesurvival.co.uk/?utm=x#top", "abc123", 1798200000);
    const [header, item, event] = body.split("\n").map((l) => JSON.parse(l));
    expect(header.event_id).toBe("abc123");
    expect(header.dsn).toContain("ingest.de.sentry.io/4512661259223120");
    expect(item).toEqual({ type: "event" });
    expect(event.platform).toBe("javascript");
    expect(event.level).toBe("error");
    expect(event.environment).toBe("production");
    expect(event.request).toEqual({ url: "https://skybluesurvival.co.uk/" });
    expect(event.user).toBeUndefined();
    expect(event.breadcrumbs).toBeUndefined();
    const frames = event.exception.values[0].stacktrace.frames;
    expect(frames[0].function).toBe("main"); // oldest first
    expect(frames[1].filename).toBe("https://skybluesurvival.co.uk/assets/app.js");
    expect(parseStack("Error: x\nfn@https://a.b/app.js:3:7")[0].lineno).toBe(3);
    expect(parseStack(undefined)).toEqual([]);
  });
  test("no sentry SDK dependency", () => {
    const deps = JSON.parse(read("package.json")).dependencies;
    expect(Object.keys(deps).some((d) => d.startsWith("@sentry/"))).toBe(false);
    expect(read("src/error-monitor.ts")).not.toContain("from \"@sentry");
  });
});
