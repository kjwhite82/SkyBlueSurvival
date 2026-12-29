// Deterministic next-round rooting guide (29 Dec 2026 fix).
//
// Root cause of the stuck MW17 verdict: the refresh snapshot never
// carried `weekend.next`, and matchweekPhase keeps the results face
// up when no next round is known — so the panel could never flip.
// The publish pipeline now builds `weekend.next` from the FPL
// fixtures feed (the same deterministic core source as the table):
// scrap fixtures only (either club 12th-20th, Coventry included),
// `wanted` captured from the pre-round table mirroring the rooting
// logic in src/App.tsx, kickoffAt on every fixture, and flipsAt at
// halfway between the last current-round full-time (+2h, matching
// matchweekPhase) and the next round's first kick-off.
export const FPL_TEAM_NAMES = {
  Bournemouth: "AFC Bournemouth",
  Leeds: "Leeds United",
  "Man City": "Manchester City",
  "Man Utd": "Manchester United",
  Newcastle: "Newcastle United",
  "Nott'm Forest": "Nottingham Forest",
  Spurs: "Tottenham Hotspur",
};
export const siteTeamName = (name) => FPL_TEAM_NAMES[name] ?? name;

/** Who we root for, from the pre-round table (mirrors App.tsx). */
export function wantedFor(home, away, table) {
  const cov = table.find((t) => t.team === "Coventry City");
  if (!cov) return "none";
  if (home === "Coventry City") return "home";
  if (away === "Coventry City") return "away";
  const scrap = new Set(table.filter((t) => t.pos >= 12).map((t) => t.team));
  const homeScrap = scrap.has(home);
  const awayScrap = scrap.has(away);
  if (homeScrap && awayScrap) {
    const hr = table.find((t) => t.team === home);
    const ar = table.find((t) => t.team === away);
    if (!hr || !ar) return "draw";
    const homeBelow = hr.pos > cov.pos;
    const awayBelow = ar.pos > cov.pos;
    if (homeBelow !== awayBelow) return homeBelow ? "away" : "home";
    return "draw";
  }
  if (homeScrap) return "away";
  if (awayScrap) return "home";
  return "none";
}

const londonLabel = (iso) => {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short",
  }).format(d).replace(",", "");
  const kickoff = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(d);
  return { date, kickoff };
};

/**
 * Build weekend.next for `matchweek + 1` from FPL fixtures/bootstrap.
 * Returns null when the feed has no usable fixtures for that round.
 * Scores already in (partial next round) are carried so played cards
 * flip straight to verdicts.
 */
export function buildNextRound({ fixtures, teams, table, matchweek }) {
  const nameById = new Map((teams ?? []).map((t) => [t.id, siteTeamName(t.name)]));
  const scrap = new Set((table ?? []).filter((t) => t.pos >= 12).map((t) => t.team));
  const round = (fixtures ?? []).filter((f) => f.event === matchweek + 1 && f.kickoff_time);
  if (!round.length) return null;
  const out = [];
  for (const f of round) {
    const home = nameById.get(f.team_h);
    const away = nameById.get(f.team_a);
    if (!home || !away) continue;
    if (!scrap.has(home) && !scrap.has(away)) continue;
    const { date, kickoff } = londonLabel(f.kickoff_time);
    const fixture = {
      home, away, date, kickoff,
      kickoffAt: new Date(f.kickoff_time).toISOString(),
      wanted: wantedFor(home, away, table),
    };
    if (Number.isInteger(f.team_h_score) && Number.isInteger(f.team_a_score)) {
      fixture.homeGoals = f.team_h_score;
      fixture.awayGoals = f.team_a_score;
    }
    out.push(fixture);
  }
  if (!out.length) return null;
  out.sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt));
  return { matchweek: matchweek + 1, fixtures: out };
}

/** Halfway flip instant, matching matchweekPhase's fallback. */
export function flipsAtFor(currentFixtures, nextFixtures) {
  const lastKo = Math.max(...(currentFixtures ?? []).map((f) => Date.parse(f.kickoffAt ?? "")));
  const nextKo = Math.min(...(nextFixtures ?? []).map((f) => Date.parse(f.kickoffAt ?? "")));
  if (!Number.isFinite(lastKo) || !Number.isFinite(nextKo)) return undefined;
  return new Date((lastKo + 2 * 3_600_000 + nextKo) / 2).toISOString();
}

/** Stamp kickoffAt onto stored fixtures from the FPL feed by pair. */
export function stampKickoffAt(fixtures, fplFixtures, teams) {
  const nameById = new Map((teams ?? []).map((t) => [t.id, siteTeamName(t.name)]));
  const byPair = new Map();
  for (const f of fplFixtures ?? []) {
    if (!f.kickoff_time) continue;
    const home = nameById.get(f.team_h);
    const away = nameById.get(f.team_a);
    if (home && away) byPair.set(`${home}|${away}`, new Date(f.kickoff_time).toISOString());
  }
  for (const f of fixtures ?? []) {
    if (!f.kickoffAt && byPair.has(`${f.home}|${f.away}`))
      f.kickoffAt = byPair.get(`${f.home}|${f.away}`);
  }
}
