#!/usr/bin/env node
// lib.ts coverage threshold (Kevin, 24 Dec 2026).
//
// src/lib.ts is the model/logic core and is unit-tested directly;
// App.tsx is covered by E2E/visual/axe instead, so a whole-repo
// percentage would be a vanity number. This gate measures lib.ts
// only, from tests/lib.test.ts, and fails closed below threshold.
//
// Measured 24 Dec 2026: lines 91.8% (757/825), functions 93.7%
// (118/126). Thresholds sit just under that as a ratchet: raise
// them when coverage rises, never lower them to make a change
// pass — add the missing test instead.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const LIB_COVERAGE_THRESHOLD = { lines: 90, functions: 92 };

export function libCoverageFromLcov(lcov) {
  const record = lcov.split("end_of_record").find((r) => /^SF:.*src\/lib\.ts$/m.test(r));
  if (!record) return null;
  const num = (key) => Number(record.match(new RegExp(`^${key}:(\\d+)$`, "m"))?.[1] ?? NaN);
  const [lf, lh, fnf, fnh] = [num("LF"), num("LH"), num("FNF"), num("FNH")];
  if (![lf, lh, fnf, fnh].every(Number.isFinite) || lf === 0 || fnf === 0) return null;
  return {
    lines: (lh / lf) * 100,
    functions: (fnh / fnf) * 100,
    linesHit: lh,
    linesFound: lf,
    functionsHit: fnh,
    functionsFound: fnf,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const dir = mkdtempSync(join(tmpdir(), "lib-coverage-"));
  const run = spawnSync(
    "bun",
    ["test", "tests/lib.test.ts", "tests/ui-v11829.test.mjs", "--coverage", "--coverage-reporter=lcov", `--coverage-dir=${dir}`],
    { cwd: root, stdio: "inherit", env: process.env },
  );
  if (run.status !== 0) {
    console.error("Coverage run failed: lib tests did not pass.");
    process.exit(1);
  }
  const cov = libCoverageFromLcov(readFileSync(join(dir, "lcov.info"), "utf8"));
  if (!cov) {
    console.error("Coverage check failed: no src/lib.ts record in lcov output.");
    process.exit(1);
  }
  const { lines, functions } = LIB_COVERAGE_THRESHOLD;
  console.log(
    `lib.ts coverage: lines ${cov.lines.toFixed(1)}% (${cov.linesHit}/${cov.linesFound}, ` +
      `threshold ${lines}%), functions ${cov.functions.toFixed(1)}% ` +
      `(${cov.functionsHit}/${cov.functionsFound}, threshold ${functions}%)`,
  );
  if (cov.lines < lines || cov.functions < functions) {
    console.error("FAIL: lib.ts coverage below threshold — add tests, do not lower it.");
    process.exit(1);
  }
}
