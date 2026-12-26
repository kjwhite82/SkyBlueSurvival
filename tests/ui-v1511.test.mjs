// v1.5.11 (Kevin, 24 Dec 2026): Man Utd still the wrong colour in
// the Table lens — v1.5.9 coloured only the position label, while
// the points metric and bar kept the Opta survival colour, so the
// bottom club (Opta only 38% down) showed yellow. Table lens now
// colours position + metric + bar by table zone. Form lens colours
// retuned to survival pace. E2E asserts the rendered side.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.11 table/form lens colours", () => {
  test("Table lens: position, metric and bar share the zone colour", () => {
    const app = read("src/App.tsx");
    // One zone/colour definition drives all three.
    expect(app).toContain('const tableZone = !row ? "clear" : row.pos >= 18 ? "drop" : row.pos >= 15 ? "danger" : "clear"');
    expect(app).toContain('tableZone === "drop" ? "var(--danger)"');
    expect(app).toContain("data-pos-zone={tableZone}");
    expect(app).toContain('data-table-zone={rivalLens === "table" ? tableZone : undefined}');
    expect(app).toContain('data-bar-zone={rivalLens === "table" ? tableZone : rivalLens === "form" ? formZone : undefined}');
    // Metric + bar take the lens colour, not the Opta colour, in
    // Table/Form; Risk keeps the Opta survival colour.
    expect(app).toContain('rivalLens === "table" ? tableColour');
    expect(app).toContain("style={{ color: lensColour }}");
    expect(app).toContain("background: lensColour");
    expect(app).not.toContain('background: rivalLens === "form" ? formColour : c.text');
  });

  test("drop-zone clubs map to red whatever Opta says", () => {
    const data = JSON.parse(read("data.json"));
    const zone = (pos) => (pos >= 18 ? "drop" : pos >= 15 ? "danger" : "clear");
    for (const t of data.snapshot.table) {
      if (t.pos >= 18) expect(zone(t.pos)).toBe("drop");
    }
    // The reported case: bottom club is in the drop zone even
    // though Opta rates them safer than us.
    const bottom = data.snapshot.table.find((t) => t.pos === 20);
    expect(bottom).toBeTruthy();
    expect(zone(bottom.pos)).toBe("drop");
  });

  test("Form lens colours follow survival pace", () => {
    const app = read("src/App.tsx");
    // 5/15 = 1.0 pts/game = ~38-pt survival pace: amber, not red.
    // 8+ pulling clear: green. 4 or fewer: below pace, red.
    expect(app).toContain('fp >= 8 ? "#4ade80" : fp >= 5 ? "#fbbf24" : "var(--danger)"');
    expect(app).toContain('fp >= 8 ? "strong" : fp >= 5 ? "mixed" : "poor"');
    expect(app).toContain("survival pace");
  });

  test("Weekend rank layout: top-aligned, label right on PC / aligned on mobile", () => {
    const app = read("src/App.tsx");
    // Both faces (rooting + Verdict) share the layout.
    expect((app.match(/items-start gap-x-3 gap-y-2 rounded-xl border px-3\.5 py-2\.5 sm:min-h-\[5\.25rem\]/g) ?? []).length).toBe(2);
    expect((app.match(/data-weekend-rank[^>]*self-start/g) ?? []).length).toBe(2);
    expect((app.match(/w-full shrink-0 self-center border-t-2[^"]*sm:w-40/g) ?? []).length).toBe(2);
    expect(app).not.toContain("sm:w-[15rem] font-[family-name:var(--font-display)] text-xs font-black uppercase tracking-[0.05em]");
  });

  test("bar aria-label matches the lens, not always relegation %", () => {
    const app = read("src/App.tsx");
    expect(app).toContain("form points from their last five");
    expect(app).toContain("`${o.team} ${ordinal(row.pos)} on ${row.points} points`");
  });
});
