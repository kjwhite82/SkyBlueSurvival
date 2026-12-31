// v1.18.0 next batch (Kevin, 30 Dec 2026, Ops 64-67 + 70, excl. 69):
// teaser shirt = story owner, rooting copy audit, Ko-fi hosting
// wording, PC right-column balance, in-play "Live now — PUSB".
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { latestStoryShirtTeam, matchweekPhase } from "../src/lib.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const app = read("src/App.tsx");
const lib = read("src/lib.ts");

describe("v1.18.0 next batch", () => {
  test("Ops 64/66: teaser shirt is story owner, opponent never owns it", () => {
    expect(latestStoryShirtTeam({ headline: "Yirenkyi banned for Brentford",
      detail: "Yirenkyi is suspended against Brentford. One fewer option as we defend our cushion." }))
      .toBe("Coventry City");
    expect(app).toContain("latestStoryShirtTeam(u)");
    expect(lib).toContain("Story owner, not opponent mentioned");
  });

  test("Ops 65: rooting templates plain fan voice, no awkward lines", () => {
    const rooting = app.slice(app.indexOf("const pendingWanted"), app.indexOf("const played = f.homeGoals"));
    for (const gone of ["No draw, no lifeline", "No lifeline for", "Starve them",
      "Keep them catchable", "A draw, both drop two", "staring up at us",
      "stay buried", "Watch and shrug", "We breathe."])
      expect(rooting).not.toContain(gone);
    expect(rooting).toContain("both drop two points. Lovely.");
    expect(rooting).toContain("level with us");
    expect(rooting).toContain("point${gapPts === 1 ? '' : 's'}".replaceAll("'", '"'));
    // Every rotation branch still offers variants (no single repeated line).
    expect((rooting.match(/shortTeam\(below\)/g) ?? []).length).toBeGreaterThanOrEqual(5);
  });

  test("Ops 67: Ko-fi hosting wording footer + share modal, card image clean", () => {
    const wording = "Built by a City fan — chip in for hosting costs";
    expect(read("index.html")).toContain(wording);
    expect(app).toContain(wording);
    expect(app).not.toContain("Buy us a coffee");
    expect(read("index.html")).not.toContain("Buy us a coffee");
    // Share modal stacks the links so the longer text wraps, never overflows.
    expect(app).toContain("flex flex-col items-center gap-1 text-center");
    expect(app).toContain("max-w-full items-center justify-center");
    // Canvas share-card drawing carries no Ko-fi wording.
    const canvas = app.slice(app.indexOf("async function drawShareCard"), app.indexOf("function ShareCard"));
    expect(canvas).not.toContain("chip in for hosting");
    expect(app).toContain('track("kofi-click")');
  });

  test("Ops 70: magic panel sticky on PC only, mobile unchanged", () => {
    expect(app).toContain("lg:sticky lg:top-20 lg:h-auto lg:self-start");
    const magic = app.slice(app.indexOf("data-magic-panel"), app.indexOf("data-magic-panel") + 300);
    expect(magic).not.toContain("sm:sticky");
    expect(app).toContain('lg:grid-cols-[1.25fr_1fr]');
  });

  test("in-play copy: Live now — PUSB everywhere, no come on City", () => {
    expect(lib).toContain('text: "Live now — PUSB"');
    expect(lib).toContain("— PUSB!`");
    expect(lib).not.toContain("come on, City");
    expect(app).not.toContain("come on, City");
    expect(typeof matchweekPhase).toBe("function");
  });
});
