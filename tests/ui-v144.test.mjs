// v1.4.4 (Kevin, 24 Dec 2026): share-card text centred, headline
// "Chelsea, you're next!" with one exclamation (the v1.4.3 change
// only touched PUSB!). Canvas alignment is asserted statically;
// the E2E share flow asserts the drawn card + alt headline.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("ui v1.4.4 share card", () => {
  test("canvas text centred on W/2, header beside badge", () => {
    const app = readFileSync(join(root, "src/App.tsx"), "utf8");
    const draw = app.slice(app.indexOf("async function drawShareCard"), app.indexOf("function ShareCardButton"));
    expect(draw).toContain('ctx.textAlign = "center"');
    expect(draw).toContain("const headerX = (titleX + (W - PAD)) / 2");
    expect(draw).toContain("ctx.fillText(line, W / 2,");
    expect(draw).toContain("ctx.fillText(card.strap, W / 2, strapY)");
    expect(draw).toContain("ctx.fillText(card.optaPct, W / 2,");
    expect(draw).toContain("x + boxW / 2");
    expect(draw).not.toContain("ctx.fillText(line, PAD,");
    expect(draw).not.toContain("oddsNote");
  });
  test("headline exclamation in verdict lead", () => {
    const lib = readFileSync(join(root, "src/lib.ts"), "utf8");
    expect(lib).toContain("you're next!`");
    expect(lib).not.toContain("you're next`");
  });
});
