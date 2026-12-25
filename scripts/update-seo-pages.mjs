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
    desc: `Coventry City relegation odds as of ${asOf}: Opta gives a ${survival}% survival chance, bookmakers ${odds} to go down. ${pos} on ${pts} points.${marketDesc} Checked through the day, hourly on matchdays; republished on material change.`,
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

// Pre-check every page and pattern before writing anything: a missing
// page or pattern mismatch must leave ALL pages unchanged (fail-safe),
// never a half-updated set. Replacer functions throughout so $-patterns
// in data (odds, dates) cannot corrupt the output.
const prepared = [];
for (const p of pages) {
  const path = join(siteDir, p.file);
  if (!existsSync(path)) { console.error(`FAIL: ${p.file} missing, pages unchanged`); process.exit(1); }
  const before = readFileSync(path, "utf8");
  const patterns = [
    /<title>[^<]*<\/title>/,
    /<meta name="description" content="[^"]*"/,
    /<meta property="og:title" content="[^"]*"/,
    /<meta property="og:description" content="[^"]*"/,
    /<div class="big" id="pct">[^<]*<\/div>/,
    /<p id="line">[^<]*<\/p>/,
  ];
  if (!patterns.every((re) => re.test(before))) {
    console.error(`FAIL: pattern mismatch in ${p.file}, pages unchanged`); process.exit(1);
  }
  const html = before
    .replace(patterns[0], () => `<title>${esc(p.title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, (_m, a, b) => `${a}${esc(p.desc)}${b}`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, (_m, a, b) => `${a}${esc(p.title)}${b}`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, (_m, a, b) => `${a}${esc(p.desc)}${b}`)
    .replace(/(<div class="big" id="pct">)[^<]*(<\/div>)/, (_m, a, b) => `${a}${survival}%${b}`)
    .replace(/(<p id="line">)[^<]*(<\/p>)/, (_m, a, b) => `${a}${esc(line)}${b}`);
  prepared.push({ p, path, before, html });
}
let changed = 0;
for (const { p, path, before, html } of prepared) {
  if (html !== before) { writeFileSync(path, html); changed++; console.log(`updated ${p.file}`); }
  else console.log(`unchanged ${p.file}`);
}
// Refresh sitemap lastmod to the snapshot date so crawlers recheck.
// Parse the label as a UTC calendar date: local-midnight parsing under
// BST would stamp the previous day.
const smPath = join(siteDir, "sitemap.xml");
if (existsSync(smPath)) {
  const months = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
  const m = String(asOf).match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  const iso = m && months[m[2].toLowerCase()] !== undefined
    ? new Date(Date.UTC(+m[3], months[m[2].toLowerCase()], +m[1])).toISOString().slice(0, 10)
    : new Date(asOf).toISOString().slice(0, 10);
  const sm = readFileSync(smPath, "utf8");
  const next = sm.replace(/<lastmod>[^<]*<\/lastmod>/g, () => `<lastmod>${iso}</lastmod>`);
  if (next !== sm) { writeFileSync(smPath, next); console.log("updated sitemap.xml lastmod " + iso); }
}
console.log(`OK: survival ${survival}%, ${pos}, ${pts} pts, odds ${odds}, market run-in ${marketTotal == null ? "n/a" : marketTotal.toFixed(1)}, as of ${asOf}; ${changed} page(s) changed`);
