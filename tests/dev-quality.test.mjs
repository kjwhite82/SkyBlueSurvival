// Dev quality tooling (Kevin, 24 Dec 2026): Biome lint/format,
// strict tsconfig, coding guidelines, pinned toolchain, CSP meta,
// all wired into the publish gate and monitored daily. These
// static checks stop any of it silently falling out again.
// Workflow files are NOT asserted here: the agent cannot push
// .github/workflows/, so CI would read the old workflow and go
// red until Kevin pastes the update (see CODING.md).
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");
const json = (p) => JSON.parse(read(p));

describe("dev quality tooling", () => {
  test("biome lint + format configured, scripts wired", () => {
    const biome = json("biome.json");
    expect(biome.linter.enabled).toBe(true);
    expect(biome.linter.rules.preset).toBe("recommended");
    expect(biome.formatter.enabled).toBe(true);
    expect(biome.formatter.indentWidth).toBe(2);
    const pkg = json("package.json");
    expect(pkg.scripts.lint).toContain("biome lint");
    expect(pkg.scripts["format:check"]).toContain("biome format");
    expect(pkg.devDependencies["@biomejs/biome"]).toMatch(/^\d+\.\d+\.\d+$/);
    expect(existsSync(join(root, ".editorconfig"))).toBe(true);
  });
  test("strict tsconfig with real React types", () => {
    const ts = json("tsconfig.json");
    expect(ts.compilerOptions.strict).toBe(true);
    expect(ts.compilerOptions.noImplicitOverride).toBe(true);
    const pkg = json("package.json");
    expect(pkg.scripts.typecheck).toContain("-p tsconfig.json");
    expect(pkg.devDependencies["@types/react"]).toBeTruthy();
    expect(pkg.devDependencies["@types/react-dom"]).toBeTruthy();
  });
  test("toolchain pinned and dependencies exact", () => {
    expect(read(".bun-version").trim()).toMatch(/^\d+\.\d+\.\d+$/);
    const pkg = json("package.json");
    expect(pkg.engines.bun).toContain(read(".bun-version").trim());
    for (const deps of [pkg.dependencies, pkg.devDependencies])
      for (const v of Object.values(deps)) expect(v).toMatch(/^\d+\.\d+\.\d+$/);
  });
  test("CSP meta on main pages, only known origins", () => {
    for (const f of ["index.html", "whats-new.html"]) {
      const html = read(f);
      expect(html).toContain('http-equiv="Content-Security-Policy"');
      expect(html).toContain("default-src 'self'");
      expect(html).toContain("object-src 'none'");
      expect(html).toContain("https://gc.zgo.at");
      expect(html).not.toContain("script-src 'self' 'unsafe-inline'");
    }
  });
  test("gate runs lint, format check and strict typecheck", () => {
    const gate = read("scripts/test-all.mjs");
    expect(gate).toContain('step("Lint (Biome');
    expect(gate).toContain('step("Format check');
    expect(gate).toContain("Typecheck (strict, tsconfig.json)");
  });
  test("lib coverage threshold wired into gate and docs", () => {
    const cov = read("scripts/coverage-check.mjs");
    expect(cov).toContain("LIB_COVERAGE_THRESHOLD = { lines: 90, functions: 92 }");
    expect(read("scripts/test-all.mjs")).toContain("lib.ts coverage threshold");
    expect(json("package.json").scripts.coverage).toContain("coverage-check");
    expect(read("CODING.md")).toContain("lines >= 90%");
  });
  test("coding guidelines present with the standing rules", () => {
    const coding = read("CODING.md");
    expect(coding).toContain("Every bug fix gets a test");
    expect(coding).toContain("grandfathered");
    expect(coding).toContain("Monitoring");
  });
});
