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
    // Superseded v1.18.6: Money filter/pill removed entirely.
    expect(app).not.toContain('label: "£ Money"');
    expect(app).not.toContain("data-tag-pill");
    expect(app).not.toContain('icon: "money"');
    expect(app).not.toContain('"money" as const');
    expect(app).not.toMatch(/InlineIconName =[^;]*"money"/);
  });
});
