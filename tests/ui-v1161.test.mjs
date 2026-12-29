// v1.16.1 (29 Dec 2026): hero next-fixture tile clipped long
// opponent names (Brentford) at 360px/tablet once the hero flipped
// from Chelsea — visual gate blocked the 06:45 publish. Long names
// step down a size; short names keep the big display size.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");

describe("v1.16.1 hero next-fixture long names fit", () => {
  test("length-aware sizing in hero stat tile", () => {
    expect(app).toContain(
      'stat.value.length >= 9 ? "whitespace-nowrap text-base min-[430px]:text-xl sm:text-2xl xl:text-3xl"');
    expect(app).toContain(
      '"whitespace-nowrap text-xl min-[430px]:text-2xl sm:text-4xl"');
  });
});
