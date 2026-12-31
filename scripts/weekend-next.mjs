// Deterministic next-round rooting guide (29 Dec 2026 fix).
//
// Root cause of the stuck MW17 verdict: the refresh snapshot never
// carried `weekend.next`, and matchweekPhase keeps the results face
// up when no next round is known — so the panel could never flip.
// The publish pipeline now builds `weekend.next` from the FPL
// fixtures feed (the same deterministic core source as the table):
// rooting fixtures only (either club a rooting rival — below
// Coventry, or above within six points — Coventry included),
// `wanted` captured from the pre-round table mirroring the rooting
// logic in src/lib.ts, kickoffAt on every fixture, and flipsAt at
// halfway between the last current-round full-time (+2h, matching
// matchweekPhase) and the next round's first kick-off.
//
// Rooting rival, not bottom-nine scrap (Kevin, 31 Dec 2026):
// Bournemouth 10th, ten clear, were no threat, so Palace losing to
// them was simply good for us. Wanted minimises points for clubs
// below us first, then threats above: below v above-threat backs
// the side above (keep the club below us below us), both below or
// both threats backs the draw, threat v no-threat backs the
// no-threat side. Keep in parity with src/lib.ts rootingWanted —
// tests/weekend-next.test.mjs pins both to the same cases.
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

/** Above Coventry within this many points = still a rooting threat. */
export const ROOTING_THREAT_GAP = 6;

export function rootingSide(row, cov) {
  if (!row || !cov || row.team === "Coventry City") return "none";
  if (row.points < cov.points || (row.points === cov.points && row.pos > cov.pos)) return "below";
  if (row.points - cov.points <= ROOTING_THREAT_GAP) return "above-threat";
  return "none";
}

/** Who we root for, from the pre-round table (mirrors src/lib.ts). */
export function wantedFor(home, away, table) {
  if (home === "Coventry City") return "home";
  if (away === "Coventry City") return "away";
  const cov = (table ?? []).find((t) => t.team === "Coventry City");
  const homeSide = rootingSide((table ?? []).find((t) => t.team === home), cov);
  const awaySide = rootingSide((table ?? []).find((t) => t.team === away), cov);
  if (homeSide === "none" && awaySide === "none") return "none";
  if (homeSide === "below" && awaySide === "below") return "draw";
  if (homeSide === "above-threat" && awaySide === "above-threat") return "draw";
  if (homeSide === "below") return "away";
  if (awaySide === "below") return "home";
  return homeSide === "above-threat" ? "away" : "home";
}

/** Table as it stood before this round: played scores subtracted. */
export function preRoundTable(table, roundFixtures) {
  const rows = (table ?? []).map((t) => ({ ...t }));
  const byTeam = new Map(rows.map((t) => [t.team, t]));
  for (const f of roundFixtures ?? []) {
    if (!Number.isInteger(f.homeGoals) || !Number.isInteger(f.awayGoals)) continue;
    const home = byTeam.get(f.home);
    const away = byTeam.get(f.away);
    if (home) {
      home.points -= f.homeGoals > f.awayGoals ? 3 : f.homeGoals === f.awayGoals ? 1 : 0;
      if (Number.isFinite(home.gd)) home.gd -= f.homeGoals - f.awayGoals;
      if (Number.isFinite(home.gf)) home.gf -= f.homeGoals;
    }
    if (away) {
      away.points -= f.awayGoals > f.homeGoals ? 3 : f.homeGoals === f.awayGoals ? 1 : 0;
      if (Number.isFinite(away.gd)) away.gd -= f.awayGoals - f.homeGoals;
      if (Number.isFinite(away.gf)) away.gf -= f.awayGoals;
    }
  }
  rows.sort((a, b) => b.points - a.points || (b.gd ?? 0) - (a.gd ?? 0) || (b.gf ?? 0) - (a.gf ?? 0));
  rows.forEach((t, i) => { t.pos = i + 1; });
  return rows;
}

/**
 * Wanted for a fixture as the verdict should show it: played
 * fixtures derive from the reconstructed pre-round table, so a
 * stored extraction guess ("draw" for Man Utd v Sunderland and
 * Palace v Bournemouth, MW18) cannot contradict the grade.
 */
export function effectiveWantedFor(fixture, table, roundFixtures) {
  if (fixture.home === "Coventry City") return "home";
  if (fixture.away === "Coventry City") return "away";
  if (Array.isArray(table) && table.length
      && Number.isInteger(fixture.homeGoals) && Number.isInteger(fixture.awayGoals))
    return wantedFor(fixture.home, fixture.away, preRoundTable(table, roundFixtures ?? [fixture]));
  if (fixture.wanted) return fixture.wanted;
  return Array.isArray(table) && table.length ? wantedFor(fixture.home, fixture.away, table) : "none";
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
 * flip straight to verdicts. A fixture is included only when
 * Coventry play or either club is a rooting rival — a game between
 * two clubs well clear of us (Man City v Spurs, both 8+ ahead)
 * gives us no dog in the fight and does not belong in the guide.
 */
export function buildNextRound({ fixtures, teams, table, matchweek }) {
  const nameById = new Map((teams ?? []).map((t) => [t.id, siteTeamName(t.name)]));
  const cov = (table ?? []).find((t) => t.team === "Coventry City");
  const isRival = (team) =>
    team === "Coventry City"
    || rootingSide((table ?? []).find((t) => t.team === team), cov) !== "none";
  const round = (fixtures ?? []).filter((f) => f.event === matchweek + 1 && f.kickoff_time);
  if (!round.length) return null;
  const out = [];
  for (const f of round) {
    const home = nameById.get(f.team_h);
    const away = nameById.get(f.team_a);
    if (!home || !away) continue;
    if (!isRival(home) && !isRival(away)) continue;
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
