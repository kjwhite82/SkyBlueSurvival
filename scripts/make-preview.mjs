#!/usr/bin/env node
// Build a single-file preview of the tracker for sharing in places with
// no sibling files (e.g. a Muse artifact): CSS, JS, badge and the
// data.json snapshot are all inlined into one HTML file.
//
// The snapshot is embedded as window.__DATA__; src/api.ts falls back to
// it when fetching ./data.json fails (which it always does in an
// artifact — there is no data.json next to the preview). Without the
// embed the preview renders "Couldn't load the tracker data."
//
// Usage:
//   bun run build                       # refresh assets/ + index.html first
//   node scripts/make-preview.mjs [output.html]
//   bun run preview -- [output.html]
//
// Default output: ~/workspace/your_files/sky-blue-survival-preview.html
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const siteDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = process.argv[2]
  ?? join(homedir(), "workspace", "your_files", "sky-blue-survival-preview.html");

const read = (f) => readFileSync(join(siteDir, f), "utf8");
let html = read("index.html");
const css = read("assets/app.css");
const data = JSON.parse(read("data.json"));
if (!data?.snapshot || !Array.isArray(data.snapshot.table))
  throw new Error("data.json is not a snapshot — refusing to embed it");

// Badge as a data URI so the preview needs no assets/ folder. The bundle
// references it as ./assets/badge.png (../ on staging); rewrite both.
const badge = "data:image/png;base64,"
  + readFileSync(join(siteDir, "assets/badge.png")).toString("base64");
const badge160 = "data:image/webp;base64,"
  + readFileSync(join(siteDir, "assets/badge-160.webp")).toString("base64");
const badge352 = "data:image/webp;base64,"
  + readFileSync(join(siteDir, "assets/badge-352.webp")).toString("base64");
const js = read("assets/app.js")
  .replaceAll("./assets/badge.png", badge)
  .replaceAll("../assets/badge.png", badge)
  // Hero WebP variants (v1.5.8): preview has no assets/, inline them.
  .replaceAll("./assets/badge-160.webp", badge160)
  .replaceAll("./assets/badge-352.webp", badge352)
  .replaceAll("../assets/badge-160.webp", badge160)
  .replaceAll("../assets/badge-352.webp", badge352);

// Escape anything that would close the host tag early. In JS/JSON string
// contexts "<\/script" is equivalent to "</script>".
const inlineJs = (code) => code.replace(/<\/script/gi, "<\\/script");
const embedded = inlineJs(JSON.stringify(data))
  .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

html = html
  // Inline stylesheet (drop the external link).
  .replace(/<link rel="stylesheet" href="\.\/assets\/app\.css[^"]*" \/>/,
    () => `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>`)
  // Favicons/manifest: tiny inline SVG (the full badge is already embedded
  // once in the JS bundle; embedding it again here would bloat the preview,
  // and a preview has no sibling icon files or manifest to point at).
  .replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*\/>\n?/g, "")
  .replace(/<meta name="apple-mobile-web-app-title"[^>]*\/>/,
    `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%236cb4e4'/%3E%3C/svg%3E" />`)
  // No sibling data.json in a preview: drop the preload, embed instead.
  .replace(/<link rel="preload" href="\.\/data\.json"[^>]*\/>/, "")
  // Previews must not pollute analytics.
  .replace(/<script data-goatcounter=[\s\S]*?<\/script>/, "")
  // The live CSP would block the inlined preview scripts (v1.5.7).
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*\/>\n?/, "")
  // Footer SEO links: point at the live pages, not missing siblings.
  .replaceAll('href="./', 'href="https://skybluesurvival.co.uk/')
  // Embedded snapshot first, then the inlined bundle.
  .replace(/<script type="module" src="\.\/assets\/app\.js[^"]*"><\/script>/,
    () => `<script>window.__DATA__=${embedded};</script>\n    <script>${inlineJs(js)}</script>`);

// Fail loudly rather than ship a preview that cannot load its data.
for (const [needle, what] of [
  ["window.__DATA__=", "embedded snapshot"],
  ["<style>", "inlined CSS"],
]) {
  if (!html.includes(needle)) throw new Error(`preview is missing ${what}`);
}
if (html.includes('src="./assets/app.js') || html.includes('href="./assets/app.css'))
  throw new Error("preview still references external assets");

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Preview written: ${out} (${(html.length / 1024).toFixed(0)} KB, `
  + `data embedded as of ${data.snapshot.asOf})`);
