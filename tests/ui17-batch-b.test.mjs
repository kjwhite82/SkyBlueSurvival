// UI17 Batch B static guards (24 Dec 2026): core before feeds.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
describe("UI17 Batch B reorder", () => {
  test("sections: Chance, Weekend, Rivals, Pace, Fixtures, Simulator, Latest, Pundits, Wildcard, Method", () => {
    const ids = [...app.matchAll(/<section id="(\w+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["chance","weekend","rivals","pace","fixtures","simulator","latest","pundits","wildcard","method"]);
  });
  test("nav + scroll-spy order match sections", () => {
    const nav = [...app.matchAll(/\["(?:[^"]+|timing\.nav)",\s*"#(\w+)"\]|\[timing\.nav, "#(\w+)"\]/g)]
      .map((m) => m[1] ?? m[2]);
    expect(nav).toEqual(["chance","weekend","rivals","table","pace","fixtures","simulator","latest","pundits","wildcard","method"]);
    expect(app).toContain('const ids = ["chance", "weekend", "rivals", "table", "pace", "fixtures", "simulator", "latest", "pundits", "wildcard", "method"]');
  });
  test("legacy Latest anchors kept", () => {
    expect(app).toContain('id="changed"');
    expect(app).toContain('id="window"');
  });
});
