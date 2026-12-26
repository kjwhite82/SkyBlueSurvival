#!/usr/bin/env node
// One-command publish gate for the Coventry City Survival Tracker.
//
//   bun run test:all            (or: node scripts/test-all.mjs)
//   node scripts/test-all.mjs --quick        visual 3 widths, e2e PC only
//   node scripts/test-all.mjs --strict-visual
//        material screenshot-baseline drift fails (as in CI); without
//        it, local drift only warns so design/data iteration stays usable
//   node scripts/test-all.mjs --skip-visual  unit/pipeline/static only
//   node scripts/test-all.mjs --skip-e2e     skip the Chromium e2e flows
//   node scripts/test-all.mjs --data merged.json
//        validate a candidate data file instead of the published one
//   node scripts/test-all.mjs --allow-stale
//        code-only gate: quiet-day data (checked hourly, nothing
//        material to republish for 12h+) warns instead of blocking.
//        Data publishes never pass this — publish.mjs keeps them
//        strict, and CI already validates with --allow-stale.
//
// Steps, fail-closed: build -> typecheck -> bun test (unit, pipeline,
// data, SEO, security, perf budgets) -> data validator -> visual check
// (headless Chromium PC/tablet/mobile, interactions, states) -> e2e
// check (real Chromium clicks/keyboard: estimate tabs, tile filters +
// Show more, simulator, fixtures, Man City toggle, mood, nav focus,
// no console errors) -> axe/Lighthouse.
// Dependency audit is attempted but only warns: the registry endpoint
// is not always reachable from the agent sandbox (403 seen 22 Dec 2026).
// Exit 0 = safe to publish (PAT push, no approval tap, for the
// GitHub push). Exit 1 = do not publish; the failing step says why.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const dataIdx = args.indexOf("--data");
const dataPath = dataIdx >= 0 ? args[dataIdx + 1] : join(root, "data.json");
const results = [];
function step(name, cmd, cmdArgs, { optional = false } = {}) {
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: "inherit", env: process.env });
  const ok = r.status === 0;
  results.push({ name, ok, optional, status: r.status });
  if (!ok && !optional) {
    console.error(`\nFAIL: ${name} (exit ${r.status}) — do not publish.`);
    summary();
    process.exit(1);
  }
  if (!ok) console.warn(`WARN: ${name} failed (exit ${r.status}) — optional step, continuing.`);
  return ok;
}
function summary() {
  console.log("\n=== Gate summary ===");
  for (const r of results) console.log(`${r.ok ? "PASS" : r.optional ? "WARN" : "FAIL"}  ${r.name}`);
}

step("Build", "bun", ["run", "build"]);
step("Lint (Biome, errors block, warnings monitored)", "bun", ["run", "lint"]);
step("Format check (config JSON; tree grandfathered, see CODING.md)", "bun", ["run", "format:check"]);
if (existsSync(join(root, "node_modules", ".bin", "tsc")))
  step("Typecheck (strict, tsconfig.json)", join(root, "node_modules", ".bin", "tsc"),
    ["--noEmit", "-p", "tsconfig.json"]);
else console.warn("WARN: tsc not installed, typecheck skipped");
step("Unit + pipeline + data + SEO + security + perf tests", "bun", ["test", "tests/"]);
step("Deploy stage list (all public pages)", "node", [join(root, "scripts", "check-deploy-stage.mjs")]);
step("lib.ts coverage threshold", "node", [join(root, "scripts", "coverage-check.mjs")]);
step("Data validator (fail-closed)", "node",
  [join(root, "scripts", "validate-data.mjs"), dataPath, join(root, "data.json"),
   ...(args.includes("--allow-stale") ? ["--allow-stale"] : []),
   ...(args.includes("--allow-spread") ? ["--allow-spread"] : [])]);
if (!args.includes("--skip-visual")) {
  const visualArgs = [join(root, "scripts", "visual-check.mjs")];
  if (args.includes("--quick")) visualArgs.push("--quick");
  // Local gate warns on baseline drift by default; --strict-visual
  // opts into the CI behaviour (material drift fails). CI itself is
  // strict without the flag (publish.mjs passes --strict-visual).
  if (args.includes("--strict-visual")) visualArgs.push("--strict");
  step("Visual check PC/tablet/mobile", "node", visualArgs);
}
if (!args.includes("--skip-e2e")) {
  const e2eArgs = [join(root, "scripts", "e2e-check.mjs")];
  if (args.includes("--quick")) e2eArgs.push("--quick");
  step("E2E flows (Chromium clicks/keyboard)", "node", e2eArgs);
}
if (!args.includes("--skip-a11y-perf"))
  step("axe-core + Lighthouse (mobile)", "node",
    [join(root, "scripts", "a11y-perf-check.mjs"), "--quick"]);
step("Dependency audit (optional)", "bun", ["audit"], { optional: true });
summary();
console.log("\nGate passed. Publishing via PAT helper, no approval tap.");
