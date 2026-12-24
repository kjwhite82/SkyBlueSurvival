import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { sparklineModel, sortRivals, formPoints } from "../src/lib.ts";
const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
describe("UI17 Batch F (12 rival lens, 14 sparkline)", () => {
  test("12: lens switch present with red line", () => {
    expect(app).toContain("data-rival-lens");
    expect(app).toContain("data-red-line");
    expect(app).toContain("Red line — drop below");
  });
  test("12: sortRivals orders by lens", () => {
    const rows=[{team:"A",relegationPct:10},{team:"B",relegationPct:50},{team:"C",relegationPct:30}];
    const meta={A:{pos:18,form:["W","W"]},B:{pos:15,form:["L"]},C:{pos:16,form:["D","D"]}};
    expect(sortRivals(rows,"risk",r=>meta[r.team]).map(r=>r.team)).toEqual(["B","C","A"]);
    expect(sortRivals(rows,"table",r=>meta[r.team]).map(r=>r.team)).toEqual(["B","C","A"]);
    expect(sortRivals(rows,"form",r=>meta[r.team]).map(r=>r.team)).toEqual(["A","C","B"]);
    expect(formPoints(["W","D","L"])).toBe(4);
  });
  test("14: sparkline padded labelled scale (v1.4.2 readability)", () => {
    // Kevin 24 Dec: 0-100 in 32px was unreadable. Padded domain,
    // >=25pt span, 50% on-scale, axis/value labels in the UI.
    const sp=sparklineModel([68,62,54,61],100,100);
    expect(sp.domainMin).toBe(45);
    expect(sp.domainMax).toBe(75);
    expect(sp.domainMax-sp.domainMin).toBeGreaterThanOrEqual(25);
    expect(sp.fiftyY).toBeCloseTo(83.3,1);
    expect(sp.markers[2].y).toBeGreaterThan(sp.markers[0].y);
    expect(sp.markers[0].y).toBeGreaterThan(10); // headroom, not clipped
    const flat=sparklineModel([60,61],100,100);
    expect(flat.domainMax-flat.domainMin).toBeGreaterThanOrEqual(25);
    expect(app).toContain("data-survival-sparkline");
    expect(app).toContain("data-sparkline-axis-max");
    expect(app).toContain("data-sparkline-axis-min");
    expect(app).toContain("data-sparkline-value");
    expect(app).toContain("data-sparkline-marker");
    expect(app).not.toContain('viewBox="0 0 100 32"');
  });
});
