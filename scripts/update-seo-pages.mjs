#!/usr/bin/env node
// Matchday freshness: bake current figures from data.json into the SEO
// landing pages' title, meta description, OG tags and body card, so
// search snippets never show stale numbers. Run by the publish cron
// whenever data materially changes, in the same push as data.json.
//
// Fail-safe: any invalid/missing data -> leave every page unchanged,
// exit 1. Idempotent: running twice with the same data changes nothing.
// Usage: node scripts/update-seo-pages.mjs [data.json] [site-dir]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = process.argv[2] ?? join(here, "..", "data.json");
const siteDir = process.argv[3] ?? join(here, "..");

let data;
try { data = JSON.parse(readFileSync(dataPath, "utf8")); }
catch (e) { console.error("FAIL: data does not parse, pages unchanged:", e.message); process.exit(1); }
const s = data.snapshot ?? data;
const cov = (s.table ?? []).find(t => t.team === "Coventry City");
const opta = (s.opta ?? []).find(o => o.team === "Coventry City");
const odds = s.odds?.coventry;
const asOf = s.asOf;
const valid = cov && Number.isFinite(cov.pos) && Number.isFinite(cov.points)
  && opta && Number.isFinite(opta.relegationPct) && opta.relegationPct >= 0 && opta.relegationPct <= 100
  && typeof odds === "string" && odds.length > 0
  && typeof asOf === "string" && !Number.isNaN(Date.parse(asOf))
  && (s.table ?? []).length === 20;
if (!valid) { console.error("FAIL: data incomplete/invalid, pages unchanged"); process.exit(1); }

const survival = (100 - opta.relegationPct).toFixed(1);
// Market run-in total only. Form/blend are fixtures-section display on
// the tracker and must not leak into SEO totals or headline modelling.
const fixtureXPts = (s.fixtures ?? []).map(f => f.marketXPts ?? f.xPts);
const marketTotal = fixtureXPts.length && fixtureXPts.every(n => Number.isFinite(n) && n >= 0 && n <= 3)
  ? fixtureXPts.reduce((sum, n) => sum + n, 0)
  : null;
const marketLine = marketTotal == null ? "" : ` · market run-in ≈${marketTotal.toFixed(1)} pts (≈${Math.round(cov.points + marketTotal)} finish)`;
const marketDesc = marketTotal == null ? "" : ` Market run-in ≈${marketTotal.toFixed(1)} points.`;
const ordinal = n => n + (n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th");
const pos = ordinal(cov.pos), pts = cov.points;
const line = `Opta survival chance · ${pos} · ${pts} points · bookmakers ${odds} to go down${marketLine} · as of ${asOf}`;
const esc = t => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const pages = [
  {
    file: "coventry-relegation-odds.html",
    title: `Coventry City Relegation Odds — ${survival}% Survival Chance`,
    desc: `Coventry City relegation odds as of ${asOf}: Opta gives a ${survival}% survival chance, bookmakers ${odds} to go down. ${pos} on ${pts} points.${marketDesc} Updated every 6 hours.`,
  },
  {
    file: "will-coventry-stay-up.html",
    title: `Will Coventry City Stay Up? ${survival}% Survival Chance`,
    desc: `Will Coventry City stay up? As of ${asOf} Opta says ${survival}% likely, bookmakers ${odds} to go down. ${pos} on ${pts} points.${marketDesc} Rival risk and fixtures inside.`,
  },
  {
    file: "premier-league-relegation-predictor.html",
    title: `Premier League Relegation Predictor — Coventry ${survival}% Safe`,
    desc: `Premier League relegation predictor for Coventry City: ${survival}% Opta survival chance as of ${asOf}, ${pos} on ${pts} points, bookmakers ${odds} to go down.${marketDesc}`,
  },
];

let changed = 0;
for (const p of pages) {
  const path = join(siteDir, p.file);
  if (!existsSync(path)) { console.error(`FAIL: ${p.file} missing, pages unchanged`); process.exit(1); }
  let html = readFileSync(path, "utf8");
  const before = html;
  html = html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(p.desc)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(p.title)}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(p.desc)}$2`)
    .replace(/(<div class="big" id="pct">)[^<]*(<\/div>)/, `$1${survival}%$2`)
    .replace(/(<p id="line">)[^<]*(<\/p>)/, `$1${esc(line)}$2`);
  // Guard: every replacement must have landed, else leave file alone.
  if (!html.includes(esc(p.title)) || !html.includes(esc(p.desc)) || !html.includes(`${survival}%`)) {
    console.error(`FAIL: pattern mismatch in ${p.file}, page unchanged`); continue;
  }
  if (html !== before) { writeFileSync(path, html); changed++; console.log(`updated ${p.file}`); }
  else console.log(`unchanged ${p.file}`);
}
// Refresh sitemap lastmod to the snapshot date so crawlers recheck.
const smPath = join(siteDir, "sitemap.xml");
if (existsSync(smPath)) {
  const iso = new Date(asOf).toISOString().slice(0, 10);
  const sm = readFileSync(smPath, "utf8");
  const next = sm.replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${iso}</lastmod>`);
  if (next !== sm) { writeFileSync(smPath, next); console.log("updated sitemap.xml lastmod " + iso); }
}
console.log(`OK: survival ${survival}%, ${pos}, ${pts} pts, odds ${odds}, market run-in ${marketTotal == null ? "n/a" : marketTotal.toFixed(1)}, as of ${asOf}; ${changed} page(s) changed`);
