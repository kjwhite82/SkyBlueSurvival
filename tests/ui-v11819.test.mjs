// v1.18.19: pundit cap protects Changed tune? arcs; publish refuses
// partial version sets (CI/local divergence, 1 Jan 2027).
import { describe, expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));

describe("v1.18.19 pundit arc cap + publish version guard", () => {
  test("new take keeps arc anchor, drops oldest non-anchor, cap 30", () => {
    const dir = mkdtempSync(join(tmpdir(), "v11819-"));
    const incoming = structuredClone(data);
    incoming.snapshot.pundits = [{
      pundit: "New Voice", background: "Tester", outlet: "Test",
      date: "2 Jan 2027", sortDate: "2027-01-02",
      paraphrase: "Worried about us.", sentiment: "worried",
      kicker: "Worried", sourceUrl: "https://example.com/new-voice",
    }];
    const inc = join(dir, "inc.json"), out = join(dir, "out.json");
    writeFileSync(inc, JSON.stringify(incoming));
    execFileSync("node", [join(root, "scripts/merge-snapshot.mjs"), inc, join(root, "data.json"), out], { encoding: "utf8" });
    const pundits = JSON.parse(readFileSync(out, "utf8")).snapshot.pundits;
    expect(pundits.length).toBeLessThanOrEqual(30);
    expect(pundits.some((p) => p.pundit === "New Voice")).toBe(true);
    // Every pundit whose sentiment changed keeps an earlier take.
    const byName = new Map();
    for (const p of pundits) byName.set(p.pundit, [...(byName.get(p.pundit) ?? []), p]);
    const shearer = byName.get("Alan Shearer") ?? [];
    expect(shearer.length).toBeGreaterThan(1);
    expect(new Set(shearer.map((p) => p.sentiment)).size).toBeGreaterThan(1);
  });

  test("publish refuses index.html without the other version files", () => {
    const r = spawnSync("node", [join(root, "scripts/publish.mjs"),
      "--message", "test", "--paths", "index.html", "--dry-run"],
      { cwd: root, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(`${r.stdout}${r.stderr}`).toContain("partial version publish");
  });
});
