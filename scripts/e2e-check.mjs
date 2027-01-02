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
// gauge; mood snapshot click updates selection + summary; Latest /
// Pundits filters narrow tiles to the labelled count with
// matching badges, and Show more / Show fewer page them; simulator
// pick moves the output and Reset restores the baseline; fixtures
// filter + difficulty + Reset; Man City deduction toggle flips the
// wildcard readout and the Site model figure, and flips back.
// 23 Dec 2026 UI hardening: hero countdown boxes tick (aria-hidden,
// no overflow); Latest/Pundits attribution is plain "Outlet · date"
// on every expanded tile with no syndication clutter, pundits are
// deduped to the most recent take each; weekend panel is rooting
// guide or Matchweek Verdict with Kevin's rotating outcome labels
// (never trial/fictional copy, never "meh"/"opposite"); short team
// names and Archivo-black club typography hold outside the table;
// share card opens as a modal, draws a real 1080x1350 PNG, Save
// reports saved, Escape closes, and skipgc suppresses its analytics
// event; analytics opt-out footer link sets skipgc idempotently in
// a real browser and toggles back off/on. 23 Dec evening: an empty
// fixtures filter combination shows exactly one Reset (Kevin spotted
// two), and What's new card titles stay on one line with bullets in
// every card.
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
    await waitFor(`function() { return /survival chance/i.test(document.body.innerText) && !!document.querySelector('[data-mood-strip]') && !document.querySelector('#chance'); }`,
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
  const estimateState = () => ev(`(() => { const hero = document.querySelector('header')?.innerText ?? "";
    const m = hero.match(/SITE MODEL\\s+([\\d.]+)%/i);
    return { btns: [{ text: "Site model", pct: m ? parseFloat(m[1]) : null }], gauge: null, hero,
      chance: !!document.querySelector('#chance'), mood: !!document.querySelector('[data-mood-strip]'),
      fillsVisible: [...document.querySelectorAll('[data-hero-fill]')].filter(e => e.offsetParent !== null).length,
      heroH: document.querySelector('header')?.getBoundingClientRect().height ?? 0, w: innerWidth }; })()`);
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
      badges: tiles.map(li => [...li.querySelectorAll('span,[data-tile-kicker]')].map(s => s.innerText.trim())),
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

  async function flowScrollSpy() {
    // UI17 Batch B (24 Dec 2026): analytical core before feeds.
    const order = await ev(`(() => ({
      sections: [...document.querySelectorAll("main section[id]")].map((e) => e.id),
      nav: [...document.querySelectorAll(".sticky-nav a")].map((a) => a.getAttribute("href")),
    }))()`);
    // Transfer Window Latest (v1.18.29) sits first while the
    // January window is open; outside it the teaser returns and
    // the order is the pre-window one. Either state must match.
    const hasWindow = order.sections.includes("window");
    check("section order: core before Latest/Pundits feeds",
      JSON.stringify(order.sections) === JSON.stringify(hasWindow
        ? ["window","weekend","rivals","pace","stats","fixtures","simulator","latest","pundits","wildcard","method"]
        : ["weekend","rivals","pace","stats","fixtures","simulator","latest","pundits","wildcard","method"]),
      order.sections.join(" > "));
    check("nav order matches section order",
      JSON.stringify(order.nav) === JSON.stringify(hasWindow
        ? ["#window","#weekend","#rivals","#table","#pace","#stats","#fixtures","#simulator","#latest","#pundits","#wildcard","#method"]
        : ["#weekend","#rivals","#table","#pace","#stats","#fixtures","#simulator","#latest","#pundits","#wildcard","#method"]),
      order.nav.join(" > "));
    // Regression (23 Dec 2026): sticky nav had no active pill. Scroll
    // Pundits under the bar; exactly that pill must light up
    // (aria-current + sky background) and sit inside the nav row.
    await ev(`(() => { const el = document.getElementById("pundits");
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 90, behavior: "instant" }); })()`);
    await waitFor(`function() { return document.querySelector('.sticky-nav a[aria-current="true"]')?.getAttribute("href") === "#pundits"; }`,
      "scroll-spy highlights Pundits", 4000);
    // Wait for the pill colour transition to actually settle —
    // a fixed sleep raced headless transition throttling and read
    // transparent bg with correct aria-current (31 Dec 2026).
    await waitFor(`function() { const a = document.querySelector('.sticky-nav a[aria-current="true"]');
      return a && getComputedStyle(a).backgroundColor === "rgb(108, 180, 228)"; }`,
      "scroll-spy pill background settles", 4000);
    const s = await ev(`(() => { const nav = document.querySelector(".sticky-nav");
      const act = [...nav.querySelectorAll('a[aria-current="true"]')];
      const a = act[0]; const cs = a ? getComputedStyle(a) : null;
      const nr = nav.getBoundingClientRect(); const ar = a?.getBoundingClientRect();
      return { count: act.length, href: a?.getAttribute("href"), bg: cs?.backgroundColor,
        inRow: Boolean(ar && ar.left >= nr.left - 1 && ar.right <= nr.right + 1) }; })()`);
    check("scroll-spy highlights exactly the current section",
      s.count === 1 && s.href === "#pundits" && s.bg === "rgb(108, 180, 228)",
      `active=${s.count} href=${s.href} bg=${s.bg}`);
    check("scroll-spy keeps active pill inside nav row", s.inRow, `inRow=${s.inRow}`);
    await ev(`window.scrollTo({ top: 0, behavior: "instant" })`);
    await sleep(150);
  }



  async function flowTransferWindow() {
    // v1.18.29 (Kevin, 2 Jan 2027): January panel replaces the
    // Latest teaser, bottom eight, one-line title, live clock,
    // per-team expand/reduce. Outside the window it must be gone
    // and the teaser back — assert whichever state today is in.
    const state = await ev(`(() => {
      const panel = document.querySelector('[data-transfer-window]');
      if (!panel) return { panel: false,
        teaser: Boolean(document.querySelector('[data-latest-teaser]')) };
      const title = panel.querySelector('[data-window-title]');
      const tr = title.getBoundingClientRect();
      return { panel: true,
        teaser: Boolean(document.querySelector('[data-latest-teaser]')),
        clubs: panel.querySelectorAll('[data-window-club]').length,
        shirts: panel.querySelectorAll('[data-shirt-context="window"]').length,
        countdown: panel.querySelector('[data-window-countdown]')?.innerText.trim(),
        title: title.innerText.trim(),
        titleOneLine: tr.height <= parseFloat(getComputedStyle(title).lineHeight) * 1.6,
        emptyPlain: [...panel.querySelectorAll('[data-window-empty]')]
          .every((e) => e.innerText.trim() === "No credible move yet"
            && !e.querySelector('[data-window-status]')),
        expandAll: /expand all|reduce all/i.test(panel.innerText),
        toggles: [...panel.querySelectorAll('[data-window-toggle]')]
          .map((b) => ({ team: b.getAttribute('data-window-toggle'),
            text: b.innerText.trim(), expanded: b.getAttribute('aria-expanded') })),
      };
    })()`);
    if (!state.panel) {
      check("v1.18.29: window closed, Latest teaser back", state.teaser, JSON.stringify(state));
      return;
    }
    check("v1.18.29: window panel replaces Latest teaser",
      state.panel && !state.teaser, JSON.stringify(state));
    check("v1.18.29: bottom eight clubs with shirts, plain empty, no expand-all",
      state.clubs === 8 && state.shirts === 8 && state.emptyPlain && !state.expandAll,
      JSON.stringify(state));
    check("v1.18.29: one-line title and live countdown",
      state.title === "TRANSFER WINDOW LATEST" && state.titleOneLine
        && /^\d+d \d{2}:\d{2}:\d{2}$/.test(state.countdown ?? ""),
      JSON.stringify(state));
    if (state.toggles.length) {
      const first = state.toggles[0];
      await click({ selector: `[data-window-toggle="${first.team}"]` }, "window team toggle");
      const after = await ev(`(() => { const b = document.querySelector('[data-window-toggle="${first.team}"]');
        return { text: b.innerText.trim(), expanded: b.getAttribute('aria-expanded') }; })()`);
      check("v1.18.29: per-team toggle flips Show more/less",
        after.expanded !== first.expanded
          && /show (less|\d+ more)/i.test(after.text),
        JSON.stringify({ first, after }));
    }
  }

  async function flowStatsSort() {
    // v1.18.27/28 (Kevin, 2 Jan 2027): Stats numeric columns sort,
    // Team does not; GF/GA show on PC only. Values are read from
    // the DOM, so this asserts
    // ordering invariants at any figures, never today's table.
    const state = () => ev(`(() => {
      const tile = document.querySelector('[data-stats-tile]');
      if (!tile) return null;
      const buttons = [...tile.querySelectorAll('[data-stats-sort]')].map((b) => ({
        key: b.getAttribute('data-stats-sort'),
        label: b.getAttribute('aria-label'),
        sort: b.closest('th')?.getAttribute('aria-sort'),
        visible: b.getBoundingClientRect().width > 0,
      }));
      const rows = [...tile.querySelectorAll('[data-stats-row]')].map((tr) => {
        const cells = [...tr.children].map((c) => c.innerText.trim());
        return {
          team: tr.getAttribute('data-stats-row'),
          pos: parseInt(cells[0], 10),
          points: parseFloat(cells[1]),
          xPts: parseFloat(cells[2]),
          gf: parseFloat(cells[3]),
          xG: parseFloat(cells[4]),
          ga: parseFloat(cells[5]),
          xGA: parseFloat(cells[6]),
          diff: parseFloat(cells[7]),
        };
      });
      const teamHeader = tile.querySelector('thead th');
      return { buttons, rows, innerWidth, teamSortable: Boolean(teamHeader?.querySelector('button')) };
    })()`);
    const ordered = (rows, key, direction) => rows.every((row, i) => {
      if (i === 0) return true;
      const prev = rows[i - 1];
      // Displayed values are rounded (diff to 1dp): two rows can
      // show equal while the unrounded sort puts either first
      // (Everton/Ipswich both -5.5, 2 Jan 2027). Equal display
      // passes; exact tie-break is covered in unit tests.
      if (prev[key] === row[key]) return true;
      return direction === "ascending" ? prev[key] < row[key] : prev[key] > row[key];
    });
    const firstDirection = {
      points: "descending", xPts: "descending", gf: "descending",
      xG: "descending", ga: "ascending", xGA: "ascending",
      diff: "descending",
    };
    let current = await state();
    if (!check("v1.18.27: Stats tile present for sorting", Boolean(current),
      current ? `${current.rows.length} rows` : "tile hidden (figures lag table)")) return;
    check("v1.18.28: seven sort buttons, Team not sortable",
      current.buttons.length === 7 && !current.teamSortable
        && current.buttons.map((b) => b.key).join(",") === "points,xPts,gf,xG,ga,xGA,diff",
      current.buttons.map((b) => b.key).join(","));
    const gfGa = current.buttons.filter((b) => b.key === "gf" || b.key === "ga");
    check("v1.18.28: GF/GA visible on PC only",
      gfGa.every((b) => b.visible === (current.innerWidth >= 1024)),
      `width=${current.innerWidth} gfGa=${gfGa.map((b) => `${b.key}:${b.visible}`).join(",")}`);
    for (const button of current.buttons.filter((b) => b.visible)) {
      const first = firstDirection[button.key];
      const second = first === "ascending" ? "descending" : "ascending";
      await click({ selector: `[data-stats-sort="${button.key}"]` },
        `Stats sort ${button.key} first tap`);
      current = await state();
      const active = current.buttons.find((b) => b.key === button.key);
      check(`v1.18.27: Stats ${button.key} sorts ${first}`,
        active.sort === first && ordered(current.rows, button.key, first),
        `aria-sort=${active.sort}, order=${current.rows.map((r) => r[button.key]).join(",")}`);
      await click({ selector: `[data-stats-sort="${button.key}"]` },
        `Stats sort ${button.key} second tap`);
      current = await state();
      const reversed = current.buttons.find((b) => b.key === button.key);
      check(`v1.18.27: Stats ${button.key} reverses to ${second}`,
        reversed.sort === second && ordered(current.rows, button.key, second),
        `aria-sort=${reversed.sort}, order=${current.rows.map((r) => r[button.key]).join(",")}`);
    }
  }

  async function flowEstimates() {
    const s = await estimateState();
    check("Batch C: Chance panel merged into hero (no #chance)", !s.chance && s.mood, `chance=${s.chance} moodStrip=${s.mood}`);
    check("Batch C: hero carries all three estimates", /Opta/i.test(s.hero) && /Site model/i.test(s.hero) && /Bookmakers/i.test(s.hero), s.hero.slice(0,120));
    check("Batch C: hero fills match viewport (trimmed mobile)", s.w >= 1024 ? s.fillsVisible === 3 : s.fillsVisible === 0, `fillsVisible=${s.fillsVisible} heroH=${Math.round(s.heroH)}`);
  }
  async function flowMood() {
    const moodState = () => ev(`(() => {
      const btns = [...document.querySelectorAll('[data-mood-strip] button')];
      const summary = document.querySelector('[data-mood-strip] [aria-live]')?.innerText.trim() ?? null;
      return { count: btns.length,
        tops: btns.map(b => Math.round(b.getBoundingClientRect().top)),
        pressedIdx: btns.findIndex(b => b.getAttribute("aria-pressed") === "true"),
        labels: btns.map(b => b.innerText.trim().replace(/\\s+/g, " ").slice(0, 40)), summary };
    })()`);
    const before = await moodState();
    if (!check("mood snapshots present", before.count >= 2, `${before.count} snapshot button(s)`)) return;
    check("mood chips one row", Math.max(...before.tops) - Math.min(...before.tops) <= 2, `tops=${before.tops.join(",")}`);
    // v1.5.9 (Kevin): predicted points on ALL mood snapshots.
    const moodPred = await ev(`[...document.querySelectorAll('[data-mood-predicted]')].map(e => e.innerText.trim())`);
    check("v1.5.9: every mood chip shows predicted pts", moodPred.length === before.count && moodPred.every(v => /^\d+\.\d pts$/.test(v)), moodPred.join(" | "));
    // Oldest snapshot is last in the DOM (newest first); it is not the
    // default selection, so clicking it must move selection + summary.
    await click({ selector: "[data-mood-strip] button", index: 0 }, "oldest mood snapshot");
    await waitFor(`function() { return [...document.querySelectorAll('[data-mood-strip] button')][0].getAttribute("aria-pressed") === "true"; }`,
      "mood snapshot pressed");
    const after = await moodState();
    check("mood snapshot click selects it", after.pressedIdx === 0,
      `pressed index ${after.pressedIdx} of ${after.count} (${after.labels[after.pressedIdx]})`);
    check("mood summary updates", after.summary && after.summary !== before.summary,
      `"${before.summary}" → "${after.summary}"`);
    await click({ selector: "[data-mood-strip] button", index: -1 }, "latest mood snapshot");
    await waitFor(`function() { return [...document.querySelectorAll('[data-mood-strip] button')].at(-1).getAttribute("aria-pressed") === "true"; }`,
      "latest mood snapshot pressed");
    const restored = await moodState();
    check("mood latest snapshot restores summary", restored.summary === before.summary,
      `"${restored.summary}"`);
    const spark = await ev(`(() => { const el=document.querySelector('[data-survival-sparkline]'); if(!el) return null;
      const r=el.getBoundingClientRect();
      return { h:r.height, markers:el.querySelectorAll('[data-sparkline-marker]').length,
        values:[...el.querySelectorAll('[data-sparkline-value]')].map(e=>e.innerText.trim()),
        axisMax:el.querySelector('[data-sparkline-axis-max]')?.innerText.trim(),
        axisMin:el.querySelector('[data-sparkline-axis-min]')?.innerText.trim(),
        axisFifty:el.querySelector('[data-sparkline-axis-fifty]')?.innerText.trim() ?? null, area:!!el.querySelector('[data-sparkline-area]'), dot:Math.round(el.querySelector('[data-sparkline-marker]')?.getBoundingClientRect().width ?? 0),
        label:el.getAttribute('aria-label') }; })()`);
    check("v1.4.2: sparkline readable (tall, labelled, markers)", !!spark && spark.h >= 80 && spark.markers >= 2
      && spark.values.length === spark.markers && spark.values.every(v=>/^\d+%$/.test(v))
      && /^\d+%$/.test(spark.axisMax ?? "") && /^\d+%$/.test(spark.axisMin ?? "")
      && spark.area && spark.dot >= 13 && /scale \d+ to \d+ percent/.test(spark.label ?? ""),
      JSON.stringify(spark));
    const rivalPanelH = () => ev(`Math.round(document.querySelector('[data-rival-panel]').getBoundingClientRect().height)`);
    // v1.5.5: row tops must be evenly spaced in every lens (equal
    // grid tracks; justify-between + a moving red-line slot + a
    // two-line note made bigger gaps whose place changed by lens).
    const rivalRowTops = () => ev(`[...document.querySelectorAll('[data-rival-row]')].map(e => Math.round(e.getBoundingClientRect().top))`);
    const redLabel = () => ev(`(() => { const el=document.querySelector('[data-red-line]');
      if(!el) return null; const r=el.getBoundingClientRect();
      const rows=[...document.querySelectorAll('[data-rival-row]')].map(e=>{const b=e.getBoundingClientRect();
        return { team:e.getAttribute('data-rival-row'), text:e.innerText, top:b.top, bottom:b.bottom };});
      return { text: el.innerText.trim(), weight: Number(getComputedStyle(el).fontWeight),
        visible: r.width > 0 && r.height > 0, centre: r.top + r.height/2, rows }; })()`);
    // v1.5.12 (Kevin): "DOWN" label same colour as the % metric.
    const riskLabels = await ev(`[...document.querySelectorAll('[data-rival-row] [data-metric-label]')].map(l => ({
      text: l.innerText.trim(), labelColour: getComputedStyle(l).color,
      metricColour: getComputedStyle(l.parentElement).color }))`);
    check("v1.5.12: risk DOWN label matches metric colour",
      riskLabels.length >= 5 && riskLabels.every(x => /^down$/i.test(x.text) && x.labelColour === x.metricColour),
      JSON.stringify(riskLabels));
    // v1.7.0 (Kevin): muted generic shirt beside every rival name.
    const shirts = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => {
      const shirt = r.querySelector('[data-shirt-icon]');
      const svg = shirt?.querySelector('svg');
      const b = svg?.getBoundingClientRect();
      return { team: r.getAttribute('data-rival-row'),
        shirtTeam: shirt?.dataset.shirtIcon, pattern: shirt?.dataset.shirtPattern,
        hidden: shirt?.getAttribute('aria-hidden'), w: b && Math.round(b.width),
        filter: svg && getComputedStyle(svg).filter };
    })`);
    check("v1.7.0: muted decorative shirt on every rival row",
      shirts.length >= 5 && shirts.every(x => x.shirtTeam === x.team && x.hidden === "true"
        && ["solid","stripes","halves","sleeves"].includes(x.pattern)
        && x.w >= 22 && x.w <= 24 && /saturate\(0\.55\)/.test(x.filter ?? "")),
      JSON.stringify(shirts));
    // v1.13.5 (Kevin): every scrap club shows an Opta predicted
    // total — a club dropping into 12th (Bournemouth) must not show
    // "no Opta figure yet"; site-model % fallback is labelled.
    const rivalNotes = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => ({
      team: r.getAttribute('data-rival-row'),
      note: r.querySelector('[data-rival-note]')?.innerText.trim() }))`);
    check("v1.13.5: every rival row has Opta total, no missing-figure note",
      rivalNotes.length >= 5 && rivalNotes.every(x => /Opta final total: [0-9.]+ pts/.test(x.note ?? "")
        && !/no Opta figure|down % ours/.test(x.note ?? "")),
      JSON.stringify(rivalNotes));
    check("v1.13.12: rival notes clear in risk lens",
      rivalNotes.every(x => !/down % our model|no Opta down/.test(x.note ?? "")
        && (!/down is our model/.test(x.note ?? "") || /\d+% down is our model/.test(x.note ?? ""))),
      JSON.stringify(rivalNotes));
    // v1.8.0/v1.8.1 (Kevin): opponent-only shirts in Fixtures,
    // Simulator and the hero next-fixture tile. The Weekend card
    // shirt was removed in v1.8.1 — a lone shirt in that section
    // looked odd beside bare rival cards. Never our shirt repeated.
    const shirtContexts = await ev(`[...document.querySelectorAll('[data-shirt-context]')]
      .reduce((a,e)=>(a[e.dataset.shirtContext]=(a[e.dataset.shirtContext]||0)+1,a),{})`);
    const weekendShirts = await ev(`document.querySelectorAll('[data-weekend-panel] [data-shirt-icon]').length`);
    check("v1.8.1: opponent shirts in fixtures/simulator/hero, none in Weekend",
      shirtContexts.fixture >= 5 && shirtContexts.simulator === 5
        && shirtContexts["next-fixture"] === 1 && shirtContexts.rival >= 5
        && weekendShirts === 0,
      JSON.stringify({ shirtContexts, weekendShirts }));
    // v1.17.3 (Kevin): Latest teaser cards carry at most one generic
    // decorative shirt each (hidden when the story club is ambiguous
    // — logic unit-tested in lib.test.ts, so no volatile story here).
    const teaserShirts = await ev(`[...document.querySelectorAll('[data-teaser-item]')].map(card => {
      const found = [...card.querySelectorAll('[data-shirt-icon]')];
      const svg = found[0]?.querySelector('svg');
      const b = svg?.getBoundingClientRect();
      return { count: found.length, visible: card.getBoundingClientRect().width > 0, team: found[0]?.dataset.shirtIcon,
        context: found[0]?.dataset.shirtContext, pattern: found[0]?.dataset.shirtPattern,
        hidden: found[0]?.getAttribute('aria-hidden'), w: b && Math.round(b.width) };
    })`);
    check("v1.17.3: teaser shirts decorative, at most one per card",
      (teaserShirts.length === 0
        ? await ev(`Boolean(document.querySelector('[data-transfer-window]'))`)
        : teaserShirts.length >= 2) && teaserShirts.every(x => x.count <= 1
        && (x.count === 0 || (x.context === "latest-teaser" && x.hidden === "true"
          && ["solid","stripes","halves","sleeves"].includes(x.pattern)
          && (!x.visible || (x.w >= 22 && x.w <= 24))))),
      JSON.stringify(teaserShirts));
    const redLabels = { risk: await redLabel() };
    const rivalGaps = { risk: await rivalRowTops() };
    const rivalHeights = { risk: await rivalPanelH() };
    await click({ selector: "[data-rival-lens] button", index: 1 }, "rival table lens");
    await waitFor(`function(){ return document.querySelectorAll('[data-rival-lens] button')[1].getAttribute("aria-pressed")==="true"; }`, "table lens pressed");
    const sparkOverlap = await ev(`(() => {
      const chips=[...document.querySelectorAll('[data-mood-strip] button')].map(e=>e.getBoundingClientRect());
      const vals=[...document.querySelectorAll('[data-sparkline-value]')].map(e=>e.getBoundingClientRect());
      const freq=[...document.querySelectorAll('[data-hero-frequency]')]
        .filter(e=>e.getBoundingClientRect().width>0)
        .map(e=>({align:getComputedStyle(e).textAlign,justify:getComputedStyle(e).justifyContent,innerWidth}));
      return { overlap: vals.some(v=>chips.some(c=>v.left<c.right&&v.right>c.left&&v.top<c.bottom&&v.bottom>c.top)), freq };
    })()`);
    check("v1.4.3: sparkline value labels clear of mood chips", !sparkOverlap.overlap, JSON.stringify(sparkOverlap));
    check("v1.4.3: hero frequency/delta centred on mobile",
      sparkOverlap.freq.length > 0 && sparkOverlap.freq.every(f => f.innerWidth >= 1024 || (f.align === "center" && f.justify === "center")),
      JSON.stringify(sparkOverlap.freq));
    check("Batch F: table lens shows red line", await ev(`!!document.querySelector('[data-red-line]')`), "");
    // v1.5.9 (Kevin): Table lens position coloured by zone.
    // v1.5.11 (Kevin): points metric + bar must carry the SAME zone
    // colour — bottom-placed Man Utd showed yellow because they
    // kept the Opta survival colour. Drop = red, danger = amber,
    // clear = green, identical across pos/metric/bar in a row.
    const tableRows = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => {
      const pos = r.querySelector('[data-table-pos]');
      const metric = r.querySelector('[data-table-zone]');
      const bar = r.querySelector('[data-rival-bar]');
      return { team: r.getAttribute('data-rival-row'),
        zone: pos?.dataset.posZone, metricZone: metric?.dataset.tableZone,
        barZone: bar?.dataset.barZone,
        posColour: pos && getComputedStyle(pos).color,
        labelColour: metric?.querySelector('[data-metric-label]') && getComputedStyle(metric.querySelector('[data-metric-label]')).color,
        metricColour: metric && getComputedStyle(metric).color,
        barColour: bar && getComputedStyle(bar).backgroundColor };
    })`);
    const zoneColourOk = (zone, colour) => {
      const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(colour ?? "");
      if (!m) return false;
      const [r, g, b] = m.slice(1).map(Number);
      if (zone === "drop") return r > g && r > b; // red family
      if (zone === "danger") return r > b && g > b && r >= g; // amber
      if (zone === "clear") return g > r && g > b; // green
      return false;
    };
    check("v1.5.12: table lens pos/metric/PTS label/bar all zone-coloured (drop=red)",
      tableRows.length >= 5
        && tableRows.every(x => x.zone && x.zone === x.metricZone && x.zone === x.barZone
          && x.posColour === x.metricColour && x.metricColour === x.barColour && x.labelColour === x.metricColour
          && zoneColourOk(x.zone, x.metricColour))
        && tableRows.some(x => x.zone === "drop"),
      JSON.stringify(tableRows));
    const tableMeta = await ev(`[...document.querySelectorAll('[data-rival-meta]')].map(e=>e.innerText.trim())`);
    check("v1.13.1: rival Table lens meta has position only, no duplicate points",
      tableMeta.length >= 5 && tableMeta.every(t => /^\d+(st|nd|rd|th)$/.test(t)), tableMeta.join(" | "));
    redLabels.table = await redLabel();
    rivalHeights.table = await rivalPanelH();
    rivalGaps.table = await rivalRowTops();
    const tableNotes = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => r.querySelector('[data-rival-note]')?.innerText.trim())`);
    check("v1.13.12: rival notes plain Opta total in table lens",
      tableNotes.length >= 5 && tableNotes.every(n => /^Opta final total: [0-9.]+ pts$/.test(n ?? "")),
      JSON.stringify(tableNotes));
    await click({ selector: "[data-rival-lens] button", index: 2 }, "rival form lens");
    await waitFor(`function(){ return !!document.querySelector("[data-form-zone]"); }`, "form lens metric");
    check("Batch F: form lens metric", true, "");
    const formNotes = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => r.querySelector('[data-rival-note]')?.innerText.trim())`);
    check("v1.13.12: rival notes plain Opta total in form lens",
      formNotes.length >= 5 && formNotes.every(n => /^Opta final total: [0-9.]+ pts$/.test(n ?? "")),
      JSON.stringify(formNotes));
    const ranks = await ev(`[...document.querySelectorAll('[data-weekend-rank]')].map(e => e.innerText.trim())`);
    check("v1.5.10: weekend rank numbers sequential", ranks.length >= 2 && ranks.every((r, i) => r === "#" + (i + 1)), ranks.join(" "));
    // v1.5.11/v1.13.8 (Kevin): rank top-aligned with the fixture
    // title; BACK label is a right column on PC and a full-width
    // centred row under the content on mobile (top rule, no clip).
    const rankLayout = await ev(`[...document.querySelectorAll('[data-weekend-rank]')].map(rank => {
      const li = rank.closest('li');
      const label = li.querySelector('[data-weekend-label]');
      const content = rank.nextElementSibling;
      const r = rank.getBoundingClientRect(), l = li.getBoundingClientRect();
      const b = label.getBoundingClientRect(), c = content.getBoundingClientRect();
      return { innerWidth, rankTopGap: Math.round(r.top - l.top),
        labelLeft: Math.round(b.left), contentLeft: Math.round(c.left),
        labelTop: Math.round(b.top), contentBottom: Math.round(c.bottom),
        labelRight: Math.round(b.right), liRight: Math.round(l.right) };
    })`);
    check("v1.5.11: weekend rank top-aligned, label placed PC/mobile",
      rankLayout.length >= 2 && rankLayout.every(x => x.rankTopGap <= 16
        && (x.innerWidth >= 640
          ? x.labelLeft > x.contentLeft && x.labelRight <= x.liRight
          : x.labelLeft < x.contentLeft && x.labelTop >= x.contentBottom - 2)),
      JSON.stringify(rankLayout));
    // v1.5.9 (Kevin): form pts shown x/15, coloured by strength.
    // v1.5.11: thresholds follow survival pace — 8+ strong/green,
    // 5-7 mixed/amber (5/15 = 1.0 pts/game = survival pace),
    // 4 or fewer poor/red — and the bar matches the metric.
    const formRows = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => {
      const metric = r.querySelector('[data-form-zone]');
      const bar = r.querySelector('[data-rival-bar]');
      return { team: r.getAttribute('data-rival-row'),
        text: metric?.innerText.trim().replace(/\\s+/g, " "),
        zone: metric?.dataset.formZone, barZone: bar?.dataset.barZone,
        metricColour: metric && getComputedStyle(metric).color,
        labelColour: metric?.querySelector('[data-metric-label]') && getComputedStyle(metric.querySelector('[data-metric-label]')).color,
        barColour: bar && getComputedStyle(bar).backgroundColor };
    })`);
    const formZoneFor = (fp) => (fp >= 8 ? "strong" : fp >= 5 ? "mixed" : "poor");
    check("v1.5.12: form lens x/15 survival-pace colours, bar + label match",
      formRows.length >= 5 && formRows.every(x => {
        const m = /^(\d+)\/15\s*pts$/i.exec(x.text ?? ""); // v1.8.2: PTS only, no FORM word
        return m && x.zone === formZoneFor(Number(m[1])) && x.barZone === x.zone
          && x.metricColour === x.barColour && x.labelColour === x.metricColour
          && zoneColourOk(x.zone === "strong" ? "clear" : x.zone === "mixed" ? "danger" : "drop", x.metricColour);
      }), JSON.stringify(formRows));
    // v1.8.0 (Kevin): Sunderland's 16th/14pts wrapped under its
    // name on mobile, stretching every equal-height Form row and
    // opening the gaps. Header stays one line in every row.
    const rivalHeaders = await ev(`[...document.querySelectorAll('[data-rival-row]')].map(r => {
      const name=r.querySelector('[data-rival-name]')?.getBoundingClientRect();
      const meta=r.querySelector('[data-rival-meta]')?.getBoundingClientRect();
      const header=r.querySelector('[data-rival-header]')?.getBoundingClientRect();
      return { team:r.getAttribute('data-rival-row'),
        nameTop:name&&Math.round(name.top), metaTop:meta&&Math.round(meta.top),
        headerH:header&&Math.round(header.height) };
    })`);
    check("v1.8.0: rival headers one line, Sunderland meta beside name",
      rivalHeaders.length >= 5 && rivalHeaders.every(x =>
        Math.abs(x.nameTop - x.metaTop) <= 4 && x.headerH <= 34),
      JSON.stringify(rivalHeaders));
    redLabels.form = await redLabel();
    rivalHeights.form = await rivalPanelH();
    rivalGaps.form = await rivalRowTops();
    await click({ selector: "[data-rival-lens] button", index: 0 }, "rival risk lens");
    await waitFor(`function(){ return document.querySelectorAll('[data-rival-lens] button')[0].getAttribute("aria-pressed")==="true"; }`, "risk lens pressed");
    rivalHeights.riskAgain = await rivalPanelH();
    // v1.5.2: switching lens must not change panel height (red-line
    // slot reserved in every lens), PC and mobile alike.
    const rh = Object.values(rivalHeights);
    check("v1.5.2: rival panel height stable across lenses",
      Math.max(...rh) - Math.min(...rh) <= 1, JSON.stringify(rivalHeights));
    const gapSpread = (tops) => { const d = tops.slice(1).map((t, i) => t - tops[i]);
      return d.length ? Math.max(...d) - Math.min(...d) : 999; };
    const redPosOk = (l, lens) => {
      // v1.5.7: Form has no red line at all (form order is not
      // table order, so the line read as a false cut-off).
      if (lens === "form") return l === null;
      if (!l || l.weight < 900 || !l.visible) return false;
      if (lens === "risk") return /predicted down/i.test(l.text)
        && l.centre > l.rows[2].bottom && l.centre < l.rows[3].top;
      const i = l.rows.findIndex(r => /\b18th\b/.test(r.text));
      return /red line — drop below/i.test(l.text) && i > 0
        && l.centre > l.rows[i-1].bottom && l.centre < l.rows[i].top;
    };
    check("v1.5.7: red line bold, Risk after top 3, Table above 18th, Form none",
      redPosOk(redLabels.risk, "risk") && redPosOk(redLabels.table, "table") && redPosOk(redLabels.form, "form"),
      JSON.stringify(Object.fromEntries(Object.entries(redLabels).map(([k,l]) =>
        [k, l && { text:l.text, weight:l.weight, centre:Math.round(l.centre),
          rows:l.rows.map(r=>({team:r.team, top:Math.round(r.top), bottom:Math.round(r.bottom)})) }]))));
    check("v1.5.5: rival row gaps even in every lens",
      Object.values(rivalGaps).every(t => t.length >= 5 && gapSpread(t) <= 2),
      JSON.stringify(rivalGaps));
  }

  async function flowTiles(id, label) {
    const initial = await tileState(id);
    const tilePage = initial.innerWidth < 768 ? 4 : 9;
    const all = initial.filters.find((f) => /^all\b/i.test(f.text));
    if (!check(`${label}: filters present`, initial.filters.length >= 2 && all,
      initial.filters.map((f) => f.text).join(", ") || "no filter group")) return;
    const allCount = countOf(all.text);
    const grid = await ev(`(() => { const g=document.querySelector('#${id} [data-filter-grid]'); if(!g) return null;
      const btns=[...g.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();const s=b.querySelector('span')?.getBoundingClientRect();
        // Text must sit inside the pill with breathing room, not just
        // avoid scroll overflow: v1.4.2 3-col Latest squeezed
        // "Helps us · 11" edge-to-edge at 360px (Kevin, 24 Dec).
        const inset=s?Math.min(s.left-r.left,r.right-s.right):0;
        return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),text:b.innerText.trim(),inset:Math.round(inset),overflow:b.scrollWidth>b.clientWidth+1||inset<4};});
      return { display:getComputedStyle(g).display, innerWidth, btns }; })()`);
    if (grid && grid.innerWidth < 1024) {
      const cols = [...new Set(grid.btns.map(b=>b.x))];
      if (id === "pundits" && grid.btns.length % 2 === 1) {
        const last = grid.btns[grid.btns.length - 1];
        const first = grid.btns[0], second = grid.btns[1];
        const gridCentre = (first.x + second.x + second.w) / 2;
        check("v1.5.4: pundits Local orphan centred mobile",
          Math.abs((last.x + last.w / 2) - gridCentre) <= 2 && Math.abs(last.w - first.w) <= 2,
          JSON.stringify({ last, gridCentre }));
      }
      check(`${label}: filter buttons aligned grid mobile`, grid.display === "grid" && cols.length >= 2
        && grid.btns.every(b=>!b.overflow)
        && Math.max(...grid.btns.map(b=>b.w)) - Math.min(...grid.btns.map(b=>b.w)) <= 2,
        JSON.stringify(grid));
    } else {
      check(`${label}: filter buttons flex row desktop, text fits`, !!grid && grid.display === "flex"
        && grid.btns.every(b=>!b.overflow), JSON.stringify(grid));
    }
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
      const badgeLabel = /^transfers$/i.test(badge) ? "Transfer" : badge;
      check(`${label}: filtered tile badges match`,
        filtered.badges.length > 0 && filtered.badges.every((b) => b.some((x) => x.toLowerCase() === badgeLabel.toLowerCase() || x.toLowerCase().startsWith(`${badgeLabel.toLowerCase()} `))),
        [...new Set(filtered.badges.flat())].join(", "));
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


  async function flowDistribution() {
    // v1.6.0 (Kevin): coloured likely-final-total distribution
    // replaces the pace chart. Bars must render from the simulation,
    // colours must follow conditional survival (red -> amber ->
    // green -> dark green as totals rise), mean/Opta lines and the
    // three tiles present, no pace chart remnants.
    await waitFor(`function() { return document.querySelectorAll('[data-distribution-bar]').length >= 11; }`,
      "distribution bars rendered", 15000);
    const d = await ev(`(() => {
      const sec = document.querySelector('#pace');
      const bars = [...document.querySelectorAll('[data-distribution-bar]')].map(b => ({
        points: Number(b.dataset.points), band: b.dataset.band,
        survival: Number(b.dataset.survivalPct),
        colour: getComputedStyle(b).backgroundColor,
        h: Math.round(b.getBoundingClientRect().height),
      }));
      return { bars,
        title: sec?.querySelector('h2')?.innerText.trim() ?? null,
        nav: document.querySelector('.sticky-nav a[href="#pace"]')?.innerText.trim() ?? null,
        legend: [...document.querySelectorAll('[data-distribution-legend]')].map(e => e.dataset.distributionLegend),
        // v1.8.3: legend keys in an even grid (Kevin: ragged on PC
        // and mobile as a wrapping flex row).
        legendBoxes: [...document.querySelectorAll('[data-distribution-legend]')].map(e => {
          const r = e.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) };
        }),
        innerWidth,
        tiles: [...document.querySelectorAll('[data-distribution-tile]')].map(e => e.innerText.replace(/\\s+/g, " ").trim()),
        mean: !!document.querySelector('[data-distribution-mean]'),
        opta: !!document.querySelector('[data-distribution-opta]'),
        // v1.8.2: no empty void between bars and tiles on PC — the
        // plot stretches to fill the card. Gap = axis labels + padding.
        plotH: Math.round(document.querySelector('[data-distribution-plot]')?.getBoundingClientRect().height ?? 0),
        tileGap: Math.round((document.querySelector('[data-distribution-tiles]')?.getBoundingClientRect().top ?? 0)
          - (document.querySelector('[data-distribution-plot]')?.getBoundingClientRect().bottom ?? 0)),
        paceGone: !/Points pace vs|Pace chart zoom|Matchweek shown on the pace chart/i.test(document.body.innerText),
        text: sec?.innerText.replace(/\\s+/g, " ").slice(0, 300) ?? "" };
    })()`);
    const bandRank = { "likely-down": 0, "coin-flip": 1, "likely-safe": 2, "very-likely-safe": 3 };
    const bandFor = (pct) => pct >= 90 ? "very-likely-safe" : pct >= 75 ? "likely-safe" : pct >= 50 ? "coin-flip" : "likely-down";
    check("v1.6.0: distribution replaces pace (title/nav/anchor)",
      /likely final total/i.test(d.title ?? "") && /outlook/i.test(d.nav ?? "") && d.paceGone,
      JSON.stringify({ title: d.title, nav: d.nav, paceGone: d.paceGone }));
    check("v1.6.0: distribution bars coloured by survival band",
      d.bars.length >= 11 && d.bars.length <= 40
        && d.bars.every((b, i) => b.band === bandFor(b.survival)
          && (i === 0 || (b.points === d.bars[i - 1].points + 1 && bandRank[b.band] >= bandRank[d.bars[i - 1].band])))
        && new Set(d.bars.map(b => b.band)).size >= 3
        && d.bars.every(b => b.h >= 2),
      JSON.stringify(d.bars));
    check("v1.8.2: distribution plot fills card, no gap above tiles",
      d.plotH >= 170 && d.tileGap >= 0 && d.tileGap <= 64,
      JSON.stringify({ plotH: d.plotH, tileGap: d.tileGap }));
    // v1.8.3: keys evenly spaced — PC one row of four equal
    // columns; mobile 2x2 with aligned columns and rows.
    const lb = d.legendBoxes;
    const legendEven = lb.length === 4 && (d.innerWidth >= 1280
      ? lb.every(b => Math.abs(b.y - lb[0].y) <= 1)
        && Math.abs((lb[1].x - lb[0].x) - (lb[2].x - lb[1].x)) <= 2
        && Math.abs((lb[2].x - lb[1].x) - (lb[3].x - lb[2].x)) <= 2
      : Math.abs(lb[0].x - lb[2].x) <= 1 && Math.abs(lb[1].x - lb[3].x) <= 1
        && Math.abs(lb[0].y - lb[1].y) <= 1 && Math.abs(lb[2].y - lb[3].y) <= 1
        && lb[2].y > lb[0].y);
    check("v1.8.3: distribution legend keys evenly aligned (PC + mobile)",
      legendEven, JSON.stringify({ innerWidth: d.innerWidth, legendBoxes: lb }));
    check("v1.6.0: distribution legend, lines and tiles",
      JSON.stringify(d.legend) === JSON.stringify(["likely-down", "coin-flip", "likely-safe", "very-likely-safe"])
        && d.mean && d.opta && d.tiles.length === 3
        && /most likely/i.test(d.tiles[0]) && /coin flip/i.test(d.tiles[1]) && /likely safe/i.test(d.tiles[2]),
      JSON.stringify({ legend: d.legend, mean: d.mean, opta: d.opta, tiles: d.tiles }));
  }


  async function flowBatch190() {
    // v1.9.0 rendered checks: aligned stat tiles, coloured form
    // letters, centred distribution values, H/A, icons, and the
    // floating Show fewer pill while scrolled in an expanded list.
    const m = await ev(`(() => {
      const tiles = [...document.querySelectorAll('[data-table-stat-tile]')];
      const values = tiles.map(e => e.querySelectorAll('p')[1]?.getBoundingClientRect().top ?? 0);
      const letters = [...document.querySelectorAll('[data-form-letter]')].map(e => ({
        r: e.dataset.formLetter, colour: getComputedStyle(e).color }));
      const dist = [...document.querySelectorAll('[data-distribution-tile]')].map(e => {
        const v = e.querySelectorAll('p')[1]; const r = v?.getBoundingClientRect();
        return { text: v?.innerText.trim(), h: r?.height ?? 0, align: getComputedStyle(e).textAlign }; });
      const icons = (id) => [...document.querySelectorAll('#' + id + ' [data-inline-icon]')]
        .map(e => e.dataset.inlineIcon);
      return { values, letters, dist,
        latestIcons: icons('latest'), punditIcons: icons('pundits'),
        rivalSub: document.querySelector('#rivals')?.innerText.includes('go down with us') ?? false,
        simHA: /\\(H\\)|\\(A\\)/.test(document.querySelector('#simulator')?.innerText ?? ''),
        simLong: /\\(home\\)|\\(away\\)/.test(document.querySelector('#simulator')?.innerText ?? ''),
        sixHA: [...document.querySelectorAll('#fixtures div')].some(e => /six-pointers left/i.test(e.innerText ?? '') && /\([HA]\)/.test(e.innerText ?? '') && (e.innerText ?? '').length < 220),
        perGame: document.querySelector('#pace')?.textContent.includes('per\\u00a0game') ?? false };
    })()`);
    check("v1.9.0: table stat values aligned, form letters coloured",
      m.values.length === 3 && Math.max(...m.values) - Math.min(...m.values) <= 2
        && m.letters.length >= 3
        && new Set(m.letters.map(l => l.colour)).size >= 2,
      JSON.stringify(m));
    check("v1.9.0: distribution tiles centred, values one line",
      m.dist.length === 3 && m.dist.every(x => x.align === "center" && x.h <= 40),
      JSON.stringify(m.dist));
    check("v1.9.0: icons eye/swap/injury/pundits, H/A, copy",
      m.latestIcons.includes("eye") && m.latestIcons.includes("swap") && m.latestIcons.includes("injury") && !m.latestIcons.includes("money") && !m.latestIcons.includes("shield")
        && m.punditIcons.some(i => ["thumbs-up", "worried", "thumbs-down"].includes(i))
        && m.rivalSub && m.simHA && !m.simLong && m.sixHA && m.perGame,
      JSON.stringify(m));
    // Floating Show fewer: expand Latest, scroll into the list.
    for (const id of ["latest", "pundits"]) {
      await ev(`document.querySelector('#${id}')?.scrollIntoView()`);
      const btn = await ev(`(() => { const b=[...document.querySelectorAll('#${id} button')]
        .find(x=>/^show \\d+ more$/i.test(x.innerText.trim())); if(b){b.click(); return true;} return false; })()`);
      if (!btn) { check(`v1.9.0: floating Show fewer (${id})`, false, "no Show more button"); continue; }
      await ev(`new Promise(r=>setTimeout(r,300))`);
      await ev(`(() => { const el=document.querySelector('#${id}');
        window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top + 900); })()`);
      await ev(`new Promise(r=>setTimeout(r,400))`);
      const shown = await ev(`!!document.querySelector('[data-floating-show-fewer="${id}"]')`);
      check(`v1.9.0: floating Show fewer appears in expanded ${id}`, shown === true, `shown=${shown}`);
      if (shown) {
        await ev(`document.querySelector('[data-floating-show-fewer="${id}"]').click()`);
        await ev(`new Promise(r=>setTimeout(r,500))`);
        const collapsed = await ev(`![...document.querySelectorAll('#${id} button')]
          .some(x=>/^show fewer$/i.test(x.innerText.trim()))`);
        check(`v1.9.0: floating Show fewer collapses ${id}`, collapsed === true, `collapsed=${collapsed}`);
      }
    }
  }

  async function flowFixturesFloating() {
    // v1.12.0: floating Show next five only while scrolled in expanded fixtures.
    await ev(`document.querySelector('#fixtures')?.scrollIntoView()`);
    await ev(`new Promise(r=>setTimeout(r,300))`);
    const expanded = await ev(`(() => { const b=document.querySelector('[data-fixtures-expand]');
      if (b && /show all/i.test(b.innerText)) { b.click(); return true; } return !!b; })()`);
    await ev(`new Promise(r=>setTimeout(r,300))`);
    await ev(`(() => { const el=document.querySelector('#fixtures');
      window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top + 1200); })()`);
    await ev(`new Promise(r=>setTimeout(r,400))`);
    const shown = await ev(`(() => { const b=document.querySelector('[data-floating-show-fewer="fixtures"]');
      return b ? b.innerText.trim() : null; })()`);
    check("v1.12.0: floating Show next five only appears in expanded fixtures",
      expanded === true && /show next five only/i.test(shown ?? ""), `shown=${shown}`);
    if (shown) {
      await ev(`document.querySelector('[data-floating-show-fewer="fixtures"]').click()`);
      await ev(`new Promise(r=>setTimeout(r,600))`);
      const collapsed = await ev(`(() => { const b=document.querySelector('[data-fixtures-expand]');
        return b ? /show all/i.test(b.innerText) : false; })()`);
      check("v1.12.0: floating pill collapses fixtures to next five", collapsed === true, `collapsed=${collapsed}`);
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
    // Compact rows (Kevin 23 Dec: dead space on mobile): club/date and
    // W/D/L share one row, so no row is a tall stacked card.
    const rows = await ev(`(() => [...document.querySelectorAll('#simulator [data-simulator-row]')]
      .map(r => Math.round(r.getBoundingClientRect().height)))()`);
    const presets = await ev(`(() => { const el=document.querySelector('[data-simulator-presets]'); if(!el) return null;
      const r=el.getBoundingClientRect(); const btns=[...el.querySelectorAll('button')].map(b=>b.getBoundingClientRect());
      const firstRowY=Math.min(...btns.map(b=>b.y)); const row=btns.filter(b=>Math.abs(b.y-firstRowY)<=2);
      return { justify:getComputedStyle(el).justifyContent, innerWidth,
        leftGap:Math.round(Math.min(...row.map(b=>b.x))-r.x), rightGap:Math.round(r.right-Math.max(...row.map(b=>b.right))) }; })()`);
    check("v1.4.2: simulator presets centred mobile / left desktop", !!presets
      && (presets.innerWidth < 1024 ? presets.justify === "center" && Math.abs(presets.leftGap-presets.rightGap) <= 2
                                    : ["flex-start","flow-start","start","normal"].includes(presets.justify)),
      JSON.stringify(presets));
    check("simulator rows compact, no dead-space cards",
      rows.length === 5 && rows.every(h => h <= 110),
      `row heights ${rows.join("/")}`);
    const simFit = await ev(`(() => [...document.querySelectorAll('#simulator [data-simulator-row]')].map(r => {
      const name = r.querySelector('[data-simulator-name]');
      const btns = [...r.querySelectorAll('button[aria-label*="against"]')];
      const nr = name?.getBoundingClientRect(), br = btns[0]?.getBoundingClientRect();
      return { name: name?.innerText.trim().replace(/\\s+/g, " ") ?? null,
        nameRight: nr ? Math.round(nr.right) : null, buttonLeft: br ? Math.round(br.left) : null,
        overlap: nr && br ? Math.round(nr.right - br.left) : null,
        targets: btns.map(b => [Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]),
        rowOverflow: r.scrollWidth - r.clientWidth };
    }))()`);
    check("v1.13.16: simulator long names fit, W/D/L targets preserved",
      simFit.length === 5 && simFit.every(x => x.overlap <= 0 && x.rowOverflow <= 1
        && x.targets.length === 3 && x.targets.every(([w,h]) => w >= 44 && h >= 44)),
      JSON.stringify(simFit));
    // Games-left pace fill: mobile/tablet only, hidden on desktop.
    const pace = await ev(`(() => {
      const el = [...document.querySelectorAll('[role="img"]')]
        .find(e => /points banked, .* still needed/.test(e.getAttribute("aria-label") ?? ""));
      const box = el?.parentElement;
      return { label: el?.getAttribute("aria-label") ?? null,
        visible: box ? getComputedStyle(box).display !== "none" : false,
        text: box?.innerText.replace(/\\s+/g, " ") ?? "", innerWidth };
    })()`);
    check("games-left pace fill large-screen only (Batch C mobile trim)",
      Boolean(pace.label) && pace.visible === (pace.innerWidth >= 1024)
        && (!pace.visible || /more to 36 pts|banked\\. Feet up|short of 36/.test(pace.text)),
      `${pace.innerWidth}px visible=${pace.visible} "${pace.text}"`);
    // Cushion + position tile fills: every width (UI17 #1).
    const heroFills = await ev(`(() => {
      const find = (re) => [...document.querySelectorAll('[role="img"]')]
        .find(e => re.test(e.getAttribute("aria-label") ?? ""));
      const cushionEl = find(/^Cushion: /);
      const formEl = find(/^Form, last /);
      const box = (el) => el?.closest('[data-hero-fill]') ?? el?.parentElement?.parentElement;
      const info = (el) => { const b = box(el); return {
        label: el?.getAttribute("aria-label") ?? null,
        visible: b ? getComputedStyle(b).display !== "none" : false,
        text: b?.innerText.replace(/\\s+/g, " ") ?? "" }; };
      return { cushion: info(cushionEl), form: info(formEl), innerWidth };
    })()`);
    check("cushion tile fill large-screen only (Batch C)",
      Boolean(heroFills.cushion.label)
        && heroFills.cushion.visible === (heroFills.innerWidth >= 1024)
        && (!heroFills.cushion.visible
          || /clear, not safe|result from trouble|breathing room|in the drop|level|safe|down/i.test(heroFills.cushion.text))
        && (!heroFills.cushion.visible || /clubs? below us|nobody below us/i.test(heroFills.cushion.text)),
      `${heroFills.innerWidth}px visible=${heroFills.cushion.visible} "${heroFills.cushion.text}"`);
    check("position tile fill large-screen only (Batch C)",
      Boolean(heroFills.form.label)
        && heroFills.form.visible === (heroFills.innerWidth >= 1024)
        && (!heroFills.form.visible || /pts? from last/i.test(heroFills.form.text)),
      `${heroFills.innerWidth}px visible=${heroFills.form.visible} "${heroFills.form.text}"`);
    // Method/history titles top-align icon with multi-line title.
    const methodAlign = await ev(`(() => [...document.querySelectorAll('#method [data-section-title="align-start"]')]
      .map(t => { const icon = t.firstElementChild, h2 = t.querySelector('h2');
        return { dTop: Math.abs(Math.round(icon.getBoundingClientRect().top - h2.getBoundingClientRect().top)),
          align: getComputedStyle(t).alignItems }; }))()`);
    const methodAcc = await ev(`(() => [...document.querySelectorAll('#method details[data-method-accordion]')]
      .map(d => ({ open: d.open, summary: d.querySelector('summary')?.innerText.trim() ?? "" })))()`);
    check("method/history collapsed accordions (UI17 #7)",
      methodAcc.length === 2 && methodAcc.every(d => !d.open && d.summary.length > 0),
      JSON.stringify(methodAcc));
    check("method/history title icons top-aligned",
      methodAlign.length === 2 && methodAlign.every(m => ["flex-start","start","flow-start"].includes(m.align) && m.dTop <= 2),
      JSON.stringify(methodAlign));
    // UI17 Batch A: filter titles never overlap filters; hero whole-%,
    // frequency + delta; table fits; rooting by swing; inline icons.
    const batchA = await ev(`(() => {
      const overlaps = [...document.querySelectorAll("[data-filter-title-row]")].map(row => {
        const h2 = row.querySelector("h2").getBoundingClientRect();
        const btns = [...row.querySelectorAll("button")].map(b => b.getBoundingClientRect());
        return btns.some(b => b.left < h2.right - 1 && b.right > h2.left + 1 && b.top < h2.bottom - 1 && b.bottom > h2.top + 1);
      });
      const hero = document.querySelector("header");
      const freq = hero.querySelector("[data-hero-frequency]")?.innerText.replace(/\\s+/g, " ") ?? "";
      const tableWrap = document.querySelector("#table [role='region']");
      const rooting = [...document.querySelectorAll("#weekend [data-rooting-order] > li")]
        .map(li => li.innerText.replace(/\\s+/g, " "));
      const deltaEl = hero.querySelector("[data-hero-delta]");
      return { overlaps, freq, delta: Boolean(deltaEl),
        deltaText: deltaEl?.textContent.trim().replace(/\\s+/g, " ") ?? null,
        deltaLabel: deltaEl?.getAttribute("aria-label") ?? null,
        deltaTitle: deltaEl?.getAttribute("title") ?? null,
        glyphs: /[⌂⚽▲▼●★]/.test(document.body.innerText),
        icons: document.querySelectorAll("[data-inline-icon]").length,
        tableFits: tableWrap ? tableWrap.scrollWidth <= tableWrap.clientWidth + 1 : false,
        rootingFirst: rooting[0] ?? "", rootingCount: rooting.length };
    })()`);
    check("UI17: filter titles do not overlap filter pills",
      batchA.overlaps.length >= 2 && batchA.overlaps.every(o => !o), JSON.stringify(batchA.overlaps));
    check("UI17: hero frequency line present",
      /~\d+ in 10 seasons like this, we stay up/.test(batchA.freq), batchA.freq);
    check("v1.13.11: hero delta clear, percentage points accessible",
      !batchA.delta || (/^(UP|DOWN) [0-9.]+%( SINCE .+)?$/i.test(batchA.deltaText ?? "")
        && !/PTS|AFTER/i.test(batchA.deltaText ?? "")
        && /percentage points/i.test(batchA.deltaLabel ?? "")
        && /percentage points/i.test(batchA.deltaTitle ?? "")),
      JSON.stringify({ text: batchA.deltaText, label: batchA.deltaLabel }));
    check("UI17: inline SVG icons, no glyph icons",
      batchA.icons > 0 && !batchA.glyphs, `icons=${batchA.icons} glyphs=${batchA.glyphs}`);
    check("UI17: table fits without chip clipping", batchA.tableFits, JSON.stringify(batchA));
    check("UI17: rooting guide ranked by swing (our game first when present)",
      // Fan voice: our game reads "Sky Blues", not Coventry (2 Jan 2027).
      batchA.rootingCount === 0 || /coventry|sky blues|pusb/i.test(batchA.rootingFirst), batchA.rootingFirst);
    const pick = await click(
      { selector: '#simulator button[aria-label*="against"]', ariaRe: "^W — Win against" },
      "simulator Win pick (first game)");
    await waitFor(`function() { return [...document.querySelectorAll('#simulator button[aria-label*="against"]')]
      .some(b => b.getAttribute("aria-pressed") === "true"); }`, "simulator pick pressed");
    // Monte Carlo re-run is async (worker): wait for a numeric result
    // that actually moved, not the ––.–% placeholder (which parsed to
    // NaN and passed "changed" trivially before 23 Dec 2026).
    await waitFor(`function(beforePct) {
      const sec = document.querySelector('#simulator');
      if (!sec) return false;
      return [...sec.querySelectorAll('*')]
        .map(e => e.innerText?.trim())
        .filter(t => /^\\d+\\.\\d+%$/.test(t ?? ""))
        .some(t => parseFloat(t) !== beforePct);
    }`, "simulator numeric result after pick", 4000, [before.pct]);
    const after = await simState();
    check("simulator pick changes output",
      after.pressed.length === 1 && /with 3 pts from the next five/i.test(after.label ?? "")
        && Boolean(after.delta) && Number.isFinite(after.pct) && after.pct !== before.pct,
      `${pick}: ${before.pct}% → ${after.pct}% (${after.delta})`);
    await click(btnIn("simulator", "^reset$"), "simulator Reset");
    await waitFor(`function() { return [...document.querySelectorAll('#simulator button[aria-label*="against"]')]
      .every(b => b.getAttribute("aria-pressed") !== "true"); }`, "simulator picks cleared");
    await sleep(300);
    const restored = await simState();
    check("simulator Reset restores baseline", restored.pct === before.pct && !restored.delta,
      `${restored.pct}% vs baseline ${before.pct}%`);
    // Preset highlight persists until picks change / Reset (24 Dec):
    // derived from scenario, aria-pressed + filled background.
    const presetState = () => ev(`(() => [...document.querySelectorAll('[data-simulator-preset]')]
      .map(b => ({ preset:b.dataset.simulatorPreset, pressed:b.getAttribute("aria-pressed")==="true",
        bg:getComputedStyle(b).backgroundColor })))()`);
    await click(btnIn("simulator", "^win all five$"), "simulator Win all five preset");
    await waitFor(`function() { return document.querySelector('[data-simulator-preset="W"]')?.getAttribute("aria-pressed")==="true"; }`,
      "win preset highlighted");
    const winPreset = await presetState();
    check("v1.4.3: Win-all preset stays highlighted",
      winPreset.filter(p=>p.pressed).length === 1 && winPreset.find(p=>p.pressed)?.preset === "W",
      JSON.stringify(winPreset));
    await click({ selector: '#simulator button[aria-label*="against"]', ariaRe: "^D — Draw against" },
      "simulator change one pick to Draw");
    await waitFor(`function() { return [...document.querySelectorAll('[data-simulator-preset]')]
      .every(b => b.getAttribute("aria-pressed") !== "true"); }`, "preset highlight cleared on pick change");
    check("v1.4.3: changing a pick clears preset highlight", true, "");
    await click(btnIn("simulator", "^draw all five$"), "simulator Draw all five preset");
    await waitFor(`function() { return document.querySelector('[data-simulator-preset="D"]')?.getAttribute("aria-pressed")==="true"; }`,
      "draw preset highlighted");
    await click(btnIn("simulator", "^reset$"), "simulator Reset after preset");
    await waitFor(`function() { return [...document.querySelectorAll('[data-simulator-preset]')]
      .every(b => b.getAttribute("aria-pressed") !== "true"); }`, "preset highlight cleared on Reset");
    check("v1.4.3: Reset clears preset highlight", true, "");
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
        mwHeadings: sec.querySelectorAll('[data-fixture-matchweek]').length,
        expandBtn: btns.find(b => /^show (all|next)/i.test(b.text))?.text ?? null,
        hasReset: btns.some(b => /^Reset — clear/.test(b.aria ?? "")),
        resetCount: btns.filter(b => /^reset/i.test(b.text)).length,
        empty: /No fixtures match/.test(sec.innerText),
        barScrollLeft: sec.querySelector('[data-fixtures-filter-bar]')?.scrollLeft ?? null,
        allVisible: (() => { const bar = sec.querySelector('[data-fixtures-filter-bar]');
          const all = sec.querySelector('[data-fixture-filter="all"]');
          if (!bar || !all) return false;
          const b = bar.getBoundingClientRect(), a = all.getBoundingClientRect();
          return a.left >= b.left - 1 && a.right <= b.right + 1; })(),
        allFocused: document.activeElement === sec.querySelector('[data-fixture-filter="all"]'),
        edgeInsets: (() => { const bar = sec.querySelector('[data-fixtures-filter-bar]');
          const btns = bar.querySelectorAll('button');
          const b = bar.getBoundingClientRect();
          return { first: btns[0].getBoundingClientRect().left - b.left,
            last: b.right - btns[btns.length - 1].getBoundingClientRect().right,
            scrollable: bar.scrollWidth > bar.clientWidth + 2 }; })() };
    })()`);
    const before = await fixState();
    const nextFive = Math.min(5, before.total);
    // v1.13.1: run-in metrics visible, long text collapsed; no star
    // in Six-pointers filter; share CTA visible; hero % equal size.
    const polish = await ev(`(() => {
      const detail=document.querySelector('[data-run-in-detail]');
      const para=document.querySelector('[data-market-paragraph]');
      const six=document.querySelector('[data-fixture-filter="six"]');
      const cta=document.querySelector('[data-share-cta]');
      const vals=[...document.querySelectorAll('[data-hero-metric-value]')]
        .filter(e=>e.offsetParent!==null)
        .map(e=>({fs:parseFloat(getComputedStyle(e).fontSize),right:Math.round(e.getBoundingClientRect().right)}));
      const oddsLines=[...document.querySelectorAll('#fixtures [data-fixture-card]')]
        .map(e=>e.innerText).filter(t=>/Bookies:/.test(t))
        .map(t=>t.slice(t.indexOf("Bookies:")).split(String.fromCharCode(10))[0]);
      return { oddsLines, detailOpen: detail?.open ?? null,
        paraVisible: para ? para.checkVisibility() : null,
        metricsVisible: /THE RUN-IN AT A GLANCE/i.test(document.querySelector('#fixtures')?.innerText ?? ""),
        sixHasSvg: !!six?.querySelector('svg'),
        ctaVisible: cta ? cta.offsetParent!==null && getComputedStyle(cta).display!=="none" : null,
        ctaWeight: cta ? getComputedStyle(cta).fontWeight : null, vals };
    })()`);
    check("v1.14.0: shown fixture odds complete Sky Blues/Draw/opponent fractional",
      polish.oddsLines.every(t => /Sky Blues \d+\/\d+, Draw \d+\/\d+,/.test(t) && !/\d+\.\d+/.test(t)),
      JSON.stringify(polish.oddsLines));
    check("v1.13.1: fixtures detail collapsed, metrics visible, no filter star",
      polish.detailOpen === false && polish.paraVisible === false && polish.metricsVisible && !polish.sixHasSvg,
      JSON.stringify(polish));
    check("v1.13.1: share CTA visible semibold, hero percentages equal/aligned",
      polish.ctaVisible && Number(polish.ctaWeight) >= 600 && polish.vals.length >= 3
        && new Set(polish.vals.map(v=>v.fs)).size === 1
        && Math.max(...polish.vals.map(v=>v.right)) - Math.min(...polish.vals.map(v=>v.right)) <= 1,
      JSON.stringify(polish));
    // v1.5.3 PC fixtures grid: matchweek groups flow 3-across on lg
    // (first three cards share a row top), stacked on mobile.
    const fixGrid = await ev(`(() => { const cards=[...document.querySelectorAll('[data-fixture-card]')]
      .slice(0,3).map(e=>{const r=e.getBoundingClientRect();return {top:Math.round(r.top),left:Math.round(r.left),w:Math.round(r.width)};});
      return { innerWidth, cards }; })()`);
    check("v1.5.3: PC fixtures grid 3-across, mobile stacked",
      fixGrid.cards.length === 3 && (fixGrid.innerWidth >= 1024
        ? Math.max(...fixGrid.cards.map(c=>c.top)) - Math.min(...fixGrid.cards.map(c=>c.top)) <= 1
          && fixGrid.cards[1].left > fixGrid.cards[0].left && fixGrid.cards[2].left > fixGrid.cards[1].left
        : fixGrid.cards[1].top > fixGrid.cards[0].top && fixGrid.cards[2].top > fixGrid.cards[1].top),
      JSON.stringify(fixGrid));
    check("fixtures baseline shows next five, grouped by matchweek (UI17 #7)",
      before.showing === nextFive && before.cards === nextFive && !before.hasReset
        && before.mwHeadings === nextFive
        && (before.total <= 5 || /^show all/i.test(before.expandBtn ?? "")),
      `Showing ${before.showing} of ${before.total}, ${before.cards} card(s), ${before.mwHeadings} MW heading(s), expand=${before.expandBtn}`);
    // v1.5.5: card height + details font must not jump on filter
    // (odds/six-pointer lines sized cards to content; lg:text-sm
    // shrank details at laptop widths).
    const cardUniform = () => ev(`(() => { const cards=[...document.querySelectorAll('[data-fixture-card]')];
      const hs=cards.map(e=>Math.round(e.getBoundingClientRect().height));
      const fs=[...document.querySelectorAll('[data-fixture-details]')].map(e=>parseFloat(getComputedStyle(e).fontSize));
      return { n: cards.length, hSpread: hs.length?Math.max(...hs)-Math.min(...hs):999,
        fonts:[...new Set(fs)],
        bgs:[...new Set(cards.map(e=>getComputedStyle(e).backgroundColor))] }; })()`);
    const cardsAll = await cardUniform();
    await click({ selector: '[data-fixture-filter="six"]' }, "fixtures Six-pointers filter");
    await waitFor(`function(){ return document.querySelector('[data-fixture-filter="six"]').getAttribute("aria-pressed")==="true"; }`,
      "six-pointers pressed", 4000);
    const cardsSix = await cardUniform();
    check("v1.5.5: fixture card height/font stable across filters",
      cardsAll.n >= 3 && cardsSix.n >= 3 && cardsAll.hSpread <= 1 && cardsSix.hSpread <= 1
        && cardsAll.fonts.length === 1 && cardsSix.fonts.length === 1
        && cardsAll.fonts[0] === cardsSix.fonts[0] && cardsAll.fonts[0] >= 16,
      JSON.stringify({ cardsAll, cardsSix }));
    check("v1.5.6: fixture card background shade uniform",
      cardsAll.bgs.length === 1 && cardsSix.bgs.length === 1 && cardsAll.bgs[0] === cardsSix.bgs[0],
      JSON.stringify({ all: cardsAll.bgs, six: cardsSix.bgs }));
    await click({ selector: '[data-fixture-filter="all"]' }, "fixtures All filter restore");
    await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
      "fixtures restored next five", 4000, [nextFive]);
    if (before.total > 5) {
      await click(btnIn("fixtures", "^show all"), "fixtures Show all");
      await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
        "fixtures expanded cards", 4000, [before.total]);
      const ex = await fixState();
      check("fixtures Show all expands to every fixture",
        ex.cards === before.total && ex.showing === before.total && /^show next/i.test(ex.expandBtn ?? ""),
        `${ex.cards} card(s), expand=${ex.expandBtn}`);
      await click(btnIn("fixtures", "^show next"), "fixtures Show next five");
      await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
        "fixtures collapsed cards", 4000, [nextFive]);
    }
    const home = before.btns.find((b) => /^home\b/i.test(b.text));
    const homeCount = countOf(home.text);
    await click(btnIn("fixtures", "^home\\b"), "fixtures Home filter");
    await waitFor(`function(n) { return document.querySelector('#fixtures').textContent.includes("Showing " + n + " of"); }`,
      "fixtures Home count", 4000, [Math.min(5, homeCount)]);
    let s = await fixState();
    // v1.13.0 (Kevin, 26 Dec): every filter defaults to its first
    // five, with a dynamic Show all N [filter] fixtures button.
    check("v1.13.0: Home filter defaults to five + dynamic expand label",
      s.showing === Math.min(5, homeCount) && s.cards === Math.min(5, homeCount)
        && s.total === homeCount && s.hasReset
        && s.btns.find((b) => /^home\b/i.test(b.text))?.pressed
        && (homeCount <= 5 || (s.expandBtn ?? "").toLowerCase() === `show all ${homeCount} home fixtures`),
      `Showing ${s.showing} of ${s.total}, expand=${s.expandBtn}, Reset ${s.hasReset ? "present" : "missing"}`);
    if (homeCount > 5) {
      await click(btnIn("fixtures", "^show all"), "fixtures Show all home");
      await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
        "fixtures home expanded cards", 4000, [homeCount]);
      s = await fixState();
      check("v1.13.0: Show all home expands + collapse label names filter",
        s.cards === homeCount && (s.expandBtn ?? "").toLowerCase() === "show next five home only",
        `${s.cards} card(s), expand=${s.expandBtn}`);
      // Switching filter while expanded resets to five (pill can
      // never strand the reader in a full list).
      await click(btnIn("fixtures", "^away\\b"), "fixtures Away filter while expanded");
      await sleep(300);
      s = await fixState();
      check("v1.13.0: switching filter while expanded resets to five",
        s.cards === Math.min(5, s.total) && /^show all \d+ away fixtures$/i.test(s.expandBtn ?? ""),
        `${s.cards} card(s) of ${s.total}, expand=${s.expandBtn}`);
      await click(btnIn("fixtures", "^home\\b"), "fixtures Home filter restore");
      await sleep(300);
      s = await fixState();
    }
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
        s.showing === Math.min(5, s.total) && s.total <= Math.min(homeCount, difficulty.count) && s.cards === s.showing
          && s.btns.find((b) => b.aria === difficulty.aria)?.pressed
          && (s.showing > 0 || s.empty),
        `Home ${homeCount} ∩ ${difficulty.text} → Showing ${s.showing}, ${s.cards} card(s)`);
    } else {
      check("fixtures difficulty facet stocked", false, "every difficulty count is 0");
    }
    // Kevin (24 Dec): Reset must scroll the sideways filter bar back
    // to All (visible + selected), not leave it over at Scrap.
    await ev(`(() => { const bar = document.querySelector('[data-fixtures-filter-bar]');
      bar.scrollLeft = bar.scrollWidth; return bar.scrollLeft; })()`);
    await click({ selector: "#fixtures button", ariaRe: "^Reset — clear" }, "fixtures Reset");
    await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
      "fixtures reset cards", 4000, [nextFive]);
    await waitFor(`function() { return document.querySelector('[data-fixtures-filter-bar]').scrollLeft < 2; }`,
      "fixtures filter bar scrolled back to All", 4000);
    s = await fixState();
    check("fixtures Reset restores next five",
      s.showing === nextFive && s.cards === nextFive && !s.hasReset
        && s.btns.find((b) => /^all\b/i.test(b.text))?.pressed,
      `Showing ${s.showing} of ${s.total}, Reset ${s.hasReset ? "still present" : "gone"}`);
    check("fixtures Reset scrolls bar back to All, visible + focused",
      s.barScrollLeft < 2 && s.allVisible && s.allFocused,
      `scrollLeft=${s.barScrollLeft}, All visible=${s.allVisible}, focused=${s.allFocused}`);
    // Edge padding: All clear of the left fade at scroll 0, Free hit
    // clear of the right fade at max scroll (Kevin, 24 Dec).
    const firstInset = s.edgeInsets.first;
    await ev(`(() => { const bar = document.querySelector('[data-fixtures-filter-bar]');
      bar.scrollLeft = bar.scrollWidth; return bar.scrollLeft; })()`);
    await sleep(150);
    s = await fixState();
    check("fixtures filter bar edge padding clears fade both ends",
      firstInset >= 18 && (!s.edgeInsets.scrollable || s.edgeInsets.last >= 18),
      `first inset=${firstInset.toFixed(1)}px, last inset=${s.edgeInsets.last.toFixed(1)}px, scrollable=${s.edgeInsets.scrollable}`);
    await ev(`(() => { document.querySelector('[data-fixtures-filter-bar]').scrollLeft = 0; })()`);
    // Empty combination: exactly ONE Reset (Kevin screenshot 23 Dec
    // 2026 showed filter-bar Reset + empty-state "Reset filters").
    // Derive a genuinely empty primary x difficulty combo from data.
    const combo = await ev(`(async () => {
      const snap = (await (await fetch("data.json", { cache: "no-store" })).json()).snapshot;
      for (const primary of ["home", "away", "all"])
        for (let n = 1; n <= 5; n++) {
          const c = snap.fixtures.filter(f =>
            (primary === "all" || f.venue === (primary === "home" ? "H" : "A")) && f.fdr === n).length;
          if (c === 0) return { primary, n };
        }
      return null;
    })()`);
    if (combo) {
      if (combo.primary !== "all")
        await click(btnIn("fixtures", `^${combo.primary}\\b`), `fixtures ${combo.primary} (empty combo)`);
      s = await fixState();
      const diffBtn = s.btns.find((b) => new RegExp(`^${combo.n} .*filter by difficulty$`).test(b.aria ?? ""));
      await click({ selector: "#fixtures button", ariaEquals: diffBtn.aria },
        `fixtures difficulty ${combo.n} (empty combo)`);
      await waitFor(`function() { return /No fixtures match/.test(document.querySelector('#fixtures').innerText); }`,
        "fixtures empty state");
      s = await fixState();
      check("fixtures empty state has exactly one Reset",
        s.empty && s.showing === 0 && s.cards === 0 && s.resetCount === 1 && s.hasReset,
        `${combo.primary} x difficulty ${combo.n}: Showing ${s.showing}, reset buttons=${s.resetCount}`);
      await click({ selector: "#fixtures button", ariaRe: "^Reset — clear" }, "fixtures Reset (empty state)");
      await waitFor(`function(n) { return document.querySelector('#fixtures').querySelectorAll('[data-fixture-date]').length === n; }`,
        "fixtures reset from empty state", 4000, [nextFive]);
    } else {
      check("fixtures empty state has exactly one Reset", true,
        "no empty combination in current data; static test guards the duplicate");
    }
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

  // ----- 23 Dec 2026 UI hardening flows -----
  async function expandTiles(id) {
    const before = await tileState(id);
    if (before.showText && /more$/i.test(before.showText)) {
      await click(btnIn(id, "^show \\d+ more$"), `${id} Show more (attribution check)`);
      await waitFor(`function(id, n) { return document.querySelectorAll('#' + id + ' ol > li').length > n; }`,
        `${id} expanded tiles`, 4000, [id, before.tileCount]);
    }
  }
  async function collapseTiles(id) {
    const s = await tileState(id);
    if (s.showText && /fewer$/i.test(s.showText))
      await click(btnIn(id, "^show fewer$"), `${id} Show fewer (restore)`);
  }
  const tileMetas = (id) => cdp.call(`function(id) {
    return [...document.querySelectorAll('#' + id + ' ol > li')].map(li => {
      const ps = [...li.querySelectorAll('p')].map(p => p.innerText.trim().replace(/\\s+/g, " "));
      const meta = ps.find(t => /·\\s*\\d{1,2}\\s+\\w{3,9}\\s+\\d{4}$/.test(t)) ?? null;
      const source = ps.find(t => /^source:/i.test(t)) ?? null;
      const name = li.querySelector('h3 span')?.innerText.trim() ?? li.querySelector('h3')?.innerText.trim() ?? null;
      return { meta, source, name };
    });
  }`, [id]);

  async function flowTodayPanels() {
    await ev(`localStorage.removeItem("skipgc")`);
    // Countdown: present iff the next fixture has a confirmed kick-off
    // (data.json is the expectation, so March date-only fixtures and
    // live/pending phases do not false-fail), aria-hidden, ticking.
    const cd = await ev(`(async () => {
      const snap = (await (await fetch("data.json", { cache: "no-store" })).json()).snapshot;
      const next = snap.fixtures?.[0] ?? null;
      const el = document.querySelector('[data-countdown-phase]');
      const boxes = el ? [...el.querySelectorAll(':scope > div > div')] : [];
      return { nextKickoff: next?.kickoff ?? null, nextOpponent: next?.opponent ?? null,
        phase: el?.getAttribute("data-countdown-phase") ?? null,
        focusPhase: document.querySelector('[data-hero-focus-phase]')?.getAttribute("data-hero-focus-phase") ?? null,
        heroTileText: document.querySelector('[data-hero-stat="next-fixture"]')?.textContent.trim().replace(/\\s+/g, " ") ?? null,
        ariaHidden: el?.getAttribute("aria-hidden") ?? null,
        text: el?.innerText.trim().replace(/\\s+/g, " ") ?? null,
        labels: boxes.map(b => b.innerText.trim().split(/\\s+/).at(-1)),
        overflow: el ? el.scrollWidth - el.clientWidth : null,
        matchdayPill: (() => { const pill = el?.querySelector("[data-matchday-pill]");
          if (!pill) return null; const cs = getComputedStyle(pill);
          return { text: pill.innerText.trim(), bg: cs.backgroundColor, color: cs.color,
            radius: cs.borderRadius, weight: Number(cs.fontWeight) }; })(),
        tileGlow: (() => { const tile = document.querySelector('[data-hero-stat="next-fixture"]');
          if (!tile) return null; const cs = getComputedStyle(tile);
          return { animationName: cs.animationName, borderColor: cs.borderColor,
            boxShadow: cs.boxShadow }; })(),
        docOverflow: document.documentElement.scrollWidth - innerWidth };
    })()`);
    check("v1.13.13: hero gameweek focus phase rendered and agrees with tile",
      ["upcoming", "matchday", "live", "result-pending", "round-live", "round-complete", "season-complete"].includes(cd.focusPhase)
        && (cd.focusPhase !== "round-live" || (/full time/i.test(cd.heroTileText ?? "") && /\d+–\d+/.test(cd.heroTileText ?? "") && !/games? still to play|round still live|provisional/i.test(cd.heroTileText ?? "")))
        && (cd.focusPhase !== "live" || /live now/i.test(cd.heroTileText ?? "")),
      JSON.stringify({ focusPhase: cd.focusPhase, heroTileText: cd.heroTileText }));
    if (cd.phase === "live")
      check("v1.13.13: live tile green glow",
        ["live-tile-breathe", "none"].includes(cd.tileGlow?.animationName)
          && cd.tileGlow?.boxShadow !== "none",
        JSON.stringify(cd.tileGlow));
    if (cd.nextKickoff && !["round-live", "round-complete", "season-complete"].includes(cd.focusPhase)) {
      check("countdown present for confirmed kick-off",
        ["countdown", "matchday", "live", "pending"].includes(cd.phase) && cd.ariaHidden === "true",
        `${cd.nextOpponent} ${cd.nextKickoff}: phase=${cd.phase}, aria-hidden=${cd.ariaHidden}, "${cd.text}"`);
      if (cd.phase === "countdown" || cd.phase === "matchday") {
        check("countdown scoreboard boxes D/H/M/S, no overflow",
          cd.labels.join("/") === "D/H/M/S" && cd.overflow <= 1 && cd.docOverflow <= 1,
          `labels ${cd.labels.join("/")}, overflow ${cd.overflow}px, doc ${cd.docOverflow}px`);
        // Poll for the tick (headless timers can lag a fixed
        // 1.25s sleep — flaked 24 Dec); still fails if the
        // countdown never moves within ~3.5s.
        let ticked = cd.text;
        for (let i = 0; i < 14 && ticked === cd.text; i++) {
          await sleep(250);
          ticked = await ev(`document.querySelector('[data-countdown-phase]')?.innerText.trim().replace(/\\s+/g, " ") ?? null`);
        }
        check("countdown ticks every second", ticked && ticked !== cd.text,
          `"${cd.text}" -> "${ticked}"`);
        if (cd.phase === "matchday")
          check("v1.13.11: matchday tile glow and filled pill",
            ["matchday-tile-breathe", "none"].includes(cd.tileGlow?.animationName)
              && cd.tileGlow?.boxShadow !== "none"
              && /^MATCHDAY$/i.test(cd.matchdayPill?.text ?? "")
              && cd.matchdayPill?.bg === "rgb(108, 180, 228)"
              && cd.matchdayPill?.color === "rgb(7, 24, 44)"
              && cd.matchdayPill?.weight >= 800,
            JSON.stringify({ tileGlow: cd.tileGlow, matchdayPill: cd.matchdayPill }));
      } else {
        check("countdown live/pending pill text",
          cd.phase === "live" ? /live now/i.test(cd.text ?? "") : /result pending/i.test(cd.text ?? ""),
          `"${cd.text}"`);
      }
    } else if (["round-live", "round-complete", "season-complete"].includes(cd.focusPhase)) {
      check("no countdown while hero holds current round",
        cd.phase === cd.focusPhase && cd.labels.length === 0,
        `next=${cd.nextOpponent}, kickoff=${cd.nextKickoff}, phase=${cd.phase}, focus=${cd.focusPhase}`);
    } else {
      check("no countdown guessed for date-only fixture", cd.phase === null,
        `next=${cd.nextOpponent}, kickoff=${cd.nextKickoff}, phase=${cd.phase}`);
    }

    // Freshness copy + opt-out link (last checked + last change, no frequency text).
    const copy = await ev(`(() => ({
      body: document.body.innerText,
      optOut: document.querySelector('a[href$="analytics-opt-out.html"]')?.innerText.trim() ?? null,
      siteVersion: document.querySelector('footer [data-site-version]')?.innerText.trim() ?? null,
      freshness: document.querySelector('footer [data-freshness]')?.innerText.trim() ?? null,
      heroFreshness: document.querySelector('[data-freshness-hero]')?.innerText.trim() ?? null,
      og: document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? null,
      xFollow: document.querySelector('footer a[href^="https://x.com/skybluesurvival"]')?.href ?? null,
      kofi: document.querySelector('footer a[href="https://ko-fi.com/skybluesurvival"]')?.innerText.trim() ?? null,
      badge: (() => { const img = [...document.querySelectorAll("header img")]
        .find(i => i.getBoundingClientRect().width > 0);
        return img ? { src: img.currentSrc, w: img.getAttribute("width"),
          h: img.getAttribute("height") } : null; })(),
      metaDesc: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
    }))()`);
    check("v1.13.12 freshness: footer + hero last checked and last change, no frequency text",
      /Last checked (today|yesterday|\d)/.test(copy.freshness ?? "")
        && /Last change (today|yesterday|\d)/.test(copy.freshness ?? "")
        && /Last checked (today|yesterday|\d)/.test(copy.heroFreshness ?? "")
        && /Last change (today|yesterday|\d)/.test(copy.body)
        && !/checked through the day|hourly on matchdays|checked every hour/i.test(copy.body),
      JSON.stringify({ freshness: copy.freshness, heroFreshness: copy.heroFreshness }));
    check("analytics opt-out footer link present", /opt out of analytics/i.test(copy.optOut ?? ""),
      `"${copy.optOut}"`);
    // Site version in the footer (Kevin, 24 Dec 2026): semver, and
    // the What's new flow below asserts the two pages agree.
    check("v1.5.8: X follow link footer + share modal",
      /utm_source=site&utm_medium=footer/.test(copy.xFollow ?? ""), copy.xFollow ?? "missing");
    check("v1.18.0: Ko-fi footer link beside Follow on X",
      /built by a city fan — chip in for hosting costs/i.test(copy.kofi ?? ""), copy.kofi ?? "missing");
    check("v1.5.8: hero badge webp with dimensions",
      /badge-(160|352)\.webp/.test(copy.badge?.src ?? "")
        && Boolean(copy.badge?.w) && Boolean(copy.badge?.h),
      JSON.stringify(copy.badge));
    check("metadata has no update-frequency wording",
      !/checked through the day|hourly on matchdays|updated every hour/i.test(copy.metaDesc),
      copy.metaDesc);
    check("footer site version is semver", /^v\d+\.\d+\.\d+$/.test(copy.siteVersion ?? ""),
      `"${copy.siteVersion}"`);

    // Latest attribution on EVERY tile, not just the first page:
    // plain "Outlet · 22 Dec 2026", Source line agrees, no
    // "X reporting/citing/via Y", no duplicate date in the outlet.
    await expandTiles("latest");
    const latest = await tileMetas("latest");
    const badLatest = latest.filter((t) => !t.meta
      || /\b(reporting|citing|via)\b/i.test(t.meta)
      || (t.meta.match(/\d{4}/g) ?? []).length !== 1
      || !t.source
      || t.source.replace(/^source:\s*/i, "").toLowerCase()
        // Outlet line abbreviates BBC Coventry & Warwickshire to
        // BBC C&W so it fits one line; Source link keeps full name.
        !== t.meta.replace(/\s*·\s*\d{1,2}\s+\w{3,9}\s+\d{4}$/, "").toLowerCase()
          .replace("bbc c&w", "bbc coventry & warwickshire"));
    check("Latest attribution plain Outlet · date on all tiles",
      latest.length > 0 && badLatest.length === 0,
      badLatest.length ? badLatest.slice(0, 3).map((t) => `"${t.meta}" / "${t.source}"`).join(" | ")
        : `${latest.length} tiles, e.g. "${latest[0].meta}"`);
    // Latest headlines balance across lines (Kevin screenshot
    // 23 Dec: titles wrapping ragged on mobile) — no orphaned
    // short last line, never more than three lines.
    const headlineLines = await ev(`(() => [...document.querySelectorAll("#latest [data-latest-headline]")]
      .map(h => {
        const range = document.createRange();
        range.selectNodeContents(h);
        const lines = [];
        for (const r of range.getClientRects()) {
          const line = lines.find(l => Math.abs(l.top - r.top) < 2);
          if (line) line.width = Math.max(line.width, r.right - line.left);
          else lines.push({ top: r.top, left: r.left, width: r.width });
        }
        return { text: h.innerText, lines: lines.map(l => Math.round(l.width)),
          wrap: getComputedStyle(h).textWrapStyle || getComputedStyle(h).textWrap };
      }))()`);
    const ragged = headlineLines.filter(h => h.lines.length > 3
      || (h.lines.length > 1
        && h.lines[h.lines.length - 1] < 0.4 * Math.max(...h.lines)));
    check("Latest headlines balance, no orphan line",
      headlineLines.length > 0 && ragged.length === 0,
      ragged.length ? ragged.slice(0, 3).map(h => `"${h.text}" ${h.lines.join("/")}`).join(" | ")
        : `${headlineLines.length} headlines, max ${Math.max(...headlineLines.map(h => h.lines.length))} lines`);
    // Directional odds moves are Helps/Hurts, never Watch
    // (Kevin, 23 Dec 2026: bookies easing our odds helps us).
    const oddsTiles = await ev(`(() => [...document.querySelectorAll("#latest ol > li")]
      .filter(li => /odds move/i.test(li.querySelector("[data-tile-kicker]")?.innerText ?? ""))
      .map(li => li.innerText.replace(/\\s+/g, " ").slice(0, 80)))()`);
    check("Latest odds-move tiles are Helps/Hurts, not Watch",
      oddsTiles.every(t => /helps us|hurts us/i.test(t) && !/watch/i.test(t)),
      oddsTiles.join(" | ") || "no odds-move tiles in window");
    // Directional fixture congestion is Helps/Hurts, never Watch
    // (Kevin, 23 Dec 2026: Palace's congestion favours us), and
    // the same suspension told twice shows once (Kelleher ban).
    const congestionTiles = await ev(`(() => [...document.querySelectorAll("#latest ol > li")]
      .filter(li => /fixture congestion/i.test(li.querySelector("[data-tile-kicker]")?.innerText ?? ""))
      .map(li => li.innerText.replace(/\\s+/g, " ").slice(0, 80)))()`);
    check("Latest congestion tiles are Helps/Hurts, not Watch",
      congestionTiles.every(t => /helps us|hurts us/i.test(t) && !/watch/i.test(t)),
      congestionTiles.join(" | ") || "no congestion tiles in window");
    for (const who of ["kelleher", "garner"]) {
      const tiles = latest.filter((t) => new RegExp(who, "i").test(t.name ?? ""));
      check(`Latest shows the ${who} suspension once`,
        tiles.length <= 1,
        tiles.map((t) => t.name).join(" | ") || `no ${who} tile in window`);
    }
    const matetaInjury = await ev(`(() => [...document.querySelectorAll("#latest ol > li")]
      .filter(li => /injury/i.test(li.querySelector("[data-tile-kicker]")?.innerText ?? "")
        && /mateta/i.test(li.innerText))
      .map(li => li.innerText.replace(/\\s+/g, " ").slice(0, 60)))()`);
    check("Latest shows the Mateta injury once",
      matetaInjury.length <= 1,
      matetaInjury.join(" | ") || "no Mateta injury tile in window");
    await collapseTiles("latest");

    // Pundits: most recent take per pundit only (Shearer appeared
    // twice on 23 Dec), same standard attribution.
    await expandTiles("pundits");
    const pundits = await tileMetas("pundits");
    const names = pundits.map((t) => t.name);
    const badPundits = pundits.filter((t) => !t.meta
      || /\b(reporting|citing|via)\b/i.test(t.meta)
      || (t.meta.match(/\d{4}/g) ?? []).length !== 1);
    check("pundits deduped to most recent take each",
      names.length > 0 && new Set(names).size === names.length,
      names.join(", "));
    check("pundit attribution plain Outlet · date on all tiles",
      badPundits.length === 0,
      badPundits.length ? badPundits.slice(0, 3).map((t) => `"${t.meta}"`).join(" | ")
        : `${pundits.length} tiles, e.g. "${pundits[0].meta}"`);

    // No "Latest take up top…" intro line (Kevin, 23 Dec), and card
    // footers align: source links in the first row share a baseline
    // whether or not the card has a Changed tune? toggle.
    const punditLayout = await ev(`(() => {
      const sec = document.querySelector("#pundits");
      const cards = [...sec.querySelectorAll("ol > li")];
      const firstRowTop = cards.length ? cards[0].getBoundingClientRect().top : 0;
      const row = cards.filter(c => Math.abs(c.getBoundingClientRect().top - firstRowTop) < 2);
      const sourceTops = row.map(c => {
        const a = [...c.querySelectorAll("a")].find(x => /^source:/i.test(x.innerText.trim()));
        return a ? Math.round(a.getBoundingClientRect().top) : null;
      });
      return { intro: /latest take up top/i.test(sec.innerText),
        width: innerWidth, rowCards: row.length, sourceTops };
    })()`);
    check("pundits: no Latest-take intro line", !punditLayout.intro,
      JSON.stringify(punditLayout));
    if (punditLayout.width >= 768 && punditLayout.rowCards > 1) {
      const tops = punditLayout.sourceTops.filter(t => t !== null);
      check("pundit card source lines align across the row",
        tops.length === punditLayout.rowCards
          && Math.max(...tops) - Math.min(...tops) <= 2,
        `tops=${tops.join(",")}`);
    }

    // Changed tune?: pundit with stored history gets a toggle opening
    // earlier takes ("Before: ...") + flip line in-card.
    const receipts = await ev(`(async () => {
      const snap = (await (await fetch("data.json", { cache: "no-store" })).json()).snapshot;
      const counts = {};
      for (const x of snap.pundits ?? []) counts[x.pundit] = (counts[x.pundit] ?? 0) + 1;
      const withHistory = Object.entries(counts).filter(([, n]) => n > 1).map(([n]) => n);
      const btn = [...document.querySelectorAll("#pundits button")]
        .find(b => /^changed tune\\?/i.test(b.innerText.trim()));
      return { withHistory, hasButton: !!btn, label: btn?.innerText.trim() ?? null };
    })()`);
    if (receipts.withHistory.length > 0) {
      check("changed tune toggle on pundit with history", receipts.hasButton,
        `${receipts.withHistory.join(", ")}: "${receipts.label}"`);
      await click(btnIn("pundits", "^changed tune\\?"), "pundit Changed tune toggle");
      const open = await ev(`(() => {
        const sec = document.querySelector("#pundits");
        const text = sec.innerText.replace(/\\s+/g, " ");
        const btn = [...sec.querySelectorAll("button")].find(b => /^changed tune\\?/i.test(b.innerText.trim()));
        const sourceLinks = [...sec.querySelectorAll("a")]
          .map(a => a.innerText.trim()).filter(t => /^source/i.test(t));
        return { expanded: btn?.getAttribute("aria-expanded"),
          hasEarlier: /before: (backing us|worried|writing us off)/i.test(text),
          flipLine: /changed tune|same tune/i.test(text),
          // Earlier-take sources use the same "Source: Outlet" style
          // as the main take, never a bare inline "Source".
          sourceLinks,
          bareSource: sourceLinks.some(t => /^source$/i.test(t)) };
      })()`);
      check("changed tune opens earlier takes with flip line",
        open.expanded === "true" && open.hasEarlier && open.flipLine,
        JSON.stringify(open));
      check("earlier-take source links match main Source: Outlet style",
        open.sourceLinks.length > 0 && !open.bareSource
          && open.sourceLinks.every(t => /^source:\s+\S/i.test(t)),
        open.sourceLinks.slice(0, 4).join(" | "));
      await click(btnIn("pundits", "^changed tune\\?"), "pundit Changed tune toggle (close)");
    }
    await collapseTiles("pundits");


    // Impact-first taxonomy (Kevin, 31 Dec 2026): Latest filters
    // All/Helps/Hurts/Watch/Transfers/Team news only — no Local,
    // Club, Money, Pressure or Injury filters, no topic/source
    // pills on tiles; one impact pill + one of seven kickers (Contract added v1.18.12; filters stay six).
    // Pundits: All/Backing/Worried/Writing off, Local pill on
    // cards only, no Local filter.
    const taxonomy = await ev(`(() => {
      const btns = id => [...document.querySelectorAll("#"+id+" button")]
        .filter(b => b.getAttribute("aria-pressed") !== null)
        .map(b => b.innerText.trim().replace(/\\s+/g, " "));
      const latest = document.querySelector("#latest");
      const kickers = [...latest.querySelectorAll("[data-tile-kicker]")].map(e => e.innerText.trim());
      return { latestBtns: btns("latest"), punditBtns: btns("pundits"), kickers,
        tagPills: latest.querySelectorAll("[data-tag-pill],[data-club-pill],[data-local-pill]").length };
    })()`);
    check("v1.18.6: latest filters impact-first six, pundits four, no topic/source pills",
      taxonomy.latestBtns.length === 6
        && taxonomy.latestBtns.some(b => /^transfers\b/i.test(b))
        && taxonomy.latestBtns.some(b => /^team news\b/i.test(b))
        && !taxonomy.latestBtns.some(b => /^(local|club|money|pressure|injury)\b/i.test(b))
        && taxonomy.punditBtns.length === 4
        && !taxonomy.punditBtns.some(b => /^local\b/i.test(b))
        && taxonomy.tagPills === 0
        && taxonomy.kickers.length > 0
        && taxonomy.kickers.every(k => ["RESULT / ODDS","TRANSFER","CONTRACT","TEAM NEWS","MANAGER / BOARDROOM","MONEY","CLUB VOICE"].includes(k.replace(/ RUMOUR$/, ""))),
      JSON.stringify(taxonomy));
    for (const [label, kicker] of [["transfers", "TRANSFER"], ["team news", "TEAM NEWS"]]) {
      await click(btnIn("latest", `^${label}\\b`), `latest ${label} filter`);
      const filtered = await ev(`(() => {
        const sec = document.querySelector("#latest");
        const tiles = [...sec.querySelectorAll("ol > li")];
        return { tiles: tiles.length,
          kicker: tiles.filter(li => li.querySelector("[data-tile-kicker]")?.innerText.trim().replace(/ RUMOUR$/, "") === "${kicker}").length,
          empty: /no ${label === "transfers" ? "transfer" : "team news"}/i.test(sec.innerText) };
      })()`);
      check(`v1.18.6: latest ${label} filter shows only ${kicker} tiles`,
        (filtered.tiles > 0 && filtered.kicker === filtered.tiles) || (filtered.tiles === 0 && filtered.empty),
        JSON.stringify(filtered));
      await click(btnIn("latest", "^all\\b"), `latest filter All (restore ${label})`);
    }
    const cushionLine = await ev(`document.querySelector("[data-weekend-cushion-line]")?.innerText.trim().replace(/\\s+/g, " ") ?? null`);
    check("v1.14.0: weekend cushion line fan voice or round complete",
      cushionLine === null || /clear( for now)?|level with the drop( for now)?|short of safety( for now)?|in the drop zone/i.test(cushionLine),
      cushionLine ?? "no partial-round line");

    // Tile kickers/categories never truncate (Kevin screenshot:
    // "FOURTH BOTTOM WILL ..." beside the Local pill) — the header
    // row wraps instead.
    const kickers = await ev(`(() => {
      const els = [...document.querySelectorAll("[data-tile-kicker]")];
      return { count: els.length,
        // No truncate class any more: failure mode is spilling
        // outside the tile or an ellipsis in the text itself.
        // (scrollWidth>clientWidth fires on every letter-spaced
        // kicker, so measure against the tile box instead.)
        truncated: els.filter(el => {
            const tile = el.closest("li");
            return /…|\\.\\.\\.$/.test(el.innerText.trim())
              || (tile && el.getBoundingClientRect().right
                > tile.getBoundingClientRect().right - 8);
          }).map(el => el.innerText.trim()) };
    })()`);
    check("tile kickers not truncated",
      kickers.count > 0 && kickers.truncated.length === 0,
      JSON.stringify(kickers));
    // Kicker always on its own line under the pills (Kevin,
    // 23 Dec): with a Local/Club pill it slid to the next line,
    // without one it sat beside the sentiment pill. Every
    // kicker's top must clear its tile's pill row, at any width.
    const kickerRows = await ev(`(() => {
      const bad = [];
      for (const el of document.querySelectorAll("[data-tile-kicker]")) {
        const tile = el.closest("li");
        const pills = tile ? [...tile.querySelectorAll("span")].filter(x =>
          /rounded-full/.test(x.className) && x.getBoundingClientRect().top
            < el.getBoundingClientRect().top + 4
          && x.getBoundingClientRect().bottom > tile.getBoundingClientRect().top) : [];
        const pillBottom = Math.max(0, ...pills.map(x => x.getBoundingClientRect().bottom));
        if (el.getBoundingClientRect().top < pillBottom - 1)
          bad.push(el.innerText.trim());
      }
      return { count: document.querySelectorAll("[data-tile-kicker]").length, bad };
    })()`);
    check("tile kickers always own line under pills",
      kickerRows.count > 0 && kickerRows.bad.length === 0,
      JSON.stringify(kickerRows));

    // Outlet/date lines stay on one line (longest: BBC Coventry &
    // Warwickshire · date wrapped on mobile, Kevin 23 Dec 2026) and
    // outlet names never fan-voice into "BBC us".
    const outletLines = await ev(`(() => {
      const lines = [...document.querySelectorAll("[data-outlet-line]")];
      return { count: lines.length,
        wrapped: lines.filter(el => el.getBoundingClientRect().height
          > parseFloat(getComputedStyle(el).lineHeight) * 1.4)
          .map(el => el.innerText.trim()),
        bbcUs: /BBC us\\b/.test(document.body.innerText) };
    })()`);
    check("outlet/date lines one line, no BBC us",
      outletLines.count > 0 && outletLines.wrapped.length === 0 && !outletLines.bbcUs,
      JSON.stringify(outletLines));

    // Cushion bar atop Rival Risk + section intros flush left with
    // panel content (no indent under the title icon, Kevin 23 Dec).
    const align = await ev(`(() => {
      const subs = [...document.querySelectorAll("section p")]
        .filter(p => p.className.includes("mt-2.5"));
      const cushion = document.querySelector('#rivals [role="img"]');
      return { subCount: subs.length,
        padded: subs.filter(p => getComputedStyle(p).paddingLeft !== "0px").length,
        cushionLabel: cushion?.getAttribute("aria-label") ?? null,
        rivalsText: document.querySelector("#rivals")?.innerText ?? "" };
    })()`);
    check("section intros flush left, no icon indent",
      align.subCount >= 5 && align.padded === 0,
      `${align.subCount} intros, ${align.padded} padded`);
    const rivalBars = await ev(`(() => [...document.querySelectorAll('#rivals [role="img"][aria-label*="relegation probability"]')]
      .map(el => { const fill = el.firstElementChild; const pct = parseFloat((el.getAttribute("aria-label").match(/([0-9.]+) percent/) ?? [])[1]);
        return { label: el.getAttribute("aria-label"), pct, fillW: fill ? Math.round(fill.getBoundingClientRect().width) : 0,
          trackW: Math.round(el.getBoundingClientRect().width) }; }))()`);
    check("rival bars: non-zero probabilities render a visible bar, not a dot",
      rivalBars.length >= 5 && rivalBars.every(b => !(b.pct > 0) || b.fillW >= 27),
      JSON.stringify(rivalBars.filter(b => b.pct > 0 && b.fillW < 27)));
    check("cushion bar in Rival Risk with accessible label",
      /the cushion/i.test(align.rivalsText) && /cushion bar:/i.test(align.cushionLabel ?? ""),
      align.cushionLabel ?? "missing");

    // Weekend panel: rooting guide before, Verdict after, next round
    // halfway. Either face is valid; trial copy and rejected labels
    // ("meh", "opposite") must never render live.
    const wk = await ev(`(() => {
      const sec = document.querySelector('#weekend');
      const h2 = sec.querySelector('h2');
      const cs = h2 ? getComputedStyle(h2) : null;
      const tiles = [...sec.querySelectorAll('li')];
      const club = tiles[0] ? [...tiles[0].querySelectorAll('span')].find(s => s.children.length === 0 && /\\sV\\s|\\d–\\d/.test(s.innerText)) : null;
      const clubCs = club ? getComputedStyle(club) : null;
      return { title: h2?.innerText.trim().replace(/\\s+/g, " ") ?? null,
        titleH: h2 ? Math.round(h2.getBoundingClientRect().height) : null,
        titleLineH: cs ? parseFloat(cs.lineHeight) : null,
        text: sec.innerText, tileCount: tiles.length,
        pills: tiles.map(li => li.lastElementChild?.innerText.trim().replace(/\\s+/g, " ") ?? ""),
        played: [...sec.querySelectorAll("[data-weekend-played]")].map(li => li.innerText.replace(/\\s+/g, " ")),
        pending: [...sec.querySelectorAll("[data-weekend-pending]")].map(li => li.innerText.replace(/\\s+/g, " ")),
        partialSummary: sec.querySelector("[data-weekend-partial-summary]")?.innerText.replace(/\\s+/g, " ") ?? null,
        partialSegments: [...sec.querySelectorAll("[data-partial-segment]")].length,
        segmentWeights: [...sec.querySelectorAll("[data-partial-segment]")].map(el => Number(getComputedStyle(el).fontWeight)),
        segmentTransforms: [...sec.querySelectorAll("[data-partial-segment]")].map(el => getComputedStyle(el).textTransform),
        segmentTexts: [...sec.querySelectorAll("[data-partial-segment]")].map(el => el.innerText.trim()),
        cushionText: sec.querySelector("[data-weekend-cushion-line]")?.innerText.replace(/\\s+/g, " ") ?? null,
        labelsInsideTiles: tiles.every(li => { const l = li.querySelector("[data-weekend-label]"); if (!l) return false; const a = li.getBoundingClientRect(), b = l.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 && b.left >= a.left - 1 && b.right <= a.right + 1; }),
        homes: tiles.map(li => li.getAttribute("data-weekend-home")),
        tileHeights: tiles.map(li => Math.round(li.getBoundingClientRect().height)),
        labelStyles: [...sec.querySelectorAll("[data-weekend-label]")].map(el => {
          const cs = getComputedStyle(el);
          return { radius: cs.borderRadius, bg: cs.backgroundColor,
            align: cs.textAlign,
            tag: el.tagName, role: el.getAttribute("role") };
        }),
        clubWeight: clubCs?.fontWeight ?? null, clubFont: clubCs?.fontFamily ?? null,
        innerWidth };
    })()`);
    const isVerdict = /— The Verdict$/i.test(wk.title ?? "");
    check("weekend panel title is rooting guide or Verdict",
      isVerdict || /^What matters (this weekend|in midweek|this matchweek)$/i.test(wk.title ?? ""),
      `"${wk.title}", ${wk.tileCount} tile(s)`);
    // Frozen importance order (v1.13.6): rendered order must equal
    // the stored rank order, never a live-table recomputation. Only
    // when the panel shows the current round (next-round preview has
    // no ranks yet and the tile count/homes will not match).
    const frozenOrder = await ev(`(async () => {
      const snap = (await (await fetch("data.json", { cache: "no-store" })).json()).snapshot;
      const fs = snap.weekend?.fixtures ?? [];
      if (!fs.length || !fs.every(f => Number.isInteger(f.rank))) return null;
      return [...fs].sort((a, b) => a.rank - b.rank).map(f => f.home);
    })()`);
    if (frozenOrder && JSON.stringify([...frozenOrder].sort()) === JSON.stringify([...wk.homes].sort()))
      check("v1.13.6: weekend order is the frozen rank order",
        JSON.stringify(wk.homes) === JSON.stringify(frozenOrder),
        `rendered ${wk.homes.join(",")} vs frozen ${frozenOrder.join(",")}`);
    if (wk.innerWidth < 640)
      check("v1.13.7: weekend tile heights consistent mobile",
        // Compact cards (v1.15.0): heights may vary with copy,
        // but no card may return to the old 176px fixed height.
        wk.tileHeights.length > 0 && Math.max(...wk.tileHeights) <= 160,
        wk.tileHeights.join(","));
    check("weekend panel has no trial/meh/opposite copy",
      !/trial|fictional|\bmeh\b|\bopposite\b/i.test(wk.text),
      wk.pills.slice(0, 3).join(" | "));
    if (isVerdict) {
      const labels = /^(Got it|Lovely|Perfect|Job done|Get in|Beautiful|Buzzing|Magic|Dreamland|Yes!) ✓$|^(Could've been worse|No harm done|Fair enough|We'll take it|Not fatal|Damage limited|Still breathing|No disaster|Half a favour|Not the worst)$|^(Hurt us|Backfired|Annoying|Bad news|Ouch|Gut punch|Sickener|Painful|Nightmare|Ugh) ✗$/i;
      const outcomes = wk.pills.map((p) => p.split(" · ").at(-1));
      check("verdict pills use Kevin's rotating outcome labels",
        wk.pills.length > 0 && wk.pills.every((p) => /^Wanted:/i.test(p))
          && outcomes.every((o) => labels.test(o)),
        wk.pills.join(" | "));
      if (wk.innerWidth >= 1024)
        check("verdict title one line on PC", wk.titleH <= wk.titleLineH * 1.4,
          `"${wk.title}" height ${wk.titleH}px, line-height ${wk.titleLineH}px`);
    } else if (wk.played.length && wk.pending.length) {
      // Partial round (v1.13.4): played = score + Wanted/verdict,
      // never BACK; pending = BACK/PUSB rooting label.
      check("partial weekend: played show verdict, pending keep BACK",
        wk.played.every((x) => /\d–\d/.test(x) && /Wanted:/i.test(x) && !/\bBACK\b/i.test(x))
          && wk.pending.every((x) => /(Back .+|PUSB!!!|No dog in this fight)/i.test(x))
          && /^SO FAR/i.test(wk.partialSummary ?? "")
          // v1.13.8 segments; v1.14.0 fan-voice cushion line.
          && wk.partialSegments === 3
          && /clear( for now)?|level with the drop( for now)?|short of safety( for now)?|in the drop zone/i.test(wk.cushionText ?? "")
          && /All to play for\.$/.test(wk.partialSummary ?? ""),
        JSON.stringify({ partialSummary: wk.partialSummary }));
      check("v1.13.10: So-far segments bold, fan-voice cushion line",
        wk.segmentWeights.length === 3 && wk.segmentWeights.every(w => w >= 800)
          && wk.segmentTransforms.every(t => t === "uppercase")
          && wk.segmentTexts.every(t => t === t.toUpperCase())
          && !/Cushion [+-]?\d/.test(wk.cushionText ?? ""),
        JSON.stringify({ segmentWeights: wk.segmentWeights, cushionText: wk.cushionText }));
    } else {
      check("rooting pills back a side / draw / PUSB",
        wk.pills.length > 0 && wk.pills.every((p) => /^(Back .+|PUSB!!!|No dog in this fight)$/i.test(p)),
        wk.pills.join(" | "));
    }
    check("v1.13.8: weekend labels fully inside tiles (no clipping)",
      wk.labelsInsideTiles, JSON.stringify(wk.pills));
    check("v1.8.2: weekend BACK labels centred PC/mobile",
      wk.labelStyles.length > 0 && wk.labelStyles.every(st => st.align === "center"),
      JSON.stringify(wk.labelStyles));
    check("v1.5.8: weekend labels not button pills",
      wk.labelStyles.length > 0 && wk.labelStyles.every(st =>
        st.tag === "SPAN" && !st.role && st.radius === "0px"
        && (st.bg === "rgba(0, 0, 0, 0)" || st.bg === "transparent")),
      JSON.stringify(wk.labelStyles));
    check("club names Archivo black (typography system)",
      wk.clubWeight === "900" && /Archivo/i.test(wk.clubFont ?? ""),
      `weight=${wk.clubWeight}, font=${wk.clubFont}`);

    // Short team names outside the formal desktop table / SEO pages.
    const formal = await ev(`(() => {
      const banned = ["Tottenham Hotspur", "AFC Bournemouth", "Crystal Palace",
        "Manchester United", "Manchester City", "Newcastle United",
        "Nottingham Forest", "Aston Villa", "Brighton & Hove Albion",
        "West Ham United", "Leeds United", "Wolverhampton Wanderers"];
      const hits = [];
      for (const id of ["latest", "weekend", "pundits", "simulator", "fixtures"]) {
        const text = document.querySelector('#' + id)?.innerText ?? "";
        for (const name of banned) if (text.includes(name)) hits.push(id + ": " + name);
      }
      return hits;
    })()`);
    check("short team names in fan panels", formal.length === 0,
      formal.join(" | ") || "Spurs/Bournemouth/Palace/Man Utd… only");

    // Section icons: aria-hidden chips, present across panels.
    const icons = await ev(`document.querySelectorAll('section span[aria-hidden="true"] > svg').length`);
    check("section icons present and aria-hidden", icons >= 8, `${icons} icon(s)`);

    // v1.4.1: hero one-liners mobile-only, feed titles stepped down,
    // verdict tail bound (no orphan), no unnamed links.
    const v141 = await ev(`(() => {
      const one = [...document.querySelectorAll('[data-hero-oneliner]')];
      const feed = document.querySelector('[data-feed-title] h2');
      const core = document.querySelector('#weekend h2');
      const unnamed = [...document.querySelectorAll('a[href]')].filter(a => !(a.textContent||'').trim() && !a.getAttribute('aria-label')).length;
      return { width: innerWidth, oneCount: one.length, oneVisible: one.filter(el => el.offsetParent !== null).length,
        feedFs: feed ? parseFloat(getComputedStyle(feed).fontSize) : 0,
        coreFs: core ? parseFloat(getComputedStyle(core).fontSize) : 0, unnamed,
        verdictNbsp: (() => { const t = document.querySelector('[data-hero-verdict]')?.textContent.trim() ?? '';
          return /\\u00a0\\S+\\.?$/.test(t) && t.includes('\\u00a0'); })(),
        verdictText: document.querySelector('[data-hero-verdict]')?.textContent.trim() ?? null };
    })()`);
    const mobile = v141.width < 1024;
    check("v1.4.1 hero one-liners mobile only", v141.oneCount === 3 && (mobile ? v141.oneVisible === 3 : v141.oneVisible === 0), JSON.stringify(v141));
    check("v1.4.1 feed title de-emphasised", v141.feedFs > 0 && v141.feedFs <= v141.coreFs, `feed ${v141.feedFs} core ${v141.coreFs}`);
    check("v1.4.1 no unnamed links, verdict orphan bound", v141.unnamed === 0 && v141.verdictNbsp, JSON.stringify(v141));
    // Hero stat tiles align on mobile (v1.13.7): same-row tiles share
    // top/bottom, value rows share a baseline row, bottom sections
    // pinned to the tile foot.
    const heroAlign = await ev(`(() => {
      const tiles = [...document.querySelectorAll('[data-hero-stat]')];
      return tiles.map(t => { const r = t.getBoundingClientRect();
        const v = t.querySelector('p')?.getBoundingClientRect();
        return { id: t.getAttribute('data-hero-stat'), top: Math.round(r.top), bottom: Math.round(r.bottom),
          valueTop: v ? Math.round(v.top) : null, width: innerWidth }; });
    })()`);
    if (heroAlign[0]?.width < 1024 && heroAlign.length === 4) {
      const row = (a, b) => Math.abs(a.top - b.top) <= 2 && Math.abs(a.bottom - b.bottom) <= 2
        && Math.abs(a.valueTop - b.valueTop) <= 2;
      check("v1.13.7: hero stat tiles align mobile",
        row(heroAlign[0], heroAlign[1]) && row(heroAlign[2], heroAlign[3]),
        JSON.stringify(heroAlign));
    }
  }

  async function flowShareCard() {
    await ev(`localStorage.removeItem("skipgc"); window.__gcEvents.length = 0`);
    await click({ selector: "button", textRe: "^share( it| &| the card)" }, "share card button");
    await waitFor(`function() { return !!document.querySelector('[role="dialog"][aria-modal="true"]'); }`,
      "share card dialog");
    const title = await ev(`document.querySelector('[role="dialog"] h2')?.innerText.trim() ?? null`);
    check("share modal title clear", /^(Ready to share the survival card\?|Down, not done)$/i.test(title ?? ""),
      `"${title}"`);
    await waitFor(`function() { const img = document.querySelector('[role="dialog"] img');
      return img && img.src.startsWith("blob:") && img.naturalWidth === 1080 && img.naturalHeight === 1350; }`,
      "share card PNG 1080x1350", 8000);
    const card = await ev(`(() => { const img = document.querySelector('[role="dialog"] img');
      const btns = [...document.querySelectorAll('[role="dialog"] button')]
        .map(b => ({ text: b.innerText.trim(), disabled: b.disabled }));
      return { alt: img?.alt ?? null, btns, events: [...window.__gcEvents] }; })()`);
    check("share card image drawn with alt text",
      /^Share card:/.test(card.alt ?? "") && /Opta survival chance/.test(card.alt ?? ""),
      card.alt);
    const shareHeadline = (card.alt ?? "").split(" Opta survival chance")[0];
    check("v1.13.16: share card fan voice, no round-live/provisional wording",
      !/round still live|cushion provisional|clear for now · provisional/i.test(card.alt ?? ""),
      card.alt);
    check("share card headline one exclamation, no duplicate live line",
      !/you're[\s\u00a0]next\./.test(shareHeadline)
        && (shareHeadline.match(/!/g) ?? []).length <= 1
        && (shareHeadline.match(/PUSB/gi) ?? []).length <= 1 && !/come on, City/i.test(shareHeadline)
        && (!/you're[\s\u00a0]next/.test(shareHeadline) || /you're[\s\u00a0]next!/.test(shareHeadline)),
      card.alt);
    check("share/save buttons enabled once drawn",
      card.btns.some((b) => /^share it$/i.test(b.text) && !b.disabled)
        && card.btns.some((b) => /^save it$/i.test(b.text) && !b.disabled),
      card.btns.map((b) => `${b.text}${b.disabled ? " (disabled)" : ""}`).join(", "));
    const xModal = await ev(`document.querySelector('[role="dialog"] a[href^="https://x.com/skybluesurvival"]')?.href ?? null`);
    check("v1.5.8: X follow link footer + share modal (modal)",
      /utm_medium=share/.test(xModal ?? ""), xModal ?? "missing");
    const kofiModal = await ev(`document.querySelector('[role="dialog"] a[href="https://ko-fi.com/skybluesurvival"]')?.innerText.trim() ?? null`);
    check("v1.18.0: Ko-fi link on share card screen",
      /built by a city fan — chip in for hosting costs/i.test(kofiModal ?? ""), kofiModal ?? "missing");
    check("share-card-open analytics event fired", card.events.includes("share-card-open"),
      card.events.join(", ") || "none");
    await click({ selector: '[role="dialog"] button', textRe: "^save it$" }, "share card Save it");
    await waitFor(`function() { return /Saved\\. Now drop it in the group chat\\./.test(document.querySelector('[role="dialog"]')?.innerText ?? ""); }`,
      "share card saved status");
    const afterSave = await ev(`[...window.__gcEvents]`);
    check("share card download reports saved + event",
      afterSave.includes("share-card-download"), afterSave.join(", "));
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await waitFor(`function() { return !document.querySelector('[role="dialog"]'); }`,
      "share dialog closes on Escape");
    check("share dialog closes on Escape", true, "dialog gone");
    // skipgc must suppress custom events, not just pageviews.
    await ev(`localStorage.setItem("skipgc", "t"); window.__gcEvents.length = 0`);
    await click({ selector: "button", textRe: "^share( it| &| the card)" }, "share card button (opted out)");
    await waitFor(`function() { return !!document.querySelector('[role="dialog"]'); }`,
      "share dialog reopened while opted out");
    await sleep(300);
    const suppressed = await ev(`[...window.__gcEvents]`);
    check("skipgc suppresses share-card analytics", suppressed.length === 0,
      suppressed.join(", ") || "no events");
    await click({ selector: '[role="dialog"] button', ariaEquals: "Close share card" }, "close share card");
    await waitFor(`function() { return !document.querySelector('[role="dialog"]'); }`,
      "share dialog closed via button");
    await ev(`localStorage.removeItem("skipgc")`);
  }

  async function flowWhatsNew() {
    await cdp.send("Page.navigate", { url: new URL("whats-new.html", baseUrl).href });
    await waitFor(`function() { return document.querySelectorAll('.card h2').length >= 8; }`,
      "what's new cards", 8000);
    const wn = await ev(`(() => {
      const cards = [...document.querySelectorAll('.card')];
      return {
        cards: cards.length,
        titles: cards.map(c => { const h = c.querySelector('h2'); const cs = getComputedStyle(h);
          return { text: h.innerText.trim(), height: h.getBoundingClientRect().height,
            fontSize: parseFloat(cs.fontSize), nowrap: cs.whiteSpace,
            overflow: h.scrollWidth - h.clientWidth }; }),
        siteVersion: document.querySelector('[data-site-version]')?.innerText.trim() ?? null,
        bullets: cards.map(c => c.querySelectorAll('ul > li').length),
        bodyParas: cards.map(c => c.querySelectorAll('p:not(.date)').length),
        docOverflow: document.documentElement.scrollWidth - innerWidth,
      };
    })()`);
    check("what's new titles never below body size, no overflow (UI17 #16)",
      wn.titles.every(t => t.fontSize >= 18 && t.overflow <= 1)
        && wn.docOverflow <= 1,
      wn.titles.map(t => `"${t.text}" ${Math.round(t.height)}/${Math.round(t.fontSize)}px ov=${t.overflow}`).join("; "));
    check("what's new version header is semver with date",
      /^Version \d+\.\d+\.\d+ · \d{1,2} \w+ \d{4}$/i.test(wn.siteVersion ?? ""),
      `"${wn.siteVersion}"`);
    check("what's new every card bulleted, no body paragraphs",
      wn.bullets.every(n => n >= 2) && wn.bodyParas.every(n => n === 0),
      `${wn.cards} cards, bullets=${wn.bullets.join("/")}, bodyParas=${wn.bodyParas.join("/")}`);
    await cdp.send("Page.navigate", { url: baseUrl });
    await waitFor(`function() { return /survival chance/i.test(document.body.innerText)
      && !!document.querySelector('[data-mood-strip]') && !document.querySelector('#chance'); }`,
      "return to homepage after what's new", 15000);
  }

  async function flowOptOut() {
    await ev(`localStorage.removeItem("skipgc"); scrollTo(0, document.body.scrollHeight)`);
    await click({ selector: 'a[href$="analytics-opt-out.html"]' }, "footer opt-out link");
    await waitFor(`function() { return location.pathname.endsWith("analytics-opt-out.html")
      && /this browser is excluded/i.test(document.body.innerText); }`,
      "opt-out page excluded status", 8000);
    const state = await ev(`({ flag: localStorage.getItem("skipgc"),
      status: document.querySelector('#status')?.innerText ?? null,
      toggle: document.querySelector('#toggle')?.innerText ?? null })`);
    check("opt-out page sets skipgc in real browser",
      state.flag === "t" && /excluded/i.test(state.status ?? ""),
      `flag=${state.flag}, "${state.status}", toggle "${state.toggle}"`);
    await click({ selector: "#toggle" }, "opt-out toggle back on");
    await waitFor(`function() { return localStorage.getItem("skipgc") === null
      && /currently counted/i.test(document.body.innerText); }`, "opt-out toggled off");
    check("opt-out toggle turns counting back on", true, "flag cleared");
    await click({ selector: "#toggle" }, "opt-out toggle exclude again");
    await waitFor(`function() { return localStorage.getItem("skipgc") === "t"; }`,
      "opt-out toggled on again");
    // Idempotent: revisiting must NOT flip it back off (the whole
    // point vs GoatCounter's #toggle-goatcounter link).
    await cdp.send("Page.navigate", { url: new URL("analytics-opt-out.html", baseUrl).href });
    await waitFor(`function() { return /this browser is excluded/i.test(document.body.innerText)
      && localStorage.getItem("skipgc") === "t"; }`, "opt-out idempotent on revisit", 8000);
    check("opt-out idempotent on revisit", true, "still excluded after reload");
    await ev(`localStorage.removeItem("skipgc")`);
    await cdp.send("Page.navigate", { url: baseUrl });
    await waitFor(`function() { return /survival chance/i.test(document.body.innerText)
      && !!document.querySelector('[data-mood-strip]') && !document.querySelector('#chance'); }`,
      "return to homepage after opt-out", 15000);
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
      ["scroll-spy nav", flowScrollSpy],
      ["transfer window v1.18.29", flowTransferWindow],
      ["stats sort v1.18.27", flowStatsSort],
      ["estimates", flowEstimates],
      ["mood", flowMood],
      ["latest tiles", () => flowTiles("latest", "Latest")],
      ["pundits tiles", () => flowTiles("pundits", "Pundits")],
      ["distribution", flowDistribution],
      ["batch v1.9.0", flowBatch190],
      ["simulator", flowSimulator],
      ["fixtures", flowFixtures],
      ["fixtures floating pill v1.12.0", flowFixturesFloating],
      ["wildcard", flowWildcard],
      ["today panels", flowTodayPanels],
      ["share card", flowShareCard],
      ["what's new", flowWhatsNew],
      ["analytics opt-out", flowOptOut],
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
