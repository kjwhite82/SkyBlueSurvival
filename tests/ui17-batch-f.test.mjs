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
  test("14: sparkline fixed 0-100 scale", () => {
    const sp=sparklineModel([0,50,100],100,32);
    expect(sp.markers.map(m=>m.y)).toEqual([32,16,0]);
    expect(sp.midY).toBe(16);
    expect(app).toContain("data-survival-sparkline");
  });
});
