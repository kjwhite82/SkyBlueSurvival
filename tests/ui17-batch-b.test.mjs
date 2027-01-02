// UI17 Batch B static guards (24 Dec 2026): core before feeds.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
describe("UI17 Batch B reorder", () => {
  test("sections: Chance, Weekend, Rivals, Pace, Fixtures, Simulator, Latest, Pundits, Wildcard, Method", () => {
    // Stats is its own component (v1.18.27 sortable columns), so
    // its <section> sits with the component definitions. Assert
    // rendered order from the App body: the StatsTile invocation
    // must fall between Pace and Fixtures. E2E checks DOM order.
    const body = app.slice(app.indexOf("export function App()"));
    const ids = [...body.matchAll(/<section id="(\w+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(["weekend","rivals","pace","fixtures","simulator","latest","pundits","wildcard","method"]);
    expect(app).toContain('<section id="stats" data-stats-tile');
    const paceAt = body.indexOf('<section id="pace"');
    const statsAt = body.indexOf("<StatsTile stats={stats} />");
    const fixturesAt = body.indexOf('<section id="fixtures"');
    expect(paceAt).toBeGreaterThan(-1);
    expect(statsAt).toBeGreaterThan(paceAt);
    expect(fixturesAt).toBeGreaterThan(statsAt);
  });
  test("nav + scroll-spy order match sections", () => {
    const nav = [...app.matchAll(/\["(?:[^"]+|timing\.nav)",\s*"#(\w+)"\]|\[timing\.nav, "#(\w+)"\]/g)]
      .map((m) => m[1] ?? m[2]);
    expect(nav).toEqual(["window","weekend","rivals","table","pace","stats","fixtures","simulator","latest","pundits","wildcard","method"]);
    expect(app).toContain('const ids = ["window", "weekend", "rivals", "table", "pace", "stats", "fixtures", "simulator", "latest", "pundits", "wildcard", "method"]');
  });
  test("legacy Latest anchors kept", () => {
    expect(app).toContain('id="changed"');
    expect(app).toContain('id="window"');
  });
});
