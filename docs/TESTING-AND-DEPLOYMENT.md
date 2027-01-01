# Sky Blue Survival — testing, deployment & product review

> Current process (1 Jan 2027): gated publishes push via the
> fine-grained PAT with no approval tap, deploy is the gated
> Actions workflow (test job must pass before Pages updates),
> data publishes 06:45/12:45/18:45 non-matchdays and hourly
> around Premier League matchdays, nothing 23:00-06:00.
> Recovery from a wedged deploy is a fresh workflow run, never
> re-run failed jobs (duplicate artifact). See ../README.md +
> BUS-FACTOR.md. Approval-tap / local-only wording below is
> historical (22-24 Dec 2026) and superseded where it conflicts.

22 December 2026. Written for Kevin after the styling audit. Honest version:
what exists, what was actually run, what is still a gap, and what a
commercial product would have that this (deliberately £0, one-person,
agent-run) site does not — with effort and priority, not theatre.

## Verdict up front

For a static fan site with no backend, no accounts and no payments, the
pipeline is now genuinely strong where it matters: data cannot regress,
publishing is gated by tests + visual checks, and every push still needs
Kevin's approval tap. The weakest points are not code quality — they are
(1) single points of failure (one unofficial API, one agent, one approval
tap, GitHub Pages), (2) no CI/staging, so the gate runs on the agent's
machine rather than in the repo, and (3) search-extracted Opta/odds/news
with no structured source. None of those need money to improve much;
they need process, which is mostly now written down.

## Current pipeline

| Stage | How | Cadence | Failure behaviour |
|---|---|---|---|
| Core data (table/fixtures/rooting) | Computed in code from Fantasy Premier League API, retries, stale-feed rejection | Hourly | Never-go-backwards guard; last good core stays live |
| Opta / odds / news / pundits | Two small search extractions + agent pundit search | hourly | Isolated: one failing source does not freeze the page |
| Merge | `scripts/merge-snapshot.mjs` monotonic merge, provenance stamped | Each publish | Regressed core rejected, editorial still publishes |
| Derived data | `compute-form-xpts.mjs`, `compute-leverage.mjs` (50k sims, fixed seed) | Each publish | Deterministic; tested idempotent |
| Validation | `validate-data.mjs` fail-closed | Each publish | Blocks push, alerts Kevin |
| Publish gate | `bun run test:all` (below) | Each publish | Serious issue blocks push + alert |
| Publish | GitHub Pages from `main`, push-files, Kevin approval tap | hourly if changed | No change = silent, no push |
| Uptime | Hourly check, silent while healthy | Hourly | One alert per outage + recovery note |
| Analytics | GoatCounter, no cookies, custom events | Continuous | Weekly digest Mondays |
| Security review | Monthly cron (1st) + audit step in gate | Monthly | Alert only on vulnerability/outdated major |

## Test coverage matrix (all run 22 Dec 2026)

One command: `bun run test:all` — build → typecheck → tests → validator
→ visual check → dependency audit (warn-only). `bun test` alone: **62
tests, 1,094 assertions, ~4s, all passing.**

| Category | Covered | How |
|---|---|---|
| Unit logic | Odds conversion edge cases, implied/bookies-fair, dates/timezone, ordinals, impact rules (rumour/manager → Watch), dedupe, recent-window, fan voice, source labels, scrap/six-pointers, xPts accessors, verdict branches, survival colour | `tests/lib.test.ts` on `src/lib.ts` (pure logic extracted from App) |
| Model sanity | Fixed seed 20261221, 6,000 seasons; determinism, win-all > base > lose-all, City deduction never hurts, scenario window, median/p10/p90 ordering | lib tests; headline 54.4%, median 38 pts |
| Pipeline | Validator pass/fail (regression, spread, stripped kick-off, non-https URL, pundit cap/strip, bad JSON); merge monotonic/editorial/pundit cap/kick-off preservation; form xPts idempotent + fallback; leverage deterministic/monotonic/rank permutation; SEO bake idempotent, no partial writes, `$`-injection safe, BST sitemap date | `tests/pipeline.test.mjs` black-box CLI tests |
| Data integrity | 20 teams, arithmetic (played=W+D+L, GD=GF−GA), fixture count = 38−played, caps (pundits 100, tracker 30), https-only URLs, freshness fields parse | `tests/data-static.test.mjs` |
| SEO/meta/schema | lang/title/description/canonical/OG/robots/theme on 4 pages, JSON-LD parses (WebSite+FAQ), sitemap = 4 pages, robots, baked figures match data.json, internal links resolve | static tests |
| Security | No dangerouslySetInnerHTML/innerHTML/eval/document.write; no secrets-shaped strings; external scripts https-only (GoatCounter); target=_blank rel=noreferrer; validator rejects javascript:/data: URLs | static + pipeline tests |
| Performance | Static budgets: app.js <160KB gz (~96KB), app.css <25KB gz (~8KB), data.json <40KB gz (~11KB), badge/OG caps; single font import | static tests |
| Visual/UI | Headless Chromium PC 1440, laptop 1280, tablet 1024/834, mobile 390/360: overflow, clipped text, tap targets, contrast samples, a11y basics, console errors, raw-JS leak, cookies, keyboard Tab focus; interactions (fixture counts stable + Reset visible, nav ends, estimate tabs, simulator, wildcard, analytics events); stale/empty/large states; screenshots + contact sheet; baseline hashes (drift warns) | `scripts/visual-check.mjs`, full run 0 serious / 0 warnings, ~38s |
| Freshness/stale | Stale banner state tested visually; validator age checks; uptime + core-age alerts | visual + validator |
| Empty/large | Empty pundits/updates/tracker and 100-pundit cap rendered at mobile width, no overflow | visual states |
| Print/reduced motion | Print CSS (nav hidden, sections unbroken); reduced-motion emulated in visual check | theme.css |
| 404 | Deliberately no 404.html (GitHub Pages default; a SPA fallback would mask missing assets) — asserted in tests | static test |

### Tools: axe-core + Lighthouse (gaps closed 22 Dec 2026)

- **axe-core 4.14.1 + Lighthouse 13.9.1** installed as devDependencies
  (exact pins, £0) and wired into `bun run test:all` via
  `scripts/a11y-perf-check.mjs --quick` (axe mobile + Lighthouse mobile;
  full run adds desktop axe + desktop Lighthouse). CI step added to the
  workflow file locally — Kevin must paste it into GitHub (integration
  lacks workflow scope). Floors (regression guards): performance 45,
  accessibility 95, best-practices 90, SEO 95; axe serious/critical fail.
- **First real results (22 Dec 2026, mobile):** performance 51,
  accessibility 100, best-practices 96, SEO 100; LCP 4.2s, CLS 0.111,
  TBT ~3.9s. Performance is the honest weak spot: long page + Monte
  Carlo on load under throttling. Deferring simulations / code-splitting
  is the known optimisation, not yet done.
- **axe found and we fixed:** 19 label-content-name mismatches (estimate
  tabs + filter pills carried aria-labels that hid their visible text)
  and 3 colour-contrast failures (pace-bar "banked/to go" labels over
  light fills). Axe now reports 0 violations at mobile width.
- **Real fonts in screenshots:** visual check no longer blocks Google
  Fonts; it waits for Archivo (`document.fonts.check` verified true)
  before measuring/screenshotting, then runs a second DejaVu Sans
  worst-case metrics pass so layout stays font-independent. Baseline
  refreshed under real Archivo. Caveat: if fonts are unreachable in a
  given sandbox/CI run, that viewport warns and falls back.
- **Dependency audit:** attempted in gate, warn-only while registry
  audit endpoint unreachable. Versions pinned exact + bun.lock integrity
  hashes; monthly cron reviews.

## Monte Carlo methodology (Kevin asked: fixed seed, keep 6,000)

Already fixed-seed before this audit: `mulberry32(20261221)`, 6,000
seasons for headline/simulator; leverage uses 50,000 with common random
numbers. Same inputs → same answer, so scenario deltas are fair.
Performance measured 22 Dec: one 6,000-run simulation ≈285ms on this
(throttled) CPU; the page previously ran 7 simulations on load
(~1.1s), now identical runs are reused (base = city/no-city toggle,
empty scenario = base), saving ~2 runs. On a mid-range phone expect
roughly 2–4× desktop times for the remaining runs — acceptable, but it
is the main first-paint cost. If it ever feels slow, options in order:
defer W/D/L next-match sims until the simulator is scrolled to; drop to
4,000 runs (noise ±~0.8pp); move to a Web Worker. Not needed yet.

## Dependencies (22 Dec 2026)

Audit 22 Dec 2026 (registry metadata + OSV.dev querybatch; bun/npm audit
POST endpoints are 403-blocked in this sandbox): **0 known
vulnerabilities** across the 8-package tree, lockfile sha512 integrity
hashes all match the registry, no install scripts. Safe updates applied
locally and re-tested (62 tests + visual check pass): react/react-dom
19.2.5 → 19.2.9 (patch line; 19.3.1 minor also available), @tanstack/
react-query 5.100.10 → 5.108.9, tailwindcss 4.1.13 → 4.3.5 with
bun-plugin-tailwind 0.0.15 → 0.1.2. TypeScript stays 5.9.3 (latest 5.x);
6/7 are breaking majors — flagged, deferred, own migration if ever.
Everything exact-pinned; monthly cron reviews, gate audit retries.
Attack surface is small: static files, no server, no auth, no user
input stored. The one third-party script is GoatCounter (https, no
cookies, full DOM access by design — accepted risk; SRI would break on
their updates, self-hosting is the only stronger option). GitHub Pages
cannot set CSP/security headers; a meta-CSP would need hashes for
inline JSON-LD — documented accepted risk for a read-only fan site.

## Commercial product review: gaps, priority, effort

| Area | State | Gap / risk | Priority | Effort |
|---|---|---|---|---|
| SDLC | Agent builds locally, preview, Kevin approves push | No branches/PRs; main is production | Medium | Branch + PR per code change, data pushes direct: ~1h setup |
| CI | Gate runs on agent machine pre-push | Nothing runs in GitHub; a manual push bypasses gate | **High** | GitHub Actions running `bun test` + validator on push: ~1–2h, free tier |
| Staging | Local preview files (v14 etc.) | No hosted staging URL to share/check on real phone before publish | Medium | GitHub Pages preview branch or Cloudflare Pages free: ~1h |
| Rollback | Git history; revert = push previous files | No written runbook; data.json revert must not regress core | Medium | Documented below; ~15m |
| Monitoring | Hourly uptime, silent-healthy; GoatCounter | No error monitoring (JS crashes invisible); no alert if publish silently stops >24h in matchweek beyond core-age rule | **High** | Privacy-friendly error beacon (own tiny endpoint or GoatCounter event on window.onerror): ~1h |
| Incident response | Alerts to Kevin; fail-closed publishing | No severity/runbook doc | Low | This file + rollback section |
| Backups | GitHub repo is the backup; local workspace copy | Domain/DNS/account recovery depends on Kevin | Medium | Export DNS + account list to password manager: 15m Kevin |
| Security | See above; monthly review cron | No CSP headers possible on Pages; GoatCounter trust; FPL API unofficial | Medium | Cloudflare free tier in front would add headers/WAF: ~1h + DNS change |
| Privacy/legal | No cookies, disclaimer, original badge, attribution, not betting advice | Opta/odds systematic reuse is the legal grey area; no privacy page (arguably fine, no personal data) | Medium | One-paragraph privacy note in footer/method: 15m |
| Accessibility | axe-core in gate (0 violations mobile), Lighthouse a11y 100, 44px targets, contrast, keyboard focus | Screen-reader pass never done | Low | One NVDA/VoiceOver pass: 1h |
| Performance | Budgets tested; cache-busted assets; hero badge WebP 6.6/16KB (v1.5.8); font link/preconnect | Long page + Monte Carlo on load | Low | Perf budget ratchet if traffic holds |
| Analytics | Events + weekly digest | Referrer attribution needs UTM discipline | Low | Keep using UTM links |
| Release notes | CHANGELOG.md + footer "What's new" + highlights packs | New process, needs habit | Done | — |
| Support/contact | hello@ forwards to Kevin; X/Reddit | No response-time promise (fine for fan site) | Low | — |
| Cost | £0 + domain ~$5.66/yr | FPL/Opta sources free but unofficial | Low | — |
| Bus factor | Kevin + agent; everything in repo/README/this file | If agent unavailable, Kevin must run pipeline manually | **High** | README runbook exists; CI would reduce reliance |
| Documentation | README, CHANGELOG, this file, methodology on site | Space refresh internals documented in goal workspace, not repo | Medium | Copy refresh spec into repo docs: 30m |
| Data provenance | snapshot.provenance + sources list + as-of stamps | Opta/odds extraction not reproducible after the fact | Medium | Archive each published data.json is already git history |

### Architecture enhancements: implemented vs planned

Implemented locally in this batch: pure-logic extraction (`src/lib.ts`)
enabling unit tests; visual regression + baseline; publish gate;
changelog/release process; sim dedupe; validator/SEO hardening.
Implemented since (22-24 Dec 2026): CI + gated deploy workflows,
staging mirror, error monitoring, cache-busting, prerendered hero.
Still parked: service worker (offline shell — value low, stale-data
risk real), split data.json (not yet a problem), feature flags
(only when a risky feature needs them).

## Rollback runbook

1. Code: revert the bad commit in GitHub (or push previous `src/` +
   `assets/` + `index.html` from local git-less backup in workspace),
   approval tap, Pages redeploys in ~1 minute.
2. Data: never hand-edit live data.json backwards — the merge guard will
   fight it. Fix forward: correct the source, re-run merge → form →
   leverage → validate → gate → push.
3. Domain/DNS: Porkbun; records documented in memory/topic file.
4. If the agent is down: site keeps serving last published data; stale
   banner appears; Kevin can push a data.json manually via GitHub web UI.

## How the agent runs/reports each publish

Silent on success/no-change (Kevin's rule). Gate or validation failure:
alert with failing step + report path, nothing pushed, local restored
to live. Core rejected twice running or core >24h old in a matchweek:
alert. Code publishes: preview first, changelog + highlights pack,
Kevin approval tap, then paste-ready social drafts only where rules
allow. Monthly: security review, silent unless vulnerability/major.
