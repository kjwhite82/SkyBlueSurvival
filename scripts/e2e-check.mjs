#!/usr/bin/env node
// End-to-end interaction check for the Coventry City Survival Tracker.
//
// Real headless Chromium (same discovery + CDP approach as
// visual-check.mjs / a11y-perf-check.mjs), site served locally from
// this repo. Clicks are real CDP mouse events at the element centre
// (with a hit-test, so an overlay swallowing the click fails), and
// keyboard checks use real Tab key events — not el.click() shortcuts.
//
// Usage:
//   node scripts/e2e-check.mjs [--quick] [--url <url>] [--out <dir>]
//   CHROME_PATH=/path/to/chrome node scripts/e2e-check.mjs
//
// --quick: PC 1440 only, every flow (the CI / publish-gate mode).
// Full:    PC 1440 + mobile 390, every flow at both widths.
//
// Flows: keyboard Tab reaches the sticky nav with a visible focus
// ring; estimate tabs (Opta / Site model / Bookmakers) switch the
// gauge; mood snapshot click updates selection + summary; Changed /
// Pundits / Window filters narrow tiles to the labelled count with
// matching badges, and Show more / Show fewer page them; simulator
// pick moves the output and Reset restores the baseline; fixtures
// filter + difficulty + Reset; Man City deduction toggle flips the
// wildcard readout and the Site model figure, and flips back.
//
// Assertions derive expected counts/percentages from the page's own
// labels, so legitimate data.json refreshes do not break the suite.
// Console errors and uncaught exceptions fail the run (harness noise
// only is filtered: blocked analytics, external font loads — same
// policy as visual-check.mjs; same-origin resource failures count).
// On failure a screenshot lands in --out (default visual-check-output/).
//
// Exit codes: 0 = all flows passed, 1 = a flow/assertion failed,
// 2 = could not run (no browser / page never loaded).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = join(here, "..");
const args = process.argv.slice(2);
const argVal = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const QUICK = args.includes("--quick");
const OUT = argVal("--out", join(siteDir, "visual-check-output"));
const EXTERNAL_URL = argVal("--url", null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- browser discovery (mirrors visual-check.mjs) ----------
function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const roots = [
    join(homedir(), ".cache", "puppeteer"),
    join(homedir(), "workspace", ".cache", "browsers"),
    "/tmp/browsers",
    join(homedir(), ".cache", "ms-playwright"),
  ];
  const names = new Set(["chrome-headless-shell", "chrome", "chromium", "headless_shell"]);
  const walk = (dir, depth) => {
    if (depth > 6 || !existsSync(dir)) return null;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, entry.name);
      if (entry.isFile() && names.has(entry.name)) return p;
      if (entry.isDirectory()) { const hit = walk(p, depth + 1); if (hit) return hit; }
    }
    return null;
  };
  for (const root of roots) { const hit = walk(root, 0); if (hit) return hit; }
  for (const p of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable"])
    if (existsSync(p)) return p;
  return null;
}

// ---------- static server (mirrors visual-check.mjs) ----------
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain", ".svg": "image/svg+xml" };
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

// ---------- minimal CDP client (mirrors visual-check.mjs) ----------
class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.events = [];
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pending.has(m.id)) { this.pending.get(m.id)(m); this.pending.delete(m.id); }
      else if (m.method) this.events.push(m);
    });
  }
  send(method, params = {}) {
    return new Promise((res) => {
      const i = ++this.id; this.pending.set(i, res);
      this.ws.send(JSON.stringify({ id: i, method, params }));
    });
  }
  async call(functionDeclaration, args = []) {
    const g = await this.send("Runtime.evaluate", { expression: "globalThis", returnByValue: false });
    const r = await this.send("Runtime.callFunctionOn", {
      objectId: g.result?.result?.objectId, functionDeclaration,
      arguments: args.map((value) => ({ value })), returnByValue: true, awaitPromise: true,
    });
    if (r.result?.exceptionDetails)
      throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text ?? "call failed");
    return r.result?.result?.value;
  }
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails)
      throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text ?? "eval failed");
    return r.result?.result?.value;
  }
}

// ---------- assertion bookkeeping ----------
const results = [];
let currentViewport = "";
function check(name, cond, detail = "") {
  const ok = Boolean(cond);
  results.push({ viewport: currentViewport, name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  [${currentViewport}] ${name}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error("FAIL: no headless Chromium found. Install free:\n" +
      "  npx -y @puppeteer/browsers install chrome-headless-shell@stable --path ~/workspace/.cache/browsers\n" +
      "or set CHROME_PATH.");
    process.exit(2);
  }
  const mainServer = EXTERNAL_URL ? null : await serve();
  const baseUrl = EXTERNAL_URL ?? mainServer.url;
  const baseOrigin = new URL(baseUrl).origin;
  const profile = join(tmpdir(), `sky-blue-e2e-profile-${process.pid}`);
  const chrome = spawn(chromePath, [
    "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let wsUrl = null;
  chrome.stderr.on("data", (d) => {
    const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) wsUrl = m[1];
  });
  for (let i = 0; i < 100 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) { console.error("FAIL: Chromium did not start"); chrome.kill(); process.exit(2); }
  const browserWs = new WebSocket(wsUrl);
  await new Promise((r) => browserWs.addEventListener("open", r, { once: true }));
  const browser = new Cdp(browserWs);
  const { result: { targetId } } = await browser.send("Target.createTarget", { url: "about:blank" });
  const port = new URL(wsUrl).port;
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const pageTarget = targets.find((t) => t.id === targetId) ?? targets.find((t) => t.type === "page");
  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  const cdp = new Cdp(ws);
  await cdp.send("Page.enable"); await cdp.send("Runtime.enable"); await cdp.send("Log.enable");
  await cdp.send("Network.enable"); await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  // Analytics must not phone home from a test run (visual-check policy).
  await cdp.send("Network.setBlockedURLs", { urls: ["*gc.zgo.at*"] });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__gcEvents = [];
    window.goatcounter = { count: (o) => window.__gcEvents.push(o.path) };
  `});

  const viewports = QUICK
    ? [{ name: "pc-1440", w: 1440, h: 900 }]
    : [{ name: "pc-1440", w: 1440, h: 900 }, { name: "mobile-390", w: 390, h: 844 }];

  // ----- page helpers -----
  const ev = (expr) => cdp.eval(expr);
  async function waitFor(fnDecl, label, timeoutMs = 4000, args = []) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await cdp.call(fnDecl, args).catch(() => false)) return true;
      await sleep(100);
    }
    throw new Error(`timed out waiting for ${label}`);
  }
  async function click(spec, label) {
    const locate = () => cdp.call(`function(spec) {
    let els = [...document.querySelectorAll(spec.selector)];
    if (spec.textRe) els = els.filter(b => new RegExp(spec.textRe, "i").test(b.innerText.trim()));
    if (spec.ariaRe) els = els.filter(b => new RegExp(spec.ariaRe).test(b.getAttribute("aria-label") ?? ""));
    if (spec.ariaEquals) els = els.filter(b => b.getAttribute("aria-label") === spec.ariaEquals);
    const el = spec.index != null && spec.index < 0 ? els.at(spec.index) : els[spec.index ?? 0];
      if (!el) return null;
      el.scrollIntoView({ block: "center", inline: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height,
        text: (el.innerText || el.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 80) };
    }`, [spec]);
    let pt = await locate();
    if (!pt) throw new Error(`click target not found: ${label}`);
    await sleep(150);
    pt = await locate();
    if (!pt || !pt.w || !pt.h || !Number.isFinite(pt.x) || !Number.isFinite(pt.y))
      throw new Error(`click target has no size: ${label}`);
    const hit = await cdp.call(`function(spec, x, y) {
    let els = [...document.querySelectorAll(spec.selector)];
    if (spec.textRe) els = els.filter(b => new RegExp(spec.textRe, "i").test(b.innerText.trim()));
    if (spec.ariaRe) els = els.filter(b => new RegExp(spec.ariaRe).test(b.getAttribute("aria-label") ?? ""));
    if (spec.ariaEquals) els = els.filter(b => b.getAttribute("aria-label") === spec.ariaEquals);
    const el = spec.index != null && spec.index < 0 ? els.at(spec.index) : els[spec.index ?? 0];
      if (!el) return "gone";
      const hit = document.elementFromPoint(x, y);
      if (!hit) return "nothing at point";
      return (hit === el || el.contains(hit)) ? "ok"
        : hit.tagName.toLowerCase() + " " + (hit.innerText || "").trim().slice(0, 40);
    }`, [spec, pt.x, pt.y]);
    if (hit !== "ok") throw new Error(`click on ${label} would land on ${hit} (overlay?)`);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
    await sleep(200);
    return pt.text;
  }
  const btnIn = (section, reSource) => {
    if (!/^[a-z][a-z-]*$/.test(section)) throw new Error(`bad section id: ${section}`);
    return { selector: `#${section} button`, textRe: reSource };
  };

  async function load(vp) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.w < 600,
    });
    cdp.events.length = 0;
    await cdp.send("Page.navigate", { url: baseUrl });
    await waitFor(`function() { return /survival chance/i.test(document.body.innerText) && !!document.querySelector('#chance [aria-label="Choose survival estimate"]'); }`,
      "page load (survival chance + estimate tabs)", 15000);
    await ev(`document.fonts.ready.then(() => true)`).catch(() => {});
    await sleep(250);
  }

  const consoleErrors = () => cdp.events
    .filter((e) => {
      if (e.method === "Runtime.consoleAPICalled") return e.params.type === "error";
      if (e.method === "Runtime.exceptionThrown") return true;
      if (e.method === "Log.entryAdded" && e.params.entry.level === "error") {
        const url = e.params.entry.url ?? "";
        // Harness noise: blocked analytics + external font loads.
        // Same-origin failures (app.js, data.json, …) still fail.
        if (url && !url.startsWith(baseOrigin)) return false;
        if (/favicon|goatcounter|gc\.zgo/.test(url || e.params.entry.text || "")) return false;
        return true;
      }
      return false;
    })
    .map((e) => e.params.entry?.text ?? e.params.exceptionDetails?.exception?.description
      ?? e.params.exceptionDetails?.text
      ?? e.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "console error");

  // ----- state extractors -----
  const estimateState = () => ev(`(() => {
    const group = document.querySelector('#chance [aria-label="Choose survival estimate"]');
    const btns = [...group.querySelectorAll('button')].map(b => ({
      text: b.innerText.trim().replace(/\\s+/g, " "),
      pressed: b.getAttribute("aria-pressed") === "true",
      pct: parseFloat(b.innerText.match(/([\\d.]+)%/)?.[1]),
      viewing: /viewing/i.test(b.innerText),
    }));
    return { btns, gauge: document.querySelector('#chance svg[aria-label*="survival chance"]')?.getAttribute("aria-label") ?? null };
  })()`);
  const tileState = (id) => cdp.call(`function(id) {
    const sec = document.querySelector('#' + id);
    const group = sec.querySelector('[role="group"]');
    const filters = group ? [...group.querySelectorAll('button')].map(b => ({
      text: b.innerText.trim().replace(/\\s+/g, " "),
      pressed: b.getAttribute("aria-pressed") === "true",
    })) : [];
    const tiles = [...sec.querySelectorAll('ol > li')];
    const show = [...sec.querySelectorAll('button')].find(b => /^Show (\\d+ more|fewer)$/i.test(b.innerText.trim()));
    return { filters, tileCount: tiles.length,
      badges: tiles.map(li => li.querySelector('span')?.innerText.trim() ?? null),
      showText: show?.innerText.trim() ?? null,
      showExpanded: show?.getAttribute("aria-expanded") ?? null,
      innerWidth };
  }`, [id]);
  const countOf = (text) => parseInt(text.match(/·\s*(\d+)\s*$/)?.[1], 10);

  // ----- flows -----
  async function flowKeyboard() {
    await ev(`document.body.focus(); scrollTo(0, 0)`);
    await sleep(100);
    const seen = [];
    let navFocus = null;
    for (let i = 0; i < 25 && !navFocus; i++) {
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await sleep(70);
      const info = await ev(`(() => { const el = document.activeElement;
        if (!el || el === document.body) return null;
        const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
        return { tag: el.tagName, text: (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40),
          href: el.getAttribute("href"), inNav: Boolean(el.closest(".sticky-nav")),
          focusVisible: el.matches(":focus-visible"),
          outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, boxShadow: cs.boxShadow,
          left: Math.round(r.left), right: Math.round(r.right), innerWidth }; })()`);
      if (info) { seen.push(`${info.tag} "${info.text}"`); if (info.inNav) navFocus = info; }
    }
    check("keyboard Tab reaches sticky nav", navFocus,
      navFocus ? `after ${seen.length} tab(s): ${seen.join(" → ")}` : `never reached nav; saw ${seen.join(" → ") || "nothing"}`);
    if (navFocus) {
      const visible = navFocus.focusVisible
        && ((navFocus.outlineStyle !== "none" && parseFloat(navFocus.outlineWidth) >= 2)
          || (navFocus.boxShadow && navFocus.boxShadow !== "none"));
      check("keyboard focus ring visible on nav link", visible,
        `${navFocus.text} outline ${navFocus.outlineWidth} ${navFocus.outlineStyle}, :focus-visible=${navFocus.focusVisible}`);
      check("focused nav link inside viewport", navFocus.left >= -1 && navFocus.right <= navFocus.innerWidth + 1,
        `left ${navFocus.left}, right ${navFocus.right}, viewport ${navFocus.innerWidth}`);
    }
  }

  async function flowEstimates() {
    for (const name of ["Site model", "Bookmakers", "Opta"]) {
      await click(btnIn("chance", name), `estimate tab ${name}`);
      await waitFor(`function(name) { return [...document.querySelectorAll('#chance [aria-label="Choose survival estimate"] button')]
        .some(b => new RegExp(name, "i").test(b.innerText) && b.getAttribute("aria-pressed") === "true"); }`,
        `${name} tab pressed`, 4000, [name]);
      const s = await estimateState();
      const pressed = s.btns.filter((b) => b.pressed);
      const mine = s.btns.find((b) => new RegExp(name, "i").test(b.text));
      const gaugePct = parseFloat(s.gauge?.match(/([\d.]+)%/)?.[1]);
      check(`estimate tab ${name} selected alone`, pressed.length === 1 && mine?.pressed && mine?.viewing,
        s.btns.map((b) => `${b.text} pressed=${b.pressed}`).join(" | "));
      check(`estimate tab ${name} drives gauge`, s.gauge?.toLowerCase().includes(name.toLowerCase())
        && Math.abs(gaugePct - mine.pct) < 0.05,
        `gauge "${s.gauge}" vs button ${mine?.pct}%`);
    }
  }

  async function flowMood() {
    const moodState = () => ev(`(() => {
      const btns = [...document.querySelectorAll('#chance ul button')];
      const summary = [...document.querySelectorAll('#chance p[aria-live]')]
        .find(p => /% safe/.test(p.innerText))?.innerText.trim().replace(/\\s+/g, " ") ?? null;
      return { count: btns.length,
        pressedIdx: btns.findIndex(b => b.getAttribute("aria-pressed") === "true"),
        labels: btns.map(b => b.innerText.trim().replace(/\\s+/g, " ").slice(0, 40)), summary };
    })()`);
    const before = await moodState();
    if (!check("mood snapshots present", before.count >= 2, `${before.count} snapshot button(s)`)) return;
    // Oldest snapshot is last in the DOM (newest first); it is not the
    // default selection, so clicking it must move selection + summary.
    await click({ selector: "#chance ul button", index: -1 }, "oldest mood snapshot");
    await waitFor(`function() { return [...document.querySelectorAll('#chance ul button')].at(-1).getAttribute("aria-pressed") === "true"; }`,
      "mood snapshot pressed");
    const after = await moodState();
    check("mood snapshot click selects it", after.pressedIdx === after.count - 1,
      `pressed index ${after.pressedIdx} of ${after.count} (${after.labels[after.pressedIdx]})`);
    check("mood summary updates", after.summary && after.summary !== before.summary,
      `"${before.summary}" → "${after.summary}"`);
    await click({ selector: "#chance ul button", index: 0 }, "latest mood snapshot");
    await waitFor(`function() { return [...document.querySelectorAll('#chance ul button')][0].getAttribute("aria-pressed") === "true"; }`,
      "latest mood snapshot pressed");
    const restored = await moodState();
    check("mood latest snapshot restores summary", restored.summary === before.summary,
      `"${restored.summary}"`);
  }

  async function flowTiles(id, label) {
    const initial = await tileState(id);
    const tilePage = initial.innerWidth < 768 ? 4 : 9;
    const all = initial.filters.find((f) => /^all\b/i.test(f.text));
    if (!check(`${label}: filters present`, initial.filters.length >= 2 && all,
      initial.filters.map((f) => f.text).join(", ") || "no filter group")) return;
    const allCount = countOf(all.text);
    check(`${label}: All shows first page`, initial.tileCount === Math.min(allCount, tilePage),
      `${initial.tileCount} tile(s), All · ${allCount}, page ${tilePage}`);
    // Narrowest non-empty filter: tile count and badges must follow it.
    const candidates = initial.filters
      .filter((f) => !/^all\b/i.test(f.text) && countOf(f.text) > 0)
      .sort((a, b) => countOf(a.text) - countOf(b.text));
    if (candidates.length) {
      const target = candidates[0];
      const targetCount = countOf(target.text);
      const badge = target.text.replace(/\s*·\s*\d+\s*$/, "");
      await click(btnIn(id, `^${badge.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), `${label} filter ${badge}`);
      await waitFor(`function(id, badge) { return [...document.querySelectorAll('#' + id + ' [role="group"] button')]
        .some(b => b.innerText.includes(badge) && b.getAttribute("aria-pressed") === "true"); }`,
        `${label} filter ${badge} pressed`, 4000, [id, badge]);
      const filtered = await tileState(id);
      check(`${label}: filter "${badge}" narrows tiles`,
        filtered.tileCount === Math.min(targetCount, tilePage),
        `${filtered.tileCount} tile(s), filter count ${targetCount}, page ${tilePage}`);
      check(`${label}: filtered tile badges match`,
        filtered.badges.length > 0 && filtered.badges.every((b) => b === badge),
        [...new Set(filtered.badges)].join(", "));
      // Filter counts are the full set, never collapsed by filtering.
      const allAfter = filtered.filters.find((f) => /^all\b/i.test(f.text));
      check(`${label}: counts survive filtering`, countOf(allAfter.text) === allCount,
        `All · ${countOf(allAfter.text)} (was ${allCount})`);
    } else {
      check(`${label}: a non-empty filter exists`, false, "every non-All filter count is 0");
    }
    // Back to All, then Show more / Show fewer paging.
    await click(btnIn(id, "^all\\b"), `${label} filter All`);
    await waitFor(`function(id) { return [...document.querySelectorAll('#' + id + ' [role="group"] button')]
      .some(b => /^all\\b/i.test(b.innerText.trim()) && b.getAttribute("aria-pressed") === "true"); }`,
      `${label} All pressed`, 4000, [id]);
    const reset = await tileState(id);
    if (reset.showText && /more$/i.test(reset.showText)) {
      const moreCount = parseInt(reset.showText.match(/Show (\d+) more/i)?.[1], 10);
      check(`${label}: Show more count is honest`, reset.tileCount + moreCount === allCount,
        `"${reset.showText}" with ${reset.tileCount} shown, All · ${allCount}`);
      await click(btnIn(id, "^show \\d+ more$"), `${label} Show more`);
      await waitFor(`function(id, n) { return document.querySelectorAll('#' + id + ' ol > li').length === n; }`,
        `${label} all tiles after Show more`, 4000, [id, allCount]);
      const expanded = await tileState(id);
      check(`${label}: Show more expands all`, expanded.tileCount === allCount
        && /^show fewer$/i.test(expanded.showText ?? "") && expanded.showExpanded === "true",
        `${expanded.tileCount} tile(s), button "${expanded.showText}", aria-expanded=${expanded.showExpanded}`);
      await click(btnIn(id, "^show fewer$"), `${label} Show fewer`);
      await waitFor(`function(id, n) { return document.querySelectorAll('#' + id + ' ol > li').length === n; }`,
        `${label} first page after Show fewer`, 4000, [id, Math.min(allCount, tilePage)]);
      const collapsed = await tileState(id);
      check(`${label}: Show fewer collapses`, collapsed.tileCount === Math.min(allCount, tilePage)
        && collapsed.showExpanded === "false",
        `${collapsed.tileCount} tile(s), aria-expanded=${collapsed.showExpanded}`);
    } else {
      check(`${label}: no Show more needed`, allCount <= tilePage,
        `All · ${allCount}, page ${tilePage}, button ${reset.showText ?? "absent"}`);
    }
  }

  async function flowSimulator() {
    const simState = () => ev(`(() => {
      const sec = document.querySelector('#simulator');
      const pressed = [...sec.querySelectorAll('button[aria-label*="against"]')]
        .filter(b => b.getAttribute("aria-pressed") === "true")
        .map(b => b.getAttribute("aria-label"));
      const label = [...sec.querySelectorAll('p')]
        .find(p => /Our survival chance/i.test(p.innerText))?.innerText.trim().replace(/\\s+/g, " ") ?? null;
      const pctText = [...sec.querySelectorAll('p')].map(p => p.innerText.trim())
        .find(t => /^\\d+\\.\\d+%$/.test(t));
      const delta = [...sec.querySelectorAll('p')]
        .find(p => /percentage points vs/.test(p.innerText))?.innerText.trim().replace(/\\s+/g, " ") ?? null;
      return { pressed, label, pct: parseFloat(pctText), delta };
    })()`);
    const before = await simState();
    check("simulator baseline present", Number.isFinite(before.pct) && before.pressed.length === 0 && /no results fixed/i.test(before.label ?? ""),
      `${before.pct}% — ${before.label}`);
    const pick = await click(
      { selector: '#simulator button[aria-label*="against"]', ariaRe: "^W — Win against" },
      "simulator Win pick (first game)");
    await waitFor(`function() { return [...document.querySelectorAll('#simulator button[aria-label*="against"]')]
      .some(b => b.getAttribute("aria-pressed") === "true"); }`, "simulator pick pressed");
    await sleep(300); // Monte Carlo re-run
    const after = await simState();
    check("simulator pick changes output",
      after.pressed.length === 1 && /with 3 pts from the next five/i.test(after.label ?? "")
        && Boolean(after.delta) && after.pct !== before.pct,
      `${pick}: ${before.pct}% → ${after.pct}% (${after.delta})`);
    await click(btnIn("simulator", "^reset$"), "simulator Reset");
    await waitFor(`function() { return [...document.querySelectorAll('#simulator button[aria-label*="against"]')]
      .every(b => b.getAttribute("aria-pressed") !== "true"); }`, "simulator picks cleared");
    await sleep(300);
    const restored = await simState();
    check("simulator Reset restores baseline", restored.pct === before.pct && !restored.delta,
      `${restored.pct}% vs baseline ${before.pct}%`);
  }

  async function flowFixtures() {
    const fixState = () => ev(`(() => {
      const sec = document.querySelector('#fixtures');
      const showing = sec.textContent.match(/Showing (\\d+) of (\\d+)/);
      const btns = [...sec.querySelectorAll('button')].map(b => ({
        text: b.innerText.trim().replace(/\\s+/g, " "),
        aria: b.getAttribute("aria-label"),
        pressed: b.getAttribute("aria-pressed") === "true",
      }));
      return { showing: showing ? +showing[1] : null, total: showing ? +showing[2] : null,
        cards: sec.querySelectorAll('[data-fixture-date]').length, btns,
        hasReset: btns.some(b => /^Reset — clear/.test(b.aria ?? "")),
        empty: /No fixtures match/.test(sec.innerText) };
    })()`);
    const before = await fixState();
    check("fixtures baseline shows all", before.showing === before.total && before.cards === before.total && !before.hasReset,
      `Showing ${before.showing} of ${before.total}, ${before.cards} card(s)`);
    const home = before.btns.find((b) => /^home\b/i.test(b.text));
    const homeCount = countOf(home.text);
    await click(btnIn("fixtures", "^home\\b"), "fixtures Home filter");
    await waitFor(`function(n) { return document.querySelector('#fixtures').textContent.includes("Showing " + n + " of"); }`,
      "fixtures Home count", 4000, [homeCount]);
    let s = await fixState();
    check("fixtures Home filter narrows + Reset appears",
      s.showing === homeCount && s.cards === homeCount && s.hasReset
        && s.btns.find((b) => /^home\b/i.test(b.text))?.pressed,
      `Showing ${s.showing} of ${s.total}, Reset ${s.hasReset ? "present" : "missing"}`);
    // Combine with a difficulty facet (prefer Scrap, else any stocked one).
    const difficulties = s.btns
      .filter((b) => /filter by difficulty$/.test(b.aria ?? ""))
      .map((b) => ({ ...b, count: parseInt(b.aria.match(/·\s*(\d+)\s*—/)?.[1], 10) }))
      .filter((b) => b.count > 0);
    const difficulty = difficulties.find((b) => /scrap/i.test(b.text)) ?? difficulties[0];
    if (difficulty) {
      await click({ selector: "#fixtures button", ariaEquals: difficulty.aria },
        `fixtures difficulty ${difficulty.text}`);
      await sleep(250);
      s = await fixState();
      check("fixtures difficulty combines with Home",
        s.showing <= Math.min(homeCount, difficulty.count) && s.cards === s.showing
          && s.btns.find((b) => b.aria === difficulty.aria)?.pressed
          && (s.showing > 0 || s.empty),
        `Home ${homeCount} ∩ ${difficulty.text} → Showing ${s.showing}, ${s.cards} card(s)`);
    } else {
      check("fixtures difficulty facet stocked", false, "every difficulty count is 0");
    }
    await click({ selector: "#fixtures button", ariaRe: "^Reset — clear" }, "fixtures Reset");
    await waitFor(`function(n) { return document.querySelector('#fixtures').textContent.includes("Showing " + n + " of " + n); }`,
      "fixtures reset count", 4000, [before.total]);
    s = await fixState();
    check("fixtures Reset restores all",
      s.showing === before.total && s.cards === before.total && !s.hasReset
        && s.btns.find((b) => /^all\b/i.test(b.text))?.pressed,
      `Showing ${s.showing} of ${s.total}, Reset ${s.hasReset ? "still present" : "gone"}`);
  }

  async function flowWildcard() {
    const wildState = async () => {
      const w = await ev(`(() => {
        const sec = document.querySelector('#wildcard');
        const sw = sec.querySelector('[role="switch"]');
        const readout = sec.querySelector('[aria-live]')?.innerText.trim().replace(/\\s+/g, " ") ?? null;
        return { checked: sw?.getAttribute("aria-checked") ?? null, readout };
      })()`);
      const est = await estimateState();
      return { ...w, modelPct: est.btns.find((b) => /site model/i.test(b.text))?.pct };
    };
    const before = await wildState();
    check("Man City toggle starts off", before.checked === "false" && /wildcard off/i.test(before.readout ?? ""),
      `aria-checked=${before.checked}, Site model ${before.modelPct}%`);
    await click({ selector: '#wildcard [role="switch"]' }, "Man City deduction toggle on");
    await waitFor(`function() { return document.querySelector('#wildcard [role="switch"]').getAttribute("aria-checked") === "true"; }`,
      "wildcard switch on");
    await sleep(300); // model re-run
    const on = await wildState();
    check("Man City toggle on flips readout + Site model",
      on.checked === "true" && /wildcard on/i.test(on.readout ?? "") && on.modelPct >= before.modelPct,
      `Site model ${before.modelPct}% → ${on.modelPct}%`);
    await click({ selector: '#wildcard [role="switch"]' }, "Man City deduction toggle off");
    await waitFor(`function() { return document.querySelector('#wildcard [role="switch"]').getAttribute("aria-checked") === "false"; }`,
      "wildcard switch off");
    await sleep(300);
    const off = await wildState();
    check("Man City toggle off restores Site model",
      off.checked === "false" && /wildcard off/i.test(off.readout ?? "") && off.modelPct === before.modelPct,
      `Site model back to ${off.modelPct}%`);
  }

  for (const vp of viewports) {
    currentViewport = vp.name;
    const started = Date.now();
    try {
      await load(vp);
    } catch (e) {
      console.error(`FAIL: [${vp.name}] ${e.message}`);
      ws.close(); browserWs.close(); chrome.kill(); mainServer?.server.close();
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* profile cleanup best-effort; Chrome may still be exiting */ }
      process.exit(2);
    }
    const flows = [
      ["keyboard", flowKeyboard],
      ["estimates", flowEstimates],
      ["mood", flowMood],
      ["changed tiles", () => flowTiles("changed", "Changed")],
      ["pundits tiles", () => flowTiles("pundits", "Pundits")],
      ["window tiles", () => flowTiles("window", "Window")],
      ["simulator", flowSimulator],
      ["fixtures", flowFixtures],
      ["wildcard", flowWildcard],
    ];
    for (const [name, fn] of flows) {
      try { await fn(); }
      catch (e) { check(`${name} flow completed`, false, e.message); }
    }
    const errors = consoleErrors();
    check("no console errors", errors.length === 0, errors.slice(0, 3).join(" | ") || "clean");
    console.log(`[${vp.name}] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }

  const failures = results.filter((r) => !r.ok);
  if (failures.length) {
    try {
      mkdirSync(OUT, { recursive: true });
      const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
      if (shot.result?.data) {
        const file = join(OUT, "e2e-failure.png");
        writeFileSync(file, Buffer.from(shot.result.data, "base64"));
        console.log("Failure screenshot:", file);
      }
    } catch { /* screenshot is best-effort */ }
  }
  ws.close(); browserWs.close(); chrome.kill(); mainServer?.server.close();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* profile cleanup best-effort; Chrome may still be exiting */ }
  console.log(`\nE2E: ${results.length - failures.length}/${results.length} checks passed` +
    (QUICK ? " (quick: pc-1440)" : " (pc-1440 + mobile-390)"));
  for (const f of failures) {
    console.log(`FAIL [${f.viewport}] ${f.name}${f.detail ? ` — ${f.detail}` : ""}`);
    if (process.env.GITHUB_ACTIONS)
      console.log(`::error title=E2E check::${`[${f.viewport}] ${f.name} — ${f.detail}`.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
  }
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(2); });
