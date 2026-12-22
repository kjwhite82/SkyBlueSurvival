#!/usr/bin/env node
// Accessibility (axe-core) + performance/SEO (Lighthouse) check.
//
//   node scripts/a11y-perf-check.mjs [--quick] [--out <dir>]
//   CHROME_PATH=/path/to/chrome node scripts/a11y-perf-check.mjs
//
// --quick: axe at mobile width + Lighthouse mobile only (CI/publish gate).
// Full:    axe mobile + desktop, Lighthouse mobile + desktop.
//
// Fails (exit 1) on: axe serious/critical violations, or a Lighthouse
// category below its floor. Floors are regression guards, not targets:
// performance 45 (mobile, throttled; measured 51 on 22 Dec 2026 — long page + Monte Carlo on load, a known weak spot),
// accessibility 95, best-practices 90, SEO 95. Axe moderate/minor
// violations warn. Exit 2 = could not run (no browser / tool missing).
// Reports land in visual-check-output/ (gitignored).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = join(here, "..");
const args = process.argv.slice(2);
const QUICK = args.includes("--quick");
const outIdx = args.indexOf("--out");
const OUT = outIdx >= 0 ? args[outIdx + 1] : join(siteDir, "visual-check-output");
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FLOORS = { performance: 45, accessibility: 95, "best-practices": 90, seo: 95 };

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const roots = [join(homedir(), ".cache", "puppeteer"), join(homedir(), "workspace", ".cache", "browsers"),
    "/tmp/browsers", join(homedir(), ".cache", "ms-playwright")];
  const names = new Set(["chrome-headless-shell", "chrome", "chromium", "headless_shell"]);
  const walk = (dir, depth) => {
    if (depth > 6 || !existsSync(dir)) return null;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isFile() && names.has(e.name)) return p;
      if (e.isDirectory()) { const hit = walk(p, depth + 1); if (hit) return hit; }
    }
    return null;
  };
  for (const root of roots) { const hit = walk(root, 0); if (hit) return hit; }
  for (const p of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"])
    if (existsSync(p)) return p;
  return null;
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".xml": "text/xml", ".txt": "text/plain", ".svg": "image/svg+xml" };
function serve() {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const file = join(siteDir, path === "/" ? "index.html" : path);
      if (!file.startsWith(siteDir) || !existsSync(file) || statSync(file).isDirectory()) {
        res.writeHead(404); return res.end("not found");
      }
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream", "cache-control": "no-store", "content-length": body.length, connection: "close" });
      res.end(body);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}

// ---------- axe via CDP ----------
async function runAxe(chromePath, url, viewports) {
  const axeSrc = readFileSync(join(siteDir, "node_modules", "axe-core", "axe.min.js"), "utf8");
  const profile = join(OUT, ".axe-profile");
  const chrome = spawn(chromePath, ["--headless", "--no-sandbox", "--disable-gpu",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
    { stdio: ["ignore", "pipe", "pipe"] });
  let wsUrl = null;
  chrome.stderr.on("data", (d) => { const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/); if (m) wsUrl = m[1]; });
  for (let i = 0; i < 100 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) { chrome.kill(); throw new Error("Chromium did not start for axe"); }
  const port = new URL(wsUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0; const pending = new Map();
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "eval failed");
    return r.result?.result?.value;
  };
  await send("Page.enable"); await send("Runtime.enable");
  // Analytics must not phone home from a test run; fonts stay allowed
  // so axe measures the real rendered page.
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["*gc.zgo.at*"] });
  const results = {};
  for (const vp of viewports) {
    await send("Emulation.setDeviceMetricsOverride", { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.w < 600 });
    await send("Page.navigate", { url });
    for (let i = 0; i < 80; i++) {
      await sleep(120);
      if (await evaluate(`/survival chance/i.test(document.body.innerText)`).catch(() => false)) break;
    }
    await evaluate(`document.fonts.ready.then(() => true)`).catch(() => {});
    await evaluate(axeSrc);
    results[vp.name] = await evaluate(`axe.run(document, { resultTypes: ["violations"] })
      .then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help,
        nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map(n => n.target.join(" ")) })))`);
    console.log(`axe ${vp.name}: ${results[vp.name].length} violation rule(s)`);
    for (const v of results[vp.name])
      console.log(`  [${v.impact}] ${v.id} x${v.nodes} — ${v.help} (${v.targets.join("; ")})`);
  }
  ws.close(); chrome.kill();
  return results;
}

// ---------- Lighthouse via CLI ----------
async function runLighthouse(url, preset) {
  const bin = join(siteDir, "node_modules", ".bin", "lighthouse");
  const outPath = join(OUT, `lighthouse-${preset}.json`);
  const cliArgs = [url, "--output=json", `--output-path=${outPath}`, "--quiet",
    "--only-categories=performance,accessibility,best-practices,seo",
    "--chrome-flags=--headless --no-sandbox --disable-gpu",
    "--blocked-url-patterns=*gc.zgo.at*", "--max-wait-for-load=20000", "--max-wait-for-fcp=15000"];
  if (preset === "desktop") cliArgs.push("--preset=desktop");
  // Async spawn is essential: the static server lives in this process,
  // so a blocking spawnSync would starve it and Lighthouse would hang.
  const r = await new Promise((resolve) => {
    const child = spawn(bin, cliArgs, { cwd: siteDir, env: { ...process.env },
      stdio: process.env.LH_VERBOSE ? "inherit" : "pipe" });
    let stderr = "";
    child.stderr?.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), 120_000);
    child.on("close", (status) => { clearTimeout(timer); resolve({ status, stderr }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ status: -1, stderr: String(e) }); });
  });
  if (!existsSync(outPath)) throw new Error(`Lighthouse ${preset} produced no report (exit ${r.status}): ${(r.stderr || "").slice(-500)}`);
  const lhr = JSON.parse(readFileSync(outPath, "utf8"));
  const scores = Object.fromEntries(Object.entries(lhr.categories)
    .map(([k, c]) => [k, c.score == null ? null : Math.round(c.score * 100)]));
  const audits = {};
  for (const key of ["largest-contentful-paint", "cumulative-layout-shift", "total-blocking-time", "speed-index"])
    if (lhr.audits[key]) audits[key] = lhr.audits[key].displayValue;
  console.log(`lighthouse ${preset}:`, Object.entries(scores).map(([k, v]) => `${k} ${v}`).join(" · "), audits);
  return { scores, audits, report: outPath };
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) { console.error("FAIL: no headless Chromium found (set CHROME_PATH)."); process.exit(2); }
  if (!existsSync(join(siteDir, "node_modules", "axe-core", "axe.min.js")) ||
      !existsSync(join(siteDir, "node_modules", ".bin", "lighthouse"))) {
    console.error("FAIL: axe-core/lighthouse not installed — run bun install."); process.exit(2);
  }
  process.env.CHROME_PATH = chromePath; // chrome-launcher (Lighthouse) reads this
  const { server, url } = await serve();
  const serious = [], warnings = [];
  const viewports = QUICK ? [{ name: "mobile-390", w: 390, h: 844 }]
    : [{ name: "mobile-390", w: 390, h: 844 }, { name: "pc-1440", w: 1440, h: 900 }];
  const axe = args.includes("--lh-only") ? {} : await runAxe(chromePath, url, viewports);
  for (const [vp, violations] of Object.entries(axe))
    for (const v of violations)
      (v.impact === "serious" || v.impact === "critical" ? serious : warnings)
        .push(`axe ${vp}: [${v.impact}] ${v.id} x${v.nodes} — ${v.help}`);
  const lighthouse = {};
  for (const preset of args.includes("--axe-only") ? [] : QUICK ? ["mobile"] : ["mobile", "desktop"]) {
    lighthouse[preset] = await runLighthouse(url, preset);
    for (const [cat, floor] of Object.entries(FLOORS)) {
      const score = lighthouse[preset].scores[cat];
      if (score == null) warnings.push(`lighthouse ${preset}: ${cat} not scored`);
      else if (score < floor) serious.push(`lighthouse ${preset}: ${cat} ${score} < floor ${floor}`);
    }
  }
  server.close();
  writeFileSync(join(OUT, "a11y-perf.json"),
    JSON.stringify({ when: new Date().toISOString(), chrome: chromePath, floors: FLOORS, axe, lighthouse, serious, warnings }, null, 1));
  console.log(`\nSerious: ${serious.length}, warnings: ${warnings.length}`);
  serious.forEach((s) => console.log("SERIOUS:", s));
  warnings.forEach((s) => console.log("WARN:", s));
  process.exit(serious.length ? 1 : 0);
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(2); });
