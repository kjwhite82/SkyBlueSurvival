// v1.9.1 (Kevin, 25 Dec 2026): £ Money showed a coin icon plus
// the £ sign — two money symbols. Coin removed, £ kept, on both
// the Latest filter and tile tag pills. E2E asserts no rendered
// "money" inline icon in Latest.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");

describe("ui v1.9.1 money icon", () => {
  test("£ Money filter and pill keep £, no coin icon", () => {
    expect(app).toContain('{ key: "money", label: "£ Money", icon: null, colour: MONEY_COLOUR }');
    expect(app).toContain('{tag === "money" ? "£ Money" : tag === "pressure" ? "Pressure" : tag === "transfer" ? "Transfer" : "Injury"}');
    expect(app).not.toContain('icon: "money"');
    expect(app).not.toContain('"money" as const');
    expect(app).not.toMatch(/InlineIconName =[^;]*"money"/);
  });
});
