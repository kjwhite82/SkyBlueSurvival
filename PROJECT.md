# Coventry City Survival Tracker — Project Overview

Start here. This page explains what the project is, how it works,
and where to read more. Every other document is linked from here.

## What it is

An unofficial fan site tracking Coventry City's chances of staying
in the Premier League in 2026/27: https://skybluesurvival.co.uk/

It shows three survival estimates side by side — Opta's
supercomputer, the bookmakers' prices, and our own Monte Carlo
model — plus the league table, rival risk, likely final total, remaining
fixtures, a scenario simulator, a matchweek rooting guide (who to
back in rival games, then a verdict after results), the latest
relegation-battle news, and what pundits are saying.

It is not affiliated with Coventry City FC, the Premier League,
Opta or any bookmaker. The badge is original artwork. Nothing on
the site is betting advice. Odds are always shown as fractions,
and the copy hedges honestly ("could", "~") because nobody knows
who stays up until it happens.

## How it works

- **Static site, no server.** React + TypeScript in `src/`, built
  with Bun into `assets/`, hosted on GitHub Pages. Everything the
  page shows comes from one file: `data.json`.
- **Checked through the day, republished on change.** An agent
  checks the table, Opta, odds, fixtures, news and pundits —
  editorial checks at 06:30, 12:30 and 18:30, publishing at 06:45, 12:45 and 18:45 when no Premier League matches are on; on any PL matchday (any clubs) hourly publishing from 1h before first kick-off to 1h after last full-time (kick-off+2h15), editorial 15 minutes before each publish, 11:45/11:30 added when first kick-off is before 12:45, last publish 22:45, nothing 23:00–06:00 (Europe/London; schedule trial from 29 Dec 2026, logic in scripts/update-schedule.mjs) — and only publishes when something
  material changes, plus a minimal checkedAt-only publish after
  each full check. The footer shows last checked and last change;
  a quiet check never fakes a fresh change time.
- **Never goes backwards.** Incoming data is merged field by field
  (`scripts/merge-snapshot.mjs`); a regressed table is rejected,
  the last good data stays live, and validation fails closed.
- **Nothing publishes unless tests pass.** `bun run test:all` is
  the gate: build, lint, format, strict typecheck, unit/pipeline/
  data tests, coverage threshold, deploy-stage guard, data
  validator, visual checks, end-to-end browser flows, accessibility
  and Lighthouse. GitHub Actions re-tests before deploying.
- **Versioned.** The footer and What's new page show the version
  (`package.json` is the source of truth). What's new lists new
  functionality only; the full history is in the changelog.
- **Privacy-friendly.** GoatCounter analytics and Sentry error
  monitoring (errors only, EU, no PII), no cookies, an opt-out
  page that silences both, owner's own visits excluded.

## Repository layout

Root holds the entry points (PROJECT, README, CODING, ROADMAP,
CHANGELOG) and the site itself; longer runbooks and reviews live
in `docs/`. Source is `src/`, scripts are `scripts/`, tests are
`tests/`, built output is `assets/` + `staging/`.

## Where to read more

| Document | What it covers |
|---|---|
| [README.md](README.md) | Architecture, `data.json` schema, developing, testing, hosting, refresh pipeline, tagging rules |
| [CODING.md](CODING.md) | Coding guidelines: toolchain, checks, lint/format, TypeScript, coverage, code rules, monitoring |
| [ROADMAP.md](ROADMAP.md) | The merged to-do list and roadmap (done items removed) |
| [CHANGELOG.md](CHANGELOG.md) | Full history of every release, newest first |
| [BUS-FACTOR.md](docs/BUS-FACTOR.md) | Handover runbook: accounts, pipeline, running it by hand, what to do if it breaks |
| [HARDENING.md](docs/HARDENING.md) | Security hardening: GitHub settings, CodeQL, Dependabot, rulesets (partly historical — see banner) |
| [TESTING-AND-DEPLOYMENT.md](docs/TESTING-AND-DEPLOYMENT.md) | Testing/deployment review and risk register (partly historical — see banner) |
| [ROLLBACK.md](docs/ROLLBACK.md) | How to roll back a bad publish (partly historical — see banner) |
| [LATEST-PANEL-REFRESH-PROMPT.md](docs/LATEST-PANEL-REFRESH-PROMPT.md) | The exact rules for collecting "Latest in the relegation battle" news, including Money/Pressure tagging |

## Standing rules

- Live code is never replaced unless the full gate passes.
- Every bug fix gets a test, including a UI test when visible.
- Every release publish confirmation to Kevin includes a short
  test plan for mobile and PC: the visible changes as bullets,
  then exactly what to check and where on each (Kevin, 24 Dec
  2026). No internal detail dump.
- Fan voice ("us/we"), short team names, no orphaned single word
  on a line, easy-to-read text on mobile.
- One story, one tile, one impact (Helps us / Hurts us / Watch);
  tags (£ Money, Pressure, Local, Club) may stack. Pressure is
  incumbent-manager only — candidate rumours never count.
- UI suggestions are benchmarked against quality sites first
  (Kevin, 24 Dec 2026): before proposing a UI change, compare
  with best-in-class examples (e.g. Opta Analyst, BBC Sport,
  FiveThirtyEight-style data pages, Linear/Stripe-grade product
  UI), name what they do better, and only suggest what beats or
  matches that bar for our fans — no novelty for its own sake.
- All documents stay human-legible and current: when the process
  changes, the docs change in the same publish.
- Spend nothing, cancel nothing, send nothing and push nothing
  beyond the agreed gated publishing without Kevin's go-ahead.
  Workflow files are pasted by Kevin via the GitHub UI (the agent
  has no workflow scope).
