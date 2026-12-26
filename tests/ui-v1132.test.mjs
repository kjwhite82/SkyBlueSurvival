// v1.13.2 (Kevin, 26 Dec 2026): Outlook distribution value
// (e.g. "37–39") must not wrap/overflow its third-width tile on
// mobile; PC size unchanged.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const app = readFileSync(join(root, "src/App.tsx"), "utf8");
const prompt = readFileSync(join(root, "docs/LATEST-PANEL-REFRESH-PROMPT.md"), "utf8");

describe("v1.13.2", () => {
  test("outlook value smaller on mobile, PC keeps text-4xl, never wraps", () => {
    expect(app).toContain("whitespace-nowrap font-[family-name:var(--font-display)] text-2xl font-black leading-none tracking-tight sm:text-4xl");
  });
  test("named X sources categorised in refresh prompt", () => {
    for (const handle of ["@David_Ornstein", "@AndyTurnerCCFC", "@BenDinnery", "@OptaAnalyst", "@KieranMaguire", "@PremierLeague", "@_pauljoyce"]) {
      expect(prompt).toContain(handle);
    }
    expect(prompt).not.toContain("@PaulJoyce,");
  });
  test("run-in detail obvious pill button with chevron", () => {
    expect(app).toContain("group-open:rotate-180");
    expect(app).toContain('Run-in detail<span aria-hidden="true"');
    expect(app).toContain('<InlineIcon name="chevron-down" />');
  });
});
