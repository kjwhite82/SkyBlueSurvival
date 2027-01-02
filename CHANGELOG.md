# Changelog

All notable changes to the Coventry City Survival Tracker. Data refreshes
(routine refreshes) are not listed; this is for features, fixes and methodology.
Newest first. Every publish that changes code or methodology adds an entry
here and a release-highlights pack (see README, "Release highlights").

## 2 January 2027 — v1.18.30 Window polish, share tone, Coventry in tables
- Kevin: Transfer panel "looks shit", share/stir/squirm copy
  wrong while struggling, Coventry in the table for consistency.
- Transfer Window Latest tightened: countdown is a full-width
  clock strip on phone (inline box on PC), shorter subtitle,
  denser cards (empty clubs one compact line, no bordered gap),
  points/position no longer amber/sky, source line smaller.
  Same data, strict sources, per-team Show more/less.
- Share copy: button "Share it" (safe state keeps "Share &
  wind them up" — earned), CTA "One tap — drop it in the
  group chat.", status "Shared. PUSB!".
- Coventry (shortTeam) in pos/pts lists: Stats table, Transfer
  Window clubs, Rivals list. Sky Blues stays in fan-voice copy.
  Stats heading renamed "Expected points" (Kevin, 2 Jan).
- Tests ui-v11830 plus updated lib/ui-v11811/ui-v11826.
- What's new card added.

## 2 January 2027 — v1.18.29 Transfer Window Latest
- Kevin asked for a prominent January window panel (Owen's
  request, bottom eight could all go down). It replaces the
  Latest teaser while the window is open (closes Mon 1 Feb
  2027 23:00 GMT, confirmed Sky Sports/Premier League) and
  the teaser returns after deadline. Title on one line, live
  countdown clock, generic club shirts, per-team expand/reduce
  (Sky Blues open by default, "Show less" wording), no
  expand/reduce-all.
- Derived from the Latest feed in lib.ts, no schema change:
  bottom eight (13th-20th), transfers / transfer rumours /
  manager changes / manager rumours only. Generic filler
  ("wants signings"), sack-race odds and pressure excluded.
  Strict sources only (club/league official, BBC, Sky Sports,
  named national/local outlets); aggregators/fan sites in the
  feed (Everything Everton, SportFusion, West Ham Zone,
  Sports Mole) never make the panel — those clubs read plain
  "No credible move yet" with no badges. Done deals first,
  rumours expire after seven days. Live on day one: Milan eye
  Diallo (The Times, rumour/watch), Sakamoto signs new deal
  (CCFC, done/helps), Ipswich appoint Benitez (The Times,
  done/hurts).
- Window nav pill first; scroll-spy includes it. Refresh
  prompt updated with strict-source window rules.
- Tests ui-v11829 (strict sources, expiry, outside-window
  null, countdown, App wiring) plus E2E window flow and
  section/nav order in both window-open and closed states.
- What's new card added.

## 2 January 2027 — v1.18.28 GF/GA on Stats (PC only)
- Kevin asked for actual goals for/against beside the expected
  figures. GF sits before xG and GA before xGA, taken from the
  live table so they can never lag the Stats rows. PC only
  (lg and up); the phone table keeps Pts/xPts/Gap, with xG/xGA
  from 480px as before. Both columns sort: GF high-to-low
  first, GA low-to-high first like xGA. Tile hides if the
  table GF/GA figures are missing or implausible.
- Tests ui-v11828 (GF/GA both ways, ties, model figures from
  table, hide on bad/missing, PC-only classes, column order)
  plus E2E updated to seven sort buttons with a viewport-aware
  GF/GA visibility check at PC and mobile widths.
- What's new card added.

## 2 January 2027 — v1.18.27 Sortable Stats columns
- Kevin asked for the Stats columns to sort. Pts, xPts, xG,
  xGA and Gap are now header buttons; Team is not. First tap
  goes high-to-low, except xGA low-to-high so the tightest
  defence comes first. Second tap reverses. Ties keep league
  position order, and each club's position number stays on
  its row so a sorted view still reads clearly.
- Accessible sort state via aria-sort on the active header,
  labelled buttons, visible focus ring. Tests ui-v11827
  (all five columns both ways, ties, immutability, Team not
  sortable) plus an E2E flow clicking every visible header
  both ways at PC and mobile widths.
- What's new card added.

## 2 January 2027 — v1.18.26 Stats tile: expected points
- Bottom-half expected-points tile between model tiles and
  Remaining fixtures. Real FootballData.io xG (permission
  recorded 2 Jan, credit/link on tile), Poisson xPts ours.
  Tile hides itself if rows lag the table. Post-match xG
  supported in matchStats. Survival headline unchanged;
  model test diagnostic only.
- What's new card added.

## 2 January 2027 — v1.18.25 Latest-window test unblocks publish
- Pipeline test ui-v1142 dated its synthetic Latest items
  27 Dec 2026; on 2 Jan the merge's 14-day Latest window aged
  out the legacy tracker copy of the Palace tile (18 Dec) that
  deduped against it, so the test failed and blocked the
  06:45 publish gate. Synthetic items now date from the
  snapshot asOf, so the test asserts the invariant at any date.
- No What's new card (internal test plumbing).

## 1 January 2027 — v1.18.24 Played-spread test unblocks publish
- Pipeline test "played spread fails without --allow-spread"
  settled only weekend.fixtures; once weekend.next kicked off
  (MW19 Leeds v Everton 20:00) the validator rightly allowed
  spread 1 inside the next-round window, so the test failed on
  20:45 publish data and blocked the gate. Test now settles
  both rounds and asserts the spread error specifically.
- No What's new card (internal test plumbing).

## 1 January 2027 — v1.18.23 Club-site check via sitemap
- Refresh Engine sync proved search alone misses fresh
  ccfc.co.uk articles (index lag, client-rendered pages);
  the club sitemap lists them with dates. Prompt now checks
  ccfc.co.uk/sitemap.xml first, search second. Tests ui-v11822.
- No What's new card (internal monitoring plumbing).

## 1 January 2027 — v1.18.22 Official club site monitored
- Kevin asked whether we monitor the official club site for
  comments and updates: the refresh prompt mentioned club
  statements generically, but no mandatory ccfc.co.uk check —
  which is how Doug King's message reached Kevin first.
- Refresh prompt now requires checking ccfc.co.uk news every
  refresh (last 48 hours) for owner/manager/staff/player
  comments and club updates; survival-relevant items become
  Latest tiles sourced to the article, routine filler stays
  out, status states the check or raises OFFICIAL CLUB SITE
  UNCHECKED ALERT. Refresh Space prompt synced to match.
  Tests ui-v11822.
- No What's new card (internal monitoring rule, nothing fans
  can see beyond the King's Speech tile already carded).

## 1 January 2027 — v1.18.21 The King's Speech
- Kevin asked for Doug King's New Year message to supporters in
  Latest: "The King's Speech", Club voice, Helps us,
  sourced to ccfc.co.uk, dated 1 Jan 2027.
- Impact rule: an owner/club rallying call urging fans to stick
  together is Helps us in lib/merge/validator (three mirrored
  copies) and the refresh prompt; other club voices stay Watch.
  Tests ui-v11821 (lib, merge, validator fail-closed, stored audit).
- What's new card added (visible new Latest story).

## 1 January 2027 — v1.18.20 Onyeka/Kerkez impact direction
- Kevin spotted "Onyeka banned for Liverpool" under Watch: a
  Coventry absence is Hurts. Ownership signals now include
  "Our <player> is banned/suspended/out…", "we head/travel/face
  … without him/her/them" and "one less shield/option" in
  lib/merge/validator (three mirrored copies).
- "Kerkez back for Liverpool" Watch -> Hurts: next opponent
  getting a player back and strengthening them for our game is
  Hurts; a possible return that is still a doubt stays Watch.
  Refresh prompt updated to match.
- Audited every stored Latest absence/return tile: Onyeka and
  Kerkez were the only wrong labels. Tests ui-v11820 (lib,
  merge, validator fail-closed, stored-tile audit).
- What's new card added (visible label correction).

## 1 January 2027 — v1.18.19 Pundit arcs protected, publish guard
- Pundit cap 30 now reserves Changed tune? arc anchors (earliest
  take where sentiment changed) before filling newest-first, so a
  new take cannot silently drop Shearer's Aug write-off. Chris
  Sutton BBC MW19 take added (Liverpool 3-1, precariously perched);
  oldest non-anchor dropped. Tests ui-v11819.
- CI/local divergence root cause: 1 Jan data publish carried a
  locally bumped index.html v1.18.18 without package.json, CI
  version test failed, deploy skipped. publish.mjs now refuses
  partial version-file sets (package/index/whats-new/CHANGELOG
  move together).
- What's new card added (Sutton take + arcs kept).

## 1 January 2027 — v1.18.18 Hero tone, SECURITY.md, mobile perf
- Hero copy tone matches form (Kevin): poor form (<=2 pts last
  five) now "Cushion intact, form alarming — Liverpool away
  next. 17th on 16 points, 20 games left. Time to respond."
  Bravado ("doubters rattled / you're next / beat them") only
  when form earns it; prerender matches. Tests ui-v11818.
- SECURITY.md: private vulnerability reports to
  hello@skybluesurvival.co.uk, no public posting, no bounty.
- Mobile perf (monthly item 3): Archivo 800/900 self-hosted
  latin subset woff2 data URIs in CSS (~20KB), Google Fonts
  links/preconnects removed everywhere, CSP font-src self/data.
  Simulator/wildcard/swing sims deferred to idle; hero model
  immediate, scenario picks on demand. Lighthouse performance floor 45 -> 50
  (measured 51-56 mobile, 1 Jan 2027).
- What's new card added (hero wording + faster load fans see).

## 1 January 2027 — v1.18.17 Monthly review items 1, 2, 4
- Docs/roadmap refresh: ROADMAP to 1 Jan reality (Liverpool
  promo, approved sequence items 3 then 5, TypeScript major
  queued); HARDENING/ROLLBACK/TESTING headers now state
  current process first, historical approval-tap wording
  marked superseded. CODING lint policy documented.
- Lint: 7 useExhaustiveDependencies fixed properly (share-card
  parses cardKey in-effect, postJobs via ref, footer status
  dep); unused imports/vars/params removed. Rule policy:
  exhaustive-deps + unused = error (block publish); remaining
  128 warnings are monitored debt (non-null assertions on
  validated data, template-curly in source-search tests, a11y
  patterns axe covers) — no new warnings without a reason.
- Tailwind: shipped CSS banner is v4.1.14 from
  bun-plugin-tailwind 0.1.2 (self-contained oxide); the
  tailwindcss pin was 4.3.5; now pinned 4.1.14 to match the
  shipped banner (fresh CI install needs the package for the
  CSS import). Plugin + pin move together; monthly review
  checks both.
- GitHub Actions: local workflows aligned to checkout v7.0.1
  and every action pinned by full SHA with version comment
  (setup-bun v2.2.0, configure-pages v6.0.0,
  upload-pages-artifact v5.0.1, deploy-pages v5.0.1,
  codeql v4.39.7, fetch-metadata v2.5.0). Publish helper has
  no workflow scope — Kevin pastes workflow files via UI.
  No What's new card (internal plumbing, nothing fans can see).

## 1 January 2027 — v1.18.16 react-query minor update
- Monthly dependency review: @tanstack/react-query 5.108.9 ->
  5.109.0 (query-core to match), Kevin approved push 1 Jan.
  No What's new card (internal plumbing, nothing fans can see).

## 1 January 2027 — v1.18.15 Bookmakers % power de-vigging
- r/ccfc feedback (MarcusWhittingham): proportional scaling of a
  best-price composite flattered Coventry (46.4% stay up vs
  exchange ~40-41%). bookiesFair now power de-vigs one book's
  priced market: exponent k solves sum(implied^k) to the three
  places less Opta residual; Coventry 4/6 raw 60% down becomes
  ~55.4% down / ~44.6% stay up on current prices. No-margin and
  thin-book fallbacks return raw. Methodology copy updated
  (single book, margin-adjusted estimate, Man City legal risk in
  market unlike headline model); refresh prompt now requires one
  named book's full market, never best-price composite. Tests:
  lib power de-vig fixture + tests/ui-v11815.test.mjs.
  What's new card added (number fans see changed).

## 1 January 2027 — v1.18.14 Merge dedupe normalised categories
- 31 Dec 18:45 publish: Space snapshot normalised Latest
  categories (Injury/Suspension to Team news, Odds move to
  Result / odds) broke merge dedupe keys; worker recategorised
  23 items by hand. Event family now derived from category +
  content + tags through one mapping in merge, validator and
  lib, so classification is never identity. Published copy wins
  exact headline+date (manual recategorisations survive union),
  and unseen incoming Latest over 3 days old is dropped so
  manually removed stale items cannot resurface from the Space.
  Regression tests: tests/ui-v11814.test.mjs + pipeline test.
  No What's new card (internal plumbing, nothing fans can see).

## 31 December 2026 — v1.18.13 What's new caught up + drift guard
- Kevin: What's new sat at 29 Dec / v1.17.3 despite many
  user-facing changes 30-31 Dec. Page now carries plain-English
  cards for teaser list rows, impact-first categories, rumour
  kicker, Contract category, Sky Blues naming, verdict logic and
  copy variants, hero match stats, Games Left next fixture, and
  the Ko-fi hosting-costs line. User-facing only, no plumbing.
- Guard (tests/whats-new.test.mjs): newest CHANGELOG entry must
  either name its version on What's new or carry an explicit
  "No What's new card" marker with a reason, so a user-facing
  release can never silently skip the page again. README and
  bump-version reminder updated to match.

## 31 December 2026 — v1.18.12 Contract category
- Kevin: Sakamoto new-deal talks should be a Contract category,
  not Club voice. Own-club contract talks/extensions/signed new
  deals now show the CONTRACT kicker (seventh story type);
  contract expiry plus a move link stays Transfer, Money only
  with fee/wage figures. Six Latest filters unchanged. Latest
  audit: Sakamoto was the only true contract story stored.
  Prompt, validator, E2E whitelist and tests updated
  (tests/ui-v11812.test.mjs); PC + mobile screenshotted.

## 31 December 2026 — v1.18.11 Rumour tag + Sky Blues naming
- Kevin: "(rumour)" brackets out of Latest headlines — the
  kicker appends RUMOUR instead ("Transfer rumour" in panel and
  teaser), headline clean; still labelled, still Watch.
  Sakamoto new-deal talks recategorised Club voice, not Transfer
  (contract talks with own club; Money only with fee/wage
  figures), prompt + tests updated. Fixture congestion
  ("Palace 14 games in 45 days") recategorised Manager /
  boardroom, not Team news (absences only).
  Merge strips the bracket on the way in, validator fails closed
  on any survivor, extraction prompt synced.
- Fan-voice naming: verdict/rooting cards and Latest
  teaser/panel headlines say "Sky Blues", never "Coventry" ("Sky
  Blues 1–3 Brentford", "Sky Blues beaten again"). Table,
  fixtures and SEO keep Coventry. Rivals list in every lens
  (Risk/Table/Form) and the fixture odds-note list say Sky Blues,
  never "Us" beside club names; sentences keep us/we. Tests:
  tests/ui-v11811.test.mjs; PC + mobile screenshotted.

## 31 December 2026 — v1.18.10 Games Left tile alignment
- Kevin screenshot: mobile Games Left tile wrapped "Next: Liverpool
  / (A) · Sat 2 Jan", stranding the venue, and the text block sat
  ragged. Venue now bound to the team with a non-breaking space,
  date on its own line, deliberate left-aligned stack on mobile;
  PC keeps team+venue and date as unbreakable spans. No
  text-balance on the block. Tests: tests/ui-v11810.test.mjs;
  PC + mobile hero screenshotted.

## 31 December 2026 — v1.18.9 Publish-bug parity fixes
- 12:45 publish bugs: six-category Team news items now earn the
  internal Injury tag on absence wording alone (Xhaka timeline /
  staying out, Mateta sweat / racing to face) identically in lib,
  merge and validator; pure suspensions are exempt from the Injury
  tag in validator as in merge/lib, so a Team-news ban can no
  longer fail validation. Refresh Space aligned to emit exactly
  the six categories, never legacy Injury/Suspension/Odds move.
- Partial-editorial status.error on a successful publish no longer
  hides hero Last checked / Last change, and error alone no longer
  brands fresh-checked data stale. Tests: tests/ui-v1189.test.mjs.

## 31 December 2026 — v1.18.8 Games Left extra fill
- Kevin: Games Left tile had dead space beside the tall Brentford
  full-time tile on mobile. While the hero shows a full-time result
  (round-live / round-complete) the tile now also shows the next
  fixture and points-per-game needed to reach 36 ("Next: Liverpool
  (A) · Sat 2 Jan", "1.0 pts/game to 36"). Conditional in lib
  (`gamesLeftExtraModel`): the extra lines disappear the moment the
  hero flips to the next gameweek's fixture tile, so the next
  opponent is never duplicated. Tests: tests/ui-v1188.test.mjs
  (both states); PC + mobile hero screenshotted.

## 31 December 2026 — v1.18.7 Hero match stats fix
- Kevin screenshot: Brentford full-time hero showed 1–3 with no
  stats. Extraction had reported "BBC Sport incomplete, omitted
  entirely" instead of capturing FotMob. Brentford stats now
  stored from FotMob (possession 29–71, shots 14–17, on target
  5–8) and render under hero score. Refresh prompt now mandates
  targeted FotMob match-page search after Coventry full-time;
  validator and merge raise MATCH STATS MISSING ALERT when a
  Coventry full-time fixture has no stats, never silent ok.
  Tests: tests/ui-v1187.test.mjs; PC + mobile hero screenshotted.

## 31 December 2026 — v1.18.6 Impact-first categories
- Kevin picked option 1 from the categories review: Latest filters
  are now All / Helps us / Hurts us / Watch / Transfers / Team news
  (was ten, mixing impact + topic + source). Tiles show one impact
  pill + one kicker from six story types — Result / odds, Transfer,
  Team news, Manager / boardroom, Money, Club voice — with topic
  and source pills removed; internal tags stay extraction-only.
  Legacy stored categories map deterministically (lib
  `latestKicker`), so the existing feed needed no migration.
  Pundits filters All / Backing us / Worried / Writing us off;
  Local pill stays on pundit cards, Local filter gone. Refresh
  prompt category enum reduced to the six; validator fails closed
  on any category that does not map to a kicker. Tests: lib
  latestKicker mapping, tests/ui-v1186.test.mjs, e2e taxonomy
  checks; PC + mobile Latest/Pundits screenshotted before publish.

## 31 December 2026 — v1.18.5 Teaser chip above headline
- Kevin screenshot: v1.18.4 teaser still looked silly on PC and
  mobile — the inline impact chip forced wraps like "Everton /
  chase Fernandez". Chip and owner shirt now sit on their own
  top row (chip left, shirt right) and the headline gets the
  full card width underneath, balanced with the no-orphan join,
  source+date under. Tests: tests/ui-v1185.test.mjs, v1.17.2/
  v1.17.3/v1.18.3/v1.18.4 layout assertions updated; PC + mobile
  teaser screenshotted and eyeballed before publish.

## 31 December 2026 — v1.18.4 Teaser headline orphan fix
- Kevin screenshot: PC Latest teaser headlines wrapped leaving
  "Fernandez", "again, 1-3" and "4/6" alone on line two.
  text-balance sat on the inline headline span, which cannot see
  the inline impact chip eating the first line. Balance now sits
  on the block wrapping chip + headline, and noOrphanHeadline
  joins each headline's last two words with a non-breaking space
  so a single word can never wrap alone. Tests: lib.test.ts
  no-orphan cases, tests/ui-v1184.test.mjs; PC + mobile teaser
  screenshotted before publish.
- Pundit extraction fix (Kevin, same batch): post-match named
  pundits must be captured — after every Coventry match,
  extraction searches BBC Match of the Day / BBC Sport and Sky
  Sports pundits specifically, and a dated verdict on our
  performance/defending counts even without an explicit survival
  prediction (Stephen Warnock "error after error" after Brentford
  was missed under the old rule). Quote/source verified from the
  outlet page/clip, never aggregator-only, never strengthened.
  Repo prompt updated and synced to the refresh Space; merge +
  validator now raise PUNDITS STALE ALERT when the newest take is
  over 72h old instead of reporting pundits ok.

## 31 December 2026 — v1.18.3 Latest teaser list rows (item 69)
- Kevin picked BBC/Sky list-row option from teaser benchmark.
  Latest teaser is now compact list rows: headline left, small
  story-owner shirt right, source+date under, impact chip inline
  with headline. Natural row height (items-start) fixes tall/empty
  PC cards; mobile shows 2 compact rows, PC 3 columns. Owner
  shirts and balanced headlines (no orphaned words) preserved.

## 31 December 2026 — v1.18.2 Verdict copy variants
- Kevin: verdict card text repeated the same template down the
  panel ("X stay below us. Y pulling away costs us nothing" x3,
  "Both drop two points" x2). Each outcome category now has
  fan-voice variants, seeded deterministically by frozen panel
  rank so adjacent cards differ and renders never flicker.
- Grade label "YES, CITY" removed — unclear when the wanted team
  was Chelsea ("City" means Coventry). Replaced with "YES!";
  "GET IN" already in the rotation.

## 31 December 2026 — v1.18.1 Verdict headline and rooting wanted fix
- Kevin spotted MW18 saying "Good round for us. Three clear." after
  losing 1–3 to Brentford. The verdict headline now leads with
  Coventry's own result and the cushion movement (win/draw/loss x
  cushion up/same/down): MW18 reads "Could've been worse. Beaten,
  but the cushion held. Three clear." Never a good round after a
  defeat. Coventry's card likewise says "Cushion held at three",
  not "down to three".
- Rooting rival redefined by points, not bottom-nine position:
  below us, or above within six points. Bournemouth (10th, ten
  clear) are no threat, so Palace 0–2 Bournemouth is wanted
  Bournemouth and graded helped us — "Palace stay below us.
  Bournemouth pulling away costs us nothing."
- Man Utd 2–0 Sunderland: Utd were below us, Sunderland above, so
  wanted Sunderland (keep Utd below us); the Utd win that leapfrogs
  us grades hurt us, with the trade-off in the line: "Man Utd jump
  above us. Sunderland getting nothing is no consolation."
- Wanted is now deterministic everywhere (lib, merge, next-round
  builder, validator): played fixtures derive wanted from the
  reconstructed pre-round table, so a stored extraction guess can
  never contradict the grade; the validator fails closed on a
  contradictory stored wanted. Rooting-guide inclusion and ranking
  swing use the same rival definition. Stored MW18 wanted corrected
  in data.json (Man City v Spurs next round: no dog in this fight).
- Tests: lib.test.ts headline matrix + MW18 regression,
  weekend-next parity/effective-wanted, tests/ui-v1181.test.mjs.
  Verdict panel screenshotted mobile + PC before publish.

## 31 December 2026 — v1.18.0 Next batch: owner shirts, rooting copy, Ko-fi, PC balance
- Latest teaser shirt is now the story-owner club, never the
  opponent mentioned (Ops 64/66): "Yirenkyi banned for Brentford"
  and "Rudoni a doubt for Brentford" get Coventry sky blue from
  Coventry-owner evidence in the detail ("one fewer option as we
  defend…", "lose our key man"); a rival player's shirt comes
  from the owner club named before the opponent ("Garner misses
  Everton v Sunderland" = Everton); opponent-only with no owner
  evidence hides the shirt rather than guessing. Ambiguous and
  multi-club match reports still show no shirt.
- Rooting-guide copy audit (Ops 65): every verdict/detail template
  rewritten in plain fan voice — "No draw, no lifeline" and
  similar awkward lines gone, draw lines say "both drop two
  points", rival gap reads "level with us" / "1 point behind us"
  correctly. Weekend result verdicts use full sentences.
- Ko-fi wording (Ops 67): "Buy us a coffee" is now "Built by a
  City fan — chip in for hosting costs" in the footer and the
  share modal (links stack and wrap on mobile, no overflow); the
  share-card image itself stays clean. Tracking unchanged.
- PC layout (Ops 70): the Magic number panel is sticky on large
  screens, so the right column travels with the rooting guide
  instead of leaving empty navy space below it. Mobile unchanged.
- In-play copy (Kevin, 30 Dec): hero tile reads "Live now — PUSB"
  and the live verdict lead "Live against X — PUSB!".
- Tests: lib.test.ts owner-shirt cases, tests/ui-v1180.test.mjs,
  updated Ko-fi/live-copy expectations, E2E PUSB duplicate check.
  Teaser redesign benchmark (Ops 69) deliberately not in this batch.

## 29 December 2026 — v1.17.6 Yirenkyi ban impact fix
- "Yirenkyi banned for Brentford" shipped as Helps us; he is our
  player, so Hurts us (Kevin spotted it). Root cause: confirmed-
  absence direction defaulted to Helps when no Coventry signal
  matched — "one fewer option as we defend…" matched none.
- Lib/merge/validator now recognise Coventry-absence phrasing
  (one fewer option as we…, as we defend/fight, we are shorter),
  rival-absence evidence, and ambiguous owner = Watch, never a
  guessed Helps. Doubt stays Watch; beneficiary exception
  (Garner/Kelleher) unchanged. All stored Latest absence tiles
  audited against the rules in tests/ui-v1176.test.mjs.
- Refresh prompt: name the club in headline/first sentence.

## 29 December 2026 — v1.17.5 Latest freshness guard
- Latest went stale at 27 Dec: editorial extraction timed out
  28 Dec, then refreshes returned the stored feed while reporting
  "ok (62 stored)" — no freshness check existed (7-day warning only).
- Merge + validator now raise EDITORIAL STALE ALERT when the newest
  Latest story day ended over 36h before publish check; refresh
  prompt requires last-48h dated search and stale = failure, not ok.
- Fresh 29 Dec stories published: Rudoni doubt, Yirenkyi ban,
  Brentford Jensen out, Moyes scrutiny, Simms/West Ham update.
- Injury tag evidence now includes knock/bone bruising.

## 29 December 2026 — v1.17.4 Weekend flip fix (stuck MW17 verdict)
- Root causes: (1) update-schedule gate required the exact :45
  minute, but cron dispatch starts up to 5 minutes early, so the
  12:45/13:45/14:45 publishes silently stopped; slots now own
  [slot-5, slot+10]. (2) The refresh snapshot never carried
  `weekend.next`, so the panel could never flip from results to
  the next rooting guide; merge now builds it deterministically
  from FPL fixtures/bootstrap passed by the publish pipeline
  (`scripts/weekend-next.mjs`: scrap fixtures, wanted captured
  pre-round, kickoffAt + flipsAt stamped).
- `matchweekPhase` falls back to date+kickoff labels when
  kickoffAt stamps are missing.
- Tests: update-schedule early-dispatch regression,
  tests/weekend-next.test.mjs, lib.test.ts unstamped flip.

## 29 December 2026 — v1.17.3 Shirts on Latest teaser stories
- Each Latest teaser card now carries the story club's generic
  shirt (same muted ShirtIcon, no crests) top-right beside the
  impact chip — sky blue for Coventry stories.
- Club detection (`latestStoryShirtTeam`, lib.ts) is conservative:
  single-club headline wins; multi-club headlines hide the shirt;
  no club in the headline falls back to the detail's first-sentence
  subject only (possessive/Coventry-person subjects keep their
  shirt with an opponent later in the sentence). Ambiguous or
  unknown stories show no shirt rather than a wrong one.
- Tests: lib.test.ts story-shirt cases, tests/ui-v1173.test.mjs,
  E2E rendered teaser-shirt check.

## 29 December 2026 — v1.17.2 Latest teaser hype (Ops 63)
- Header "Latest in the scrap — who's helping, who's hurting?",
  explicit "See every twist →" CTA, whole strip clickable,
  hover lift + subtle sky glow (reduced-motion safe).
- Impact chips use same survivalColour scale and up/down/eye
  icons as Latest panel; bigger headlines fill cards, small
  source/date line. PC 3 / mobile 2, no truncation.
- Tests: tests/ui-v1172.test.mjs. Deploy retry after CI deploy failure (tests/CodeQL green).

## 29 December 2026 — v1.17.1 Teaser/share redesign, verdict tests
- Latest teaser: bold strip, impact chips, 3 headlines PC / 2 mobile, no truncation, link/tracking unchanged.
- Share tiles: shared value size, exactly two label lines, same baselines all tiles.
- Hero verdict dynamic variants tested W/D/L, level/in-drop/no opponent.
- Tests: tests/ui-v1171.test.mjs.

## 29 December 2026 — v1.17.0 Latest teaser, Sentry mute, share tiles
- Latest teaser (Ops 56): one-line strip under hero with top two
  Latest headlines, truncates cleanly, links to #latest; panel
  unmoved. GoatCounter latest-teaser-click and latest-viewed
  (IntersectionObserver, once per page view); track() skipgc
  opt-out respected.
- Sentry (Ops 57): exact generic "Script error." with no stack is
  still recorded but level warning, tagged generic_script_error,
  fingerprinted generic-script-error — high-priority alert rule
  no longer emails one-off opaque noise; spike/escalation and
  real stack errors still alert. Token is read-only, so no
  server alert-rule edit; classification is client-side.
- Share card (Ops 58): stat tile labels balanced over at most
  two centred lines (split on " · ", re-joined to fit), no
  orphan/third line, longest opponent names shrink to fit.
  No shirt on share card, per earlier decision.
- Tests: tests/ui-v1170.test.mjs.

## 29 December 2026 — v1.16.1 Publish unblock: volatile tests + hero tile fit
- 06:45 publish blocked by a test expecting an aged-out Latest
  tile. Audited all tests for hard-coded volatile assumptions
  (specific tiles, counts, dates, totals, current-round fixtures)
  and converted them to invariants/synthetic cases: ui-v11317,
  ui-v1141, ui-v1142, ui-v1143, ui-v1144, ui-v1147.
- Hero next-fixture tile clipped long opponent names (Brentford)
  at 360px/tablet; names of 9+ characters step down a size.
  Regression test tests/ui-v1161.test.mjs.

## 28 December 2026 — v1.16.0 Hero match stats, no xG
- Kevin dropped xG after API-Football free plan blocked the
  current season. Hero result tile now shows one line under the
  score: possession, shots, on target (us first).
- Chelsea seeded from FotMob (Opta data): possession 28–72,
  shots 11–13, on target 4–4, source+date stored in data.
- Editorial refresh captures future Coventry stats from FotMob
  preferred / BBC Sport fallback, one named source, all-or-
  nothing, never mixed or invented. Merge preserves, validator
  fails closed on partial/unsourced stats, UI hides if absent.
- Removed dormant API-Football fetch script and xG fields;
  Method names FotMob. Refresh prompt + publish cron updated.

## 28 December 2026 — v1.15.0 Compact Weekend, verdict copy, match-stats plumbing
- Weekend cards compact (Ops 51): fixed 176px mobile height
  removed, tighter padding/rank/label, lists no longer stretch
  to fill. Each card keeps one useful impact line, no filler.
- Verdict panel copy (Ops 52): repeated "what we wanted, what
  we got" removed from subtitle and intro; counts now three
  capitalised colour segments like the partial-round summary;
  cushion line kept ("Three clear.").
- Hero match-stats plumbing (Ops 53, dormant at the time;
  superseded same day by v1.16.0 no-xG version).
- Magic number panel compact on PC only (Kevin screenshot
  28 Dec): panel no longer stretches to Weekend height,
  tiles/rows stop spreading (lg: only); mobile unchanged.
- Tests: tests/ui-v1147.test.mjs.

## 28 December 2026 — v1.14.6 Transfer count test non-volatile
- 06:45 publish gate blocked when the merge legitimately took
  Transfer tiles 10 -> 11: `tests/ui-v1141.test.mjs` hard-coded
  the count from the stale-transfer purge. The resurfaced item
  was audited current, not stale or duplicated: Sheffield
  United's January loan interest in our Kesler-Hayden (The Star
  via OneFootball, 19 Dec, Coventry reluctant), still inside
  the 14-day Latest window with no superseding report.
- The stored-feed test now asserts consistency instead of an
  exact editorial count: stored transfers within the feed,
  shown Transfer filter tiles clean and unduplicated, Kesler-
  Hayden at most once. No What's new card (correction).

## 27 December 2026 — v1.14.5 Odds test derives from live price
- 20:45 publish gate blocked when Coventry's relegation price
  moved from 10/11 to about 8/11: `tests/lib.test.ts`
  hard-coded the old raw implied percentage (52.381) for live
  data. The live-data expectation now derives from
  `snap.odds.coventry` via `impliedPct` (itself pinned by fixed
  examples), checks the rivals entry matches, and includes an
  8/11 moved-price regression. No What's new card (correction).
- Round-complete Weekend E2E now accepts "Three clear." (no
  "for now" once no games remain) and uppercase verdict labels;
  visual baseline refreshed after eyeballing PC/mobile. Palace
  1–1 Arsenal folded in: Palace 19th on 13, cushion stays three.

## 27 December 2026 — v1.14.4 Weekend verdicts specific, not duplicative
- Kevin screenshot: Coventry/Man Utd Weekend cards showed generic
  "That hurts us." above WANTED · PAINFUL/NIGHTMARE labels (no
  verdict stored, UI fallback). Verdicts are now specific:
  "Chelsea too strong; cushion down to three.", "United climb
  out, two behind us." Stored "— hurts/helps" tails cleaned.
- Missing/generic verdicts derive from score + live table in lib
  (`weekendResultVerdict`), used by partial-round and Verdict
  panels; merge cleans generic/duplicative verdicts on the way in
  and the validator fails closed on them. No What's new card.

## 27 December 2026 — v1.14.3 optaAsOf monotonic, suspensions not Injury
- 19:45 gate blocked: merge dropped `snapshot.optaAsOf` when
  extraction kept the stored Opta set and emitted no date.
  `optaAsOf` is now monotonic in merge (later of published/
  incoming wins, never dropped/regressed) and the validator
  fails closed on a dropped/regressed date vs published.
- Suspensions are not injuries: Garner/Fulham pair/Kelleher bans
  arrived from the Space tagged Injury and an empty tag set in
  merge retained stored tags. Bans keep their impact with no
  Injury tag unless also injured — lib/merge strip, validator
  fails closed, prompt + refresh Space synced.
- Directional odds moves filed as Team news normalise to Odds
  move with directional impact (Fulham cut to 2/1 Helps, our
  odds shortening Hurts, fractional only); sack-race pricing
  stays Manager pressure, and "eases the pressure" no longer
  earns a Pressure tag. Manager-pressure words no longer count
  as a shared dedupe entity (Le Bris vs Moyes).
- New Latest tiles published: Chelsea odds shorten (Hurts),
  Fulham cut to 2/1 (Helps), Le Bris pressure eases (Watch +
  Pressure). No What's new card (correction).

## 27 December 2026 — v1.14.2 Rival injury direction, fractional odds
- Palace lose three to injury is now Helps+Injury (Kevin): rival
  confirmed absences Help us. Root cause was subject detection
  treating cushion wording "four behind us" as Coventry's player;
  direction now follows the injured club (rival headline subject
  can never be Hurts from gap wording alone), mirrored in
  lib/merge/validator. Every Injury tile audited: Awoniyi/Eccles/
  Wright Hurts, Rudoni/Mateta/Lampard-sweating Watch, Palace
  Helps. Beneficiary exception kept: Garner/Kelleher bans that
  edge a game to a side below us stay Hurts.
- Fractional odds everywhere (Kevin): "Our relegation odds cut
  to -117 / from +127" American prices rewritten to nearest
  standard fractions, about 5/6 from about 5/4. Audit found no
  other American/decimal odds in Latest/site copy. Merge/lib
  convert American prices on the way in; validator fails closed
  on American/decimal odds in copy (source URLs exempt).
- Simms is Watch+Transfer only, not Money (Kevin): contract
  expiry alone is not Money — reserved for fees/wages/SCR/
  headroom/sell-before-buy/owner funding/budget. Money audit:
  Mateta contract-expiry tile also loses Money; Fulham/
  Sunderland/Forest SCR, City PSR, Lampard budget and Ipswich
  must-trim keep it. Lib/merge strip, validator fails closed.
- Refresh prompt + Space rules synced. No What's new card
  (correction, not new functionality).

## 27 December 2026 — v1.14.1 Sack-race Pressure, stale transfer purge
- Lampard 7/1 sack race is now Watch+Pressure (Kevin): sack-race /
  next-manager-out / favourite-for-the-sack pricing about a sitting
  manager is always Pressure, whatever category extraction filed
  it under — "next manager out" is incumbent pressure, not a
  candidate story. Arbeloa/Moyes audited (already Pressure);
  Barry candidate talks stay non-Pressure. Rule mirrored in
  lib/merge/validator.
- Removed stale summer transfer stories re-dated into December
  (Kevin): Forest/McAtee, Spurs/Eze, Spurs/Savinho,
  Spurs/Gibbs-White, Forest/Elanga sale, Spurs/Kudus — all Sky
  live-blog pages from the summer window (postids 9.86m–10.01m;
  December posts are ~11m). Also removed superseded
  Palace/Richarlison (Trabzonspor confirmed 24 Dec) and
  United/Núñez (Romano ruled out a January move 26 Dec), plus an
  old Frank/Mateta tracker duplicate. Every remaining transfer
  tile audited current for January: Simms (West Ham/Wolves),
  Robinson, Rudoni/Leeds, Kroupi, Toney, Amad, Mount, Mateta,
  Six United stars. Latest 69 -> 61, Transfer 18 -> 10.
- Guards: date-bound stale fingerprints + Sky postid floor +
  confirmed-outside-window evidence rule in lib (display filter),
  merge (drops on the way in, Space cannot reintroduce) and
  validator (fails closed). Refresh prompt: source publication
  date must be current-window, reject resurfaced live blogs,
  verify player still at selling club, check superseding reports.

## 27 December 2026 — v1.14.0 Transfer/Injury filters, fan-voice round line
- Latest Transfer + Injury stacked tags/filters (Kevin): Simms
  Watch+Money+Transfer; Núñez/Robinson/Rudoni-Leeds/McAtee
  Transfer; Awoniyi/Eccles Hurts+Injury; Rudoni doubt
  Watch+Injury. Filter grid tidy on mobile (2-col) and PC
  (5-col/wrap), swap/cross icons, counts and empty states.
  Backfilled stored Latest/updates/tracker; merge normalises
  tags/impact so Space items cannot reintroduce errors, and
  the validator fails closed on missing tags, candidate
  Pressure and wrong confirmed-absence impact.
- Confirmed-absence direction: our player confirmed out Hurts,
  rival Helps, doubt Watch — including Team news/Club voice
  filing (Awoniyi/Eccles were Watch). Pochettino incumbent
  pressure now Watch+Pressure; candidate talks stay non-Pressure.
- Hero verdict starts with the dynamic matchweek ("MW17:
  Beaten by Chelsea 1–3…"); share-card headline strips the
  prefix. Result tile is score only: opponent, FULL TIME, big
  score — inner box and games-still-to-play line removed.
- Weekend cushion line in fan voice: "Three clear for now ·
  Two games still to play." (dynamic), replacing analyst
  shorthand "Cushion +4 ↓ +3 so far".
- Brentford fixture odds completed (Us 3/1, Draw 3/1, Brentford
  17/20, checked 27 Dec) and Liverpool reordered Us/Draw/
  opponent. Merge keeps a complete published set over an
  incomplete incoming one and converts decimal draws; validator
  fails closed on partial/decimal fixture odds; UI hides a
  partial set rather than showing it as complete.
- Opta/Mood: Christmas set (39.04 pts, 39.45% relegation)
  appended as the 25 Dec Mood point with `optaAsOf` set.
  Merge now appends a trend point whenever a new full
  20-club set differs from the last point; validator requires
  all 20 clubs and trend-last == current Coventry Opta.
  Refresh prompt adds dated full-table fallback sources after
  the 27 Dec "0 clubs captured" extraction failure.
- Tests: `tests/ui-v11317.test.mjs` plus E2E hero/Latest/
  Fixtures checks; What's new card for Transfer/Injury filters.

## 27 December 2026 — v1.13.16 fan-voice hero/share, simulator fit
- Hero/share fan voice (Kevin): removed "round still live" and
  "cushion provisional" from verdict, cushion tile, result tile
  and share card. Chelsea example now reads "Beaten by Chelsea
  1–3. 16th on 16 points, three clear for now with two games
  still to play." Share strap: "Three clear for now."; cushion
  tile: "CLEAR FOR NOW" only; share result tile: "FULL TIME V
  CHELSEA" with no truncated suffix.
- Result tile tidied: opponent, "FULL TIME", big score and one
  small line ("Two games still to play"); repeated points/cushion
  inner box removed.
- Simulator: long opponent names use a fitted mobile size so
  "SUNDERLAND (A)" no longer runs under the W button; W/D/L
  44px targets preserved. E2E now checks name/button overlap,
  row overflow and target size on mobile and PC.
- Tests: `tests/ui-v11316.test.mjs`; older gameweek tests updated
  to the fan-voice wording. No What's new card (copy/layout
  polish only); existing v1.13.13 card wording updated to match.

## 27 December 2026 — v1.13.15 leverage tie validator fix
- Bug fix: validator no longer blocks publication when the top two
  leverage swings tie after rounding to 1dp (Fulham and Ipswich
  both 21.6pp after Coventry 1–3 Chelsea; Fulham rank 1 on the
  unrounded swing, Ipswich rank 2). It now prefers the lower rank
  on an exact rounded tie and checks rounded swings are
  non-increasing by rank.
- Regression test: exact rounded rank 1/2 tie with the rank-2
  fixture earlier in fixture order. E2E/data tests made
  round-live aware so the Chelsea result itself cannot fail the
  gate (no countdown while hero holds the current round).
- No What's new card (bug fix only).

## 27 December 2026 — v1.13.14 live copy fix
- Bug fix: live share-card headline no longer duplicates the
  verdict lead ("Live against Chelsea — come on, City! Live
  now — come on, City!"); live strap is now "Every point
  matters now.", keeping one exclamation in the headline.
- E2E verdict orphan and share-headline checks are now
  gameweek-phase-aware (they assumed pre-match "panic below
  us" / "you're next!" copy and failed live); verdict element
  marked `data-hero-verdict`, tail still nbsp-bound.
- Tests: `tests/ui-v11314.test.mjs`. No What's new card
  (bug fix only).

## 27 December 2026 — v1.13.13 hero gameweek focus, live glow
- Hero gameweek focus (Kevin): the current round owns the hero
  tile, verdict and share card until every stored round fixture is
  full-time (including FPL provisional full-times in the data) or
  officially postponed, and then for 24 hours after the round
  ends (earlier at halfway if the next Coventry kick-off is
  within 48 hours); only then does the next opponent take over
  (client-side flip, no publish needed).
  After Coventry's result with games still to play, the tile shows
  the score, "Round still live", points and provisional cushion;
  verdict/share card stay on that result instead of jumping to the
  next opponent. Simulator and Fixtures still start at the next
  unplayed Coventry game.
- Rollover edges: Coventry first or last, postponed games do not
  block rollover, delayed/abandoned games and stale missing scores
  keep the round live, final day shows the season verdict with no
  next opponent. Weekend fixtures gain `status`
  (postponed/delayed/abandoned); merge preserves a published
  postponement, wraps an early next-round refresh as `weekend.next`
  while the current round is unsettled, and the validator rejects
  invalid status or postponed-with-score. Refresh prompt updated.
- Live tile: breathing glow turns green while Coventry are playing
  ("Live now — come on, City"); reduced-motion keeps a strong
  static green border/glow.
- Tests: `tests/ui-v11313.test.mjs` (matchday, live, stale pending,
  round-live verdict/share agreement, rollover, postponed vs
  delayed/abandoned, Coventry-last, final day, merge/validator
  guards) plus E2E rendered focus-phase/live-glow checks.
  What's new card added.

## 27 December 2026 — v1.13.12 last checked footer, Bournemouth wording
- Freshness: footer and hero now show "Last checked today/yesterday
  HH:MM · Last change today/yesterday HH:MM" (Europe/London).
  `status.checkedAt` advances on every scheduled full merge/check,
  including quiet no-material-change runs, and a checkedAt-only
  publish is allowed through the normal gate/PAT. `status.asOf`
  (last change) only advances when snapshot content materially
  changes (provenance, snapshot date and leverage date ignored).
  Validator freshness gate now uses last checked, and checkedAt
  can never regress vs published. Seeded checkedAt from the
  verified 08:45 publish check on 27 Dec; last change remains
  26 Dec 22:02.
- Bournemouth wording agreed: Table/Form show only "Opta final
  total: 53.6 pts"; Risk shows "Opta final total: 53.6 pts ·
  0% down is our model". "down % our model" and "no Opta down %
  yet" removed.
- Tests: `tests/ui-v11312.test.mjs`, pipeline quiet/material merge
  regression, E2E footer/hero freshness and rival notes in all
  lenses. What's new card for last-checked freshness.

## 27 December 2026 — v1.13.11 matchday glow and queued batch
- Matchday hero: the whole next-fixture tile now breathes gently
  (sky border brightening/fading with a soft outer glow) and
  MATCHDAY is a filled sky-blue pill with navy text, replacing the
  too-subtle pulsing dot Kevin spotted on mobile. Countdown numbers
  do not animate; reduced-motion users get the strong static
  border/glow and pill with no animation.
- Queued batch: So-far coloured tiles are capitalised; Rival Risk
  notes read "Opta final total: X pts" in every lens, with
  "down % our model" in Risk and "no Opta down % yet" in
  Table/Form where Opta has not published a relegation % (the old
  "down % ours" is gone); hero delta reads "UP 6.1% SINCE MW15",
  with percentage points spelled out in its title/accessible label.
- Tests: `tests/ui-v11311.test.mjs` plus E2E rendered checks
  (matchday animation/pill colours, So-far uppercase, rival notes
  in all three lenses, hero delta copy/label). What's new card for
  the matchday highlight.

## 26 December 2026 — v1.13.10 So-far polish
- Weekend "So far" coloured segments are now bold (900, within the weight system).
- Cushion line: the coloured direction arrow (green up, red down,
  orange sideways) replaces the plain white horizontal arrow, in
  both the partial-round summary and the full Verdict summary.
- "All to play for." wraps as one unit with the still-to-play
  count, so it no longer orphans alone on mobile.
- First deploy-pages attempt failed after tests passed; redeployed.
- Tests: `tests/ui-v11310.test.mjs` plus E2E rendered checks
  (segment weight ≥800, no → in cushion text, pending line single
  line). No What's new card (polish).

## 26 December 2026 — v1.13.9 Space refresh core/kicker guard
- Incident: Boxing Day full-times sat in the FPL API as
  `finished: false, finished_provisional: true, minutes: 90`; the
  Space refresh core ignored provisional full-times, so its table
  stayed pre-results (Brighton 16 played vs 17 published) and three
  publish runs (17:45/18:45/19:45) correctly rejected the regressed
  core, keeping last-good live. Space refresh fixed to count
  provisional 90-minute full-times as finished everywhere core is
  computed, with regression tests.
- Pundit tags: Space stored Mick Brown / Stuart Pearce / Micah
  Richards kickers over the 24-char limit and kept re-sending them,
  failing closed validation. Space now enforces kicker/background
  ≤24 chars at storage and migrated the stored tags; merge also
  guards defensively — published fitting tag wins, brand-new
  overlong tags shorten at a word boundary — so one overlong tag
  can never block a publish again.
- Tests: pipeline regression test built from the incident (existing
  take re-sent with overlong tags keeps published tags; new overlong
  tags shorten and merged output validates). No What's new card
  (reliability fix, nothing user-facing changes).

## 26 December 2026 — v1.13.8 queued polish batch
- Weekend labels: full-width top rule on mobile (left rule PC),
  centred, tiles taller (h-44) so BACK/Wanted labels never clip;
  E2E checks every label sits fully inside its tile.
- So far summary: three equal coloured segments (helped / could've
  been worse / hurt) — no orphaned "2 hurt us" line.
- Cushion direction arrow in the summary: green up, red down,
  orange sideways.
- Hero: delta reads "% pts" (percentage points); 16th tile drops
  the word "Position" ("16 points"), fixing its wrapped alignment.
- Share card: just "BOOKMAKERS" over the percentage.
- Rival Risk: Bournemouth-style note matches the rest ("Opta
  predicted final total: 53.6 pts · down % ours").
- Copy: "Ipswich stay in the drop zone"; games-in-hand line
  condensed to one list; Latest Boxing Day result details
  rewritten punchy, refresh prompt bans the generic
  "That helps/hurts us:" template. No What's new card (polish).
- Tests: tests/ui-v1138.test.mjs; E2E partial-summary segments,
  cushion arrow, label-in-tile bounds.

## 26 December 2026 — v1.13.7 hero/share/weekend polish batch
- Hero mobile alignment: stat tiles are flex columns with a shared
  value-row height and bottom sections (one-liners, fills, countdown)
  pinned to the tile foot, so same-row tiles align top and bottom.
- Dynamic post-results: once Coventry's weekend fixture has a score
  it stops being "next" everywhere (hero verdict, next-fixture tile,
  share card) even before the hourly refresh rolls fixtures on —
  no "Chelsea, you're next" after Chelsea have been played.
- Share card dynamic each update: the page refetches data.json every
  5 minutes while open (not in background tabs), and the card redraw
  key is the whole card model, so an odds/date/kick-off-only update
  still redraws it.
- Share card bookies label: "STILL 10/11 TO DROP" over a survival %
  read backwards; now "BOOKMAKERS · 10/11 TO GO DOWN" over the
  bookmakers' survival %, shrunk to fit its half of the panel.
- Weekend verdict labels: ten hyped variants per outcome (Get in,
  Dreamland, Damage limited, No disaster, Gut punch, Sickener…),
  rotation seeded by matchweek so each round starts at a different
  label instead of Got it / Could've been worse / Hurt us.
- Weekend tile heights consistent on mobile: fixed tile height with
  the Wanted/BACK label pinned to the foot; PC unchanged.
  No What's new card (polish).
- Tests: lib label rotation/seed, effective-next-fixture, bookies
  label; tests/ui-v1137.test.mjs; E2E hero tile alignment, Weekend
  tile heights, updated verdict-label set.

## 26 December 2026 — v1.13.6 frozen weekend ranking, So far polish
- Kevin: "we shouldn't change the match week game importance once
  it's been set". It did: the Weekend order was recomputed from the
  live table on every render, so Boxing Day results swapped #2/#3
  (Man Utd v Forest / Everton v Sunderland) mid-round, and the
  Verdict face used raw data order. Now each fixture carries a
  frozen `rank`, assigned by the merge from the table when the round
  becomes current and preserved within the round (a refresh can
  neither change nor strip it; validator enforces unique ranks and
  no same-matchweek rank change). UI sorts by rank in both rooting
  and Verdict faces; swing score only ranks a round with no ranks
  yet (next-round preview). MW17 backfilled with its pre-round
  order. Refresh prompt updated: extraction never sets `rank`.
- Partial-round "So far" summary: each count is an unbreakable,
  colour-coded segment so "hurt us" can no longer orphan onto its
  own line on mobile; cushion/still-to-play segments likewise, and
  the summary now ends "All to play for." No What's new card
  (bug fix/polish).
- Tests: lib frozen-rank (Boxing Day swap), tests/ui-v1136.test.mjs
  (pre-round MW17 order, merge round-trip preserving ranks, So far
  segments), E2E rendered order equals stored rank order and
  partial-summary segment check.

## 26 December 2026 — v1.13.5 Opta figure for new scrap teams
- Kevin: Bournemouth dropped to 12th into Rival Risk showing
  "Site model % — no Opta figure yet" because Opta capture only
  covered the relegation section. Now predicted points are captured
  for all 20 clubs (Christmas Day Opta table: Bournemouth 53.57);
  relegation % stays null where the source does not publish it and
  Rival Risk labels that % as site model beside the Opta total.
  Merge unions Opta per team so a partial capture cannot drop
  published totals; validator requires predicted points for every
  scrap club (12th–20th); refresh prompt updated. Leverage
  recomputed. No What's new card (bug fix).
- Tests: tests/ui-v1135.test.mjs (all-20 data, Bournemouth figure,
  labelled fallback, merge/validator/prompt rules), E2E rendered
  check that every rival row shows an Opta total.

## 26 December 2026 — v1.13.4 partial weekend panel
- Kevin spotted Boxing Day scores were in the table but "What
  matters this weekend" still showed BACK rooting labels for games
  already played. Partial round now flips each played fixture to
  score + verdict + Wanted/outcome label as soon as its score
  lands, with a "So far" helped/neutral/hurt summary and cushion
  so far; pending fixtures keep BACK/PUSB. Full-round Verdict
  face unchanged.
- Tests: lib weekendProgress (Boxing Day fixture set),
  tests/ui-v1134.test.mjs, E2E rendered partial-round check
  (played score/Wanted/no BACK, pending BACK, So far summary).
  No What's new card (bug fix).

## 26 December 2026 — v1.13.3 SEO pages expanded, PAT expiry recorded
- SEO landing pages expanded distinctly (were ~320 words each,
  near-identical): will-coventry-stay-up (three estimates, what
  could swing it, points-needed distribution), coventry-
  relegation-odds (reading fractional prices, margin/fair
  probability, why bookies vs Opta differ, not betting advice),
  premier-league-relegation-predictor (6,000-season model method,
  limits, rival risk/rooting/simulator). Each gains visible FAQ
  matching FAQPage schema, BreadcrumbList schema + breadcrumb nav,
  descriptive internal links to sibling pages and tracker
  sections, and a cite/link snippet to help earn backlinks.
  Baked-figure update script patterns unchanged and re-run.
  No What's new card (SEO/content, not new functionality).
- PAT `sky-blue-publisher` expiry confirmed by Kevin: Thursday
  23 December 2027. Recorded in docs/BUS-FACTOR.md; renewal
  reminder diarised 23 November 2027. Roadmap PAT + SEO items
  closed; backlink earning stays outreach-only.
- Tests: tests/seo-v1133.test.mjs (unique content, schema/visible
  FAQ match, internal links, cite snippet, near-duplicate guard,
  PAT docs).

## 26 December 2026 — v1.13.2 named X sources, Outlook mobile wrap, run-in chevron
- Outlook distribution boxes: value (e.g. 37–39) smaller on
  mobile so it fits its tile on one line; PC unchanged.
  Test: tests/ui-v1132.test.mjs.
- Kevin's X list added to docs/LATEST-PANEL-REFRESH-PROMPT.md
  and the publish cron, categorised: transfers/national news,
  club beat/local, injuries/team news, data/odds/fixtures,
  money/governance, official/general. Paul Joyce corrected to
  @_pauljoyce. Same attribution/paraphrase/corroboration rules;
  exchange prices and injury accounts are context, never sole
  source for a directional tile. No What's new card (sources
  methodology, not new functionality).

## 26 December 2026 — v1.13.1 hero/fixtures polish batch
- Kevin batch: Six-pointers filter star icon removed. Our survival
  chance rows equalised PC + mobile (Opta smaller, percentages same
  size/right-aligned, bars same height), with more space around the
  "~6 in 10" line and Up-pts chip on PC. Share call-to-action text
  now shows on mobile, semibold. Rival Risk Table lens meta shows
  position only (points were duplicated with the metric). Outlook
  distribution/model boxes centred, equal height, larger values.
  Fixtures run-in metrics stay visible; long explanatory text is
  collapsed under an expandable "Run-in detail" (mobile + PC).
  What's new card for the run-in detail. Sources prompt also
  gains X feeds by category: local, finance (Maguire/Swiss
  Ramble), official club accounts, pundit predictions.
- Tests: tests/ui-v1131.test.mjs, ui-v152 updated, E2E rendered
  checks (hero % equal/aligned, share CTA, rival meta, collapsed
  run-in detail, no filter star).

## 26 December 2026 — v1.13.0 fixture filters five-first, wider sources
- Kevin: Fixtures filters (Home/Away/Six-pointers/difficulty, and
  combinations) now default to their first five matches like All,
  with dynamic "Show all N [filter] fixtures" / "Show next five
  [filter] only" labels (lib fixturesExpandLabel/
  fixturesCollapseLabel). Bottom collapse button and floating pill
  work under every filter; switching filter while expanded resets
  to five so the pill never disappears mid-list. Screen-reader
  count now reads showing-of-matched. What's new card added.
- Sources widened (Kevin, 26 Dec): docs/LATEST-PANEL-REFRESH-
  PROMPT.md gains a Sources section — xScout rumour context only,
  never sole source; X @JacobsBen/@FabrizioRomano/@David_Ornstein/
  @TomCollomosse/@PeteO'Rourke attributed rumours; BBC/local,
  Opta/Athletic, Oddschecker, club statements, Money (accounts/
  Companies House/SCR) and Pressure category sources. Paraphrase
  + attribution, no paywall/access bypass. Publish cron job body
  updated to match; Space refresh prompt still to sync from repo
  doc (standing caveat).
- Roadmap tidied: completed workflow/deploy-key items removed
  (Kevin did them 24 Dec), Phoenix reply noted.
- Tests: tests/ui-v1130.test.mjs, ui17-batch-d + ui-v1120 updated,
  E2E Home five-first/dynamic label/expand/switch-resets checks.

## 25 December 2026 — v1.12.0 floating fixtures pill, Sentry trim
- Kevin: floating "Show next five only" pill in Fixtures, like the
  Latest/Pundits Show fewer pill. Appears only when all fixtures are
  shown (no filter) and the reader has scrolled into the list; hides
  near the section top/bottom; tapping collapses to next five and
  scrolls back to the Fixtures top. GoatCounter event
  fixtures-show-next-five-floating.
- Sentry trim: full @sentry/react SDK removed, replaced with a
  hand-rolled minimal envelope sender in src/error-monitor.ts (same
  DSN/EU ingest, live-hostname + staging + skipgc guards, errors
  only, no PII/cookies/query/headers, stack frames parsed Chrome +
  Firefox, capped/de-duplicated, GoatCounter slug backup kept).
  Bundle 499KB -> 405KB raw, 156KB -> 124KB gzip. No test error sent to live; envelope
  shape pinned by unit tests.
- Tests: tests/ui-v1120.test.mjs, ui-v1111 updated, E2E rendered
  floating-pill check in Fixtures.

## 25 December 2026 — v1.11.1 Sentry error monitoring
- Kevin signed up for Sentry (org skybluesurvival, EU). @sentry/react
  11.29.0 exact-pinned, errors only: no replay/tracing/logs, no
  breadcrumbs (integrations: []), PII collection all off
  (dataCollection; v11 replacement for sendDefaultPii), beforeSend
  scrubs user/breadcrumbs/request. Live hostname only — staging,
  preview and localhost never send; skipgc opt-out silences it.
  Existing sanitised GoatCounter js-error slugs kept as backup.
- CSP connect-src adds the EU ingest host. Footer/opt-out page
  disclose error monitoring. Bundle 403KB -> 499KB raw (~156KB gzip).
- Tests: tests/ui-v1111.test.mjs. No What's new card (internal
  monitoring, not user functionality).

## 25 December 2026 — v1.11.0 Ko-fi tip link
- Kevin set up Ko-fi (ko-fi.com/skybluesurvival, Stripe
  connected). Subtle "Buy us a coffee" link in the footer next
  to Follow on X, and beside the X link on the share card
  screen. No popup/widget/clutter; external link, no UTM
  (Ko-fi is the destination, not a channel back to us).
- GoatCounter `kofi-click` event on both links (footer via
  click delegation, since it is static index.html; respects
  skipgc opt-out like other events).
- Tests: tests/ui-v1110.test.mjs + E2E rendered checks
  (footer + share modal links present, exact URL).

## 25 December 2026 — v1.10.0 no frequency text, share-card handle
- Kevin: drop update-frequency wording across the site, keep
  only the last-change timestamp. Removed from hero freshness
  line, share card, stale banner, Method/disclaimer, What's
  new, meta/OG/Twitter/FAQ (the "How often" FAQ dropped), SEO
  pages and their generator; OG image regenerated without it
  (cache-bust ?v=handle). Schedule stays in internal docs only.
- Share card image now shows "@skybluesurvival" next to
  skybluesurvival.co.uk in the centred footer, so reposts on
  X/Instagram can tag and follow. One-exclamation rule intact.
- Tests: tests/ui-v192.test.mjs, ui-v142/ui-v158/ui-v190 and
  E2E freshness/metadata checks updated.

## 25 December 2026 — v1.9.1 £ Money coin icon removed
- Latest £ Money filter and tile tag pills showed a coin icon
  plus the £ sign — two money symbols (Kevin spotted it).
  Coin removed, "£ Money" kept. Polish only, no What's new
  card. Tests: tests/ui-v191.test.mjs + E2E rendered check
  (no "money" inline icon in Latest).

## 25 December 2026 — v1.9.0 queued batch: honest refresh wording, icons, floating Show fewer
- Kevin queued this batch on 24 Dec and approved it on 25 Dec.
  Refresh schedule is now editorial 06:30/12:30/18:30, publish
  06:45/12:45/18:45 non-matchdays, hourly 06:45–22:45 matchdays,
  nothing 23:00–06:00. All "checked every hour" wording removed
  site-wide (hero, share card, Method/disclaimer, What's new,
  meta/SEO/FAQ, docs) in favour of "checked through the day,
  hourly on matchdays". OG image regenerated with the new wording
  and now travels as base64 text (`src/assets/og.json`), decoded
  by build.mjs like the badge WebPs.
- Rival Risk subtitle: "or go down with us".
- W/D/L letters in Points from last five colour-coded
  green/amber/red; table stat tiles, Outlook tiles and
  distribution tiles aligned in rows and centred (37–39 no
  longer wraps); "per game" orphan bound in What we need.
- H/A: six-pointers-left list gains (H)/(A); Simulator rows use
  short (H)/(A) after the team name like Fixtures cards.
- Icons: Watch is an eye, Pressure gets a gauge icon, Club a
  shield, £ Money a coin; pundit filters and tiles get
  thumbs-up/worried/thumbs-down icons; All stays bare. Pundit
  background tags capitalised word by word (acronyms kept).
- Floating "Show fewer" pill in Latest and Pundits: appears
  while scrolled inside an expanded list, hides near the
  section ends, collapses and returns to the section top.
- Man City wildcard text fixed: no dated "gauge" wording; it
  now states every site-model figure moves (hero Our model,
  distribution, simulator, share card) and Opta/bookmakers/
  table/difficulty do not — verified against the code.
- Method reviewed: 6,000 seasons/market+form xPts verified,
  duplicated form-xPts sentence trimmed, refresh cadence and
  wildcard scope added.
- Tests: tests/ui-v190.test.mjs, ui-v142/ui-v158 updated, E2E
  rendered checks (tile alignment, coloured letters, centred
  distribution values, icons, H/A, floating pill expand/
  collapse in Latest + Pundits, PC + mobile).

## 24 December 2026 — v1.8.3 distribution legend alignment
- Kevin, reviewing on PC: the Likely final total legend keys
  (Likely down / Coin flip / Likely safe / Very likely safe) were
  ragged, and the same on mobile. Cause: a wrapping flex row, so
  unequal label lengths put the keys at uneven intervals. The
  legend is now an even grid — 2x2 on mobile, four equal columns
  on PC — with fixed swatches and one-line labels. No new What's
  new card — polish only.
- Tests: tests/ui-v183.test.mjs + E2E rendered check (legend key
  positions evenly spaced, PC + mobile).

## 24 December 2026 — v1.8.2 distribution PC gap, centred BACK, PTS label
- Kevin, reviewing on PC: the Likely final total panel had a huge
  empty gap between the bars and the Most likely / Coin flip /
  Likely safe tiles. Cause: the plot was fixed-height and the
  tiles were pinned to the card bottom, while the taller
  "What we need" card beside it sets the row height on PC. The
  plot now stretches to fill the card (old heights kept as
  min-height, so mobile is unchanged) and the tiles sit directly
  under the axis. No new What's new card — polish only.
- Weekend BACK labels (and the Verdict face) centred in their
  column on PC and mobile (Kevin follow-up).
- Rival Form lens metric label drops the word FORM: "4/15 PTS"
  (Kevin follow-up; the lens tab already says Form). Colour rule
  unchanged.
- Tests: tests/ui-v182.test.mjs + E2E rendered checks (plot height
  and bar-to-tiles gap, centred labels, PTS-only metric — PC +
  mobile).

## 24 December 2026 — v1.8.1 Weekend shirt removed
- Kevin, reviewing v1.8.0 on mobile: the Chelsea shirt on the
  Weekend Coventry card looked odd as the only shirt in that
  section beside bare rival cards, while the hero next-fixture
  tile looked right. Weekend shirt removed; hero, Rival risk,
  Fixtures and Simulator shirts unchanged. What's new v1.8.0
  card wording corrected to match (no new card — polish only).
- Tests: tests/ui-v181.test.mjs + E2E rendered check (exactly one
  next-fixture shirt, zero shirts inside the Weekend panel).

## 24 December 2026 — v1.8.0 shirts in Fixtures, Simulator, next fixture
- Kevin chose the recommended preview option A: opponent-only
  muted generic shirt beside the opponent name on every Fixtures
  card and Simulator row, and beside the opponent in both
  next-fixture spots (hero tile + Weekend Coventry card). Our
  shirt is not repeated 22 times; Weekend rival cards stay bare.
  Same 24px/22px desaturated decorative icon as Rival risk,
  broad colours only, no crests/sponsors/kit details.
- Sunderland gap fix (Kevin, mobile Form lens): "16th · 14 pts"
  wrapped under Sunderland's name, stretching every equal-height
  rival row and opening bigger gaps. Rival header is now one
  line at phone widths (smaller name/meta/metric under 430px,
  no wrap), so row gaps stay even in every lens.
- Tests: tests/ui-v180.test.mjs + E2E rendered checks (shirt
  contexts/counts; rival headers one line with Sunderland meta
  beside its name in Form, PC + mobile).
- What's new: card added (new functionality).

## 24 December 2026 — v1.7.0 muted shirts in Rival risk
- Generic shirt icons beside every Rival Risk name (Kevin picked
  muted preview B over full colour: tasteful, not overkill).
  24px desktop / 22px mobile, desaturated (saturate 0.55), one
  original silhouette, broad colours and simple patterns only
  (solid/stripes/halves/contrast sleeves for all 20 clubs, neutral
  fallback for unknown clubs). No crests, badges, sponsors,
  manufacturer marks or exact season-kit details. Decorative
  (aria-hidden); bars/metrics keep their semantic colours and the
  panel height is unchanged across lenses.
- Tests: tests/ui-v170.test.mjs (all-club coverage, fallback,
  muted/decorative guards, What's new card) + E2E rendered check
  (one shirt per rival row, muted filter, size, aria-hidden).
- Gate fix found on the way: a quiet day (hourly checks, nothing
  material to republish for 12h+) aged status.asOf past the strict
  validator limit and blocked code publishes. Code-only publishes
  now validate with --allow-stale, as CI already did; any publish
  carrying data.json stays strict. The "last change" timestamp is
  untouched — no faked freshness.
- What's new: card added (new functionality).

## 24 December 2026 — v1.6.0 coloured distribution replaces pace
- Likely final total (Kevin picked the coloured preview over the
  plain one and over the old pace chart, which was hard to read on
  PC and mobile): one bar per final points total from the site
  model's 6,000 seasons. Bar height = share of seasons ending on
  that total; bar colour = conditional survival at that total
  (smoothed ±1 point) — red likely down (<50%), amber coin flip
  (50-74%), green likely safe (75-89%), dark green very likely
  safe (90%+). Orange line model average, white line Opta
  predicted total; tiles for most likely range, coin-flip total
  and likely-safe total; honest note that Opta are kinder and this
  is the pessimistic end. Position strips trialled in preview,
  dropped as mobile clutter.
- SimResult now carries meanPoints + distribution bins (pct and
  conditional survivalPct per total); distributionBand /
  distributionThreshold / distributionWindow in lib.ts. Display
  window trims to the middle 95% of seasons, always including the
  model average and Opta total. No hard-coded totals — thresholds
  move as the table moves. Same fixed seed, same survival figures.
- Nav label Pace -> Outlook; section anchor stays #pace so old
  links keep working. "What we need" panel unchanged.
- Docs/meta: PROJECT/README/index/SEO pages say likely final
  total instead of points pace.
- Tests: lib distribution/band/threshold/window, tests/ui-v160,
  E2E rendered bars/colours/legend/lines/tiles PC + mobile.
- What's new: card added (new functionality).

## 24 December 2026 — v1.5.12 metric label colours
- Rival Risk metric labels now take the same colour as the
  metric and bar in every lens (Kevin: "4/15 PTS same colour",
  then DOWN and Table PTS too — the labels stayed grey while
  the numbers were coloured).
- Tests: tests/ui-v1512.test.mjs + E2E rendered checks (label
  colour equals metric colour on every Risk/Table/Form row).
- What's new unchanged: fix/polish only, no new functionality.

## 24 December 2026 — v1.5.11 table/form colours + weekend rank layout
- Rival Risk Table lens: position, points metric AND bar now all
  coloured by table zone (Kevin: "Man Utd still the wrong
  colour") — red 18th-20th, amber 15th-17th, green 14th or
  above. v1.5.9 coloured only the position label; the metric/bar
  kept the Opta survival colour, so bottom-placed Man Utd (Opta
  38% down) showed yellow. Risk lens keeps the Opta colour,
  where probability is the meaning.
- Rival Risk Form lens colours retuned to survival pace:
  8+/15 green (pulling clear), 5-7 amber (5/15 = 1.0 pts/game,
  exactly the ~38-pt survival pace), 4 or fewer red (below
  pace). Was green 10+, amber 6-9, red 5 or fewer, which painted
  survival-pace form red. Metric and bar match.
- Rival bar aria-label now matches the lens (position/points in
  Table, form points in Form, relegation % in Risk).
- Weekend rank layout (Kevin, PC + mobile): rank badge
  top-aligned with the fixture title instead of floating
  mid-card; BACK/verdict label is a right-hand column on PC
  (was wrapping underneath) and aligns under the fixture text
  on mobile. Both faces (rooting + Verdict).
- Tests: tests/ui-v1511.test.mjs + E2E rendered checks (every
  Table row pos/metric/bar same zone colour, drop rows red;
  Form zone matches x/15 thresholds, bar matches metric).
- What's new unchanged: fix/polish only, no new functionality.

## 24 December 2026 — v1.5.10 weekend rank numbers
- Weekend rooting + Verdict cards numbered #1, #2, #3… in
  swing order (Kevin), sky-blue rank badge on both faces.
- PROJECT.md standing rule: UI suggestions benchmarked against
  quality sites first (Kevin).
- Tests: tests/ui-v1510.test.mjs + E2E sequential-rank check.

## 24 December 2026 — v1.5.9 mood predicted points + table position colour
- Mood snapshots: predicted points on ALL snapshots (Kevin).
  Backfilled the two missing Opta totals from dated sources:
  13 Dec 39.65 pts (38.47% down, LiveScore/SI table) and
  After MW15 38.42 pts (15 Dec predicted table). Chips show
  "39.7 pts" etc under the survival %; sparkline aria-label
  includes predicted points per snapshot. Refresh prompt now
  requires predictedPoints on every new optaTrend snapshot.
- Rival Risk Table lens: position coloured by zone (Kevin) —
  red 18th-20th, amber 15th-17th, green 14th or above, bold.
  Risk/Form lenses keep the plain position.
- Rival Risk Form lens: form points shown as x/15 and coloured
  by strength (Kevin) — green 10+, amber 6-9, red 5 or fewer;
  metric and bar.
- "Opta total not published" label fixed (Kevin): Everton
  46.75 pts and Tottenham 50.05 pts / 1.99% down (21 Dec Opta
  tables) added, so every rival row shows a real Opta total.
  Fallback wording now distinguishes site-model-only rows.
- Tests: tests/ui-v159.test.mjs + E2E rendered checks (every
  chip predicted pts; table positions zoned/coloured).

## 24 December 2026 — v1.5.8 before-Chelsea fixes (deep dive)
- X follow link: footer + share-card modal, UTM-tracked
  (`utm_source=site`, footer/share mediums), `x-follow-click`
  GoatCounter event from the modal. Retention loop closed.
- Deploy stage list: `whats-new.html` + `analytics-opt-out.html`
  were missing from deploy.yml, so both 404ed live. Stage list
  fixed locally and guarded by `scripts/check-deploy-stage.mjs`
  in the publish gate + CI steps. Kevin pastes the updated
  workflows via the GitHub UI (no workflow scope here), then
  re-runs deploy — until that paste, the live artifact still
  omits both pages.
- Weekend "BACK …" / verdict labels de-buttoned: plain text with
  a left rule, no pill fill or 44px tap-target height inviting a
  tap that does nothing. Both faces (rooting + Verdict).
- Hero badge responsive WebP: 160w (~6.6KB) phone/tablet, 352w
  (~16KB) desktop, srcset + width/height, replacing the 512px
  127KB PNG at 44-137px display width. Bytes travel as base64
  text (`src/assets/badge-responsive.json`, regenerated by
  `scripts/generate-badge-webp.py`) because the publish helper
  refuses binaries; build.mjs materialises the WebPs. Share-card
  canvas keeps the full PNG, fetched only when the card opens.
- Fonts: Archivo via preconnect + stylesheet <link> on index,
  What's new and the SEO pages; CSS @import chain removed.
  CLS reserves: badge width/height, app root min-height 100svh.
- Freshness metadata honest everywhere: "Checked every hour;
  republished when something material changes" (meta/OG/Twitter/
  FAQ, SEO pages + update-seo-pages, Method, countdown pending).
  Historical What's new card wording left as written.
- Docs truth: README/BUS-FACTOR (PAT `sky-blue-publisher` created
  23 Dec 2026, ~1-year expiry to confirm/renew before Dec 2027,
  unused deploy key deletion is a Kevin-only step, gated deploy,
  5-page sitemap, hourly editorial, 100 pundits, current page
  order, Money/Pressure tagging); HARDENING/TESTING/ROLLBACK
  carry a superseded-in-part banner over approval-tap wording.
- What's new: one card for the X follow link (new functionality);
  the rest is fixes/plumbing and stays here.
- Fixture swing line nowrap/tighter tracking: with Archivo loading
  via <link> it wrapped at 1024px (visual gate caught it).
- CODING.md: all-docs-human-legible standing rule (Kevin).
- PROJECT.md added: human-legible overview + document map;
  all Markdown docs audited for stale process wording.
- Repo reorganised: runbooks/reviews moved to `docs/`
  (BUS-FACTOR, HARDENING, TESTING-AND-DEPLOYMENT, ROLLBACK,
  LATEST-PANEL-REFRESH-PROMPT); root keeps PROJECT/README/CODING/
  ROADMAP/CHANGELOG. Root stubs point at the new homes — Kevin
  can delete the five stubs in the GitHub UI (helper cannot
  delete). All references and tests updated.
- Tests: ui-v158 static (X link, stage guard incl. the exact
  broken-list regression, de-buttoned labels, WebP manifest/sizes,
  font links, metadata, docs) + E2E label style / X links /
  badge WebP / metadata, PC + mobile. data-static font test
  updated for link loading.

## 24 December 2026 — v1.5.7 no Form red line + dev quality tooling
- Rival Risk Form lens: red line removed. Form order is not table
  order, so the line above 18th landed mid-list (above Palace,
  with Us and Man Utd below it) and read as a cut-off that is
  not there. Risk keeps its line below the top three predicted
  down, Table keeps it above 18th, Form has none. Panel height
  and row gaps unchanged (zero-height overlay).
- Dev quality (Kevin: "do what makes sense", monitor them):
  Biome linter + formatter (`biome.json`, `.editorconfig`),
  strict `tsconfig.json` with real React types (caught missing
  `override` modifiers in the error boundary), `CODING.md`
  guidelines, toolchain pinned (Bun 1.4.4 `.bun-version`,
  Node >= 24, exact-pinned deps), CSP meta on index/whats-new
  (self + GoatCounter + Google Fonts only). Lint errors and
  config format check join the publish gate; lint warnings are
  monitored debt, not blockers. Existing tree is grandfathered
  for formatting — full-tree reformat is a separate batch.
  Local workflow copies updated (bun-version-file, lint/format
  steps); Kevin pastes those via the GitHub UI as the agent has
  no workflow scope. Daily GitHub watch covers the results.
- What's new unchanged (no new functionality).
- Tests: ui-v157 + dev-quality static, ui-v156/ui-v152 updated;
  E2E Form label absent / Risk+Table placed, PC + mobile.

## 24 December 2026 — v1.5.6 bold red-line label, all lenses
- Rival Risk red line: the "Red line — drop below" label only
  rendered in the Table lens (semibold), so Risk/Form showed an
  unexplained line. Label now renders in every lens at
  font-black, still a zero-layout-height overlay — panel height
  and row gaps unchanged. Risk is ordered by probability, so
  its line sits below the top three predicted down ("Predicted
  down — above line"); Table/Form keep it above 18th ("Red
  line — drop below"). What's new unchanged (polish,
  functionality only there).
- Fixture cards: six-pointers had a sky-tinted fill
  (--hero-chip) against white-04 for the rest, so tile shades
  looked inconsistent PC and mobile. Every card now uses the
  same white-04 background; six-pointers keep the sky border
  and star label.
- Tests: ui-v156 (bold label, Risk top-3 vs Table/Form 18th
  position, overlay, uniform fixture shade) + ui-v152 updated;
  E2E label text/weight/position in Risk, Table and Form and
  fixture background uniformity, PC + mobile.

## 24 December 2026 — v1.5.5 even rival gaps, stable fixture cards
- Rival Risk rows: justify-between stretched rows to the table
  panel's height, the reserved red-line slot moved with lens
  order, and Spurs' long "Opta predicted total not published…"
  note wrapped to two lines — bigger gaps whose place changed
  between Risk and Form, PC and mobile. Rows are now equal grid
  tracks, the red line overlays the gap above 18th (zero layout
  height, label still Table-lens only), and the unpublished note
  is one line ("Opta total not published — site model %").
  Also fixed data-rival-panel sitting on the Weekend panel, so
  the v1.5.2 height E2E now measures the rival panel itself.
- Fixture cards: odds/six-pointer lines sized cards to content,
  so card heights (and the Market/Form/Blend position) jumped
  when filters changed the mix; details text also shrank at lg
  (text-sm) and grew back at xl, with tight-tracked nowrap swing
  lines. Cards now have fixed date/details slots and a uniform
  min-height, one text-base size at every width (swing rank
  now "#2" not "#2/22" so the line fits at full size).
- Tests: ui-v155 static (ui-v152 updated for the overlay) + E2E
  row-top spacing per lens and card height/font across
  All -> Six-pointers, PC + mobile.

## 24 December 2026 — v1.5.4 pundits Local orphan centred
- Five pundit filters in a 2-column mobile grid left Local as an
  orphan half-row at the left. Local now spans both columns,
  centred at the same width as the other buttons; tablet/desktop
  layouts unchanged.
- What's new pruned to functionality only (Kevin): fix/polish/
  layout cards (v1.5.4/1.5.3/1.5.2/1.5.1/1.4.4–1.4.1/1.3.1/1.1.0)
  removed; full detail stays here in the changelog. Rule recorded
  in README + bump-version; whats-new test guards it.
- Tests: ui-v154 static + E2E centring/equal-width on mobile.

## 24 December 2026 — v1.5.3 PC fixtures grid + Pressure incumbent-only
- PC fixtures: each matchweek group was its own 3-column grid
  holding one Coventry card, leaving two-thirds dead space beside
  every card. Matchweek groups now flow 3-across on PC (headings
  kept), stacked on mobile as before.
- Pressure tag is incumbent-only: sitting manager under pressure
  or sacked, board confidence, dressing-room unrest. Candidate
  rumours are not pressure — "Barry in talks with Ipswich"
  (Manager rumour) was inferred as Pressure by substring and is
  retagged; latestTags now strips Pressure from candidate/talks
  categories even if explicitly tagged, and the refresh prompt
  carries the rule.
- Tests: ui-v153 (grid, latestTags incumbent/candidate cases,
  Barry retag, prompt) + E2E PC 3-across / mobile stacked.

## 24 December 2026 — v1.5.2 rival lens panel height stable
- Switching Rival Risk lens (Risk/Table/Form) changed the panel
  height: the Table lens "Red line — drop below" label only
  rendered in that lens, growing the panel ~31px, PC and mobile.
  The red-line slot is now reserved in every lens (invisible +
  aria-hidden outside Table), and the metric column has a fixed
  min-width so "form pts" vs "down" cannot rewrap a row header.
- More spacing before the Fixtures "Market ≈…" run-in paragraph
  on mobile (mt-2.5 -> mt-5 below sm).
- Tests: ui-v152 static + E2E measures panel height across
  risk/table/form/risk at PC 1440 and mobile 390 (<=1px spread).

## 24 December 2026 — v1.5.1 CodeQL + staging tests fix
- CodeQL #10 (High, "Incomplete string escaping or encoding",
  src/App.tsx cushion aria-label): `.replace("\n", ". ")` only
  replaced the first newline; now `replaceAll`, same for the two
  BBC Coventry & Warwickshire outlet-label replaces.
- Staging tests #147/#149 red while main green: code publishes
  pushed data.json (asOf 24 Dec) to staging without the SEO pages
  (still baked 23 Dec there — hourly data publishes sync main
  only), failing "baked SEO figures match data.json".
  scripts/publish.mjs now refuses a data.json publish that does
  not also include the three SEO pages, and this release syncs
  data.json + SEO pages to staging as well as main.
- Tests: ui-v151 (replaceAll regression, publish refusal,
  baked-SEO asOf match) incl. UI gate.

## 24 December 2026 — v1.5.0 money + pressure in Latest
- Kevin approved the local preview: club financials and pressure
  stories join Latest as £ Money / Pressure tag filters alongside
  Local/Club. Tags are many (Lampard budget = Money + Club),
  impact is exactly one of Helps/Hurts/Watch, judged by survival
  consequence. No explainer text, no why-lines on tiles.
- Money: transfer budgets/war chests judged against the scrap,
  sell-before-buy, SCR headroom/over-Green, owner funding,
  pure-profit sales, contract-expiry forced-sale pressure.
  Pressure: manager pressure, board confidence, dressing-room
  unrest — Watch by default, Helps/Hurts only with a concrete
  consequence (on-record admission, board backing + funding).
- Seeded 9 in-window tiles; stale preview examples (United pot
  8 Dec, Palace squeeze 1 Dec, Forest board Nov, Fulham unrest
  Sep) left out rather than redated.
- Refresh prompt updated with hunt + categorisation rules;
  validator/lib whitelist extended for the new categories.
- Tests: ui-v150 static + lib tag/impact cases; E2E drives
  Money/Pressure filters.

## 24 December 2026 — v1.4.4 fixtures Reset scrolls back to All
- Kevin screenshot: filter bar scrolled sideways to Winnable/Scrap,
  pressing Reset cleared the filters but left the bar scrolled over
  with "All" off-screen. Reset now smooth-scrolls the bar back to
  the start (instant under prefers-reduced-motion), so All is
  visible and selected, and focus lands on All since Reset itself
  unmounts.
- Share-card text centred throughout (header beside the badge,
  lead/strap/Opta figure/stat boxes on centre); bookies column
  label now "STILL 10/11 TO DROP" centred over its figure.
- Headline "Chelsea, you're next!" — one exclamation, as Kevin
  asked (v1.4.3 only changed PUSB!).
- Filter bar edge padding 2px -> 20px so All and Free hit clear
  the 18px edge fade at both ends instead of looking clipped.
- Tests: fixtures-reset static checks + E2E scrolls the bar fully
  right, presses Reset, asserts scrollLeft back to 0, All visible,
  pressed and focused.

## 24 December 2026 — v1.4.3 filter fit + preset highlight
- Sparkline value labels clamped with headroom so they no longer
  overlap the mood chips; hero frequency/delta centred on mobile;
  share card PUSB! with one exclamation.
- Simulator presets (Win/Draw/Lose all five) now stay highlighted
  while their picks stand — active state derived from the scenario
  itself, so changing any pick or Reset clears it, with
  aria-pressed for screen readers.
- Kevin screenshot: Latest filter text didn't fit its buttons —
  v1.4.2's 3-col mobile grid gave ~93px cells at 360px, too
  narrow for "Helps us · 11". Latest now 2-col mobile / 3-col
  from sm (same shape as Pundits), flex row on desktop as before.
- Both filter rows tightened (padding, tracking, icon gap) so
  the longest labels ("Writing us off · n") fit with headroom
  even as counts grow.
- E2E now fails if filter text sits edge-to-edge in its pill
  (inset < 4px), not just on scroll overflow — the check that
  would have caught this. Tests: tests/ui-v143.test.mjs.

## 24 December 2026 — v1.4.2 readable mood sparkline
- Kevin: chart line above "Why three numbers?" wasn't readable.
  Fixed 0-100 scale in a 32px strip collapsed 54-68% to a flat
  line. Now taller (80px plot), padded scale snapped to 5% steps
  with a minimum 25-point span, labelled axis min/max + 50%
  reference, round HTML markers (no SVG stretch distortion) with
  a value label on every point and first/last date labels.
- Chart polish: brighter line, area fill under it, bigger dots,
  redundant first/last date row dropped (chips already label dates).
- Freshness wording: "checked every hour · last change today
  HH:MM" — hourly checks often find no material change, so the
  timestamp is the last change, not a claim of hourly updates.
- Simulator preset buttons (Win/Draw/Lose all five, Reset)
  centred on mobile, left-aligned on desktop.
- Latest + Pundits filter buttons: aligned grid on mobile
  (Latest 3-col, Pundits 2-col then 3-col from sm — "Writing us
  off" cannot fit a 3-col cell at 360px), flex row on desktop.
- Tests: ui17-batch-f sparkline cases rewritten for padded scale;
  tests/ui-v142.test.mjs; E2E asserts sparkline height/markers/
  labels, preset centring and filter-grid alignment PC+mobile.

## 24 December 2026 — v1.4.1 final UI polish (v1.4 report, 4 moves)
- A11y link warning fixed: source links in collapsed Method were
  counted unnamed (innerText empty when hidden); visual check now
  uses textContent and source links carry aria-labels.
- Compact mobile hero one-liners (position/cushion/games-left)
  kill dead navy without re-lengthening; full fills stay lg+.
- Verdict orphan guard: computedVerdict binds tail words with
  nbsp, so "…panic below / us." cannot strand one word.
- Feed de-emphasis: Latest/Pundits titles/icons step down from
  core panels.
- Tests: tests/ui-v141.test.mjs + E2E one-liners/feed/orphan/links.

## 24 December 2026 — v1.4.0 UI17 Batch F (items 12, 14, viz)
- Rival Risk lens switch [Risk|Table|Form]: ordering, metric and
  in-cell bars follow the lens; Table lens labels the red line.
- Survival-over-time sparkline in hero mood strip (fixed 0-100
  scale, 50% dashed line, snapshot markers).
- Tests: tests/ui17-batch-f.test.mjs + E2E lens/sparkline checks.

## 24 December 2026 — v1.3.1 UI17 Batch E (items 8-11, polish sweep)
- Type scale enforced (12/14/16/18/20/24/30/36/48): arbitrary
  11/13/15/17/19/21/22/26px sizes and headline shrink steps gone.
- De-glow: sky glow shadows removed; two shadow tokens
  (--shadow-card, --shadow-pop), text-shadow on hero headline only.
- Weight contrast: labels/body 500/600, 900 reserved for display
  titles and numerals (no 700/800 in App).
- Tokens: duplicated dark :root deleted, aliases merged, sky/white
  alphas consolidated to 4+3 tokens, one border colour, one .pill.
- Tests: tests/ui17-batch-e.test.mjs (scale, shadow count, weights,
  single :root/tokens/pill) + full visual/E2E gate.

## 24 December 2026 — v1.3.0 UI17 Batch D (item 7, length)
- Fixtures default to the next five with a "Show all N fixtures" /
  "Show next five only" toggle; filtering shows every match, Reset
  returns to the next five.
- Fixtures grouped by matchweek (Matchweek headings) instead of
  month.
- Method and History/sources are collapsed accordions by default;
  titles and as-of pills stay visible.
- Tests: tests/ui17-batch-d.test.mjs (next-five default, matchweek
  grouping, collapsed accordions) + E2E baseline/expand/collapse,
  MW headings and accordion state PC+mobile.

## 24 December 2026 — v1.2.0 UI17 Batch C (items 2, 5, hero)
- Survival chance gauge panel and How the mood has swung panel
  merged into the hero: Opta / Site model / Bookmakers bars,
  frequency line and delta chip already there; explanations survive
  as a collapsible "Why three numbers?" in the hero. "Chance"
  removed from sticky nav and scroll-spy; Weekend is now first.
- Mood as a strip: three selectable snapshot chips in one row
  (date over whole-%), label + "% safe · predicted pts" readout
  above; same mood-snapshot-select analytics event.
- Mobile hero trimmed: position/cushion/games-left tile fills are
  large-screen only, share-card subtext hidden on mobile, so
  verdict, estimates and stat tiles fit the first screen.
  Desktop hero unchanged, fills retained.
- Dead code removed: Gauge, MoodChart, estimate-tab state.
- Tests: tests/ui17-batch-c.test.mjs (no #chance/Chance nav, mood
  strip one-row grid, fills large-screen-only) + E2E Chance-panel
  absence, hero estimates, mood chips same top PC+mobile.

## 24 December 2026 — v1.1.0 UI17 Batch B (item 3, reorder)
- Analytical core before feeds: Chance → Weekend → Rivals/Table →
  Pace → Fixtures → Simulator → Latest → Pundits → Wildcard → Method.
  Fixtures now sits before the Simulator that depends on it; Latest
  and Pundits feeds follow the core numbers.
- Sticky nav and scroll-spy order match; legacy #changed/#window
  anchors kept.
- Tests: tests/ui17-batch-b.test.mjs (exact section/nav/scroll-spy
  order, legacy anchors) + E2E rendered section/nav order PC+mobile.

## 24 December 2026 — v1.0.1 UI17 Batch A (items 1, 4, 6, 13, 15, 16, 17)
- Bugs: desktop Latest/Pundits title no longer overlaps filter row
  (wrap allowed, regression-tested); heading tracking -0.05em → -0.02em;
  desktop hero tiles show the same fills as mobile (no dead space);
  mobile table form chips fit without clipping.
- Panel subs cut to ≤15 words; methodology stays in Method.
- Hero: frequency line ("~6 in 10 seasons like this, we stay up"),
  Opta delta chip since previous snapshot; mini-bars already present.
- Rooting guide ranked by swing (ours, scrap-v-scrap, closest rivals),
  not kick-off. Results verdict order unchanged.
- One inline-SVG icon set (1.9 stroke) replaces glyph icons in
  filters/pills/six-pointers; labels unchanged.
- What's new: h2 never below body size (balanced wrap), dates grouped
  once, card radius/padding aligned with main site.
- Whole-% in hero and Rival Risk; 1dp kept in Method (and verdict
  sentence, per Kevin's standing wording).
- Tests: unit (pctWhole/frequency/rooting order), static (subs, glyphs,
  whats-new), E2E (title/filter no-overlap, hero frequency/delta/whole-%,
  table fit, rooting order, inline icons).

## 24 December 2026 — v1.0.0 site version
- The site now carries a version (Kevin, before the UI-17 batches):
  footer shows `v1.0.0`, What's new header shows the version + date.
  Everything shipped up to 23 December is the v1.0.0 baseline.
- Semver bump per release batch from here: `patch` for bug-fix/copy
  batches, `minor` for feature/layout batches, `major` for a redesign
  or new season. Hourly data refreshes never bump the version.
- `package.json` is the single source of truth;
  `node scripts/bump-version.mjs patch|minor|major` syncs it into
  `index.html` and `whats-new.html`. Tests enforce footer, What's new
  header and newest changelog entry all match `package.json`, and
  exercise the bump script (patch + minor) on a temp tree. E2E checks
  the rendered footer/What's new versions agree.

## 23 December 2026 — congestion Helps/Hurts, Latest dedupe audit
- Directional fixture congestion now Helps/Hurts (Kevin: Palace's
  14 games in 45 days favours us) — whitelist updated in
  `applyImpactRules`, validator, refresh prompt and README; a
  rival's congestion Helps, ours Hurts, no clear direction Watch.
  Palace tile re-tagged Helps us.
- Full Latest dedupe audit (Kevin: Garner suspension x3 with
  three impacts, Kelleher ban x2, Mateta injury x3): entity +
  event fuzzy dedupe — same family (ban/injury/result/transfer/
  odds/manager), shared player/entity token, shared team, close
  in time — in `isSameStory` (display, newest wins),
  merge-snapshot (storage) and the validator, which now fails
  closed on stored duplicates. Odds arc (cut then ease) is two
  stories, never deduped. Data cleaned 49 -> 39 Latest tiles:
  Garner one tile (Hurts — Sunderland below us gain the edge),
  Mateta injury one tile, plus result/transfer/Fulham-pair/
  Sakamoto/Rudoni duplicates removed. Refresh prompt: keep an
  eye on duplicates as part of data gathering; one story, one
  tile, one category/impact.
- Tests: congestion direction, Garner/Mateta/Kelleher/result/
  transfer dedupe unit + pipeline merge regression (different-
  player, weeks-later and odds-arc negatives), validator
  duplicate-failure test, E2E congestion-pill and
  Garner/Kelleher/Mateta-shows-once checks.

## 23 December 2026 — kicker layout, more odds stories
- Tile kickers (pundit verdict line, Latest category) always sit
  on their own line under the pills, mobile and PC. Beside a
  ⌂ Local / ⚽ Club pill they used to slide to the next line
  only sometimes, so tiles looked inconsistent (Kevin).
- Five significant relegation odds moves added to Latest with
  directional Helps/Hurts: Ipswich cut to 2/5 and Fulham cut
  7/2→11/4 (Helps us), Palace eased to 11/8, Forest drifted
  12/1→16/1 and our price cut 4/5→8/15 on 20 Dec (Hurts us).
  Sources: GG relegation-odds page, Oddschecker.
- Refresh prompt: hunt odds moves every refresh — ours
  specifically, plus significant rival moves (multi-book cuts/
  drifts, through odds-on/evens, clear favourites), fractional
  prices, from/to where reported, no one-book noise.
- Latest headlines shortened across latest/updates/tracker
  (max 35 characters; e.g. "Forest in talks for McAtee",
  "United target Robinson, Simakan", "Garner suspended v
  Sunderland") so they balance on mobile; extraction prompt
  now aims ≤34 characters with that example.
- Tests: E2E asserts every tile kicker clears its pill row at
  PC + mobile, headline ragged threshold tightened (last line
  ≥40% of widest); existing odds-pill check covers new tiles.

## 23 December 2026 — hero tile fills, odds moves Helps/Hurts
- Hero Position and +4 cushion tiles filled on mobile/tablet
  (desktop unchanged): form chips, points from last five and gap
  to the club above; mini cushion bar (same −6..+10 scale/zones
  as Rival Risk), who sits 18th and clubs below us
  (`positionTileModel` / `cushionTileModel` in src/lib.ts).
- Directional relegation odds moves now Helps/Hurts (Kevin:
  bookies easing our odds helps us) — whitelist updated in
  `applyImpactRules`, validator, refresh prompt and README;
  our odds easing / a rival's shortening Helps, the reverse
  Hurts, no clear direction stays Watch. Existing tiles
  reclassified: "Bookies ease our relegation odds" Helps us,
  "Bottom United only 5/1 to go down" Hurts us.
- Latest headlines sized on the displayed (short-named) length
  with finer steps so titles balance cleanly on mobile;
  extraction prompt now aims for ≤38-character headlines.
- Tests: odds-direction unit cases, tile-model cases, E2E
  headline-balance (no orphan line) and odds-pill checks.

## 23 December 2026 — local voices, club voices in Latest
- Local voices published: Andy Turner (CovFeed), Steve Ogrizovic
  (Daily Mail) and Rob Gurney (BBC C&W) join Doubters and
  believers; ⌂ Local now 5. Named local voices count as local
  even in national outlets (`isLocalPundit`) — Kevin's list:
  Ogrizovic, Gurney, Eakin, Bennett, Fox, Foster, Turner, Jim
  Brown, Gould, Quinn, Dublin, Morrison, Hartson, McAllister,
  Strachan, plus Kilbane. List hunt added Clinton Morrison
  (Sky Sports, writing us off), Gary McAllister (backing) and
  Gordon Strachan (DAZN, worried); no credible explicit verdict
  found for Bennett, Fox, Foster, Jim Brown, Gould, Quinn,
  Dublin or Hartson, so none invented. 29 stored takes.
- Club voices in Latest only (never pundits): ⚽ Club filter +
  pill, category `Club voice` (`isClubVoice`), seeded with
  Lampard (Villa, Bournemouth, Rudoni/Chelsea) and Bobby Thomas.
  No in-window Doug King or Dean Austin quote found; refresh
  prompt now hunts them by name. Sakamoto tile back to BBC
  Coventry & Warwickshire after hourly merge re-sourced it.
- Fixes with regression tests: pundit/Latest tile kickers no
  longer truncate beside the Local pill (header row wraps; E2E
  measures every kicker), What's new card titles shrunk further
  after overrunning in real Archivo on Kevin's phone (static
  divisor test + existing E2E overflow check).

## 23 December 2026 — local press angle, scroll-spy nav
- ⌂ Local filter + pill in Latest and Doubters and believers for
  Coventry Telegraph / CoventryLive and BBC Coventry &
  Warwickshire (`isLocalSource`, no schema change); extraction
  prompt prefers local outlets for Coventry stories and hunts
  local pundit voices. Sakamoto contract tile re-sourced to
  BBC Coventry & Warwickshire.
- Tile ⌂ Local pills share one colour definition with the Local
  filter buttons in both panels (Kevin: pills were sky, filter
  was lime). E2E asserts computed colours match.
- `fanVoice` no longer converts outlet names: "BBC Coventry &
  Warwickshire" stays put instead of "BBC us & Warwickshire"
  (unit + E2E regression tests).
- Outlet/date lines stay on one line on mobile; long Latest
  headlines step down a size instead of wrapping ragged.
- Sticky nav scroll-spy: current section pill highlights and the
  nav row auto-scrolls to keep it in view (E2E PC + mobile).

## 23 December 2026 — duplicate fixtures Reset, What's new titles/bullets
- Fixtures empty state no longer shows a second "Reset filters"
  button alongside the filter-bar Reset (Kevin screenshot). One
  reset, in one place. Static test (only one fixtures reset control
  in source) + E2E driving a real empty combination and counting
  reset buttons in the browser.
- What's new: card titles stay on one line on mobile (nowrap +
  viewport-scaled size so the longest title fits), and every card
  now uses bullets instead of body paragraphs. Static tests + E2E
  measuring title height/overflow and bullet structure at PC and
  mobile widths.

## 23 December 2026 — games-left pace, compact simulator, method alignment
- Hero Games Left tile (mobile/tablet): points-pace fill under the
  number — progress bar to 36 pts, points/game needed and cheapest
  W/D route (`gamesLeftTileModel`, unit-tested). Desktop unchanged.
- Scenario simulator rows compact on mobile: club/date and W/D/L on
  one row instead of tall stacked cards with dead space.
- Method/history panel titles top-align the icon with the multi-line
  title. E2E regression checks for row height, pace visibility by
  width and icon alignment.

## 23 December 2026 — pundit card alignment and source style
- Doubters and believers: removed the "Latest take up top…" intro
  line; card footers stack source then Changed tune? toggle with the
  toggle row reserved, so source lines align across a row.
- Earlier takes now use the same "Source: Outlet" link style as the
  main take instead of a bare inline "Source". E2E regression checks
  for intro absence, footer alignment and source format.

## 23 December 2026 — What's new page, pundit backfill, rival bar fix
- "What's new" footer link now opens an on-site page
  (`whats-new.html`, fan-facing feature list) instead of the GitHub
  changelog. Deploy workflow staging list must include it (Kevin
  pastes workflow; prepared file in your_files).
- Pundit backfill published: 12 credible older takes (Aug-Dec)
  merged into live data — 23 stored takes, 21 pundits shown;
  Changed tune? arcs for Shearer and Mick Brown.
- Rival Risk bars: small probabilities (Spurs 2.5% down) rendered
  as a near-invisible dot; non-zero fills now have a 28px minimum
  visible width (`rivalBarFill`), width % unchanged. Unit + E2E
  regression tests added (Kevin: every bug fix gets a test).

## 23 December 2026 — cushion bar, Changed tune?, alignment, pundit cap 100
- "The cushion" bar atop Rival Risk: points clear of 18th on a
  fixed −6..+10 scale (red in/level, amber a result from trouble,
  sky clear-not-safe, green breathing room), drop-line tick,
  dynamic headline/verdict, safe/relegated tone switches.
- Pundit cards with stored history get a "Changed tune?" toggle
  showing earlier takes ("Before: writing us off") and whether
  they warmed, cooled or sang the same tune. No credibility score.
- Alignment audit: section intro lines now sit flush left with
  panel content instead of indented under the title icon (the
  offset Kevin spotted on Rival Risk / The Table); E2E guards it.
- Stored pundit takes cap raised 30 → 100 (merge, validator,
  visual large-state, pipeline tests) so arcs can build all season;
  the grid still shows only the most recent take per pundit.

## 23 December 2026 — Latest source labels standardised, UI tests hardened
- Latest tiles now use the same standard attribution as pundits:
  "Outlet · 22 Dec 2026", plain outlet only. Syndication clutter
  ("EPL News reporting Sky Sports News"), descriptors and duplicate
  dates are stripped in the UI and normalised in the merge, so
  hourly extraction cannot reintroduce them.
- E2E gate now covers today's UI in a real browser at PC + mobile:
  countdown boxes ticking (aria-hidden, no overflow), Latest/Pundit
  attribution on every expanded tile, pundit dedupe, rooting-guide/
  Verdict panel labels (no trial/meh/opposite copy), short team
  names, Archivo-black club typography, section icons, hourly
  copy, share-card modal drawing a real 1080×1350 PNG with Save/
  Escape and skipgc suppressing its analytics event, and the
  analytics opt-out page setting skipgc idempotently. Simulator
  E2E now waits for a numeric Monte Carlo result instead of
  passing on the ––.–% placeholder.

## 23 December 2026 — matchweek verdict, OG hourly
- The weekend/midweek panel now has three faces: rooting guide
  before the round, "Matchweek N — The Verdict" once every score is
  in (green/yellow/red tiles, wanted vs got, rotating labels —
  Got it/Lovely/Perfect/Job done, Could've been worse/No harm
  done/Fair enough/We'll take it/Not fatal, Hurt us/Backfired/
  Annoying/Bad news/Ouch), then the next round's rooting guide from
  halfway between rounds. `wanted` is captured pre-round and
  preserved by the merge; validator accepts the results phase.
- OG share image corrected to "updated every hour" and
  cache-busted (`og.png?v=hourly`) so X/Facebook pull the new card.

## 23 December 2026 — share card, pundit tidy
- "Share & stir it" button in the hero opens a survival card
  (1080×1350 PNG drawn in-browser from live data: verdict, Opta /
  model / bookies, position, cushion, next fixture) with phone
  share-sheet and download; wording adapts if safe, in the drop,
  or relegated. Share link carries UTM tags.
- "Doubters and believers" tiles use one standard attribution —
  "Outlet · 18 Dec 2026" — no "via …" clutter or trailing note,
  enforced in the UI; background tags sharpened, still factual
  ("260 PL goals. The king", "Once in our dugout"). Only each
  pundit's most recent take shows.

## 23 December 2026 — next-match countdown
- Hero next-fixture tile gains a live countdown: four scoreboard-style
  D/H/M/S boxes ticking every second to kick-off (Europe/London),
  "Matchday" label with a pulsing dot on the day, "Live now" pill
  during the game, "Result pending" until the hourly refresh rolls
  to the next fixture. Date-only fixtures show no countdown rather
  than guessing a kick-off.

## 23 December 2026 — sharper voice, short names, typography, analytics opt-out
- Copy sharpened site-wide: weekend rooting guide (rotating lines,
  backed team named as the actor), survival chance, mood, Latest and
  pundit tiles, simulator, pace, fixtures lead, Man City wildcard
  ("The Premier League's lawyers could save us before Lampard does"),
  method. Pundits panel retitled "Doubters and believers". Data,
  odds maths and attribution untouched; refresh prompts updated so
  new hourly tiles keep the sharper tone.
- Short team names site-wide (Bournemouth, Spurs, Villa, Palace,
  Hull, Ipswich, Leeds, Man City, Man Utd, Newcastle, Forest,
  Coventry); formal names kept in the desktop league table and SEO.
- Typography system enforced: Archivo 900 for all display type,
  one club-name style across Weekend/Rival Risk/Simulator/Fixtures,
  nested labels reset to body sans, font import trimmed to 800;900.
- Analytics opt-out page (`analytics-opt-out.html`, footer-linked):
  idempotent GoatCounter `skipgc` flag respected by pageviews,
  custom events and `js-error-*`, so Kevin/Hugo visits and
  automation no longer pollute the stats.

## 23 December 2026 — dynamic hero verdict, hourly copy
- Hero verdict generated from live data on every render (gap, next
  opponent/venue/day, last result): "Four clear, doubters rattled —
  Chelsea, you're next… Chelsea at home Sunday. Beat them, and watch
  them panic below us." Stored verdict ignored, so it can never go
  stale; updates hourly and straight after a result.
- All "every 6 hours" copy corrected to hourly (hero, stale banner,
  method/footer, meta/OG/Twitter/FAQ schema, SEO pages, docs).
- Section icons (sky-blue line icons in rounded chips per section).

## 23 December 2026 — Latest in the relegation battle
- What's Changed + January Window merged into one panel, "Latest in
  the relegation battle": results, transfer rumours/confirmed deals,
  injuries/suspensions, manager changes/sacking rumours, fan
  unrest/protests, board confidence, takeovers, deductions/PSR,
  postponements, AFCON/call-ups, contracts/free agents, dressing-room
  fallouts, fixture congestion, odds moves and our team news.
  Pundits stay separate (opinion is not news).
- One `latest` feed: union of latest/updates/tracker, deduped,
  last 14 days, cap 100; defaults unchanged (4 mobile / 9 desktop,
  All/Helps/Hurts/Watch). Helps/Hurts whitelist enforced in lib,
  merge and validator; everything else Watch.
- Nav: Changed/Window → Latest (#changed/#window anchor aliases
  kept). Analytics: `latest-*` events replace `updates-*`/`window-*`.
- Refresh extraction prompt rewritten for the wider feed
  (LATEST-PANEL-REFRESH-PROMPT.md), applied to the Space on publish.

## 22 December 2026 — hardening batch
- Kick-off guard: merge preserves published verified kick-off date+time
  against silent changes and strips new March 2027 onwards kick-offs
  (date-only until TV picks); validator fails closed on both.
  Provenance/stale checks for snapshot, Opta, odds, editorial and
  sources. Seeded fuzz/property tests for merge/validator invariants.
- Real-Chromium E2E suite (tabs, filters, simulator, fixtures,
  wildcard, mood, keyboard) in the publish gate; visual baseline
  drift fails in CI/strict mode, warns locally.
- Monte Carlo moved to a Web Worker (chunked main-thread fallback):
  Lighthouse mobile performance 51 → 59–65, TBT ~4.1s → 0.6–0.9s,
  identical fixed-seed figures.
- Deploy gate: `scripts/publish.mjs` refuses to push on a red gate
  (no `--force`); `.github/workflows/deploy.yml` (local, Kevin pastes
  via UI, then Pages source → GitHub Actions) re-tests in GitHub and
  only deploys on green, so a failing commit never replaces live.
- Dependabot config, CodeQL workflow (local, Kevin pastes via UI),
  HARDENING.md (branch protection, security settings, error-alert
  loop), ROLLBACK.md with a timed drill, and
  `scripts/error-alert-check.mjs` for GoatCounter js-error alerting.

## 22 December 2026 — dynamic weekend/midweek title
- "What matters this weekend" now follows the round's fixture dates:
  Sat/Sun rounds (Fri/Mon shoulders included) stay "this weekend",
  Tue–Thu rounds read "What matters in midweek", and mixed or
  unparseable rounds fall back to "this matchweek". The nav label
  follows suit (Weekend / Midweek / Matchweek). Unit tests cover
  each branch, ISO/full date labels included.

## 22 December 2026 — publish-gate test de-pinned from prices
- The pipeline test hard-coded the market xPts run-in total (22.13);
  when bookmaker prices moved it to 22.53 the 17:45 publish gate
  failed on valid data and nothing shipped. The test now computes the
  expected market/form/blended totals from the fixture rows and checks
  the script preserves and totals them faithfully. The SEO bake test
  likewise computes the expected Opta survival percentage from the
  data instead of pinning 60.8%. Tests must assert invariants, never
  snapshot a number that legitimately moves every refresh.

## 22 December 2026 — favicons and Rival risk label
- Proper square icon set generated from the badge
  (`scripts/generate-icons.py`): `/favicon.ico` (16/32/48),
  `favicon.svg`, 16/32px PNG favicons, 180px `apple-touch-icon.png`,
  192/512px manifest icons plus a maskable 512, and
  `site.webmanifest`. Previously the tall 512x656 badge was the declared
  page icon and `/favicon.ico` 404'd, so Chrome history/incognito showed
  the generic globe. All pages and staging declare the new icons; tests
  assert square sizes, manifest entries and staging paths. Binary icons
  are uploaded via the GitHub web UI (push-files is text-only).
- Rival risk now labels Coventry simply "Us" (was "Us (Coventry City)").

## 22 December 2026 — fixture card readability
- CI visual fix: orphan-control `text-wrap` moved into `@layer base`
  so it no longer overrides `lg:whitespace-nowrap`; swing line
  tracking tightened so "Season-defining" fits one line even under
  wide DejaVu fallback fonts; odds line may wrap under fallback.
  Visual-check serious failures now emit GitHub Actions annotations.
- League-table scroll region is keyboard-focusable (axe
  scrollable-region-focusable fix found by the full publish gate).
- Six-pointer tag is now "★ Six-pointer ★" as one nowrap unit, so
  the star wraps with the words instead of being left on the date
  line; visual check asserts the tag never splits.
- Fixture swing significance label (Big / Huge / Season-defining)
  extra-bold and heat-coloured amber → orange → red so it stands
  out; visual check asserts weight and per-label colour.
- Fixture odds labels normalised: capitalised "Us" and "Draw"
  capitalised, matching the opponent name.
- Fixture card date, odds, swing and xPts labels/values larger,
  heavier and higher-contrast on PC and mobile (odds/swing 13px dim
  on PC was too hard to read); visual check asserts a readability
  floor and no clipped odds/swing lines.

## 22 December 2026 — title/filter rows, table padding, draw odds
- Changed/Pundits/Window filter pebbles sit on the title row on PC
  (smaller desktop title, compact pills, nowrap from 1024px); visual
  check asserts same-row at 1024/1280/1440.
- League table rows gain edge/vertical padding, Coventry highlight
  included, PC and mobile.
- Fixture filter row fits whole on PC including Reset (compact pills);
  visual check asserts the filtered state too.
- Fixture cards show the quoted draw price wherever bookmaker odds are
  shown (Chelsea draw 10/3, Brentford 3/1, Liverpool 17/4, checked
  22 Dec 2026); `drawOdds` preserved by merge, required by validator.
- Swing line shortened to `#rank/22`, one line on PC, full wording in
  aria-label; visual check asserts no wrap.

## 22 December 2026 — axe/Lighthouse, real-font screenshots, tiles + mood
- Test gaps closed: axe-core + Lighthouse in the publish gate (mobile
  performance 51, accessibility 100, best-practices 96, SEO 100).
  Axe-found fixes: 19 label/name mismatches, 3 contrast failures.
- Visual screenshots now use real Archivo, with a DejaVu fallback
  metrics pass retained.
- "What's changed" is now tiles like pundits/window (filters/counts,
  4 mobile / 9 desktop default, Show more). Rumour labelled once:
  "Transfer rumour" kicker, no "(rumour)" headline suffix.
- Mood snapshot boxes are clickable buttons updating chart highlight
  and summary; mood title one line on PC; hero as-of footer centred.
- Fixtures type bumped up across intro, run-in panel and cards.
- Hero next-fixture tile: kick-off on one line on PC, bound to the
  date so it never orphans on mobile.
- Changed / Pundits / Window: title and filter pebbles share one row
  on PC, wrapping sensibly below that; Window subtext removed.
- Fixture filter row fits whole on PC (Free hit no longer cut off),
  scrolls on mobile; "Showing X of 22" line removed (screen-reader
  live count kept).
- Odds freshness: publish run rechecks relegation prices every time
  and dates them by check date; validator/merge flag odds lagging
  the snapshot by over 48h.

## 22 December 2026 — publish pipeline prerender/staging freshness
- Data-only publishes now explicitly run `bun run build` and push
  `index.html` + `staging/*` (plus bundle/SEO/sitemap) with `data.json`,
  so the prerendered hero and staging mirror can never go stale between
  code publishes. Tests assert staging data is byte-identical to live
  data and both prerenders carry the current figures.

## 22 December 2026 — CI font-fallback fix
- Layout made font-independent after GitHub Actions (wide DejaVu Sans
  fallback, no Archivo) overflowed the pace-chart end label on tablet
  and clipped the hero title / "Tap to view" on mobile: SVG end labels
  now width-constrained, hero badge clearance only on the first line,
  estimate buttons and 360px tiles/stats given room to fit wider fonts.
- Visual check now forces the DejaVu Sans fallback locally, so the
  publish gate reproduces CI rendering instead of passing on narrower
  local fonts. Baseline refreshed under that fallback.

## 22 December 2026 — hardening batch
- Hardening: privacy-friendly JS error monitoring (sanitised GoatCounter
  `js-error-*` events, no cookies/personal data, render-crash fallback),
  content-hash cache-busting for app.js/app.css, hero facts prerendered
  into index.html from data.json, noindex staging mirror at /staging/
  (no analytics) for real-device checks, and BUS-FACTOR.md handover doc.
  CI workflow now publishes with the site.
- Fixture filters fixed: counts are stable run-in totals (they no longer
  collapse to 0 when a difficulty is picked), Reset is always visible,
  "Showing X of 22" line added, filter row fits on PC and scroll-fades on
  tablet/mobile.
- Magic Number / Safe by Easter tiles filled usefully: progress bars,
  cheapest route, pace needed vs current pace, Easter projection and
  shortfall — no more huge empty panels. Mood snapshot rows gained bars.
- Styling audit across PC/laptop/tablet/mobile: clipped labels, 11px text,
  small tap targets, mood-chart labels, hero stat truncation and contrast
  all fixed; print styles added.
- Automated tests: 62 unit/pipeline/data/SEO/security/perf tests plus a
  headless-Chromium visual check (6 widths, interactions, stale/empty/
  large data states, keyboard focus). One command: `bun run test:all`.
  Publish gate blocks on serious issues.
- SEO pages: ordinal bug fixed (was "15th" correct but "1th" for other
  positions), Open Graph basics added, figures baked fail-closed (no
  partial writes), sitemap date fixed for BST.
- Data validator hardened: https-only source URLs, table arithmetic and
  duplicate checks. Analytics script pinned to https.
- Dependencies audited (0 known vulnerabilities via OSV) and safe
  updates applied: React 19.2.9, TanStack Query 5.108.9, Tailwind 4.3.5.
  TypeScript 6/7 flagged as breaking, deferred.
- Monte Carlo: already fixed-seed (20261221) at 6,000 seasons; identical
  runs now reused, saving ~2 simulations on first paint.

## 22 December 2026
- Sections reordered by change frequency × importance; nav mirrors order.
  Pundits show 4 tiles on mobile, 9 on wider screens.
- Sticky nav overflow fixed: both ends scroll-reachable, scrollbar hidden.
- Pundit sentiment section launched: named pundits, dated paraphrases,
  sentiment filters, background tags, refreshed hourly, opinion
  only — never feeds the model. Up to 30 stored, newest first.
- Match leverage: every remaining fixture ranked by survival swing
  (50,000 simulated seasons, common random numbers), Season-defining /
  Huge / Big labels, fractional odds everywhere, difficulty labels
  Banker / Winnable / Scrap / Underdogs / Free hit.
- Form xPts (goals-based, not xG) shown beside market xPts in fixtures,
  blended for difficulty; hero/model/simulator stay market-based.
- Refresh rebuilt for reliability: table/fixtures computed deterministically
  hourly from the Fantasy Premier League API with a never-go-backwards
  guard; Opta/odds/news isolated so one failure cannot freeze the page;
  monotonic merge keeps last good core while editorial still publishes.
- January Window tiles aligned to pundit tile format; fixture difficulty
  labels became filters.
- Analytics events (estimate tabs, simulator, filters, wildcard) via
  GoatCounter, no cookies. Matchday SEO figures baked into landing pages.
- Google Search Console and Bing Webmaster verified; sitemap submitted.

## 21 December 2026
- Launched at skybluesurvival.co.uk (GitHub Pages, HTTPS enforced).
- Survival gauge with Opta / site model / bookmakers estimates, mood
  chart, what's-changed feed with Helps/Hurts/Watch tagging, weekend
  rooting guide, points pace, rival risk, table, next-five simulator,
  Man City deduction toggle, remaining fixtures, January window tracker.
- Original badge (not the official crest), unofficial-fan-site disclaimer,
  privacy-friendly analytics, no cookies.
- Soft-launched on r/ccfc.
