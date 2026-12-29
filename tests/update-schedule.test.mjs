// Update-schedule trial (Kevin, 29 Dec 2026): synthetic kick-offs only,
// no live dates/counts, so the gate cannot age out.
import { describe, expect, test } from "bun:test";
import {
  editorialSlots,
  isRun,
  kickoffsOnLondonDate,
  publishSlots,
} from "../scripts/update-schedule.mjs";

const t = (h, m = 0) => h * 60 + m;
const fmt = (slots) =>
  slots.map((s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`);

describe("update schedule", () => {
  test("no PL matches: base slots only", () => {
    expect(fmt(publishSlots([]))).toEqual(["06:45", "12:45", "18:45"]);
    expect(fmt(editorialSlots([]))).toEqual(["06:30", "12:30", "18:30"]);
  });

  test("evening games: hourly 1h before first KO to 1h after last FT", () => {
    // 19:30 kick-offs: window 18:30 to 22:45 (19:30+2h15+1h).
    expect(fmt(publishSlots([t(19, 30)]))).toEqual([
      "06:45", "12:45", "18:45", "19:45", "20:45", "21:45", "22:45",
    ]);
  });

  test("typical Saturday 12:30-17:30", () => {
    const slots = fmt(publishSlots([t(12, 30), t(15), t(17, 30)]));
    expect(slots).toEqual([
      "06:45", "11:45", "12:45", "13:45", "14:45", "15:45",
      "16:45", "17:45", "18:45", "19:45", "20:45",
    ]);
  });

  test("early kick-off before 12:45 adds 11:45/11:30", () => {
    expect(fmt(publishSlots([t(12, 30)]))).toContain("11:45");
    expect(fmt(editorialSlots([t(12, 30)]))).toContain("11:30");
    expect(isRun("publish", t(11, 45), [t(12, 30)])).toBe(true);
    expect(isRun("publish", t(11, 45), [t(15)])).toBe(false);
  });

  test("afternoon only: hourly window, base evening slot kept", () => {
    expect(fmt(publishSlots([t(15)]))).toEqual([
      "06:45", "12:45", "14:45", "15:45", "16:45", "17:45", "18:45",
    ]);
  });

  test("overnight cap: nothing after 23:00, last publish 22:45", () => {
    const slots = publishSlots([t(20), t(21)]);
    expect(Math.max(...slots)).toBe(t(22, 45));
    expect(slots.every((s) => s < t(23))).toBe(true);
    expect(Math.max(...editorialSlots([t(21)]))).toBe(t(22, 30));
  });

  test("editorial is always 15 minutes before publish", () => {
    const kos = [t(12, 30), t(15), t(19, 30)];
    expect(editorialSlots(kos)).toEqual(publishSlots(kos).map((s) => s - 15));
  });

  test("early cron dispatch still hits its slot (29 Dec regression)", () => {
    // Cron starts up to 5 min early: 12:42 start for the 12:45 slot
    // must run, not silently stop. Window is [slot-5, slot+10].
    expect(isRun("publish", t(12, 42), [t(19, 30)])).toBe(true);
    expect(isRun("publish", t(12, 40), [t(19, 30)])).toBe(true);
    expect(isRun("publish", t(12, 55), [t(19, 30)])).toBe(true);
    expect(isRun("publish", t(12, 39), [t(19, 30)])).toBe(false);
    expect(isRun("publish", t(12, 56), [t(19, 30)])).toBe(false);
    expect(isRun("publish", t(13, 42), [t(19, 30)])).toBe(false);
    expect(isRun("editorial", t(12, 27), [t(19, 30)])).toBe(true);
  });

  test("kick-offs filtered by Europe/London date, BST aware", () => {
    const fixtures = [
      { kickoff_time: "2026-12-30T19:30:00Z" }, // 19:30 GMT
      { kickoff_time: "2026-12-29T19:30:00Z" },
      { kickoff_time: "2027-08-15T14:00:00Z" }, // 15:00 BST
      { kickoff_time: null },
    ];
    expect(kickoffsOnLondonDate(fixtures, "2026-12-30")).toEqual([t(19, 30)]);
    expect(kickoffsOnLondonDate(fixtures, "2027-08-15")).toEqual([t(15)]);
    expect(kickoffsOnLondonDate(fixtures, "2026-12-31")).toEqual([]);
  });
});
