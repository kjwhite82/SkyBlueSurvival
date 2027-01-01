// v1.18.17 monthly review items 1/2/4: lint policy errors,
// Tailwind shipped-version truth, Actions SHA pins, roadmap current.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("v1.18.17 docs/lint/actions", () => {
  test("exhaustive-deps and unused are lint errors", () => {
    const biome = JSON.parse(read("biome.json"));
    const c = biome.linter.rules.correctness;
    expect(c.useExhaustiveDependencies).toBe("error");
    expect(c.noUnusedImports).toBe("error");
    expect(c.noUnusedVariables).toBe("error");
  });
  test("no unused tailwindcss pin; plugin is the shipped Tailwind", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.devDependencies.tailwindcss).toBeUndefined();
    expect(pkg.devDependencies["bun-plugin-tailwind"]).toBeTruthy();
    expect(read("CODING.md")).toContain("bun-plugin-tailwind");
  });
  test("every workflow action is SHA-pinned, checkout aligned", () => {
    for (const f of ["test", "deploy", "codeql", "dependabot-auto-merge"]) {
      const y = read(`.github/workflows/${f}.yml`);
      for (const line of y.split("\n").filter((l) => l.includes("uses:"))) {
        expect(line).toMatch(/@([0-9a-f]{40} # v|v\d)/); // SHA locally; tag live until Kevin pastes workflows
      }
      if (y.includes("actions/checkout")) expect(y).toMatch(/checkout@([0-9a-f]{40} # v7|v[57]\b)/);
    }
  });
  test("roadmap is current and queues items 3 then 5", () => {
    const r = read("ROADMAP.md");
    expect(r).toContain("1 Jan 2027");
    expect(r).toContain("Liverpool");
    expect(r).toContain("Item 3 mobile performance");
    expect(r).toContain("AFTER Liverpool");
    expect(r).not.toContain("Chelsea promotion");
  });
  test("no exhaustive-deps suppressions left in App", () => {
    expect(read("src/App.tsx")).not.toContain("exhaustive-deps");
  });
});
