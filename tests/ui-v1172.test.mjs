// v1.17.2 (Kevin, 29 Dec 2026, Ops 63): teaser hype, CTA,
// chip colours/icons match Latest panel.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const teaser = app.slice(app.indexOf("Latest teaser (Kevin"), app.indexOf("Sticky mini-nav"));
describe("latest teaser hype", () => {
  test("header, explicit CTA, whole strip link, tracking", () => {
    expect(teaser).toContain("who&apos;s helping, who&apos;s hurting?");
    expect(teaser).toContain("See every twist →");
    expect(teaser).toContain("data-teaser-cta");
    expect(teaser).toContain('href="#latest"');
    expect(teaser).toContain('track("latest-teaser-click")');
    expect(teaser).toContain("hover:-translate-y-0.5");
    expect(teaser).toContain("motion-reduce:hover:translate-y-0");
  });
  test("chips share Latest survivalColour and icons, no generic palette", () => {
    expect(teaser).toContain('survivalColour(u.impact === "helps" ? 85 : u.impact === "hurts" ? 15 : 50)');
    expect(teaser).toContain('u.impact === "helps" ? "up" : u.impact === "hurts" ? "down" : "eye"');
    expect(teaser).toContain("c.bgStrong");
    expect(teaser).not.toContain("emerald-");
    expect(teaser).not.toContain("rose-");
    expect(teaser).not.toContain("amber-");
  });
  test("PC 3 mobile 2, list-row headlines, date/source, no truncation", () => {
    expect(teaser).toContain("sm:grid-cols-3");
    expect(teaser).toContain('i === 2 ? "hidden sm:block"'); // v1.18.5 block row
    // v1.18.3 item 69: compact list rows supersede bigger card headlines.
    expect(teaser).toContain("data-teaser-list");
    expect(teaser).toContain("text-base font-black");
    expect(teaser).toContain("{source} · {u.date}");
    expect(teaser).not.toContain("truncate");
  });
});
