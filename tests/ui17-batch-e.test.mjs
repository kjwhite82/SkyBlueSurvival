import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../src/theme.css", import.meta.url), "utf8");

describe("UI17 Batch E (items 8-11, polish sweep)", () => {
  test("8: type scale only — no arbitrary px/rem font sizes", () => {
    expect(app.match(/text-\[[0-9.]+(?:px|rem)\]/g)).toBeNull();
    expect(app).not.toContain("14.5");
    for (const t of ["--text-xs: 12px", "--text-sm: 14px", "--text-base: 16px", "--text-lg: 18px"])
      expect(theme).toContain(t);
  });
  test("9: de-glow — two shadow tokens, text-shadow hero only", () => {
    const shadows = app.match(/shadow-\[[^\]]+\]/g) ?? [];
    expect(shadows.length).toBeLessThanOrEqual(4);
    expect(shadows.every((s) => s.includes("var(--shadow-"))).toBe(true);
    expect(app.match(/\[text-shadow:/g)?.length).toBe(1);
    expect(app).not.toContain("drop-shadow-[");
    expect(app).not.toContain("textShadow");
    expect(app.match(/boxShadow: `0 0/g)).toBeNull();
    expect(theme).toContain("--shadow-card:");
    expect(theme).toContain("--shadow-pop:");
  });
  test("10: weights — 500/600 labels and body, 900 display only", () => {
    expect(app).not.toContain("font-extrabold");
    expect(app).not.toContain("font-bold");
    expect(app).toContain("font-black");
    expect(app).toContain("font-semibold");
    expect(app).toContain("font-medium");
  });
  test("11: tokens — one :root, alpha tokens, one border, one pill", () => {
    expect(theme.match(/:root \{/g)?.length).toBe(1);
    expect(theme).not.toContain("prefers-color-scheme: dark");
    expect(theme).not.toContain("--space-");
    for (const t of ["--sky-08:", "--sky-16:", "--sky-28:", "--sky-45:", "--white-04:", "--white-08:", "--white-14:"])
      expect(theme).toContain(t);
    // canvas share-card cannot resolve var(): literal rgba allowed there only
    const rgbaLines = app.split("\n").filter((l) => l.includes("rgba(108"));
    expect(rgbaLines.every((l) => /ctx\.|addColorStop/.test(l))).toBe(true);
    expect(app.match(/border-white\//g)).toBeNull();
    expect(theme).toContain(".pill { border-radius: 999px; }");
    expect(app).not.toContain("rounded-full");
  });
});
