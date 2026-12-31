// v1.18.6 impact-first categories (Kevin, 31 Dec 2026, option 1)
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(root, p), "utf8");

describe("ui v1.18.6 impact-first categories", () => {
  test("latest filters six, pundits four, no topic/source pills", () => {
    const app = read("src/App.tsx");
    for (const s of ['label: "Helps us"', 'label: "Hurts us"', 'label: "Watch"',
      'label: "Transfers"', 'label: "Team news"', "latestKicker(u)"]) expect(app).toContain(s);
    for (const s of ['label: "£ Money"', 'label: "Pressure"', 'label: "Injury"',
      'label: "Local"', 'label: "Club"', "data-tag-pill", "data-club-pill",
      "latestTags(u)", "isClubVoice", "isLocalSource"]) expect(app).not.toContain(s);
    // Local pill survives on pundit cards only.
    expect(app).toContain("data-local-pill");
    expect(app).toContain("isLocalPundit(p.pundit, p.outlet, p.sourceUrl)");
  });
  test("lib seven kickers incl Contract, deterministic legacy mapping", () => {
    const lib = read("src/lib.ts");
    expect(lib).toContain("export const LATEST_KICKERS");
    expect(lib).toContain("export function latestKicker");
    for (const k of ["Result / odds", "Transfer", "Contract", "Team news", "Manager / boardroom", "Money", "Club voice"])
      expect(lib).toContain(`"${k}"`);
  });
  test("prompt enum seven story types, tags internal only", () => {
    const prompt = read("docs/LATEST-PANEL-REFRESH-PROMPT.md");
    expect(prompt).toContain("exactly one of seven story types");
    expect(prompt).toContain("never shown as pills");
    expect(prompt).not.toContain("`Transfer rumour`, `Manager change`");
    expect(prompt).not.toContain("Local filter and pill");
    expect(prompt).not.toContain("Club filter/pill");
  });
  test("validator fails closed on unmapped category", () => {
    const v = read("scripts/validate-data.mjs");
    expect(v).toContain("does not map to a display kicker");
    expect(v).toContain("manager \\/ boardroom");
  });
  test("existing feed categories all map (no migration needed)", () => {
    const data = JSON.parse(read("data.json"));
    const known = /^(result \/ odds|transfer|team news|manager \/ boardroom|money|club voice|result|weekend result|coventry result|odds move|transfer rumour|confirmed signing|confirmed sale|contract|contract expiry|injury|suspension|international call-up|postponement|fixture congestion|manager change|manager rumour|manager pressure|boardroom|board confidence|dressing room|dressing-room confidence|fan unrest|psr charge|squad cost ratio|spending headroom|takeover|points deduction)$/i;
    for (const u of data.snapshot.latest) expect(known.test(u.category)).toBe(true);
  });
});
