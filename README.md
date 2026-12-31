# Coventry City Survival Tracker

An **unofficial fan site** tracking Coventry City's chances of staying in the
Premier League in 2026/27: Opta's supercomputer, the bookmakers, and our own
Monte Carlo model, side by side — plus what we need, rival risk, a scenario
simulator, the Man City wildcard, remaining fixtures with a market/form comparison, and
a rooting guide for the next matchweek.

Not affiliated with or endorsed by Coventry City Football Club, the Premier
League, Opta or any bookmaker. The elephant badge is original artwork drawn
for this site; the official club crest is copyrighted and is not used.
Probabilities attributed to Opta and prices attributed to bookmakers are
quoted for commentary with sources linked on the page; everything else is our
own estimate. Nothing here is betting advice.

New here? Start with [PROJECT.md](PROJECT.md) — the project overview
and document map.

## Architecture

This is a **static site** — no server, no database, no API keys:

```
index.html          page shell (GitHub Pages entry point)
assets/app.js       React bundle (built from src/, minified)
assets/app.css      Tailwind CSS (compiled from src/theme.css)
assets/badge.png    original badge artwork (tall shield, 512x656;
                    share card only — hero uses badge-160/352.webp,
                    decoded at build from src/assets/badge-responsive.json)
favicon.ico/.svg    square icons from the badge (scripts/generate-icons.py);
apple-touch-icon.png  also assets/favicon-*.png, assets/icon-*.png and
site.webmanifest    the web app manifest pointing at them
data.json           ALL the numbers: table, Opta, odds, fixtures, news…
src/                source of truth for the front end
build.mjs           bun build script
```

- The front end (`src/App.tsx`) fetches `./data.json` on load and does
  everything else in the browser: the hero estimates, the 6,000-season Monte Carlo
  simulator, filters, charts and the rooting guide are all client-side.
- **`data.json` is checked through the day by Muse** (Kevin's AI
  assistant): editorial checks at 06:30, 12:30 and 18:30, publishing at 06:45, 12:45 and 18:45 when no Premier League matches are on; on any PL matchday (any clubs) hourly publishing from 1h before first kick-off to 1h after last full-time (kick-off+2h15), editorial 15 minutes before each publish, 11:45/11:30 added when first kick-off is before 12:45, last publish 22:45, nothing 23:00–06:00 (Europe/London; schedule trial from 29 Dec 2026, logic in scripts/update-schedule.mjs). It is republished only when
  something material changes, plus a minimal checkedAt-only
  publish after each full check — the footer shows last checked
  and last change, never a faked fresh change timestamp. Sources: league table, Opta probabilities, bookmaker
  prices, fixtures, results, transfer/injury news and pundit
  sentiment. New snapshots run `scripts/compute-form-xpts.mjs`, then
  validate (complete 20-team table, full fixture list, dated and
  sourced news items, sane market/form/blended xPts) before pushing.
  If a refresh fails validation, the last good `data.json` stays live
  and the page shows a stale-data note.
- Because the page is static, it works from any subpath (relative URLs
  throughout), which is what GitHub Pages project sites need.

## data.json schema

```jsonc
{
  "snapshot": {
    "asOf": "21 December 2026",          // human-readable snapshot date
    "season": "2026/27 Premier League",
    "heroVerdict": { "lead": "…", "rest": "…" },   // optional; computed if absent
    "table": [                            // all 20 clubs, pos order
      { "pos": 15, "team": "Coventry City", "played": 16, "won": 5,
        "drawn": 1, "lost": 10, "gf": 17, "ga": 34, "gd": -17,
        "points": 16, "form": ["L", "W", "L", "L", "D"] }  // oldest → latest
    ],
    "opta": [                             // Opta relegation probabilities
      { "team": "Coventry City", "predictedPoints": 39.1, "relegationPct": 39.2 }
    ],
    "optaTrend": [                        // our Opta history (mood chart)
      { "label": "21 Dec", "relegationPct": 39.26, "predictedPoints": 39.03 }
    ],
    "odds": {
      "coventry": "10/11", "manCity": "8/11", "ipswich": "2/5",
      "asOf": "21 December 2026",
      "rivals": { "Coventry City": "10/11", "Sunderland": "3/1" }  // best prices
    },
    "fixtures": [                         // our remaining league fixtures
      { "matchweek": 17, "date": "Sun 27 Dec", "opponent": "Chelsea",
        "venue": "H", "fdr": 3, "marketXPts": 0.82, "formXPts": 1.16,
        "blendedXPts": 0.99, "xPts": 0.82,  // xPts aliases marketXPts
        "oddsNote": "Bookies: us 17/5, Chelsea 8/11" }  // oddsNote when priced
    ],
    "cumulativePoints": [{ "matchweek": 16, "points": 16 }],
    "latest": [                           // Latest in the relegation battle
      { "date": "20 Dec 2026", "headline": "…", "detail": "…",   // last 14 days, max 100
        "impact": "helps | hurts | watch", "category": "Result",
        "sourceLabel": "Reuters", "sourceUrl": "https://…" }
    ],
    "updates": [ /* legacy feed, still published capped 25 for rollback */ ],
    "tracker": [ /* legacy feed, still published capped 30 for rollback */ ],
    "pundits": [                          // What they're saying: opinion only
      { "pundit": "Tony Cascarino",
        "background": "Chelsea/Ireland ex-pro", // punchy, factual, max 24 chars
        "outlet": "The Times",
        "date": "11 Dec 2026", "sortDate": "2026-12-11",
        "paraphrase": "One line in our words — never a lifted quote.",
        "sentiment": "backing | worried | writing-off",
        "sourceUrl": "https://…" }
    ],
    "weekend": {                          // matchweek panel: rooting guide, then verdict
      "matchweek": 17,                    // > played = rooting; == played = results
      "cushionBefore": 4, "cushionAfter": 5,
      "flipsAt": "2026-12-28T20:22:00Z",  // halfway to next round: panel flips to `next`
      "fixtures": [{ "home": "Everton", "away": "Sunderland", "date": "Sat 26 Dec",
        "kickoff": "15:00", "kickoffAt": "2026-12-26T15:00:00Z",
        "wanted": "home",                 // captured pre-round, never recomputed
        "homeGoals": 2, "awayGoals": 0,   // added as scores land
        "verdict": "Sunderland starved. Stay down there." }],
      "next": { "matchweek": 18, "fixtures": [ /* next round rooting guide */ ] }
    },
    "marketStrength": { "Arsenal": 2.28 /* …all 20 clubs… */ },
    "marketStrengthEstimated": { "AFC Bournemouth": 1.53 }, // labelled estimates only
    "marketStrengthAsOf": "21 Dec 2026",  // when fixture ratings were priced
    "formRatings": { "Coventry City": { "attack": 0.83, "defenceLeak": 1.33 } },
    "formModel": { "available": true, "priorGames": 8 }, // GF/GA Poisson, not xG
    "sources": [{ "label": "…", "url": "https://…" }]
  },
  "status": {                             // refresh bookkeeping for the footer
    "key": "league-snapshot",
    "asOf": "2026-12-21T11:30:58.683Z",   // ISO time of last good refresh
    "attemptedAt": "2026-12-21T11:30:17.259Z",
    "error": null, "late": false, "running": false
  }
}
```

Impact tagging rules: exactly one of Helps/Hurts/Watch per story;
tags (£ Money, Pressure, Local, Club) can stack. Helps/Hurts needs a
concrete survival consequence (results, confirmed signings/sales,
injuries/suspensions, deductions, directional odds/congestion,
money/pressure with a confirmed consequence); no clear direction is
Watch. Pressure is incumbent-only — candidate rumours never count.
Rumours are labelled as rumours in the headline.

## Developing

```bash
bun install
bun run build        # rebuilds assets/ from src/
python3 -m http.server 8000   # then open http://localhost:8000
```

Edit `src/`, rebuild, and publish both `src/` and the built `assets/`
(the deploy workflow rebuilds too, so served assets match `src/`).
Data-only refreshes
must still run `bun run build` after replacing `data.json` (it prerenders
the hero into `index.html` and regenerates `staging/`) and push
`data.json`, `index.html`, `staging/index.html`, `staging/data.json`,
`staging/assets/app.js`, `staging/assets/app.css`,
`staging/assets/sim-worker.js`, `assets/app.js`, `assets/app.css`,
`assets/sim-worker.js` plus the SEO pages/sitemap in the same push — otherwise
the prerender and staging silently go stale between code publishes.

## Testing and publish gate

Coding standards, lint/format, strict TypeScript, pinned toolchain
and monitoring: see `CODING.md`.

```bash
bun test            # unit/pipeline/data/SEO/security/perf tests
bun run test:all    # full gate: build, typecheck, tests, validator,
                    # headless-Chromium visual check, dependency audit
bun run visual      # visual check only (add --quick for 3 widths)
```

`scripts/visual-check.mjs` screenshots PC 1440 / laptop 1280 / tablet
1024+834 / mobile 390+360, checks overflow, clipped text, tap targets,
contrast samples, accessibility basics, console errors, raw-JS leaks,
cookies, keyboard focus, and interactions (fixture filters incl. stable
counts + visible Reset, nav ends, estimate tabs, simulator, wildcard,
analytics events), plus stale/empty/large data states. Serious issues
exit 1 and block publishing; warnings (a11y samples, contrast, tap
targets under 40px, baseline drift) do not. Report + contact sheet land
in `visual-check-output/` (gitignored). Baseline screenshot hashes live
in `scripts/visual-baseline.json`; refresh deliberately after an
accepted design change with `--update-baseline` (data changes pixels
legitimately, so drift only warns). Needs a headless Chromium: set
`CHROME_PATH`, or install free with
`npx -y @puppeteer/browsers install chrome-headless-shell@stable --path ~/workspace/.cache/browsers`
(keep downloads out of a small /tmp). Screenshots use the real Archivo font (Google Fonts allowed, load
verified); a second DejaVu Sans worst-case metrics pass keeps layout
font-independent. Only GoatCounter is blocked. axe-core + Lighthouse
run in the gate via `scripts/a11y-perf-check.mjs` (see
docs/TESTING-AND-DEPLOYMENT.md).

## Changelog and release highlights

`CHANGELOG.md` records features/fixes/methodology (not routine data
refreshes), linked from the site footer as "What's new". The site
carries a semver version (footer + What's new header; `package.json`
is the source of truth, v1.0.0 = everything shipped to 23 Dec 2026).
Bump once per release batch — `node scripts/bump-version.mjs patch`
for bug-fix/copy batches, `minor` for feature/layout batches, `major`
for a redesign/new season; routine data never bumps it — then add the
changelog entry (naming the new version). What's new is
user-facing only, in plain English: every user-facing release
adds a card there in the same batch. A release with nothing
fans can see must instead carry an explicit
"No What's new card" marker with a reason in its changelog
entry (Kevin, 31 Dec 2026, after the page sat at 29 Dec while
changes shipped). Tests enforce footer, What's new and
changelog agree with `package.json`, and that the newest
changelog entry either appears on What's new or opts out.
Every code or methodology publish: bump, changelog entry, then
generate a highlights pack for social/forum posts:

```bash
bun run visual
node scripts/release-highlights.mjs "Title" "highlight one" "highlight two"
# -> ~/workspace/sky-blue-survival-releases/<date>-<slug>/
#    highlights.md (paste-ready X/Reddit drafts) + PC/mobile screenshots
```

## Hosting

GitHub Pages via the gated Actions deploy workflow (`.github/workflows/
deploy.yml`, pasted by Kevin — the agent has no workflow scope): the
test job must pass, then only the staged site tree is deployed.
`scripts/check-deploy-stage.mjs` guards the stage list so no public
page (What's new, analytics opt-out included) can silently 404.
Publishing from here is `scripts/publish.mjs` (full gate first, then
the fine-grained PAT `sky-blue-publisher`, single-repo Contents
write, created 23 Dec 2026 with ~1-year expiry — confirm the exact
date in GitHub Settings → Developer settings and renew before
Dec 2027; no approval tap for gated publishes). Workflow files are
the exception: Kevin pastes those via the GitHub UI.

## Refresh reliability: monotonic merge

The Space refresh reconstructs data from web-search snippets and can
regress (22 Dec 2026: Chelsea/Aston Villa back to 15 played after
matchweek 16 completed, blocking fresh editorial for hours).
`scripts/merge-snapshot.mjs` therefore merges every incoming snapshot
into the last published `data.json` field by field: table, fixtures,
weekend, Opta and verdict are accepted only if no club's
played/W/D/L/GF/GA/points regress; editorial latest/updates/tracker are
union-merged (latest: last 14 days, cap 100) and publish even when core is rejected; pundit sentiment
is union-merged the same way (opinion only, never a model input, and
the validator blocks a refresh stripping it once published); odds are
date-guarded; kick-offs and priced fixture fields are preserved;
`snapshot.provenance` records what was accepted/rejected and why.
Last good core always stays live; validation remains fail-closed.

## Pundit sentiment refresh

Every editorial refresh also searches for new dated pundit
takes on Coventry's survival (named pundits/journalists, credible
outlets — no content-farm rewrites or unattributed quote pieces).
Add only genuinely new, sourced takes as one-line paraphrases in our
words (never lifted quotes). Tone: punchy and tribal, short
sentences, lead with the verdict, then why it matters to us —
sharpen the wording, never the claim (no invented quotes, no
stronger verdict than the source gave; pundit/outlet/date/source
attribution always intact; panel title "Doubters and believers").
Each with pundit, a punchy but factual
`background` tag (e.g. "260 PL goals. The king",
"Once in our dugout" — hype the wording, never invent a
claim; max 24 characters so it sits beside the name on one line), outlet, date,
`sortDate`, sentiment (`backing` / `worried` / `writing-off`), a
short `kicker` headline for the tile (e.g. "Backing, with a
warning", "No panic yet"; max 24 characters so it sits beside
the sentiment pill on one line), an
https source link. Keep `outlet` to the plain outlet name (e.g.
"Betfair", "Football Insider" — no "via …" syndication clutter; the
link itself carries the exact source). Attribution always renders in
one standard format — "Outlet · 18 Dec 2026" — with no trailing note;
fold any context (e.g. pre-season) into the kicker or paraphrase.
Dedupe on pundit + date + source, order newest first, retrieve/store
up to the newest 100. If nothing credible and new has appeared, add nothing —
never force a card, and never drop or quietly re-tag an older take;
a pundit changing their mind is a new dated entry. The section shows
the most recent four tiles by default on mobile and nine on wider
screens; Show more reveals the rest of the filtered stored set
(up to 100), Show fewer collapses back to the default count.
Filter counts cover the full stored set. "Latest in the relegation
battle" (23 Dec 2026, replacing What's Changed + January Window,
which were duplicating each other) uses the same tile format and
paging (impact pill + category kicker, headline, source · date,
detail, source link pinned at the bottom; four tiles by default on
mobile, nine on wider screens, Show more/fewer, filter counts over
the stored set capped at 100 / last 14 days), with GoatCounter
events (`latest-filter-*`, `latest-show-more`/`latest-show-fewer`,
`latest-source-click`). Helps/Hurts is a whitelist — results,
confirmed signings/sales, injuries/suspensions, imposed points
deductions, directional relegation odds moves (our odds easing /
a rival's shortening Helps; the reverse Hurts) and directional
fixture congestion (a rival's congestion Helps; ours Hurts) only;
no clear direction is Watch. Rumours, managers, fan unrest,
boardroom, takeovers, PSR charges, postponements, call-ups,
contracts and fallouts are always Watch. One story, one tile: entity+event fuzzy dedupe (same player
banned/injured, same result, same transfer target — Garner x3,
Kelleher x2, Mateta x3 on 23 Dec 2026) runs at display
(`isSameStory`), in merge-snapshot (storage, newest wins) and in
the validator, which fails closed on stored duplicates.
Extraction prompt: docs/LATEST-PANEL-REFRESH-PROMPT.md. Local press angle: both
Latest and Doubters and believers carry a Local filter and pill
for Coventry Telegraph / CoventryLive and BBC Coventry &
Warwickshire items (`isLocalSource` in src/lib.ts, detected from
outlet label / source URL, no schema change); extraction prefers
those outlets for Coventry stories and hunts local pundit voices.
Named local voices (Ogrizovic, Gurney, Eakin, Bennett, Fox,
Foster, Turner, Jim Brown, Gould, Quinn, Dublin, Morrison,
Hartson, McAllister, Strachan, Kilbane) count as local in
Doubters and believers even in national outlets (`isLocalPundit`).
Club voices — Lampard, Doug King, Dean Austin, players — go in
Latest only, category `Club voice`, with a Club filter/pill
(`isClubVoice`); they are never pundits.
Fixture filters sit on one scrollable line: All / Six-pointers /
Home / Away combinable with difficulty 1 Banker · 2 Winnable ·
3 Scrap · 4 Underdogs · 5 Free hit, faceted counts, toggle the
active difficulty off or use Reset to clear both
(`fixtures-filter-*`, `fixtures-difficulty-*`,
`fixtures-filter-reset` events). Page order runs frequent
first, rare last — Weekend, Rivals/Table, Outlook (likely final total), Fixtures,
Simulator, Latest, Pundits, Wildcard, Method — and the sticky
nav mirrors it (#changed/#window kept as anchor aliases to Latest). Pundit filter, Show more/fewer
and source clicks fire GoatCounter events (`pundits-filter-*`,
`pundits-show-more`/`pundits-show-fewer`, `pundit-source-click`). Pundit
sentiment is reading material only and never feeds the model,
simulator or any percentage. (The merge script already union-merges
pundits and caps at 100; the validator blocks stripping them and
rejects more than 100. The grid shows the most recent take per
pundit; earlier takes stay stored behind the "Changed tune?"
toggle on each card.)

## Form xPts and match-leverage pipeline

Before validation/publishing, run in this order:

```bash
node scripts/merge-snapshot.mjs new-snapshot.json data.json merged.json
node scripts/compute-form-xpts.mjs merged.json
node scripts/compute-leverage.mjs merged.json
node scripts/validate-data.mjs merged.json data.json
node scripts/update-seo-pages.mjs merged.json .
```

`compute-leverage.mjs` adds match leverage to every remaining fixture:
the site model's survival % with that result fixed as a win, draw and
loss, the swing between win and loss in percentage points, each
outcome's delta against the unfixed baseline, and a rank across the
run-in. It is an offline replica of the browser Monte Carlo (same
scrap, market-xPts simulation and seed) run over 50,000 seasons with
common random numbers — each simulated season is recorded once and
every win/draw/loss counterfactual is derived from that same season,
so swings are paired comparisons, not independent re-runs. It takes
about two seconds. Leverage is shown only on the fixture cards and in
the run-in summary; the hero estimates are unchanged. Card labels are
relative by rank (top five season-defining, next seven huge, rest
big) and ranks read "2nd biggest of 22"; the validator enforces the
label bands. Fixture bookmaker prices (`oddsNote`) are always displayed
fractional — decimal prices are converted at display time to the
nearest standard fractional price, stored data unchanged. If the snapshot
cannot support it, leverage is null and the validator warns instead of
blocking publication.

`compute-form-xpts.mjs` preserves odds-implied `marketXPts`, derives
`formXPts` from goals scored/conceded this season (attack/defence-leak
ratings shrunk toward the league average with an eight-game prior,
home advantage, Poisson scoreline grid), and sets
`blendedXPts = 50% market + 50% form`. Form/blend are shown only in the
fixtures section, where the blend also sets difficulty (1 Banker, 2 Winnable,
3 Scrap, 4 Underdogs, 5 Free hit); `xPts` aliases
`marketXPts`, so the headline survival estimates, simulator, distribution,
projections and SEO totals remain market-based. Form xPts are not xG.
If form data is missing/invalid, the fixtures-only blend falls back to market
and the validator warns instead of blocking publication.


## Staging, error monitoring, handover

- Staging mirror: https://skybluesurvival.co.uk/staging/ (noindex, no
  analytics, regenerated by `bun run build` along with content-hash
  cache-busting and the prerendered hero in `index.html`).
- JS errors report to Sentry (errors only, EU ingest, no PII, no
  replay/tracing/logs; live hostname only, never staging/preview)
  via a hand-rolled minimal envelope in `src/error-monitor.ts`
  (no Sentry SDK — it cost ~96KB of bundle), plus sanitised
  GoatCounter `js-error-*` events; no cookies, no personal data.
- Analytics opt-out: https://skybluesurvival.co.uk/analytics-opt-out.html
  sets GoatCounter's `skipgc` local-storage flag (idempotent, no
  analytics on that page, footer-linked). Visit once per browser/device,
  including in-app browsers; clearing site data removes it. Custom
  events and `js-error-*` respect it too. Hugo automation never counts:
  visual/E2E/a11y block `gc.zgo.at`, previews/staging strip the script,
  smoke/uptime are plain fetches with no JS. Optional extra: GoatCounter
  Settings → Tracking → Ignore IPs (excludes the whole household IP).
- `docs/BUS-FACTOR.md` is the handover/runbook doc: accounts, pipeline,
  manual publish, rollback. CI re-runs the test suite on push/PR.
