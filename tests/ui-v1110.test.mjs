// v1.11.0 (Kevin, 25 Dec 2026): Ko-fi tip jar, subtle footer +
// share-screen links, tracked, no popup/widget.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.11.0 Ko-fi link", () => {
  test("footer link beside Follow on X, exact URL, new tab", () => {
    const index = read("index.html");
    expect(index).toContain('href="https://ko-fi.com/skybluesurvival"');
    expect(index).toContain("data-kofi-link");
    expect(index).toContain("Built by a City fan — chip in for hosting costs");
    expect(index.indexOf("Follow on X")).toBeLessThan(index.indexOf("chip in for hosting costs"));
  });
  test("share screen link + GoatCounter event, no widget", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('const KOFI_URL = "https://ko-fi.com/skybluesurvival";');
    expect(app).toContain('track("kofi-click")');
    expect(app).toContain("a[data-kofi-link]");
    expect(app).not.toMatch(/ko-fi\.com\/widgets|kofi.*popup/i);
    expect(read("whats-new.html")).toContain("v1.11.0");
  });
});
