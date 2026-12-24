#!/usr/bin/env node
// Visual / formatting check for the Coventry City Survival Tracker.
//
// Headless-Chromium screenshots + layout metrics at PC, tablet and
// mobile widths, plus scripted interactions (fixture filters, nav
// scroll ends, tile paging, simulator, wildcard), console-error,
// accessibility-basics and contrast sampling. Writes screenshots, a
// contact-sheet report.html and report.json.
//
// Usage:
//   node scripts/visual-check.mjs [--quick] [--strict] [--out <dir>]
//                                 [--url <url>] [--update-baseline]
//   CHROME_PATH=/path/to/chrome node scripts/visual-check.mjs
//   STRICT_VISUAL=1 node scripts/visual-check.mjs --quick
//
// Browser discovery: $CHROME_PATH, ~/.cache/puppeteer,
// ~/workspace/.cache/browsers, /tmp/browsers, then system chromium /
// google-chrome. Install a free one with:
//   npx -y @puppeteer/browsers install chrome-headless-shell@stable \
//     --path ~/workspace/.cache/browsers
// (Point TMPDIR at workspace scratch if /tmp is small/full.)
//
// Exit codes: 0 = no serious issues, 1 = serious issue found
// (horizontal overflow, console error, broken interaction, clipped
// non-truncating text, raw JS leak, material baseline drift in
// strict mode), 2 = could not run (no browser). Warnings (small
// inline tap targets, contrast samples, minor/local baseline drift)
// never fail the run on their own.
//
// Baseline drift process: scripts/visual-baseline.json holds
// screenshot hashes + byte sizes from the last accepted look.
//   Local (default): drift only warns — eyeball the contact sheet
//     (visual-check-output/report.html); data.json refreshes change
//     percentages/dates and legitimately move pixels.
//   Strict (--strict or STRICT_VISUAL=1, used by the local publish
//     gate in scripts/publish.mjs): material drift FAILS the run.
//     Material = hash changed AND PNG byte size moved >1%. Strict is
//     deliberately NOT auto-enabled in CI: the baseline is captured
//     with real Archivo locally, GitHub runners fall back to DejaVu
//     and every screenshot legitimately moves 4-5% (seen 22 Dec 2026,
//     staging run #14). CI still fails on overflow/clipping/console/
//     interaction regressions; drift there warns. Minor
//     drift (hash only, <=1%) still just warns, even in strict mode.
//   Screenshots with no baseline entry (e.g. full-mode extras beyond
//   the quick set the baseline was captured with) warn, never fail.
//   A missing baseline file fails strict mode (drift check absent).
// After an intentional design change: eyeball the contact sheet,
// then --update-baseline and commit the new visual-baseline.json
// with the change. Never update the baseline to silence a drift
// warning you have not looked at.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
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
const UPDATE_BASELINE = args.includes("--update-baseline");
// Strict drift: explicit flag/env only (publish gate). Never auto in
// CI — cross-font PNG sizes differ by design, see header.
const STRICT_VISUAL = args.includes("--strict")
  || /^(1|true|yes)$/i.test(process.env.STRICT_VISUAL ?? "");
const MATERIAL_DRIFT = 0.025; // >2.5% PNG byte-size change = material (1% was flaky: same layout rasterises ±2%)
const OUT = argVal("--out", join(siteDir, "visual-check-output"));
const EXTERNAL_URL = argVal("--url", null);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- browser discovery ----------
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

// ---------- static server (with optional data.json override) ----------
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain", ".svg": "image/svg+xml" };
function serve(dataOverride) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (dataOverride && path.endsWith("/data.json")) {
        res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
        return res.end(JSON.stringify(dataOverride));
      }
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

// ---------- minimal CDP client ----------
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
  async eval(expression) {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text ?? "eval failed");
    return r.result?.result?.value;
  }
  async shot(file, clip) {
    const r = await this.send("Page.captureScreenshot", {
      format: "png", ...(clip ? { clip, captureBeyondViewport: true } : {}),
    });
    if (!r.result?.data) return null;
    const buf = Buffer.from(r.result.data, "base64");
    writeFileSync(join(OUT, file), buf);
    return { file, bytes: buf.length, sha256: createHash("sha256").update(buf).digest("hex").slice(0, 16) };
  }
}

const METRICS_JS = `(() => {
  const vw = innerWidth;
  const out = { vw, pageH: document.documentElement.scrollHeight,
    overflowX: [], clipped: [], smallTargets: [], tinyText: [], a11y: [], contrast: [] };
  const label = el => el.tagName.toLowerCase() + ' "' +
    (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 50) + '"';
  const inScroller = el => { let p = el.parentElement;
    while (p) { const cs = getComputedStyle(p);
      if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && p.scrollWidth > p.clientWidth) return true;
      p = p.parentElement; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || !r.width || !r.height) continue;
    if (el.classList?.contains('sr-only')) continue; // screen-reader-only by design
    if (!inScroller(el) && (r.right > vw + 1 || r.left < -1))
      out.overflowX.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right) });
    if (el.children.length === 0 && el.innerText?.trim()) {
      // Truncation by design (ellipsis + title tooltip) is not clipping.
      if (el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis' && !el.title)
        out.clipped.push({ el: label(el), scrollW: el.scrollWidth, clientW: el.clientWidth });
      if (parseFloat(cs.fontSize) < 11) out.tinyText.push({ el: label(el), fs: cs.fontSize });
    }
    if (el.matches('a,button,summary,[role=button],[role=switch],input,select') && r.height < 44)
      out.smallTargets.push({ el: label(el), w: Math.round(r.width), h: Math.round(r.height),
        inline: el.tagName === 'A' && cs.display === 'inline' });
  }
  // Accessibility basics
  if (!document.documentElement.lang) out.a11y.push('html has no lang');
  if (!document.title) out.a11y.push('no document title');
  const ids = [...document.querySelectorAll('[id]')].map(e => e.id);
  for (const id of new Set(ids)) if (ids.filter(x => x === id).length > 1) out.a11y.push('duplicate id: ' + id);
  for (const img of document.querySelectorAll('img'))
    if (!img.hasAttribute('alt')) out.a11y.push('img without alt: ' + (img.src || '').slice(-40));
  for (const b of document.querySelectorAll('button'))
    if (!((b.textContent || '').trim()) && !b.getAttribute('aria-label')) out.a11y.push('button without label');
  for (const a of document.querySelectorAll('a[href]')) {
    if (!((a.textContent || '').trim()) && !a.getAttribute('aria-label') && !a.getAttribute('aria-labelledby')) out.a11y.push('link without text: ' + (a.getAttribute('href')||'').slice(0,80));
    if (/^\\s*(javascript|data):/i.test(a.getAttribute('href'))) out.a11y.push('unsafe href scheme: ' + a.getAttribute('href').slice(0, 30));
    if (a.target === '_blank' && !/noreferrer|noopener/.test(a.rel)) out.a11y.push('target=_blank without rel: ' + a.href.slice(0, 60));
  }
  const heads = [...document.querySelectorAll('h1,h2,h3')].map(h => +h.tagName[1]);
  if (heads.filter(h => h === 1).length !== 1) out.a11y.push('expected exactly one h1, found ' + heads.filter(h => h === 1).length);
  // Contrast sample: solid-background ancestors only (gradients skipped)
  const lum = rgb => { const [r, g, b] = rgb.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const parse = s => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null;
    const p = m[1].split(',').map(Number); return { rgb: p.slice(0, 3), a: p.length === 4 ? p[3] : 1 }; };
  const composite = (fg, bg) => fg.rgb.map((v, i) => v * fg.a + bg[i] * (1 - fg.a));
  let sampled = 0;
  for (const el of document.querySelectorAll('p,span,li,td,th,a,button,h2,h3')) {
    if (sampled > 400) break;
    if (!el.innerText?.trim() || el.children.length) continue;
    const cs = getComputedStyle(el); const fgC = parse(cs.color); if (!fgC) continue;
    let bg = [5, 24, 43]; const layers = []; let p = el;
    while (p) { const c = parse(getComputedStyle(p).backgroundColor);
      if (c && c.a > 0) layers.push(c); if (c && c.a >= 0.99) break; p = p.parentElement; }
    for (const layer of layers.reverse()) bg = composite(layer, bg);
    const fg = composite(fgC, bg);
    sampled++;
    const ratio = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
    const large = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5))
      out.contrast.push({ el: label(el), ratio: +ratio.toFixed(2), fs: cs.fontSize });
  }
  const fr = document.querySelector('#fixtures .filter-scroll');
  out.fixtureRow = fr ? { scrollW: fr.scrollWidth, clientW: fr.clientWidth } : null;
  // Title + filter pebbles must share one row on PC (Latest/Pundits)
  out.titleFilterRows = {};
  for (const id of ['latest','pundits']) {
    const sec = document.querySelector('#' + id);
    const h = sec?.querySelector('h2')?.getBoundingClientRect();
    const g = sec?.querySelector('[role=group]')?.getBoundingClientRect();
    if (h && g) out.titleFilterRows[id] = {
      sameRow: g.top < h.bottom - 4 && g.bottom > h.top + 4 && g.left > h.left,
      titleTop: Math.round(h.top), groupTop: Math.round(g.top),
      titleRight: Math.round(h.right), groupLeft: Math.round(g.left), groupRight: Math.round(g.right),
    };
  }
  out.sections = [...document.querySelectorAll('section[id]')].map(s => s.id);
  out.swingLines = [...document.querySelectorAll('#fixtures p')].filter(e => /^Swing/.test(e.innerText.trim()))
    .map(e => Math.round(e.getBoundingClientRect().height));
  // Fixture card readability floor (Kevin: date/odds/swing/xPts too
  // hard to read): computed sizes + no clipped one-line PC rows.
  const fxSize = sel => [...document.querySelectorAll(sel)]
    .map(e => parseFloat(getComputedStyle(e).fontSize));
  out.fixtureText = {
    date: Math.min(...fxSize('[data-fixture-date]')),
    odds: Math.min(...fxSize('[data-fixture-odds]')),
    swing: Math.min(...fxSize('[data-fixture-swing]')),
    xptsLabel: Math.min(...fxSize('[data-fixture-xpts-label]')),
    xptsValue: Math.min(...fxSize('[data-fixture-xpts-value]')),
    clippedLines: [...document.querySelectorAll('[data-fixture-odds],[data-fixture-swing]')]
      .filter(e => e.scrollWidth > e.clientWidth + 2)
      .map(e => ({ el: label(e), scrollW: e.scrollWidth, clientW: e.clientWidth })),
    // Swing significance label (Big/Huge/Season-defining) must stand
    // out: extra-bold, heat-coloured per label.
    swingLabels: (() => {
      const els = [...document.querySelectorAll('[data-fixture-swing-label]')];
      return {
        count: els.length,
        minWeight: els.length ? Math.min(...els.map(e => parseInt(getComputedStyle(e).fontWeight) || 0)) : 0,
        colours: [...new Set(els.map(e => e.innerText.trim() + '=' + getComputedStyle(e).color))].sort(),
      };
    })(),
    // Six-pointer tag must wrap as one unit: SVG stars either side
    // (UI17 #15), nowrap, single line box.
    sixPointerLabels: [...document.querySelectorAll('[data-fixture-six-pointer]')]
      .map(e => ({ text: e.innerText.trim(), whiteSpace: getComputedStyle(e).whiteSpace,
        rects: e.getClientRects().length, icons: e.querySelectorAll('[data-inline-icon]').length,
        height: Math.round(e.getBoundingClientRect().height) })),
  };
  out.rawJsLeak = /function\\s*\\(|=>\\s*\\{|const\\s+\\w+\\s*=/.test(document.querySelector('[data-app-root]')?.innerText ?? '');
  out.cookies = document.cookie;
  out.analyticsEvents = window.__gcEvents ?? [];
  const dd = a => [...new Map(a.map(x => [JSON.stringify(x), x])).values()];
  out.overflowX = dd(out.overflowX).slice(0, 30); out.clipped = dd(out.clipped).slice(0, 30);
  out.smallTargets = dd(out.smallTargets).slice(0, 40); out.tinyText = dd(out.tinyText).slice(0, 20);
  out.a11y = [...new Set(out.a11y)].slice(0, 30); out.contrast = dd(out.contrast).slice(0, 20);
  return out;
})()`;

const INTERACTIONS_JS = `(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const res = {};
  const btn = text => [...document.querySelectorAll('button')].find(b => b.innerText.trim().toLowerCase().startsWith(text.toLowerCase()));
  const fixtureBtns = () => [...document.querySelectorAll('#fixtures button')].map(b => b.innerText.trim());
  // Fixture filters: empty difficulty must not collapse counts to zero,
  // Reset must be visible without scrolling the row.
  btn('1 Banker')?.click(); await sleep(150);
  res.afterBanker = fixtureBtns();
  const reset = [...document.querySelectorAll('#fixtures button')].find(b => b.innerText.trim().toLowerCase() === 'reset');
  if (reset) { const r = reset.getBoundingClientRect();
    res.resetVisible = r.left >= 0 && r.right <= innerWidth && r.width > 0; }
  // Filtered state: whole pill row incl. Free hit + Reset must fit on PC
  const frEl = document.querySelector('#fixtures .filter-scroll');
  const freeHit = [...document.querySelectorAll('#fixtures button')].find(b => /free hit/i.test(b.innerText));
  if (frEl && freeHit && reset) {
    const frR = frEl.getBoundingClientRect(), fhR = freeHit.getBoundingClientRect(), rsR = reset.getBoundingClientRect();
    res.fixtureRowFiltered = { scrollW: frEl.scrollWidth, clientW: frEl.clientWidth,
      freeHitRight: Math.round(fhR.right), rowRight: Math.round(frR.right),
      resetRight: Math.round(rsR.right), innerWidth };
  }
  res.showingAfterBanker = document.querySelector('#fixtures')?.textContent.match(/Showing \d+ of \d+/)?.[0];
  res.emptyState = /No fixtures match/.test(document.querySelector('#fixtures')?.innerText ?? '');
  reset?.click(); await sleep(150);
  res.afterReset = fixtureBtns();
  btn('★ Six-pointers')?.click(); await sleep(100);
  btn('3 Scrap')?.click(); await sleep(150);
  res.showingSixScrap = document.querySelector('#fixtures')?.textContent.match(/Showing \d+ of \d+/)?.[0];
  [...document.querySelectorAll('#fixtures button')].find(b => b.innerText.trim().toLowerCase() === 'reset')?.click(); await sleep(100);
  // Nav scroll ends reachable
  const nav = document.querySelector('.sticky-nav');
  if (nav) {
    nav.scrollLeft = nav.scrollWidth; await sleep(100);
    const links = nav.querySelectorAll('a');
    const last = links[links.length - 1].getBoundingClientRect();
    const navR = nav.getBoundingClientRect();
    res.navLastReachable = last.right <= navR.right + 2 && last.left >= navR.left - 2;
    nav.scrollLeft = 0; await sleep(100);
    const first = links[0].getBoundingClientRect();
    res.navFirstReachable = first.left >= navR.left - 2;
    res.navScrollable = nav.scrollWidth > nav.clientWidth;
  }
  // Tile paging counts
  res.punditTiles = document.querySelectorAll('#pundits ol > li').length;
  res.latestTiles = document.querySelectorAll('#latest ol > li').length;
  // Estimate tab, simulator pick, wildcard switch
  res.estimateChanged = !document.querySelector('#chance') && !!document.querySelector('[data-mood-strip]');
  // Simulations run in a Web Worker: wait for the baseline figure to
  // land (placeholder is ––.–%), pick, then poll for the new figure.
  const simPct = () => document.querySelector('#simulator')?.innerText.match(/\\d+\\.\\d+%/)?.[0];
  for (let i = 0; i < 80 && !simPct(); i++) await sleep(100);
  const simBefore = simPct();
  document.querySelector('#simulator [aria-label*="Win against"]')?.click();
  res.simulatorChanged = false;
  for (let i = 0; i < 80; i++) { await sleep(100); if (simPct() && simPct() !== simBefore) { res.simulatorChanged = true; break; } }
  const sw = document.querySelector('#wildcard [role=switch]');
  const swBefore = sw?.getAttribute('aria-checked');
  sw?.click(); await sleep(150);
  res.wildcardToggled = sw?.getAttribute('aria-checked') !== swBefore;
  sw?.click(); await sleep(100);
  const moodBtns = [...document.querySelectorAll('[data-mood-strip] button')];
  res.moodButtons = moodBtns.length;
  const moodSummaryEl = [document.querySelector('[data-mood-strip] [aria-live]')].find(e => /safe/i.test(e.innerText));
  const moodSummaryBefore = moodSummaryEl?.innerText;
  moodBtns[0]?.click();
  res.moodSelectedPressed = false; res.moodSummaryChanged = false;
  for (let i = 0; i < 30; i++) { await sleep(100);
    res.moodSelectedPressed = moodBtns[0]?.getAttribute('aria-pressed') === 'true';
    res.moodSummaryChanged = !!moodSummaryBefore && moodSummaryEl.innerText !== moodSummaryBefore;
    if (res.moodSelectedPressed && res.moodSummaryChanged) break; }
  moodBtns[moodBtns.length - 1]?.click(); await sleep(150);
  res.analyticsEvents = window.__gcEvents ?? [];
  return res;
})()`;

async function main() {
  const chromePath = findChrome();
  if (!chromePath) {
    console.error("FAIL: no headless Chromium found. Install free:\n" +
      "  npx -y @puppeteer/browsers install chrome-headless-shell@stable --path ~/workspace/.cache/browsers\n" +
      "or set CHROME_PATH.");
    process.exit(2);
  }
  const mainServer = EXTERNAL_URL ? null : await serve(null);
  const baseUrl = EXTERNAL_URL ?? mainServer.url;
  const profile = join(OUT, `.profile-${process.pid}`);
  const chrome = spawn(chromePath, [
    "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let wsUrl = null;
  chrome.stderr.on("data", (d) => {
    const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) wsUrl = m[1];
  });
  for (let i = 0; i < 300 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) { console.error("FAIL: Chromium did not start"); chrome.kill(); process.exit(2); }
  // Browser-level socket -> create target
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
  // Real fonts: Google Fonts (Archivo) stays allowed so screenshots
  // show the type users see; only analytics is blocked. A separate
  // DejaVu worst-case metrics pass (below) keeps layout honest when
  // Archivo is missing, as on GitHub runners without network fonts.
  await cdp.send("Network.setBlockedURLs", { urls: ["*gc.zgo.at*"] });
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__gcEvents = [];
    window.goatcounter = { count: (o) => window.__gcEvents.push(o.path) };
  `});

  const viewports = QUICK
    ? [{ name: "pc-1440", w: 1440, h: 900 }, { name: "tablet-834", w: 834, h: 1112 }, { name: "mobile-390", w: 390, h: 844 }]
    : [{ name: "pc-1440", w: 1440, h: 900 }, { name: "laptop-1280", w: 1280, h: 800 },
       { name: "tablet-1024", w: 1024, h: 768 }, { name: "tablet-834", w: 834, h: 1112 },
       { name: "mobile-390", w: 390, h: 844 }, { name: "mobile-360", w: 360, h: 740 }];
  const report = { when: new Date().toISOString(), chrome: chromePath, url: baseUrl, viewports: {}, serious: [], warnings: [] };
  const shots = [];

  async function load(url, vp) {
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.w < 600,
    });
    cdp.events.length = 0;
    await cdp.send("Page.navigate", { url });
    for (let i = 0; i < 80; i++) {
      await sleep(120);
      const ready = await cdp.eval(`/survival chance/i.test(document.body.innerText)`).catch(() => false);
      if (ready) break;
    }
    // Wait for the real display font before measuring/screenshotting.
    await cdp.eval(`Promise.all([500,600,700,800,900].map(w => document.fonts.load(w + ' 32px Archivo'))).then(() => document.fonts.ready).then(() => true)`).catch(() => {});
    // Wait for worker simulations to land: screenshots taken with
    // ––.–% placeholders drift non-deterministically vs baseline.
    for (let i = 0; i < 80; i++) {
      const busy = await cdp.eval(`document.body.innerText.includes('––') || !!document.querySelector('[aria-busy="true"]')`).catch(() => false);
      if (!busy) break;
      await sleep(100);
    }
    // Layout must be stable before screenshots: a late font swap can
    // change one wrapped line and make baseline drift flaky.
    let lastH = -1, stable = 0;
    for (let i = 0; i < 30 && stable < 3; i++) {
      const h = await cdp.eval(`document.documentElement.scrollHeight`).catch(() => -1);
      stable = h === lastH ? stable + 1 : 0;
      lastH = h;
      await sleep(100);
    }
  }
  const consoleErrors = () => cdp.events
    .filter((e) => (e.method === "Runtime.consoleAPICalled" && e.params.type === "error")
      || e.method === "Runtime.exceptionThrown"
      || (e.method === "Log.entryAdded" && e.params.entry.level === "error"
        && !/favicon|goatcounter|gc\.zgo|ERR_TUNNEL|ERR_NAME_NOT_RESOLVED|Failed to load resource/.test(e.params.entry.text ?? "")))
    .map((e) => e.params.entry?.text ?? e.params.exceptionDetails?.text
      ?? e.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "console error");

  for (const vp of viewports) {
    await load(baseUrl, vp);
    const metrics = await cdp.eval(METRICS_JS);
    const errors = consoleErrors();
    // Fixtures section screenshot (the filter row that started this)
    let fixShot = null;
    if (vp.name === "pc-1440" || vp.name === "mobile-390" || vp.name === "tablet-834") {
      await cdp.eval(`document.querySelector('#fixtures')?.scrollIntoView()`);
      await sleep(250);
      fixShot = await cdp.shot(`${vp.name}-fixtures.png`);
    }
    await cdp.eval(`scrollTo(0,0)`); await sleep(200);
    const topShot = await cdp.shot(`${vp.name}-top.png`);
    let fullShot = null;
    if (!QUICK && (vp.name === "pc-1440" || vp.name === "mobile-390")) {
      fullShot = await cdp.shot(`${vp.name}-full.png`,
        { x: 0, y: 0, width: vp.w, height: Math.min(metrics.pageH, 16000), scale: vp.w > 800 ? 0.5 : 1 });
    }
    shots.push(...[topShot, fixShot, fullShot].filter(Boolean));
    // Interactions after screenshots: expanding tiles/filters must not
    // leak state into baseline images (that made drift flaky).
    const interactions = (vp.name === "pc-1440" || vp.name === "mobile-390")
      ? await cdp.eval(INTERACTIONS_JS) : null;
    // Keyboard: Tab from top must reach a visible focusable element.
    let keyboard = null;
    if (vp.name === "pc-1440") {
      await cdp.eval(`document.body.focus(); scrollTo(0,0)`);
      for (let i = 0; i < 3; i++)
        await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
      keyboard = await cdp.eval(`(() => { const el = document.activeElement;
        return { tag: el?.tagName, text: (el?.innerText || el?.getAttribute?.("aria-label") || "").slice(0, 40),
          outline: el ? getComputedStyle(el).outlineStyle : null }; })()`);
      if (!keyboard || keyboard.tag === "BODY") report.warnings.push("pc-1440: Tab did not reach a focusable element");
    }
    const fontLoaded = await cdp.eval(`document.fonts.check('900 32px Archivo')`).catch(() => false);
    if (!fontLoaded) report.warnings.push(`${vp.name}: Archivo did not load — screenshots use fallback fonts`);
    // Worst-case fallback pass: wide DejaVu Sans (GitHub runner
    // fallback) must not overflow/clip either. Metrics only, after
    // the real-font screenshots above.
    await cdp.eval(`(() => { const st = document.createElement('style');
      st.textContent = '* { font-family: "DejaVu Sans", sans-serif !important; }';
      document.head.appendChild(st); })()`);
    await sleep(250);
    const fallbackMetrics = await cdp.eval(METRICS_JS);
    if (fallbackMetrics.overflowX.length)
      report.serious.push(`${vp.name} (DejaVu fallback): horizontal overflow ${JSON.stringify(fallbackMetrics.overflowX.slice(0, 3))}`);
    if (fallbackMetrics.clipped.length)
      report.serious.push(`${vp.name} (DejaVu fallback): clipped text ${JSON.stringify(fallbackMetrics.clipped.slice(0, 3))}`);
    report.viewports[vp.name] = { metrics, fontLoaded, fallbackOverflow: fallbackMetrics.overflowX.length,
      fallbackClipped: fallbackMetrics.clipped.length, consoleErrors: errors, interactions, keyboard };
    if (metrics.overflowX.length) report.serious.push(`${vp.name}: horizontal overflow ${JSON.stringify(metrics.overflowX.slice(0, 3))}`);
    if (metrics.clipped.length) report.serious.push(`${vp.name}: clipped text ${JSON.stringify(metrics.clipped.slice(0, 3))}`);
    if (metrics.rawJsLeak) report.serious.push(`${vp.name}: raw JS visible in page`);
    // Fixture filter row must fit whole on PC (Free hit not cut off);
    // below that it scrolls sideways by design.
    // Filter grids run until xl (tablet title+filters cannot share
    // a row at 1024 with current counts); same-row required 1280+.
    // v1.5.0: Latest has 8 filters — own row under title by design.
    if (vp.w >= 1280) for (const [id, r] of Object.entries(metrics.titleFilterRows ?? {}).filter(([id]) => id !== "latest"))
      if (!r.sameRow) report.serious.push(`${vp.name}: #${id} filters not on title row ${JSON.stringify(r)}`);
    if (vp.w >= 1024 && (metrics.swingLines ?? []).some(h => h > 26))
      report.serious.push(`${vp.name}: fixture swing line wraps (${metrics.swingLines.join(",")})`);
    { const ft = metrics.fixtureText; const lineFloor = vp.w >= 1024 && vp.w < 1280 ? 14 : 15;
      if (ft && (ft.date < 15 || ft.odds < lineFloor || ft.swing < lineFloor || ft.xptsLabel < 14 || ft.xptsValue < 18))
        report.serious.push(`${vp.name}: fixture card text below readability floor ${JSON.stringify(ft)}`);
      if (vp.w >= 1024 && ft?.clippedLines?.length)
        report.serious.push(`${vp.name}: fixture odds/swing line clipped ${JSON.stringify(ft.clippedLines.slice(0, 3))}`);
      const sl = ft?.swingLabels;
      if (sl && sl.count && (sl.minWeight < 800 || new Set(sl.colours.map(c => c.split('=')[1])).size < Math.min(3, new Set(sl.colours.map(c => c.split('=')[0])).size)))
        report.serious.push(`${vp.name}: swing significance label not bold/heat-coloured ${JSON.stringify(sl)}`);
      const sp = ft?.sixPointerLabels ?? [];
      if (sp.some(l => l.text !== 'Six-pointer' || l.icons !== 2 || l.whiteSpace !== 'nowrap' || l.rects !== 1))
        report.serious.push(`${vp.name}: six-pointer tag split/wrong ${JSON.stringify(sp.slice(0, 3))}`); }
    if (vp.w >= 1280 && metrics.fixtureRow && metrics.fixtureRow.scrollW > metrics.fixtureRow.clientW + 2)
      report.serious.push(`${vp.name}: fixture filter row overflows (${metrics.fixtureRow.scrollW} > ${metrics.fixtureRow.clientW})`);
    if (errors.length) report.serious.push(`${vp.name}: console errors ${errors.slice(0, 3).join(" | ")}`);
    if (metrics.a11y.length) report.warnings.push(`${vp.name}: a11y ${metrics.a11y.slice(0, 5).join("; ")}`);
    if (metrics.contrast.length) report.warnings.push(`${vp.name}: contrast samples below AA ${JSON.stringify(metrics.contrast.slice(0, 3))}`);
    const small = metrics.smallTargets.filter((t) => t.h < 40);
    if (small.length) report.warnings.push(`${vp.name}: ${small.length} tap targets under 40px (inline links excepted by WCAG): ${small.slice(0, 3).map((t) => t.el + " " + t.h + "px").join(", ")}`);
    if (metrics.tinyText.length) report.warnings.push(`${vp.name}: text under 11px ${JSON.stringify(metrics.tinyText.slice(0, 3))}`);
    if (interactions) {
      const allBtn = interactions.afterBanker?.find((t) => t.startsWith("All"));
      if (allBtn && !/·\s*22$/.test(allBtn) && !/·\s*\d{2}$/.test(allBtn))
        report.serious.push(`${vp.name}: fixture counts collapsed after Banker (${interactions.afterBanker.join(", ")})`);
      if (interactions.resetVisible === false) report.serious.push(`${vp.name}: fixture Reset not visible without scrolling`);
      if (vp.w >= 1024 && interactions.fixtureRowFiltered) {
        const f = interactions.fixtureRowFiltered;
        if (f.scrollW > f.clientW + 2 || f.freeHitRight > f.rowRight + 2 || f.resetRight > f.innerWidth)
          report.serious.push(`${vp.name}: fixture row + Reset does not fit filtered ${JSON.stringify(f)}`);
      }
      if (interactions.navLastReachable === false || interactions.navFirstReachable === false)
        report.serious.push(`${vp.name}: nav ends not scroll-reachable`);
      const tileCap = vp.w < 768 ? 4 : 9;
      for (const k of ["latestTiles", "punditTiles"])
        if (interactions[k] > tileCap)
          report.serious.push(`${vp.name}: ${k} ${interactions[k]} exceeds default cap ${tileCap}`);
      if (interactions.moodButtons > 0 && (interactions.moodSelectedPressed === false || interactions.moodSummaryChanged === false))
        report.serious.push(`${vp.name}: mood snapshot button did not update selection/summary`);
      for (const k of ["estimateChanged", "simulatorChanged", "wildcardToggled"])
        if (interactions[k] === false) report.serious.push(`${vp.name}: interaction ${k} had no effect`);
    }
    console.log(`${vp.name}: pageH ${metrics.pageH}, overflow ${metrics.overflowX.length}, clipped ${metrics.clipped.length}, console ${errors.length}, a11y ${metrics.a11y.length}, Archivo ${fontLoaded}, latestTiles ${interactions?.latestTiles ?? "-"}`);
  }

  // Data states: stale banner, empty sections, large caps (mobile)
  if (!EXTERNAL_URL && !QUICK) {
    const data = JSON.parse(readFileSync(join(siteDir, "data.json"), "utf8"));
    const states = {
      stale: structuredClone(data),
      empty: structuredClone(data),
      large: structuredClone(data),
    };
    states.stale.snapshot.asOf = "1 December 2026";
    states.stale.status = { ...states.stale.status, error: "simulated refresh failure", asOf: "2026-12-01T00:00:00Z" };
    states.empty.snapshot.pundits = []; states.empty.snapshot.updates = []; states.empty.snapshot.tracker = []; states.empty.snapshot.latest = [];
    const pundit = data.snapshot.pundits?.[0];
    if (pundit) states.large.snapshot.pundits = Array.from({ length: 100 }, (_, i) =>
      ({ ...pundit, pundit: `${pundit.pundit} ${i + 1}`, sortDate: `2026-12-${String(1 + (i % 22)).padStart(2, "0")}` }));
    report.states = {};
    for (const [name, override] of Object.entries(states)) {
      const srv = await serve(override);
      await load(srv.url, { w: 390, h: 844 });
      const check = await cdp.eval(`({
        staleBanner: /may be stale/.test(document.body.innerText),
        emptyPundits: /No pundit takes tracked yet/.test(document.body.innerText),
        punditTiles: document.querySelectorAll('#pundits ol > li').length,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      })`);
      await cdp.shot(`state-${name}-mobile.png`);
      report.states[name] = check;
      if (name === "stale" && !check.staleBanner) report.serious.push("stale state: banner missing");
      if (name === "empty" && !check.emptyPundits) report.serious.push("empty state: pundit empty message missing");
      if (name === "large" && check.punditTiles !== 4) report.serious.push(`large state: mobile pundit tiles ${check.punditTiles}, expected 4 default`);
      if (check.overflow) report.serious.push(`state ${name}: horizontal overflow`);
      srv.server.close();
      console.log(`state ${name}:`, JSON.stringify(check));
    }
  }

  // Baseline drift: warn locally, fail on material drift in strict
  // mode (STRICT_VISUAL=1 / --strict). See header for process.
  const baselinePath = join(here, "visual-baseline.json");
  // Full-page captures are for eyeballing only: their PNG size varies
  // run to run (gradient/animation rasterisation) and made strict
  // drift flaky. Top + fixtures shots are the baseline.
  const current = Object.fromEntries(shots.filter((s) => !s.file.endsWith("-full.png")).map((s) => [s.file, { sha256: s.sha256, bytes: s.bytes }]));
  report.strictVisual = STRICT_VISUAL;
  report.baselineDrift = [];
  if (UPDATE_BASELINE) {
    writeFileSync(baselinePath, JSON.stringify(current, null, 1) + "\n");
    console.log("baseline updated:", Object.keys(current).length, "screenshots");
  } else if (!existsSync(baselinePath)) {
    const msg = "visual baseline missing (scripts/visual-baseline.json) — drift check cannot run; capture one with --update-baseline after eyeballing the contact sheet";
    if (STRICT_VISUAL) report.serious.push(msg); else report.warnings.push(msg);
  } else {
    const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
    for (const [file, cur] of Object.entries(current)) {
      const base = baseline[file];
      if (!base) {
        report.warnings.push(`no baseline entry for ${file} — not drift-checked (full-mode extras warn only; --update-baseline in the same mode to capture)`);
        continue;
      }
      if (base.sha256 === cur.sha256) continue;
      const drift = Math.abs(cur.bytes - base.bytes) / Math.max(1, base.bytes);
      const material = drift > MATERIAL_DRIFT;
      report.baselineDrift.push({ file, sizeChangePct: +(drift * 100).toFixed(2), material });
      const pct = `${(drift * 100).toFixed(1)}% size change`;
      if (material && STRICT_VISUAL)
        report.serious.push(`baseline drift ${file}: ${pct} (strict visual: material drift >2.5% fails) — eyeball contact sheet; if intentional, --update-baseline and commit visual-baseline.json with the change`);
      else if (material)
        report.warnings.push(`baseline drift ${file}: ${pct} (material; would FAIL in strict publish gate) — eyeball contact sheet, --update-baseline if intentional`);
      else
        report.warnings.push(`baseline drift ${file}: ${pct} (minor, within 2.5% — font/AA/data noise) — eyeball contact sheet, --update-baseline if intentional`);
    }
    console.log(`baseline drift: ${report.baselineDrift.length} screenshot(s) changed, ` +
      `${report.baselineDrift.filter((d) => d.material).length} material, strict=${STRICT_VISUAL}`);
  }
  report.screenshots = shots;
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 1));
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  writeFileSync(join(OUT, "report.html"), `<!doctype html><meta charset="utf-8">
<title>Visual check — Sky Blue Survival</title>
<body style="font-family:system-ui;background:#05182b;color:#fff;padding:1rem">
<h1>Visual check ${esc(report.when)}</h1>
<p>Serious: ${report.serious.length} · Warnings: ${report.warnings.length}</p>
${report.serious.map((s) => `<p style="color:#f0938d">SERIOUS ${esc(s)}</p>`).join("")}
${report.warnings.map((s) => `<p style="color:#f0c06a">WARN ${esc(s)}</p>`).join("")}
${shots.map((s) => `<figure><figcaption>${esc(s.file)}</figcaption><img src="data:image/png;base64,${readFileSync(join(OUT, s.file)).toString("base64")}" style="max-width:100%;border:1px solid #2a4a6a"></figure>`).join("")}
</body>`);
  ws.close(); browserWs.close(); chrome.kill(); mainServer?.server.close();
  console.log(`\nSerious: ${report.serious.length}, warnings: ${report.warnings.length}`);
  report.serious.forEach((s) => {
    console.log("SERIOUS:", s);
    // Surface the exact failure as a GitHub Actions annotation so a
    // red CI run is diagnosable without opening the full log.
    if (process.env.GITHUB_ACTIONS)
      console.log(`::error title=Visual check::${s.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")}`);
  });
  report.warnings.forEach((s) => console.log("WARN:", s));
  console.log("Report:", join(OUT, "report.html"));
  process.exit(report.serious.length ? 1 : 0);
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(2); });
