// v1.13.8 (Kevin, 26 Dec 2026 queued batch): Weekend label
// alignment/clipping, % pts, 16th tile without "Position", simple
// Bookmakers share label, So-far segments, cushion arrows, Ipswich
// drop-zone wording, Bournemouth % label, concise games-in-hand,
// punchier Latest result detail.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("v1.13.8 queued batch", () => {
  test("hero: clear % delta (superseded v1.13.11), no Position word on 16th tile", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("percentage points");
    expect(app).not.toContain("}% pts{deltaLabel");
    expect(app).toContain("label: `${cov.points} points`");
    expect(app).not.toContain("Position · ${cov.points}");
  });
  test("share card: just Bookmakers over the %", () => {
    expect(read("src/lib.ts")).toContain('bookiesLabel: "Bookmakers"');
  });
  test("weekend: So-far segments, cushion line, labels inside tiles", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("data-partial-segment");
    expect(app).toContain("grid grid-cols-3");
    // Cushion arrows superseded by fan-voice line (v1.14.0).
    expect(app).toContain("data-weekend-cushion-line");
    expect(app).not.toContain("data-cushion-arrow");
    expect(app.match(/data-weekend-card/g)?.length).toBe(2); // compact v1.15.0
    expect(app).not.toContain("ml-12 w-[calc(100%-3rem)]");
    expect(app).toContain("border-t-2");
    const e2e = read("scripts/e2e-check.mjs");
    expect(e2e).toContain("v1.13.8: weekend labels fully inside tiles");
    expect(e2e).toContain("weekend cushion line fan voice");
  });
  test("copy: drop zone, Bournemouth %, games in hand, punchy Latest", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("down is our model");
    expect(app).not.toContain("down % ours");
    expect(app).toContain("Game in hand: ${inHand.map");
    expect(app).not.toContain("have a game in hand (${t.played} played)");
    const data = read("data.json");
    expect(data).toContain("Still in the drop zone on 13, three behind us");
    expect(data).not.toContain("Ipswich stay in the drop —");
    expect(data).not.toContain("That hurts us:");
    expect(data).not.toContain("That helps us:");
    expect(data).toContain("cushion trimmed");
    expect(read("docs/LATEST-PANEL-REFRESH-PROMPT.md")).toContain("never the generic template");
  });
});
