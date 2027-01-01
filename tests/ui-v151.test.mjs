// v1.5.1 CodeQL + staging-red fix (Kevin, 24 Dec 2026)
// - CodeQL #10 "Incomplete string escaping or encoding" (High,
//   src/App.tsx:1805): cushion aria-label used .replace("\n", ". "),
//   which only replaces the FIRST newline. replaceAll fixes it (and
//   the two BBC outlet-label replaces, same class of bug).
// - Staging tests #147/#149 red while main green: code publishes
//   pushed data.json (asOf 24 Dec) to staging without the SEO pages
//   (still baked 23 Dec there, hourly data publishes sync main only),
//   failing data-static "baked SEO figures match data.json".
//   publish.mjs now refuses data.json without the SEO pages.
import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.5.1 codeql + staging fix", () => {
  test("no single-occurrence replace of newline / outlet name (CodeQL #10)", () => {
    const app = read("src/App.tsx");
    expect(app).toContain('cushionTile.sub.replaceAll("\\n", ". ")');
    expect(app).not.toContain('.replace("\\n"');
    expect(app).not.toContain('.replace("BBC Coventry & Warwickshire"');
    expect(app.match(/replaceAll\("BBC Coventry & Warwickshire"/g)).toHaveLength(2);
    // Behaviour: every newline becomes a sentence break, not just one.
    expect("a\nb\nc".replaceAll("\n", ". ")).toBe("a. b. c");
  });

  test("publish refuses data.json without SEO pages (staging #147/#149)", () => {
    const script = join(root, "scripts/publish.mjs");
    const run = (a) => spawnSync("node", [script, ...a], { encoding: "utf8" });
    const bad = run(["--branch", "staging", "--message", "x", "--paths", "data.json", "package.json", "index.html", "whats-new.html", "CHANGELOG.md"]);
    expect(bad.status).toBe(2);
    expect(bad.stderr + bad.stdout).toContain("must also include SEO pages");
    const partial = run(["--message", "x", "--paths", "data.json", "coventry-relegation-odds.html"]);
    expect(partial.status).toBe(2);
    expect(partial.stderr + partial.stdout).toContain("will-coventry-stay-up.html");
  });

  test("baked SEO asOf matches data.json locally (the staging failure)", () => {
    const data = JSON.parse(read("data.json"));
    for (const page of ["coventry-relegation-odds.html", "will-coventry-stay-up.html",
      "premier-league-relegation-predictor.html"]) {
      expect(read(page)).toContain(data.snapshot.asOf);
    }
  });
});
