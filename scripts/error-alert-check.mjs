#!/usr/bin/env node
// Daily JS-error alert check for the Coventry City Survival Tracker.
//
// The site reports sanitised client errors as GoatCounter events named
// `js-error-*` (see src/error-monitor.ts: no stack, no URL query, no user
// data, max 5 distinct slugs per session, staging excluded). This script
// is the other half of that loop: it reads those event counts back and
// exits non-zero when they cross a threshold, so a scheduled job can
// message Kevin only when something is actually breaking for visitors.
// See docs/HARDENING.md section 7 for the cron wiring.
//
// Inputs (first match wins):
//   1. --file <path>          exported JSON (or simple CSV) on disk
//   2. --stdin / piped stdin  exported JSON (or simple CSV) via stdin
//   3. GOATCOUNTER_API_TOKEN env var (+ optional GOATCOUNTER_SITE,
//      default "skybluesurvival") -> live GoatCounter API:
//      GET https://<site>.goatcounter.com/api/v0/stats/hits?start=..&end=..
//      with `Authorization: Bearer <token>`. The token is never printed.
//      Kevin creates a read-only token in GoatCounter under
//      Settings -> Password, MFA, API; it lives in Secure Vault / the
//      scheduler's secret store, never in this repo.
//
// Accepted JSON shapes (GoatCounter API response first, then tolerant
// export variants):
//   { "hits":   [ { "path": "js-error-...", "count": 3, "event": true } ] }
//   [ { "path": "js-error-...", "count": 3 } ]
//   { "paths": [...] } / { "events": [...] }   (same row shape)
//   Row count may be in: count | total | visitors | hits (number).
//   Row name may be in:  path | name | event (string).
// Accepted CSV: header row containing a path/name/event column and a
// count/total/visitors column; extra columns are ignored.
//
// Thresholds (flags override env, env overrides defaults):
//   --threshold <n>   total js-error events in window   (default 5)
//   --per-slug <n>    events for any single slug        (default 3)
//   --days <n>        API window ending today, UTC      (default 2)
//                     2 days = today + yesterday, so an error spike
//                     after an evening publish is seen next morning
//                     without waiting for a complete day. The scheduler
//                     should de-duplicate alerts by slug + date, since
//                     the same spike can appear on two consecutive runs.
//   --json            machine-readable output for the scheduler
//   --help            this text
// Env equivalents: ERROR_ALERT_THRESHOLD, ERROR_ALERT_PER_SLUG,
// ERROR_ALERT_DAYS.
//
// Exit codes (the contract the scheduler relies on):
//   0  checked OK, below threshold — stay silent
//   1  ALERT: threshold crossed — message Kevin with the printed slugs
//   2  could not check (no input/token, bad file, API error) — this is
//      NOT "all clear"; surface it, do not silently treat as healthy
//
// Examples:
//   node scripts/error-alert-check.mjs --file export.json
//   cat export.json | node scripts/error-alert-check.mjs --stdin --json
//   GOATCOUNTER_API_TOKEN=... node scripts/error-alert-check.mjs --json

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const ERROR_PREFIX = "js-error-";
export const DEFAULTS = { threshold: 5, perSlug: 3, days: 2, site: "skybluesurvival" };

const COUNT_KEYS = ["count", "total", "visitors", "hits"];
const NAME_KEYS = ["path", "name", "event"];

function rowName(row) {
  for (const k of NAME_KEYS) if (typeof row?.[k] === "string" && row[k]) return row[k];
  return null;
}
function rowCount(row) {
  for (const k of COUNT_KEYS) {
    const v = row?.[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  }
  return null;
}

/** Normalise any accepted input into [{ slug, count }] for js-error rows. */
export function extractErrorRows(data) {
  let rows = null;
  if (Array.isArray(data)) rows = data;
  else if (data && typeof data === "object") {
    for (const k of ["hits", "paths", "events", "stats"]) {
      if (Array.isArray(data[k])) { rows = data[k]; break; }
    }
  }
  if (!rows) throw new Error("unrecognised input shape: expected an array or an object with hits/paths/events array");

  const bySlug = new Map();
  let scanned = 0;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    scanned += 1;
    const name = rowName(row);
    if (!name) continue;
    // GoatCounter event paths may arrive with a leading slash.
    const slug = name.replace(/^\/+/, "");
    if (!slug.startsWith(ERROR_PREFIX)) continue;
    const count = rowCount(row);
    if (count === null || count <= 0) continue;
    bySlug.set(slug, (bySlug.get(slug) ?? 0) + count);
  }
  const errors = [...bySlug.entries()]
    .map(([slug, count]) => ({ slug, count }))
    .sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
  return { errors, scanned };
}

/** Parse JSON text, or fall back to simple CSV with a header row. */
export function parseInput(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) throw new Error("empty input");
  try {
    return extractErrorRows(JSON.parse(trimmed));
  } catch (e) {
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) throw e;
    return extractErrorRows(parseCsv(trimmed));
  }
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 1) throw new Error("empty CSV input");
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase().replace(/^"|"$/g, ""));
  const nameIdx = header.findIndex((h) => NAME_KEYS.includes(h));
  const countIdx = header.findIndex((h) => COUNT_KEYS.includes(h));
  if (nameIdx < 0 || countIdx < 0)
    throw new Error(`CSV header must contain a path/name/event column and a count/total/visitors column (got: ${header.join(",")})`);
  return lines.slice(1).map((line) => {
    const cells = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    return { path: cells[nameIdx], count: Number(cells[countIdx]) };
  });
}

/** Apply thresholds. Returns { alert, total, top, reasons }. */
export function evaluate(errors, { threshold = DEFAULTS.threshold, perSlug = DEFAULTS.perSlug } = {}) {
  const total = errors.reduce((s, e) => s + e.count, 0);
  const reasons = [];
  if (total >= threshold) reasons.push(`total ${total} js-error events >= threshold ${threshold}`);
  for (const e of errors)
    if (e.count >= perSlug) reasons.push(`${e.slug}: ${e.count} events >= per-slug threshold ${perSlug}`);
  return { alert: reasons.length > 0, total, distinctSlugs: errors.length, top: errors.slice(0, 10), reasons };
}

export function parseArgs(argv, env = process.env) {
  const opts = {
    file: null, stdin: false, json: false, help: false,
    threshold: intFrom(env.ERROR_ALERT_THRESHOLD, DEFAULTS.threshold, "ERROR_ALERT_THRESHOLD"),
    perSlug: intFrom(env.ERROR_ALERT_PER_SLUG, DEFAULTS.perSlug, "ERROR_ALERT_PER_SLUG"),
    days: intFrom(env.ERROR_ALERT_DAYS, DEFAULTS.days, "ERROR_ALERT_DAYS"),
    site: env.GOATCOUNTER_SITE || DEFAULTS.site,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === "--file") opts.file = next();
    else if (a === "--stdin") opts.stdin = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--threshold") opts.threshold = intFrom(next(), null, "--threshold");
    else if (a === "--per-slug") opts.perSlug = intFrom(next(), null, "--per-slug");
    else if (a === "--days") opts.days = intFrom(next(), null, "--days");
    else if (a === "--site") opts.site = next();
    else throw new Error(`unknown argument: ${a} (see --help)`);
  }
  if (opts.threshold < 1 || opts.perSlug < 1 || opts.days < 1 || opts.days > 31)
    throw new Error("thresholds must be >= 1 and --days must be 1..31");
  // Site code becomes a hostname: allow only a bare GoatCounter subdomain.
  if (!/^[a-z0-9][a-z0-9-]*$/.test(opts.site))
    throw new Error(`invalid GoatCounter site code: ${JSON.stringify(opts.site)}`);
  return opts;
}

function intFrom(value, fallback, label) {
  if (value === undefined || value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n)) throw new Error(`${label} must be an integer (got ${JSON.stringify(value)})`);
  return n;
}

async function fetchFromApi(opts, token, fetchFn = fetch) {
  const end = new Date();
  const start = new Date(end.getTime() - (opts.days - 1) * 86_400_000);
  const fmt = (d) => d.toISOString().slice(0, 10);
  const url = `https://${opts.site}.goatcounter.com/api/v0/stats/hits?start=${fmt(start)}&end=${fmt(end)}`;
  const res = await fetchFn(url, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GoatCounter API HTTP ${res.status} for ${opts.site} (check token/site; token not shown)`);
  return extractErrorRows(await res.json());
}

function readStdin() {
  return readFileSync(0, "utf8");
}

export async function run(argv, { env = process.env, stdinText = null, fetchFn = fetch } = {}) {
  const opts = parseArgs(argv, env);
  if (opts.help) return { code: 0, help: true, opts };

  let result, source;
  if (opts.file) {
    result = parseInput(readFileSync(opts.file, "utf8"));
    source = `file:${opts.file}`;
  } else if (opts.stdin || stdinText !== null) {
    result = parseInput(stdinText ?? readStdin());
    source = "stdin";
  } else if (env.GOATCOUNTER_API_TOKEN) {
    result = await fetchFromApi(opts, env.GOATCOUNTER_API_TOKEN, fetchFn);
    source = `goatcounter-api:${opts.site} last ${opts.days}d`;
  } else {
    throw new Error(
      "no input: pass --file <export.json>, pipe JSON via --stdin, " +
      "or set GOATCOUNTER_API_TOKEN (read-only token from GoatCounter " +
      "Settings -> Password, MFA, API). Refusing to report 'all clear' " +
      "without data."
    );
  }

  const verdict = evaluate(result.errors, opts);
  return {
    code: verdict.alert ? 1 : 0,
    opts,
    report: {
      ok: !verdict.alert,
      alert: verdict.alert,
      source,
      windowDays: opts.days,
      thresholds: { total: opts.threshold, perSlug: opts.perSlug },
      totalErrorEvents: verdict.total,
      distinctSlugs: verdict.distinctSlugs,
      rowsScanned: result.scanned,
      top: verdict.top,
      reasons: verdict.reasons,
      checkedAt: new Date().toISOString(),
    },
  };
}

function printReport(report, asJson) {
  if (asJson) { console.log(JSON.stringify(report, null, 2)); return; }
  if (!report.alert) {
    console.log(`OK: ${report.totalErrorEvents} js-error event(s), ${report.distinctSlugs} slug(s) ` +
      `(${report.source}); below threshold total>=${report.thresholds.total}, per-slug>=${report.thresholds.perSlug}.`);
    return;
  }
  console.log(`ALERT: JS errors on skybluesurvival.co.uk (${report.source})`);
  for (const r of report.reasons) console.log(`  - ${r}`);
  for (const e of report.top) console.log(`  ${e.count}\t${e.slug}`);
  console.log("Next: check the latest publish (docs/ROLLBACK.md), reproduce locally, " +
    "and look at the same slugs in GoatCounter for timing vs the deploy.");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const argv = process.argv.slice(2);
  // Piped stdin (not a TTY) with no --file counts as stdin input.
  // Explicit --stdin always wins; an implicit pipe only counts when no
  // API token is configured (cron jobs have /dev/null stdin, not a TTY,
  // and must fall through to the API path rather than read empty stdin).
  const piped = !process.stdin.isTTY && !argv.includes("--file") &&
    !process.env.GOATCOUNTER_API_TOKEN;
  run(argv, { stdinText: piped ? undefined : null })
    .then(({ code, help, opts, report }) => {
      if (help) {
        const lines = readFileSync(new URL(import.meta.url), "utf8").split("\n");
        const header = [];
        for (const l of lines.slice(1)) { if (!l.startsWith("//")) break; header.push(l.slice(3)); }
        console.log(header.join("\n"));
      } else printReport(report, opts.json);
      process.exit(code);
    })
    .catch((e) => {
      const asJson = argv.includes("--json");
      if (asJson) console.log(JSON.stringify({ ok: false, alert: false, error: e.message }, null, 2));
      else console.error(`ERROR (could not check, exit 2): ${e.message}`);
      process.exit(2);
    });
}
