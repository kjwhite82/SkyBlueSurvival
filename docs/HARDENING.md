# Hardening — Coventry City Survival Tracker

> Current process (1 Jan 2027): gated publishes push via the
> fine-grained PAT with no approval tap, deploy is the gated
> Actions workflow (test job must pass before Pages updates),
> data publishes 06:45/12:45/18:45 non-matchdays and hourly
> around Premier League matchdays, nothing 23:00-06:00.
> Recovery from a wedged deploy is a fresh workflow run, never
> re-run failed jobs (duplicate artifact). See ../README.md +
> BUS-FACTOR.md. Approval-tap / local-only wording below is
> historical (22-24 Dec 2026) and superseded where it conflicts.

Repo: `kjwhite82/SkyBlueSurvival` · Live: https://skybluesurvival.co.uk/
(GitHub Pages, branch `main`, root). Written 22 Dec 2026.

**Status: everything in this document is local / not yet live.** Nothing
here has been published or pushed, and no GitHub settings have been
changed. Two kinds of step remain, and they are different:

1. **Files Hugo can push** (with Kevin's usual approval tap):
   `.github/dependabot.yml`, this file, `ROLLBACK.md`,
   `scripts/error-alert-check.mjs`, `tests/hardening-docs.test.mjs`.
2. **Things only Kevin can do in the GitHub web UI**, because the Muse
   GitHub integration has no `workflow` scope and cannot change repo
   settings: adding `.github/workflows/codeql.yml` (section 4), the
   security switches (sections 2–3), and branch protection (section 6).
   Exact clicks for each are below. Total: roughly 15 minutes, once.

## 0. Deploy gate — live is only replaced on green (Kevin, 22 Dec 2026)

"Shouldn't replace live unless tests pass." Three layers, in order:

1. **Local publish gate.** `scripts/publish.mjs` is the only sanctioned
   push path: it runs `bun run test:all` first and pushes nothing on
   failure (no `--force` flag exists). It also refuses binaries and
   workflow files. Kevin's approval tap still applies to the push.
2. **Actions deploy gate (the important one).** Pages-from-branch
   serves every push to `main` immediately, before CI finishes, so a
   red commit is live until fixed. `.github/workflows/deploy.yml`
   fixes that: on push to `main` a `test` job runs the full gate in
   GitHub (build, typecheck, tests, validator, strict visual, E2E,
   axe/Lighthouse); the `deploy` job `needs: test`, rebuilds from
   `src/`, stages only the publishable site tree, and deploys via
   `actions/deploy-pages`. **If tests fail, deploy never runs and the
   previous green deployment stays live.** That is also why no
   auto-rollback is needed: a bad build never replaces the good one.
   Rollback (`ROLLBACK.md`) is then just revert-the-commit, which
   itself passes through the same gate.
3. **Staging branch for code publishes.** Code/methodology changes go
   `publish.mjs --branch staging` first; CI (`tests` workflow, triggers
   on any branch push) must go green on `staging`; only then promote
   the identical files with `--branch main`. So `main` itself never
   carries a red commit, not just the live site. The hourly data
   publish stays direct-to-`main` (local gate + layer 2 protect it;
   staging would double approval taps every hour for data that
   already passed the same gate locally).
4. **Branch rulesets** (section 6) on both `main` and `staging`:
   restrict deletions + block force pushes + linear history.
   Deliberately *not* required PRs/status checks on `main`: they would
   break the hourly direct data pushes, and layers 1–3 already stop
   untested code reaching live or `main`. Manual work is one-time
   only: paste workflows, switch Pages source, create rulesets,
   enable security switches. Everything after that is automated
   apart from Kevin's existing approval tap per push.

**Kevin one-time UI steps, in this order:**

1. Repo → **Add file → Create new file** → filename
   `.github/workflows/deploy.yml` → paste the local copy → commit to
   `main`. (This push itself still deploys the old branch way; the
   content is unchanged site code, so that is fine.)
2. **Settings → Pages → Build and deployment → Source** → change from
   *Deploy from a branch* to **GitHub Actions**.
3. **Actions** tab → open the `deploy` run for that commit → confirm
   `test` then `deploy` both green → load https://skybluesurvival.co.uk/
   and check the hero figures match `data.json`.
4. From then on: red CI = live site unchanged. Do not switch the
   source back to branch except as a documented emergency rollback.

## 1. What we are protecting against

This is a static fan site: no server, no database, no user accounts, no
secrets in the repo. The realistic risks, in order:

| Risk | Defence |
| --- | --- |
| A bad publish (wrong numbers, broken page) | `bun run test:all` gate, fail-closed data validator, `ROLLBACK.md` drill |
| A vulnerable dependency shipping unnoticed | Dependabot alerts + security updates + weekly grouped updates (section 2) |
| A code flaw (XSS via data/news text, workflow injection) | CodeQL scanning of JS/TS and of the workflows themselves (section 4) |
| Someone reporting a flaw publicly before it is fixed | Private vulnerability reporting (section 3) |
| Accidental force-push / branch deletion wiping history | Branch ruleset (section 6) |
| Visitors hitting JS errors nobody sees | GoatCounter `js-error-*` events + daily alert check (section 7) |
| Slow visual regression nobody notices | Screenshot baseline + drift review process (section 8) |
| "Where did this number come from?" | Provenance trail in `data.json` + commit history (section 9) |

Explicitly out of scope / not worth it here: signed commits (would break
the automated data pushes, which are unsigned), required deployment
approvals on the `github-pages` environment (would block every hourly
data publish), and build attestations/SLSA (Pages serves the repo tree
directly; there is no build artefact to attest).

## 2. Dependabot: alerts, security updates, version updates

`.github/dependabot.yml` (new, local) configures **version updates**:
weekly on Mondays 07:00 Europe/London, one grouped PR for minor/patch
bumps, React + react-dom + react-query grouped as a set, majors arriving
individually, max 5 open PRs, plus a `github-actions` block for the
workflow files. The repo uses Bun; Dependabot's `bun` ecosystem supports
the text-based `bun.lock` in this repo. Patch-only PRs auto-merge
once the `test` check is green (see §6b); minor/major PRs need
Kevin's review, CI green, and ideally `bun run test:all` locally
before merging a major.

That file does **not** turn on alerts. Kevin, one-time UI steps:

1. Open the repo → **Settings** tab → left sidebar, under *Security* →
   **Advanced Security**.
2. **Dependency graph** → **Enable** (if not already on; alerts need it).
3. **Dependabot alerts** → **Enable**.
4. **Dependabot security updates** → **Enable**. (This is what opens
   automatic fix PRs when an alert has a patched version.)
5. Optional but recommended: **Grouped security updates** → **Enable**,
   so a bad week produces one PR, not five.
6. Check the result: repo **Security** tab → **Dependabot** should list
   current alerts (hopefully none) rather than an "enable" prompt.
7. Notification sanity: GitHub → profile **Settings → Notifications** →
   make sure Dependabot alerts email Kevin. An alert nobody sees is
   decoration.

Triage rule: critical/high alerts get looked at the same day (merge the
security-update PR after tests, or note why not in the alert). Medium/
low can ride along with the Monday grouped PR. Dismissing an alert
requires a reason in the UI — never dismiss just to clear the badge.

## 3. Private vulnerability reporting + secret scanning

Same page: **Settings → Advanced Security**.

1. **Private vulnerability reporting** → **Enable**. This adds a
   "Report a vulnerability" button under the repo **Security** tab so a
   finder can tell Kevin privately instead of opening a public issue.
   Reports arrive in **Security → Advisories**; GitHub emails Kevin.
   (Public repos only — this repo is public, so it is available free.)
2. **Secret scanning** → **Enable** if offered, and **Push protection**
   → **Enable**. Free for public repos. There should never be a secret
   in this repo; push protection is the seatbelt that stops one being
   committed by accident (e.g. pasting a GoatCounter API token — see
   section 7 — into a script).
3. Leave **Code scanning** for section 4 — it needs a choice, not just
   a toggle.

## 4. CodeQL: Kevin pastes the workflow via the UI

`.github/workflows/codeql.yml` (new, local) is an **advanced setup**:
`javascript-typescript` (src/ + scripts/) and `actions` (the workflow
files themselves), `build-mode: none`, least-privilege permissions
(`contents: read`, `security-events: write`, `actions: read`), running
on push/PR to `main`, weekly Monday 06:23 UTC, and manually via
`workflow_dispatch`. It uses `actions/checkout@v5` and
`github/codeql-action/*@v4`, default query suite first (clean baseline
before considering `+security-extended`).

**Why Kevin must add it:** the Muse GitHub integration lacks the
`workflow` scope, so Hugo cannot push anything under
`.github/workflows/`. Exact steps:

1. First check for a clash: **Settings → Advanced Security → Code
   scanning**. If CodeQL **default setup** is already enabled, it must
   be turned off before adding an advanced-setup workflow — GitHub
   rejects/conflicts the two. Click the **…** menu next to *CodeQL
   analysis* → **Disable** (or **Switch to advanced** if offered, then
   replace the generated file content with ours in step 3). If it says
   "Not configured", do nothing here.
2. Go to the repo **Code** tab → **Add file → Create new file**.
3. In the filename box type exactly `.github/workflows/codeql.yml`
   (typing the slashes creates the folders). Paste the full contents of
   the local `.github/workflows/codeql.yml`. Do not rename it.
4. **Commit changes…** → commit directly to `main` with a message like
   `ci: add CodeQL scanning (javascript-typescript + actions)`.
5. Open the **Actions** tab: a **CodeQL** run should start from the
   push. Wait for both matrix jobs — `Analyze (javascript-typescript)`
   and `Analyze (actions)` — to go green.
6. Open **Security → Code scanning**: results land there. Triage any
   alerts before doing anything else: fix, or dismiss with a written
   reason ("false positive because…", "won't fix because…"). Do not
   bulk-dismiss to get a clean page.
7. Tell Hugo it is live, so the check names can be added to branch
   protection later (section 6, strict mode) and the weekly digest can
   include open CodeQL alerts.

If the first run fails on permissions, re-check the `permissions:` block
was pasted intact — `security-events: write` is the one that matters for
uploading results.

## 5. actions/checkout v4 / Node 20 deprecation

`.github/workflows/test.yml` pins `actions/checkout@v4`. That major runs
on the **Node 20** action runtime, which GitHub has deprecated: Node 20
actions are being forced onto newer runtimes and support will be
removed, so runs will start warning and eventually fail. The fix is a
one-line bump to `actions/checkout@v5` (Node 24) or newer.

Per the agreed split of work, this hardening batch does **not** edit
`test.yml` (another change owns it). Two safe routes, either is fine:

- Let Dependabot do it: the new `github-actions` block in
  `dependabot.yml` should propose the checkout major bump as its own PR
  on the first Monday run. Merge that one promptly after CI passes.
- Or Kevin/Hugo edits the single line `uses: actions/checkout@v4` →
  `uses: actions/checkout@v5` in the GitHub UI (Hugo cannot push
  workflow files — same `workflow`-scope limit as section 4).

The new `codeql.yml` already uses `@v5`; do not downgrade it to match
`test.yml`. Same check applies to `oven-sh/setup-bun@v2` when Dependabot
proposes its next major.

## 6. Branch protection for `main`: exact settings

The constraint that shapes everything: **the data pipeline pushes
directly to `main` every hour** (with Kevin's approval tap per push),
and Kevin is the sole maintainer. Classic "require a pull request +
approval" protection would break the pipeline and leave Kevin unable to
approve his own PRs. So: light protection now, strict protection only
if/when publishing moves to a PR flow.

### 6a. Recommended now (light — keeps the pipeline working)

Kevin: repo **Settings → Rules → Rulesets → New ruleset → New branch
ruleset**, then set exactly:

- **Ruleset name:** `main-protection`
- **Enforcement status:** **Active**
- **Bypass list:** add **Repository admin** (so Kevin can always
  force a fix in an emergency, e.g. during a rollback). Nobody else.
- **Target branches:** **Add target → Include default branch**
  (that is `main`).
- Tick these rules:
  - ✅ **Restrict deletions**
  - ✅ **Block force pushes**
  - ✅ **Require linear history** (direct commits and rebases fine;
    blocks merge-commit spaghetti; does not affect the pipeline)
- Leave **unticked**, deliberately:
  - ❌ **Require a pull request before merging** — would block the
    hourly direct data pushes.
  - ❌ **Require status checks to pass** — with direct pushes the
    checks run *after* the push; gating only bites in a PR flow.
    CI still runs on every push and a red run still needs attention.
  - ❌ **Require signed commits** — automated pushes are unsigned.
  - ❌ **Restrict who can push** / **Require deployments to succeed** /
    **Require code scanning results** — all break or stall publishing.
- **Create** (bottom of page).

Net effect: history cannot be rewritten or deleted by accident or by a
compromised token, Kevin keeps an emergency bypass, publishing is
unchanged. (Classic equivalent if preferred: **Settings → Branches →
Add branch protection rule**, pattern `main`, tick *Require linear
history* and leave *Allow force pushes* / *Allow deletions* unticked
and *Do not allow bypassing the above settings* unticked. The ruleset
above is the current UI and is preferred.)

### 6b. Dependabot patch auto-merge (23 Dec 2026)

Kevin approved Dependabot auto-merge for patch updates only, and
declined required status checks on `main` (with an admin bypass they
would not gate Kevin/Hugo pushes anyway; the local publish gate and
the Actions deploy gate are the real protection, and required checks
would otherwise block the hourly direct data pushes).

Because there are no required checks, `gh pr merge --auto` must NOT
be used: with nothing required, auto-merge would merge immediately,
before tests run. Instead
`.github/workflows/dependabot-auto-merge.yml` (Kevin pastes via UI;
also enable Settings → General → Allow auto-merge) polls the `test`
check on the PR head commit and squash-merges only once it completes
successfully; a failed/timed-out check leaves the PR open. Minor/
major Dependabot PRs never auto-merge. Dependabot groups are split
patch/minor so patch-only PRs exist (fetch-metadata reports the
highest update type in a group).
Note: a merge performed via GITHUB_TOKEN may not trigger the deploy
workflow; the next hourly data publish redeploys anyway.

### 6c. Strict mode (later, only after publishing moves to PRs)

Do **not** enable these until the hourly publisher opens PRs (with
auto-merge on green) instead of pushing to `main`. Then edit the same
ruleset and additionally tick:

- ✅ **Require a pull request before merging**: required approvals **0**
  while Kevin is solo (1 once there is a second reviewer), ✅ *Dismiss
  stale pull request approvals when new commits are pushed*, ✅ *Require
  conversation resolution before merging*.
- ✅ **Require status checks to pass**: add `test` (the job in
  `test.yml`) and, once CodeQL has a green baseline,
  `Analyze (javascript-typescript)` and `Analyze (actions)`. ✅
  *Require branches to be up to date before merging*.
- ✅ **Require code scanning results** (CodeQL, high-or-higher) once
  the baseline is clean — not before, or every publish queues behind
  pre-existing alerts.

## 7. Error-alert loop (GoatCounter `js-error-*`)

Already live: `src/error-monitor.ts` sends sanitised `js-error-<slug>`
events to GoatCounter (no stack, no query string, no personal data,
max 5 distinct slugs per session, staging excluded). What was missing
is anything *reading* them. `scripts/error-alert-check.mjs` (new,
local) closes the loop:

- **Inputs, first match wins:** `--file <export.json>` → `--stdin` /
  piped stdin → live API using `GOATCOUNTER_API_TOKEN` env var against
  `https://skybluesurvival.goatcounter.com/api/v0/stats/hits`
  (`Authorization: Bearer …`, token never printed). With no input and
  no token it refuses to guess.
- **Thresholds:** alert when total js-error events ≥ **5** in the
  window **or** any single slug ≥ **3** (`--threshold` / `--per-slug`,
  env `ERROR_ALERT_THRESHOLD` / `ERROR_ALERT_PER_SLUG`). Default window
  `--days 2` (today + yesterday) so an evening-publish spike is caught
  next morning.
- **Exit codes are the contract:** `0` = checked, below threshold, stay
  silent · `1` = alert, message Kevin with the slugs · `2` = could not
  check (no token/input, bad export, API error) — never treat `2` as
  "all clear". `--json` gives the scheduler a machine-readable report.

### One-time setup (Kevin, ~2 minutes)

1. GoatCounter (`skybluesurvival.goatcounter.com`) → **Settings →
   Password, MFA, API** → create an API token, read-only if offered,
   named e.g. `error-alert-check`.
2. Put it in Secure Vault / the scheduler secret store as
   `GOATCOUNTER_API_TOKEN`. **Never commit it** (push protection,
   section 3, is the backstop). Hugo does not need to see it in chat.
3. Until the token exists, the script still works from an exported
   JSON file/stdin — but the daily cron needs the token.

### Daily cron wiring (for the parent agent to schedule)

- **When:** daily **05:45 Europe/London** (before the 6am briefing, so
  an alert can fold into it rather than arriving as a second ping).
- **Command:** `node scripts/error-alert-check.mjs --json` from the
  site directory, with `GOATCOUNTER_API_TOKEN` injected from the vault
  and `GOATCOUNTER_SITE=skybluesurvival`.
- **On exit 0:** silence. Log the JSON line only.
- **On exit 1:** message Kevin once with total, top slugs + counts, and
  the likely suspect (most recent publish time). De-duplicate by
  slug + date: the 2-day window means the same spike can alert on two
  consecutive mornings — second day only re-alerts if the count grew.
- **On exit 2:** message Kevin that the check itself is broken (token
  revoked/expired is the usual cause) — once, then daily until fixed.
  A silently dead monitor is worse than none.
- **Tuning:** after two weeks, review the logged totals. If normal
  background noise (odd browser extensions etc.) sits near the
  thresholds, raise `--threshold` to ~2× the typical daily total
  rather than ignoring alerts. If a real incident slipped under, lower
  `--per-slug` to 2. Change thresholds in the cron definition, not by
  editing the script defaults casually.
- **Response playbook on alert:** check what published most recently →
  if the spike starts at a publish, roll back first (`ROLLBACK.md`),
  debug second → reproduce locally with the slug as the clue (slugs are
  sanitised error name + first words, digits stripped) → fix, re-run
  `bun run test:all`, republish, watch the next day's count fall.

## 8. Visual drift review process

`scripts/visual-check.mjs` screenshots PC/tablet/mobile widths (full
run) or 3 widths (`--quick`, as in CI), writes
`visual-check-output/report.html` (contact sheet), `report.json`, and
per-width PNGs, and compares screenshot hashes against
`scripts/visual-baseline.json`. Drift is a **warning, never a failure**
— data changes legitimately change pixels — which means a human/agent
has to actually look. Process for every code publish (data-only
publishes: `--quick` is enough):

1. Run `bun run test:all` (includes the visual check) or
   `node scripts/visual-check.mjs` for the full width set.
2. Read the warnings in `report.json` / console output. For each
   `baseline drift <file>: N% size change` warning, open that PNG (and
   `report.html` for the contact sheet) and classify:
   - **Data-only change** (numbers/fixtures moved, layout identical) →
     expected; no baseline update needed.
   - **Intentional design change** → verify it looks right at *every*
     width, especially mobile 360/390 (orphaned single words, tap
     targets, badge position), then update the baseline in step 3.
   - **Unexplained change** → treat as a regression until proven
     otherwise. Do not publish; do not update the baseline to silence
     it. Diff against the previous publish / `staging/` to find what
     moved.
3. Updating the baseline is a deliberate act, same commit as the design
   change that caused it:
   `node scripts/visual-check.mjs --update-baseline`, then commit
   `scripts/visual-baseline.json` with a commit message saying what
   changed visually and why. Never run `--update-baseline` as part of
   an automated/data publish.
4. Serious issues (overflow, console errors, broken interactions) exit
   non-zero and block publishing regardless of drift classification.
5. Monthly, eyeball the full contact sheet even if nothing warned —
   hashes only catch change, not slow ugliness (e.g. a pundit list
   growing past its design).

## 9. Provenance: where every number came from

- **Data:** `data.json` is self-describing. `snapshot.asOf` dates the
  snapshot, `snapshot.sources[]` lists labelled source URLs (Opta,
  bookmakers, fixtures), and `snapshot.provenance` records the merge
  (`mergedAt`, `coreAccepted`, rejection reason, table state, editorial
  items added). The pipeline that fills it — hourly deterministic core
  from the Fantasy Premier League API with a never-go-backwards guard,
  hourly editorial extraction, `scripts/merge-snapshot.mjs`,
  fail-closed `scripts/validate-data.mjs` — is documented in
  `BUS-FACTOR.md`. If a number is challenged, the answer chain is:
  live `data.json` → its `sources`/`provenance` → the commit that
  published it → the gate output for that publish.
- **Code/dependencies:** `bun.lock` pins every dependency version;
  Dependabot PRs (section 2) are the only routine route for changing
  them, each with its own reviewable diff. The dependency graph
  (Security tab) is the inventory; export it from there if an SBOM is
  ever asked for — no extra tooling needed at this scale.
- **Publishes:** one commit per publish, message stating what changed
  (data refresh with `asOf`, or the feature/fix), changelog entry +
  release-highlights pack for code publishes (existing rule). Never
  publish `data.json` alone — `index.html` prerender, `staging/`, SEO
  pages and `sitemap.xml` move with it (see `BUS-FACTOR.md`), or the
  provenance chain forks.
- **Attribution:** Opta probabilities and bookmaker prices are quoted
  for commentary with sources linked on the page; the badge is original
  artwork; not affiliated with the club/league/Opta/bookmakers; not
  betting advice. Keep those statements intact in any redesign — they
  are part of the site's legal provenance, not decoration.

## 10. Cadence

| When | What | Who |
| --- | --- | --- |
| Every publish | `bun run test:all` gate; visual drift classified (section 8) | Hugo, Kevin approves push |
| Daily 05:45 | Error-alert check; silence unless exit 1/2 (section 7) | Cron (to be scheduled) |
| Mondays | Dependabot grouped PR + CodeQL scheduled run; review/merge/triage | Kevin + Hugo |
| Same day | Critical/high Dependabot or CodeQL alert | Kevin + Hugo |
| Monthly | Dependency/security review, full visual contact sheet, check token/rule settings still as documented here | Hugo reports, Kevin decides |
| Quarterly | Re-run the rollback drill (`ROLLBACK.md`) and update its timings | Hugo |

## 11. Kevin's one-time checklist (done 22-23 Dec 2026; kept for reference)

- [x] Settings → Advanced Security: Dependency graph, Dependabot
      alerts, Dependabot security updates (+ grouped) **Enable** (§2)
- [x] Same page: Private vulnerability reporting, Secret scanning,
      Push protection **Enable** (§3)
- [x] Same page: CodeQL default setup **off** if it was on (§4 step 1)
- [x] Add file `.github/workflows/codeql.yml`, paste local copy,
      commit to `main`; confirm both Analyze jobs green (§4)
- [x] Settings → Rules → Rulesets: create `main-protection` exactly as
      §6a (deletions + force pushes blocked, linear history, admin
      bypass, nothing else ticked)
- [x] GoatCounter read-only API token → Secure Vault as
      `GOATCOUNTER_API_TOKEN` (§7)
- [x] Approve Hugo pushing the non-workflow hardening files, and
      merging the Dependabot `actions/checkout` v5 bump when it lands
      (§5)
- [x] Tell Hugo when done, so the daily error-alert cron gets scheduled
      and CodeQL/Dependabot join the weekly digest
