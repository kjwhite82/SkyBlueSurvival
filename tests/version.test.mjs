// Site version (Kevin, 24 Dec 2026): version in the footer + What's
// new, semver bump per release batch, before the UI-17 batches.
// package.json is the single source of truth; footer, What's new
// header and the newest CHANGELOG entry must all agree with it, so
// a batch can never ship with a stale or mismatched version.
import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const version = JSON.parse(read("package.json")).version;

describe("site version", () => {
  test("package.json version is semver", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  test("footer shows the package version", () => {
    expect(read("index.html")).toContain(`data-site-version>v${version}<`);
  });

  test("what's new header shows the package version with a date", () => {
    expect(read("whats-new.html")).toMatch(
      new RegExp(`data-site-version>Version ${version.replaceAll(".", "\\.")} · \\d{1,2} \\w+ \\d{4}<`),
    );
  });

  test("newest changelog entry names the current version", () => {
    const firstEntry = read("CHANGELOG.md").split(/^## /m)[1] ?? "";
    expect(firstEntry).toContain(`v${version}`);
  });

  test("bump script syncs package, footer and what's new (minor + patch)", () => {
    const dir = mkdtempSync(join(tmpdir(), "sbs-version-"));
    for (const f of ["package.json", "index.html", "whats-new.html"])
      copyFileSync(join(root, f), join(dir, f));
    const script = join(root, "scripts", "bump-version.mjs");
    const [major, minor, patch] = version.split(".").map(Number);

    execFileSync("node", [script, "patch", "--root", dir, "--date", "24 December 2026"]);
    const patched = `${major}.${minor}.${patch + 1}`;
    expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version).toBe(patched);
    expect(readFileSync(join(dir, "index.html"), "utf8")).toContain(`data-site-version>v${patched}<`);
    expect(readFileSync(join(dir, "whats-new.html"), "utf8"))
      .toContain(`data-site-version>Version ${patched} · 24 December 2026<`);

    execFileSync("node", [script, "minor", "--root", dir, "--date", "25 December 2026"]);
    const minored = `${major}.${minor + 1}.0`;
    expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version).toBe(minored);
    expect(readFileSync(join(dir, "index.html"), "utf8")).toContain(`data-site-version>v${minored}<`);
    expect(readFileSync(join(dir, "whats-new.html"), "utf8"))
      .toContain(`data-site-version>Version ${minored} · 25 December 2026<`);
  });
});
