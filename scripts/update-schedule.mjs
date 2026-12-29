// Update-schedule trial (Kevin, 29 Dec 2026).
//
// Europe/London rules:
// - No Premier League matches today: editorial 06:30/12:30/18:30,
//   publish 06:45/12:45/18:45.
// - PL matches today (any clubs, not just Coventry): base runs above,
//   plus hourly publish slots (:45) from 1h before first kick-off to
//   1h after last full-time (last kick-off + 2h15). Editorial is
//   15 minutes before each publish (:30).
// - First kick-off before 12:45: 11:45 publish / 11:30 editorial is
//   included (the hourly window normally covers it; kept explicit).
// - Overnight cap: no run after 23:00. The last possible publish slot
//   is 22:45 (editorial 22:30), inside the 23:00 cap; next run 06:45.
//   Nothing 23:00-06:00.
//
// CLI gate for cron bodies (cheap, no model tokens beyond the run):
//   node scripts/update-schedule.mjs --kind publish|editorial
//     [--now <ISO>] [--fixtures-file <fpl-fixtures.json>]
//     [--log-file <runs.jsonl>]
// Prints one JSON line {run, kind, date, slot, slots, kickoffs, reason}.
// Kick-offs come from the FPL fixtures feed (all PL fixtures); if that
// fetch fails, falls back to weekend/Coventry fixtures in data.json,
// and failing that to base slots only (never invents a matchday).
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BASE_PUBLISH = [6 * 60 + 45, 12 * 60 + 45, 18 * 60 + 45];
export const MATCH_MINUTES = 135; // kick-off to full-time allowance
export const LAST_PUBLISH = 22 * 60 + 45; // inside the 23:00 cap
export const FIRST_PUBLISH = 6 * 60 + 45;

const fmt = (m) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Publish slot minutes for a day given today's kick-off minutes. */
export function publishSlots(kickoffs = []) {
  const slots = new Set(BASE_PUBLISH);
  const kos = [...kickoffs].filter(Number.isFinite).sort((a, b) => a - b);
  if (kos.length) {
    if (kos[0] < 12 * 60 + 45) slots.add(11 * 60 + 45);
    const start = kos[0] - 60;
    const end = kos[kos.length - 1] + MATCH_MINUTES + 60;
    for (let h = 0; h <= 23; h++) {
      const slot = h * 60 + 45;
      if (slot >= start && slot <= end) slots.add(slot);
    }
  }
  return [...slots]
    .filter((s) => s >= FIRST_PUBLISH && s <= LAST_PUBLISH)
    .sort((a, b) => a - b);
}

export function editorialSlots(kickoffs = []) {
  return publishSlots(kickoffs).map((s) => s - 15);
}

export function slotsFor(kind, kickoffs = []) {
  return kind === "editorial" ? editorialSlots(kickoffs) : publishSlots(kickoffs);
}

/**
 * Is `minuteOfDay` a scheduled slot? Cron dispatch is NOT exact:
 * quarter-hour-aligned runs are dispatched up to 5 minutes early to
 * spread load (observed 29 Dec 2026: the 12:45 publish started
 * 12:42, the exact-minute gate said run:false, and 12:45/13:45/
 * 14:45 all silently stopped — Weekend stayed on MW17). A slot
 * therefore owns the window [slot-5, slot+10]; slots are >=60
 * minutes apart so windows never overlap.
 */
export const SLOT_EARLY_MINUTES = 5;
export const SLOT_LATE_MINUTES = 10;
export function matchedSlot(kind, minuteOfDay, kickoffs = []) {
  return slotsFor(kind, kickoffs).find(
    (s) => minuteOfDay >= s - SLOT_EARLY_MINUTES && minuteOfDay <= s + SLOT_LATE_MINUTES,
  );
}
export function isRun(kind, minuteOfDay, kickoffs = []) {
  return matchedSlot(kind, minuteOfDay, kickoffs) !== undefined;
}

export function describe(kind, minuteOfDay, kickoffs = []) {
  const slots = slotsFor(kind, kickoffs);
  const matched = matchedSlot(kind, minuteOfDay, kickoffs);
  const run = matched !== undefined;
  return {
    run,
    kind,
    slot: fmt(matched ?? minuteOfDay),
    slots: slots.map(fmt),
    kickoffs: [...kickoffs].sort((a, b) => a - b).map(fmt),
    reason: run
      ? kickoffs.length
        ? "PL matchday slot"
        : "base slot, no PL matches today"
      : "outside scheduled slots",
  };
}

// --- Europe/London helpers -------------------------------------------------
const londonParts = (date) => {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return {
    date: `${get("year")}-${String(get("month")).padStart(2, "0")}-${String(get("day")).padStart(2, "0")}`,
    minute: get("hour") * 60 + get("minute"),
  };
};

export function kickoffsOnLondonDate(fixtures, dateStr) {
  const out = [];
  for (const f of fixtures ?? []) {
    if (!f?.kickoff_time) continue;
    const p = londonParts(new Date(f.kickoff_time));
    if (p.date === dateStr) out.push(p.minute);
  }
  return out.sort((a, b) => a - b);
}

function fallbackKickoffs(dateStr) {
  // data.json weekend/Coventry fixtures carry "Wed 30 Dec" + "19:30".
  try {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const data = JSON.parse(readFileSync(join(root, "data.json"), "utf8"));
    const months = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
    const [y, m, d] = dateStr.split("-").map(Number);
    const rows = [
      ...(data.snapshot?.weekend?.fixtures ?? []),
      ...(data.snapshot?.fixtures ?? []),
    ];
    const out = [];
    for (const f of rows) {
      const dm = /(\d{1,2}) ([A-Z][a-z]{2})/.exec(f.date ?? "");
      const km = /^(\d{1,2}):(\d{2})$/.exec(f.kickoff ?? "");
      if (!dm || !km) continue;
      // Year is the one putting the date nearest today (season spans New Year).
      const near = [y - 1, y, y + 1].some(
        (yy) => yy === y && months[dm[2]] === m - 1 && Number(dm[1]) === d,
      );
      if (near) out.push(Number(km[1]) * 60 + Number(km[2]));
    }
    return [...new Set(out)].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

async function main(argv) {
  const arg = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const kind = arg("kind") === "editorial" ? "editorial" : "publish";
  const now = arg("now") ? new Date(arg("now")) : new Date();
  const { date, minute } = londonParts(now);
  let kickoffs = [];
  let source = "fpl";
  try {
    const file = arg("fixtures-file");
    const fixtures = file
      ? JSON.parse(readFileSync(file, "utf8"))
      : await (await fetch("https://fantasy.premierleague.com/api/fixtures/", {
          signal: AbortSignal.timeout(20000),
        })).json();
    kickoffs = kickoffsOnLondonDate(fixtures, date);
  } catch {
    source = "data.json-fallback";
    kickoffs = fallbackKickoffs(date);
  }
  const result = { date, source, ...describe(kind, minute, kickoffs) };
  const logFile = arg("log-file");
  if (logFile && result.run) {
    appendFileSync(logFile, `${JSON.stringify({ at: now.toISOString(), ...result })}\n`);
  }
  console.log(JSON.stringify(result));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
