// v1.13.1 polish batch (Kevin, 26 Dec 2026).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");

describe("v1.13.1 polish", () => {
  test("six-pointers filter has no star icon", () => {
    expect(app).not.toContain('{key === "six" ? <InlineIcon name="star" />');
    expect(app).toContain("<span>{label} · {primaryCount(key)}</span>");
  });
  test("survival chance equal rows, aligned %, consistent bars, spacing", () => {
    expect(app).toContain("data-hero-metrics");
    expect(app).toContain('variant === "desktop" ? "text-4xl" : "text-3xl"');
    expect(app).not.toContain("text-7xl xl:text-8xl");
    expect(app).toContain("min-w-[4.5rem] text-right");
    expect(app).toContain('className="mt-1.5 h-2 overflow-hidden pill');
    expect(app).toContain("data-hero-frequency className={`mt-4 flex flex-wrap");
  });
  test("share CTA visible mobile semibold", () => {
    expect(app).toContain('data-share-cta className="text-center text-sm font-semibold');
    expect(app).not.toContain("One tap — drop it in the group chat, watch them squirm.\n              </p>\n            </div>\n\n            <div className=\"mt-5 hidden");
  });
  test("rival Table lens does not duplicate points", () => {
    expect(app).toContain('{rivalLens !== "table" ? <>{ordinal(row.pos)} · {row.points} pts</>');
  });
  test("outlook boxes centred equal-height text", () => {
    expect(app).toContain("data-distribution-tile={tile.label} className=\"flex min-h-28");
    expect(app).toContain("data-outlook-tile className=\"flex min-h-28");
  });
  test("fixtures metrics visible, long text collapsed expandable", () => {
    expect(app).toContain("data-run-in-detail");
    expect(app).toContain(">Run-in detail</summary>");
    expect(app.indexOf("The run-in at a glance")).toBeLessThan(app.indexOf("data-run-in-detail"));
    expect(app).not.toContain("<details data-run-in-detail open");
  });
});
