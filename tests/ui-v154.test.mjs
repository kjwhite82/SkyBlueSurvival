// v1.5.4 pundits Local orphan (Kevin, 24 Dec 2026)
// 5 pundit filters in a 2-col mobile grid left Local as an orphan
// half-row at the left. It now spans both columns, centred at the
// same width as the other buttons; sm/xl layouts unchanged.
// E2E asserts centring + equal width on mobile.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
describe("ui v1.5.4 pundits local orphan", () => {
  test("Local centred on mobile, normal at sm/xl", () => {
    // Superseded v1.18.6: Local filter removed, 4 pundit filters
    // fill the 2-col grid evenly, no orphan centring needed.
    const app = read("src/App.tsx");
    expect(app).not.toContain("col-span-2 w-[calc(50%-4px)]");
    expect(app).toContain("sm:grid-cols-4");
  });
});
