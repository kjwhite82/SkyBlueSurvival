# Rollback runbook — Coventry City Survival Tracker

> Current process (1 Jan 2027): gated publishes push via the
> fine-grained PAT with no approval tap, deploy is the gated
> Actions workflow (test job must pass before Pages updates),
> data publishes 06:45/12:45/18:45 non-matchdays and hourly
> around Premier League matchdays, nothing 23:00-06:00.
> Recovery from a wedged deploy is a fresh workflow run, never
> re-run failed jobs (duplicate artifact). See ../README.md +
> BUS-FACTOR.md. Approval-tap / local-only wording below is
> historical (22-24 Dec 2026) and superseded where it conflicts.

Live: https://skybluesurvival.co.uk/ · Repo: `kjwhite82/SkyBlueSurvival`
(GitHub Pages from `main`, root; redeploys ~1 minute after a push).
Companion: `HARDENING.md` (prevention), `BUS-FACTOR.md` (handover).

**Golden rules**

1. **Roll back first, debug second.** A wrong-but-live page costs more
   than a stale-but-correct one. The site already shows a stale-data
   note by design; it has no "wrong numbers" note.
2. **Revert the whole publish, never one file.** A publish is
   `data.json` + `index.html` (prerendered hero) + `staging/*` +
   `assets/app.js`/`app.css` + SEO pages + `sitemap.xml` moving
   together. Reverting `data.json` alone leaves the prerender and
   staging describing numbers the data no longer says.
3. **Data has a direction.** Never roll the table backwards past real
   results. If matches have been played since the bad publish, fix
   forward with a corrected snapshot instead of reverting (section 3).
4. **Nothing is pushed without Kevin's approval tap** — including the
   rollback. The runbook makes the decision fast; it does not remove
   the tap.

## 1. Decide: is this a rollback?

Roll back if any of these is true of the live site:

- Page blank, error fallback showing, or layout broken at mobile width.
- Headline numbers wrong (points/played/survival % disagree with
  reality or with each other — hero vs table vs gauge).
- `https://skybluesurvival.co.uk/data.json` fails validation, is
  truncated, or the table is not 20 teams.
- JS-error alert (`scripts/error-alert-check.mjs` exit 1) whose spike
  starts at the most recent publish.
- News/updates feed shows something defamatory, misattributed, or a
  rumour presented as confirmed.

Do **not** roll back for: stale data with the stale banner showing
(pipeline retrying is the designed behaviour), a single pundit take you
disagree with, odds moving, or cosmetic drift that can wait for the
next publish. Fix those forward.

## 2. Rollback procedure (code or whole publish)

Target: decision → live-again in **under 10 minutes**, most of it
GitHub Pages redeploy time.

1. **Identify the bad commit.** Repo → **Commits** on `main`. The bad
   publish is normally the latest commit; note its short SHA and time,
   and confirm the commit before it was good (its `data.json` `asOf`,
   or CI green on that commit in the **Actions** tab).
2. **Revert it.** Easiest reliable route, GitHub UI: open the bad
   commit → **…** (top right of the commit view) → **Revert** → create
   the revert. If GitHub offers a pull request for the revert, merge it
   immediately (this is the one PR that never waits for review).
   Equivalent with git, if a clone is handy:
   `git revert --no-edit <bad-sha> && git push origin main`.
   - Revert, don't reset/force-push: history stays intact, branch
     protection (`HARDENING.md` §6a) blocks force pushes anyway, and
     the bad commit remains available for debugging.
   - If several publishes stacked up since the last good state, revert
     them newest-first, one revert per publish, or revert the range:
     `git revert --no-edit <last-good-sha>..HEAD`.
3. **Wait for Pages.** Repo → **Actions** (or **Settings → Pages**)
   until the Pages deployment for the revert commit finishes
   (~1 minute).
4. **Verify live, in this order:**
   - `https://skybluesurvival.co.uk/` loads; hero points/played and
     survival % match the restored snapshot; no error fallback.
   - `https://skybluesurvival.co.uk/data.json` — 20-team table,
     `snapshot.asOf` is the restored date.
   - Mobile width spot-check (or `node scripts/visual-check.mjs
     --quick --url https://skybluesurvival.co.uk/`).
   - `https://skybluesurvival.co.uk/staging/` shows the same restored
     numbers (it is part of the same revert).
5. **Announce + log.** Tell Kevin: what was rolled back (SHA, publish
   time), what visitors saw and for how long, current live `asOf`.
   Add a `CHANGELOG.md` entry. If the bad publish was publicised
   (Reddit/X post), post a correction in the same place.
6. **Then debug.** Reproduce from the bad commit locally, fix, run
   `bun run test:all`, and republish as a normal publish. Add a test
   that would have caught it before republishing — a rollback without
   a new test is a loan.

## 3. Data-only incidents: fix forward vs revert

- **Bad data, no real results since:** revert as in section 2, then
  immediately re-run the refresh so `asOf` moves forward again.
- **Bad data, but matches played since the last good snapshot:**
  reverting would regress played/points, and the merge guard
  (`scripts/merge-snapshot.mjs`, never-go-backwards) will fight the
  next refresh. Instead: build a corrected snapshot from the live
  sources, validate it
  (`node scripts/validate-data.mjs <candidate> data.json`), rebuild
  (`bun run build` — prerender + staging), gate (`bun run test:all`),
  publish the full set. Same approval tap.
- **One wrong editorial item** (news tag, pundit, odds line): fix
  forward in the next refresh if harmless; revert the publish if it is
  defamatory/misattributed (section 1). Never hand-edit the table
  backwards to make numbers "look right".

## 4. If GitHub itself is the problem

- **Pages not redeploying:** check **Actions** for a failed Pages run
  and GitHub status; a revert commit still queues. The last deployed
  version keeps serving meanwhile — that is the safe failure mode.
- **Repo access lost / integration down:** Kevin can revert from the
  GitHub web UI alone (section 2 needs no local clone, no Hugo).
  Account recovery details are in `BUS-FACTOR.md`.
- **Domain/DNS broken but Pages fine:** the site is still reachable at
  the Pages URL; DNS records (Porkbun) are listed in `BUS-FACTOR.md`.
  Do not roll back code for a DNS problem.

## 5. Drill: dry-run locally (done 22 Dec 2026)

There is no git repo in the local working copy, so the drill simulates
publish → detect → restore with file copies in `/tmp`, using the real
publishable file set and the real validator. Re-run quarterly
(`HARDENING.md` §10) and update the timings.

**Setup:** copied the 12-file publishable set (`index.html`,
`data.json`, `assets/app.js`, `assets/app.css`, `staging/index.html`,
`staging/data.json`, `staging/assets/app.js`, `staging/assets/app.css`,
`sitemap.xml`, and the 3 SEO pages) to `/tmp/rollback-drill-XXXXXX/`
as both `live/` and `known-good/`, with a SHA-256 manifest of
`known-good/`.

**Simulated bad publish:** Coventry City points set to 999 in
`live/data.json`; hero text corrupted in `live/index.html`.

**Detection:** `node scripts/validate-data.mjs live/data.json
known-good/data.json` → exit 1, `FAIL: Coventry City points exceed
3W+D`. Manifest diff showed exactly the 2 corrupted files differing.

**Restore:** copied the full 12-file set back from `known-good/` to
`live/` (the file-copy equivalent of reverting the publish commit —
whole set, not just the two corrupted files).

**Verification:** SHA-256 manifest of restored `live/` identical to
`known-good/` (12/12 files); validator exit 0 (`OK: 20 teams, played
16-16, 22 fixtures, … asOf 22 December 2026`); corruption marker absent
from restored `index.html`.

| Step | Time |
| --- | --- |
| Snapshot known-good + manifest | 0.16 s |
| Simulate bad publish | 0.05 s |
| Detect (validator + manifest diff) | 0.10 s |
| Restore full set | 0.06 s |
| Verify (manifest + validator + marker) | 0.11 s |
| **Total drill wall time** | **0.47 s** |

Interpretation: the mechanics are sub-second; a real rollback's clock
is dominated by human decision time, Kevin's approval tap, and the
~1-minute Pages redeploy. The under-10-minutes target in section 2 is
therefore about deciding fast, not about tooling. What the drill does
not prove: GitHub UI revert + Pages redeploy timing (only provable
live — do not test that on the real repo for fun), and detection of a
*plausible-but-wrong* number that passes validation (that is what the
visual check, provenance fields, and error-alert loop are for).

**Re-running the drill:** recreate the steps above in a fresh
`/tmp/rollback-drill-*` directory from the current working copy; never
corrupt files in the site directory itself. Record date, file count,
validator messages, and timings here, replacing the table.
