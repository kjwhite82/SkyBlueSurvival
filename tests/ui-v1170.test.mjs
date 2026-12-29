// v1.17.0 next batch (Kevin, 29 Dec 2026): Latest teaser + viewed
// tracking, Sentry generic Script error mute, share tile alignment.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");

describe("latest teaser + viewed", () => {
  test("one-line teaser under hero links to Latest, panel unmoved", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-latest-teaser");
    expect(app).toContain('href="#latest"');
    expect(app).toContain('track("latest-teaser-click")');
    expect(app).toContain("latestItems.slice(0, 2)");
    expect(app).toContain("truncate");
    // Teaser sits before sticky nav; Latest section still exists once.
    expect(app.indexOf("data-latest-teaser")).toBeLessThan(app.indexOf("Sticky mini-nav"));
    expect(app.split('id="latest"').length - 1).toBe(1);
  });
  test("latest-viewed once via IntersectionObserver, opt-out via track", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('track("latest-viewed")');
    expect(app).toContain("latestViewedRef");
    expect(app).toContain("IntersectionObserver");
    // track() itself respects skipgc.
    expect(app).toContain('window.localStorage.getItem("skipgc") === "t"');
  });
});

describe("sentry generic script error", () => {
  test("exact generic no-stack is warning+tagged+fingerprinted, still sent", async () => {
    const { buildSentryEnvelope, isGenericScriptError } = await import("../src/error-monitor.ts");
    const generic = new Error("Script error.");
    generic.stack = "Error: Script error.";
    expect(isGenericScriptError(generic)).toBe(true);
    expect(isGenericScriptError("Script error.")).toBe(true);
    const event = JSON.parse(buildSentryEnvelope(generic, "https://skybluesurvival.co.uk/", "abc", 1798200000).split("\n")[2]);
    expect(event.level).toBe("warning");
    expect(event.tags).toEqual({ generic_script_error: "true" });
    expect(event.fingerprint).toEqual(["generic-script-error"]);
    expect(event.exception.values[0].value).toBe("Script error.");
  });
  test("real errors and script error with stack stay error level", async () => {
    const { buildSentryEnvelope, isGenericScriptError } = await import("../src/error-monitor.ts");
    const real = new TypeError("boom");
    real.stack = "TypeError: boom\n    at render (https://skybluesurvival.co.uk/assets/app.js:10:5)";
    expect(isGenericScriptError(real)).toBe(false);
    const withStack = new Error("Script error.");
    withStack.stack = "Error: Script error.\n    at render (https://skybluesurvival.co.uk/assets/app.js:10:5)";
    expect(isGenericScriptError(withStack)).toBe(false);
    for (const err of [real, withStack]) {
      const event = JSON.parse(buildSentryEnvelope(err, "https://skybluesurvival.co.uk/", "abc", 1798200000).split("\n")[2]);
      expect(event.level).toBe("error");
      expect(event.tags).toBeUndefined();
    }
  });
});

describe("share card tile alignment", () => {
  test("balanced two-line labels, centred, no shirt on card", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("Balanced label lines");
    expect(app).toContain('labelText.split(" · ")');
    expect(app).toContain("labelLines.length > 2");
    expect(app).toContain("labelStartY");
    const draw = app.slice(app.indexOf("async function drawShareCard"), app.indexOf("function ShareCardButton"));
    expect(draw).not.toContain("shirtColours");
    expect(draw).not.toContain("ShirtIcon");
  });
  test("longest opponent names shrink to fit tile", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("value.length > 7 ? 46 : 66");
    expect(app).toContain("boxW - 48");
  });
});
