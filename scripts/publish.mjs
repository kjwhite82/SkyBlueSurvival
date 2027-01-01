#!/usr/bin/env node
// Gated publish: the ONLY sanctioned way to push to main from here.
//
//   node scripts/publish.mjs --message "Refresh tracker data" \
//     --paths data.json index.html assets/app.js ...
//   node scripts/publish.mjs --message "..." --paths-file paths.txt
//   node scripts/publish.mjs --message "..." --paths ... --dry-run
//
// Runs the full publish gate (bun run test:all) FIRST. If any step
// fails, exits 1 and pushes nothing — there is no --force flag, by
// design (Kevin, 22 Dec 2026: "shouldn't replace live unless tests
// pass"). On green it pushes exactly the listed text files via the
// GitHub API using Kevin's fine-grained PAT (custom.github-publisher,
// single-repo Contents write, 23 Dec 2026) — no approval tap. Binary
// files are refused here; upload via GitHub web UI.
// Workflow files are refused: the integration has no workflow scope;
// Kevin pastes those via the UI (see docs/HARDENING.md).
// Even after a push, the Actions deploy gate re-runs tests in GitHub
// and only deploys to Pages on green, so a failure that only shows
// in CI still never replaces the live site.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const message = opt("--message");
const dryRun = args.includes("--dry-run");
const branch = opt("--branch") ?? "main";
if (!["main", "staging"].includes(branch)) { console.error("REFUSED: --branch must be main or staging"); process.exit(2); }
let paths = [];
const pi = args.indexOf("--paths");
if (pi >= 0) for (let i = pi + 1; i < args.length && !args[i].startsWith("--"); i++) paths.push(args[i]);
// Files deleted locally that must also leave the repo (e.g. a retired
// script). Passed to the helper prefixed "-" = tree entry sha null.
let deletePaths = [];
const di = args.indexOf("--delete-paths");
if (di >= 0) for (let i = di + 1; i < args.length && !args[i].startsWith("--"); i++) deletePaths.push(args[i]);
deletePaths = [...new Set(deletePaths)];
const pathsFile = opt("--paths-file");
if (pathsFile) paths.push(...readFileSync(pathsFile, "utf8").split(/\r?\n/).map(s => s.trim()).filter(Boolean));
paths = [...new Set(paths)];

function refuse(msg) { console.error(`REFUSED: ${msg}`); process.exit(2); }
if (!message) refuse("--message is required");
if (!paths.length) refuse("no --paths given; refusing to guess what to publish");
const BINARY = /\.(png|jpe?g|gif|ico|webp|woff2?|zip|gz|pdf)$/i;
for (const p of paths) {
  if (p.startsWith("/") || p.includes("..")) refuse(`path escapes repo: ${p}`);
  if (BINARY.test(p)) refuse(`binary file ${p}: upload via GitHub web UI, push-files corrupts binaries`);
  if (p.startsWith(".github/workflows/")) refuse(`workflow file ${p}: Kevin pastes via GitHub web UI (no workflow scope here)`);
  if (!existsSync(join(root, p))) refuse(`file does not exist: ${p}`);
}
for (const p of deletePaths) {
  if (p.startsWith("/") || p.includes("..")) refuse(`delete path escapes repo: ${p}`);
  if (p.startsWith(".github/workflows/")) refuse(`workflow file ${p}: Kevin pastes via GitHub web UI (no workflow scope here)`);
  if (existsSync(join(root, p))) refuse(`delete path still exists locally: ${p} — delete it first, or publish it via --paths`);
  if (paths.includes(p)) refuse(`path in both --paths and --delete-paths: ${p}`);
}

// data.json carries snapshot.asOf baked into the SEO pages
// (tests/data-static "baked SEO figures match data.json"). Pushing
// data.json without them left staging red on 24 Dec 2026 (#147/#149:
// staging data said 24 Dec, its SEO pages still 23 Dec, because hourly
// data publishes only sync main). Refuse that combination outright.
// Version-bearing files move together or not at all. 1 Jan 2027 a
// data publish carried a locally bumped index.html (v1.18.18) without
// package.json (still v1.18.17 on main), so CI's version test failed
// and deploy was skipped despite the local gate passing on the full
// local tree. Partial version sets are exactly that divergence.
const VERSION_FILES = ["package.json", "index.html", "whats-new.html", "CHANGELOG.md"];
const versionIncluded = VERSION_FILES.filter((f) => paths.includes(f));
if (versionIncluded.length && versionIncluded.length < VERSION_FILES.length) {
  const missing = VERSION_FILES.filter((f) => !paths.includes(f));
  refuse(`partial version publish (${versionIncluded.join(", ")}) missing ${missing.join(", ")} — version files move together, or a concurrent local bump leaks into a data publish and CI goes red`);
}
const SEO_PAGES = ["coventry-relegation-odds.html", "will-coventry-stay-up.html", "premier-league-relegation-predictor.html"];
if (paths.includes("data.json")) {
  const missing = SEO_PAGES.filter((f) => !paths.includes(f));
  if (missing.length) refuse(`data.json publish must also include SEO pages (missing: ${missing.join(", ")}) — baked asOf figures would go stale on ${branch}`);
}

console.log(`Publish gate: bun run test:all (${paths.length} files queued, message: ${message})`);
// Code-only publishes must not be blocked by quiet-day data: the
// hourly check republishes only on material change, so status.asOf
// (the honest "last change" time) can pass 12h on a quiet Christmas
// Eve. Staleness then warns, exactly as in CI. Any publish carrying
// data.json stays strict — fresh data must prove its freshness.
const gateArgs = ["run", "test:all", "--", "--strict-visual",
  ...(paths.includes("data.json") ? [] : ["--allow-stale"])];
const gate = spawnSync("bun", gateArgs, { cwd: root, stdio: "inherit", env: process.env });
if (gate.status !== 0) {
  console.error(`\nGATE FAILED (exit ${gate.status}) — nothing pushed, live site untouched.`);
  process.exit(1);
}
if (dryRun) { console.log(`\nGate passed. Dry run: would push ${paths.length} files.`); process.exit(0); }

const cache = join(root, "..", ".cache");
mkdirSync(cache, { recursive: true });
const bin = join(cache, "skyblue-publish-paths.bin");
writeFileSync(bin, [...paths, ...deletePaths.map(p => `-${p}`)].join("\0") + "\0");
const helper = join(process.env.HOME, "workspace/custom-connectors/custom.github-publisher/bin/github_publish.py");
const push = spawnSync("python3",
  [helper, "push", "--branch", branch, "--message", message,
   "--source-dir", root, "--paths-file", bin],
  { stdio: "inherit", env: process.env });
if (push.status !== 0) { console.error(`Push failed (exit ${push.status}).`); process.exit(push.status ?? 1); }
console.log(branch === "staging"
  ? "Pushed to staging. Wait for CI green on staging, then re-run with --branch main to promote the identical files."
  : "Pushed to main. Actions deploy gate re-tests in GitHub; Pages updates only on green.");
