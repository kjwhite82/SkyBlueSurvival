#!/usr/bin/env node
// Bump the site version (Kevin, 24 Dec 2026: version in the footer +
// What's new, semver bump per release batch, before the UI-17 work).
//
//   node scripts/bump-version.mjs patch   bug-fix / copy batch
//   node scripts/bump-version.mjs minor   feature / layout batch
//   node scripts/bump-version.mjs major   redesign / new season
//   node scripts/bump-version.mjs 1.2.3   explicit version
//   ... --date "24 December 2026"         What's new date (default today)
//   ... --root <dir>                      operate on another tree (tests)
//
// package.json "version" is the single source of truth. This script
// syncs it into index.html (footer) and whats-new.html (header) so
// the three can never drift; tests/version.test.mjs enforces the
// match on every gate. Routine data refreshes never bump the version.
// Run this as part of a release batch, then add the CHANGELOG entry
// (full). What's new is user-facing only (Kevin, 31 Dec 2026): every
// user-facing release adds a card in the same batch; a release
// with nothing fans can see carries an explicit "No What's new
// card" marker with a reason in its changelog entry (test-enforced).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const root = opt("--root") ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const bump = args.find((a) => !a.startsWith("--") && a !== opt("--date") && a !== opt("--root"));
const date = opt("--date") ?? new Date().toLocaleDateString("en-GB", {
  day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London",
});

const pkgPath = join(root, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const current = pkg.version;
if (!/^\d+\.\d+\.\d+$/.test(current ?? "")) {
  console.error(`package.json version "${current}" is not semver — fix it first.`);
  process.exit(1);
}
let [major, minor, patch] = current.split(".").map(Number);
if (bump === "major") { major += 1; minor = 0; patch = 0; }
else if (bump === "minor") { minor += 1; patch = 0; }
else if (bump === "patch") { patch += 1; }
else if (/^\d+\.\d+\.\d+$/.test(bump ?? "")) { [major, minor, patch] = bump.split(".").map(Number); }
else {
  console.error("Usage: node scripts/bump-version.mjs patch|minor|major|x.y.z [--date \"24 December 2026\"]");
  process.exit(2);
}
const next = `${major}.${minor}.${patch}`;
if (next === current) { console.error(`Already at v${current} — nothing to bump.`); process.exit(1); }

pkg.version = next;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

// Footer: <span data-site-version>v1.0.0</span>
const indexPath = join(root, "index.html");
const index = readFileSync(indexPath, "utf8");
if (!/data-site-version>v\d+\.\d+\.\d+</.test(index)) {
  console.error("index.html has no data-site-version footer span — add it first.");
  process.exit(1);
}
writeFileSync(indexPath, index.replace(/data-site-version>v\d+\.\d+\.\d+</, `data-site-version>v${next}<`));

// What's new header: <p class="date" data-site-version>Version 1.0.0 · 24 December 2026</p>
const whatsNewPath = join(root, "whats-new.html");
const whatsNew = readFileSync(whatsNewPath, "utf8");
if (!/data-site-version>Version \d+\.\d+\.\d+ · [^<]+</.test(whatsNew)) {
  console.error("whats-new.html has no data-site-version header — add it first.");
  process.exit(1);
}
writeFileSync(whatsNewPath, whatsNew.replace(
  /data-site-version>Version \d+\.\d+\.\d+ · [^<]+</,
  `data-site-version>Version ${next} · ${date}<`,
));

console.log(`Site version v${current} -> v${next} (${date}). Synced package.json, index.html footer, whats-new.html.`);
console.log("Now add the CHANGELOG entry (full detail) AND a What's new card if user-facing — or an explicit \"No What's new card\" marker with a reason in the changelog entry.");
