# Refresh extraction prompt — "Latest in the relegation battle"

Status: live since 23 Dec 2026; Money/Pressure added 24 Dec
(v1.5.0), Pressure incumbent-only clarified same day (v1.5.3);
sources widened 26 Dec 2026 (xScout context-only, named X
journalists, BBC/local, Opta/Athletic, Oddschecker, club
statements — see Sources at the end); Transfer/Injury tags,
confirmed-absence direction, complete fixture odds and Opta
Mood append added 27 Dec 2026 (v1.14.0); official Coventry
City site (ccfc.co.uk) monitoring made mandatory every refresh
1 Jan 2027 (v1.18.22, after Kevin spotted Doug King's message
before extraction did).
This file is the repo copy of the extraction rules — keep the
Space refresh prompt in sync with it.

Update schedule trial (Kevin, 29 Dec 2026): no PL matches today =
editorial 06:30/12:30/18:30, publish 06:45/12:45/18:45. Any PL
matchday (any clubs): base runs plus hourly publish (:45) from 1h
before first kick-off to 1h after last full-time (kick-off+2h15),
editorial 15 minutes before each publish; first kick-off before
12:45 adds 11:45 publish / 11:30 editorial. Last publish 22:45,
nothing 23:00-06:00 Europe/London. Gate logic:
scripts/update-schedule.mjs (FPL fixtures feed, data.json fallback).
Weekend panel must flip in the first run after round end/halfway.
Trial monitoring: full runs logged per day; report runs/day in the
morning briefing site section and Ops until Kevin ends the trial.

Latest extraction budget (31 Dec 2026 fix — 109s deadline
exceeded 29-31 Dec, newest story stuck 29 Dec): Latest layer
searches ONLY last 48 hours, max 12 NEW items per refresh;
merge union keeps stored 14-day feed, never re-extract whole
100-item feed. Cap searches, internal deadline well inside
109s, return partial completed items safely; timeout with
partial = partial ok + count, timeout/no new items/stored
unchanged = editorial stale failure + EDITORIAL STALE alert.
Every refresh MUST search dated sources from last 48 hours first (Coventry team
news/press conference, next-opponent team news, rival manager/
injury/transfer/odds stories) and emit any credible new story
dated today/yesterday. Official club site check (Kevin, 1 Jan
2027): every refresh MUST check the official Coventry City
site, ccfc.co.uk news (club news index via ccfc.co.uk/sitemap.xml
— current where search lags and article pages are
client-rendered — plus search site:ccfc.co.uk/news), for
comments and updates from the last 48
hours — owner/executive chairman (Doug King), manager
(Frank Lampard), Dean Austin, players and club statements on
the survival fight, January, ambition, the run-in, team news,
injuries, contracts, signings/sales and postponements. A
survival-relevant club-site comment/update is a Latest tile
(Club voice, or the matching story type for team news/
contract/transfer), sourced to ccfc.co.uk with the article
date; routine ticket, retail, community and matchday filler
with no survival angle is not. Status must state the check
("official club site checked, nothing survival-relevant" or
the tile added); if ccfc.co.uk cannot be checked, status must
say "OFFICIAL CLUB SITE UNCHECKED ALERT: ..." — never silent
omission. Kevin should never be the one who spots a club-site
message first again (Doug King, 1 Jan 2027). Returning the stored feed unchanged is a
FAILURE, never "ok": if no story newer than 36 hours (from end of
its date) can be found, status must say editorial stale/failed
with the newest date, so publish alerts Kevin. Date filter is
publication date on the page, not crawl date; do not re-date old
stories to look fresh.

Core results rule (26 Dec 2026): the Fantasy Premier League API
can leave `finished: false` after full-time while setting
`finished_provisional: true` and `minutes: 90`. Treat that as a
finished result (cross-check the score), update the table and
weekend scores, and never wait for `finished` alone — that left
the Boxing Day table stale for hours.

Frozen weekend rank (26 Dec 2026): each weekend fixture's
importance rank (`rank`, #1 matters most) is set once by the merge
when the round becomes current and never changes mid-round, however
results move the table. Extraction must never set or change `rank`
— omit it; the merge assigns it for a new round and preserves the
published rank within a round, and the validator rejects a changed
or stripped rank.

Hero gameweek focus (27 Dec 2026): the current round owns the hero
until every stored weekend fixture is full-time or officially
postponed. Extraction must set `status: "postponed"` on a weekend
fixture only when postponement is officially confirmed (club/league),
`status: "delayed"`/`"abandoned"` while a game is held up or stopped
without a postponement decision, and omit status otherwise. Never
invent a score or a postponement to force rollover; a missing score
keeps the round live. Provisional full-times count as finished
(above).

Match stats (Kevin, 28 Dec 2026; xG added 2 Jan 2027): after
Coventry's game is full-time, capture possession, total shots
and shots on target for BOTH sides from ONE named source
consistently — FotMob (Opta data) preferred, BBC Sport fallback
only if FotMob is unavailable. Store on Coventry's weekend
fixture as `matchStats: {homePossession, awayPossession,
homeShots, awayShots, homeShotsOnTarget, awayShotsOnTarget,
source, asOf}` (home/away as in the fixture, source exactly
"FotMob" or "BBC Sport", asOf ISO capture date). Add
`homeXg, awayXg, xgSource` when the same capture gives xG for
both sides (xgSource names that provider; both figures or
neither). All-or-nothing core: if any core figure is missing or
sources disagree, omit matchStats entirely — never mix
providers, never invent. Merge preserves published matchStats
(including xG); validator fails closed on partial/unsourced
stats or partial/insane xG.

Transfer Window Latest (Kevin, 2 Jan 2027): while the January
window is open (closes Mon 1 Feb 2027 23:00 GMT) the site derives
a prominent panel from the Latest feed — bottom eight only,
transfers / transfer rumours / manager changes / manager rumours
only, strict sources only (club/league official, BBC, Sky Sports,
The Times/Guardian/Telegraph/Athletic/Independent, Evening
Standard, talkSPORT, Coventry Telegraph/Live). Aggregators and
fan sites (Everything Everton, SportFusion, West Ham Zone, Sports
Mole, Bookies.com…) never make the panel, however good the story
looks — find the same story from a strict source or leave the
club on "No credible move yet". Generic filler ("wants signings",
sack-race odds, pressure) is excluded by the model, so do not
file it as Transfer/Manager hoping it lands. Rumours expire from
the panel after seven days; a fresh strict-source telling renews
them. No schema change: file strict-source window stories as
normal Latest tiles (Transfer/Contract/Manager categories) and
the panel picks them up.

Stats tile (Kevin, 2 Jan 2027): supply `stats: {source,
sourceUrl, asOf, rows}` from ONE named xG provider — exactly
the 10 bottom-half clubs (11th–20th), each row `{team, played,
points, xPts, xG, xGA}` season to date, played/points copied
from the same table in the same snapshot. Never mix providers.
The tile hides itself if any row mismatches the table, so a
lagging panel is safe but pointless: refresh it after results
land, or leave the published panel in place.
Chelsea 27 Dec 2026 seeded from FotMob: possession 28–72,
shots 11–13, on target 4–4.
Mandatory capture (31 Dec 2026 Brentford miss): extraction
reported "BBC Sport incomplete, omitted entirely" and hero
showed no stats. After Coventry full-time, run targeted
FotMob match-page search first (site:fotmob.com Coventry
opponent), then BBC Sport match page only if FotMob figures
unavailable. Status must be "ok (FotMob ...)" with figures,
or "MATCH STATS MISSING ALERT: ..." — never silent omission
or generic incomplete. Validator/merge raise same alert when
Coventry fixture is full-time without matchStats.

## Prompt text to use in the editorial (news) extraction layer

Replace the separate "what's changed" and "January window / injury
tracker" instructions with one feed:

> Produce ONE editorial feed, `latest`: everything from the last
> 14 days that could plausibly move the Premier League relegation
> battle for Coventry City ("us") or the clubs in the scrap
> (12th–20th). Aim for breadth — up to 100 items stored — but every
> item must be dated, sourced (https), and genuinely relevant to
> survival. No filler, no content-farm rewrites, no unattributed
> quote pieces, no duplicates of the same story from several
> outlets (pick the most credible source). DUPLICATES — keep an
> eye on them as part of data gathering (Kevin, 23 Dec 2026:
> Garner suspension arrived 3x with three different impacts,
> Kelleher ban 2x, Mateta injury 3x). One story = one tile, one
> category, one impact: before emitting, check the feed for the
> same entity + event (same player banned/injured, same match
> result, same transfer target, same odds move) under different
> headlines, dates or outlets, and emit only the newest/best
> telling. An update that changes the facts (ban extended,
> injury confirmed out) replaces the old tile, never sits beside
> it. The merge dedupes entity+event and the validator fails on
> stored duplicates, but extraction should not rely on that.
>
> Include, where reported by credible outlets:
> - rival and Coventry results;
> - transfer rumours and confirmed signings/sales (ours and rivals');
> - injuries, injury returns, suspensions and bans;
> - manager sackings, appointments, interim managers, and credible
>   sacking-pressure reporting;
> - fan unrest and protests (e.g. fans calling for a manager to go,
>   training-ground protests), board votes of confidence;
> - takeovers, ownership/boardroom upheaval, administration risk;
> - points deductions, PSR/financial charges and hearings;
> - fixture postponements/rearrangements and fixture congestion
>   (cup runs, four games in ten days);
> - international call-ups and tournament absences (AFCON etc.);
> - contract expiries, free agents, release clauses where reported;
> - dressing-room fallouts and player-manager disputes;
> - relegation odds moves — hunt these every refresh (Kevin,
>   23 Dec 2026: he loves the odds angle). Ours specifically,
>   plus significant price moves for any club in the scrap
>   (12th-20th): a cut or drift across several bookmakers, a
>   move through odds-on/evens, or a rival becoming clear
>   favourites. Check Oddschecker insight pieces and the GG
>   relegation-odds page (the site's odds source) at minimum.
>   Snapshot odds.rivals must be ONE book's full priced market
>   (name the book/source), never a best-price composite across
>   books: the Bookmakers % power de-vigs that single book
>   (1 Jan 2027), and mixing books distorts the margin.
>   One tile per club per move, fractional prices only, say
>   from-price and to-price where reported; ignore one-book
>   noise and unchanged prices.
> - our own team news (fitness, selection, Lampard press-conference
>   lines that affect the next game).
>
> Each item: `date` ("23 Dec 2026"), `headline` (short — aim
> ≤34 characters so it fits the tile cleanly on mobile without
> a ragged wrap (Kevin, 23 Dec: "Forest in advanced / talks for
> James McAtee" is too long — "Forest in talks for McAtee");
> fan voice: headlines name us "Sky Blues", never "Coventry"
> ("Sky Blues beaten again", "Sky Blues eye Vagiannidis" — Kevin,
> 31 Dec 2026; table/fixtures/SEO keep Coventry); outlet names like BBC Coventry & Warwickshire /
> Coventry Telegraph are never fan-voiced), `detail` (1–2 short punchy sentences, tribal fan
> voice, not abusive: what happened, attribution, and why it
> matters to us — end on the survival consequence), `impact`,
> `category`, `sourceLabel` (plain outlet name only — never "X reporting Y", "X via Y", a descriptor or a date; tiles read "Outlet · 22 Dec 2026"), `sourceUrl`
> (https). Rumours: say unconfirmed in detail; the site shows a
> kicker appends RUMOUR ("Transfer rumour") — never put
> "(rumour)" in the headline, it stays clean.
> Result tiles (Kevin, 26 Dec 2026): detail must be punchy fan
> voice, never the generic template "X 0-2 Y. That hurts us: ..."
> / "That helps us: ...". Say what it does to us with bite, e.g.
> "Sunderland win at Everton and jump above us on 17. We're 16th
> on 16, cushion trimmed — Chelsea tomorrow just got bigger." /
> "Brighton batter Fulham 4-0 at their place. Fulham stay 17th on
> 13, three behind us. Lovely stuff." Always "drop zone", never
> just "the drop", for a club in 18th-20th.
> Example detail: "Leeds want Rudoni. Football Insider reckon
> we'd sell for silly money. Unconfirmed — lose him and survival
> gets a lot harder."
> DESLOP (Kevin, 2 Jan 2027, standing rule for ALL site text):
> before committing any copy, read it aloud in your head. Plain
> human fan voice. Short varied sentences, contractions, facts
> first. Cut filler and AI tells: delve, crucial, landscape,
> furthermore, "it's worth noting", "not just X but Y", em-dash
> chains, rule-of-three lists, generic hype, template transitions,
> repeated sentence structure. If it sounds like AI, corporate or
> a press release, rewrite it simpler. Figures stay exact.
>
> Categories — impact-first taxonomy (Kevin, 31 Dec 2026): use
> exactly one of seven story types, shown as the tile kicker beside
> the single impact pill: `Result / odds` (results, relegation
> odds moves), `Transfer` (rumours, confirmed signings/sales — say
> "unconfirmed" in detail for a rumour and "confirmed
> signing"/"confirmed sale" in detail for a done deal; the kicker
> reads "Transfer rumour", never add "(rumour)" to headlines;
> Transfer only when a move/link/exit is the story),
> `Contract` (contract/new-deal talks, extensions and signed new
> deals with a player's own club, e.g. Sakamoto in new-deal talks
> — NOT Transfer, NOT Club voice; Money only with fee/wage
> figures; contract expiry alone is not Money, and expiry plus a
> move link stays Transfer),
> `Team news` (injuries, doubts, suspensions, call-ups,
> postponements — absences only, never fixture congestion),
> `Manager / boardroom` (manager pressure/change/rumours,
> boardroom, fan unrest, fixture congestion / schedule load,
> e.g. "14 games in 45 days" — schedule, not Team news,
> dressing-room fallouts), `Money` (PSR/SCR, spending headroom,
> takeover, points deduction, fees/wages/budget), `Club voice`
> (Lampard/King/Austin/players speaking out). No other category
> values: the validator fails closed on anything that does not
> map to these seven. Internal `tags` below still stack for
> extraction/validation only — they are never shown as pills.
>
> Tags — emit `tags` alongside the single `impact`; tags stack,
> impact never does. `transfer`: transfer rumours, confirmed
> signings/sales, and team-news stories driven by a link/move
> (Simms left out amid West Ham link = Watch + Transfer only —
> contract expiry alone is not Money;
> Robinson/Rudoni-Leeds = Watch + Transfer).
> `injury`: injuries and injury doubts (Awoniyi/Eccles confirmed
> out = Hurts + Injury; a rival confirmed out, e.g. Palace lose
> three to injury, = Helps + Injury; Rudoni/Mateta doubt =
> Watch + Injury). Suspensions/bans are NOT Injury: Garner,
> Fulham pair and Kelleher bans keep their impact with no Injury
> tag unless the tile also reports an injury. Direction follows the injured club, never
> cushion wording — "four behind us" does not make a rival
> injury Hurts.
> `money`: fees/wages/SCR/headroom/sell-before-buy/owner
> funding/budget only — Money reserved for those, contract
> expiry alone never earns it. `pressure`: see below. Pressure is
> incumbent-only, but an incumbent whose next games are crucial
> with owners unimpressed is Pressure even if filed as a manager
> rumour (Pochettino); candidate talks are never Pressure.
> Sack-race / next-manager-out / favourite-for-the-sack pricing
> about a sitting manager is always Watch + Pressure, whatever
> category extraction filed it under (Lampard 7/1, Arbeloa and
> Moyes, 27 Dec 2026) — "next manager out" is incumbent pressure,
> not a candidate story.
>
> Transfer freshness (Kevin, 27 Dec 2026 — summer stories were
> re-dated into December): every transfer/confirmed item must
> carry a source whose own publication date is in the current
> window run-up (recent, dated on the page — never the crawl or
> "updated" date of a resurfaced live blog). Reject resurfaced
> summer pages outright: Sky Transfer Centre live-blog postids
> are sequential, December 2026 posts are ~11m, so a December
> transfer tile citing a postid under 10.2m is a summer page
> (McAtee/Eze/Savinho/Gibbs-White/Elanga/Kudus all were).
> Verify the player is still at the selling club named and the
> move is for the coming window before emitting; check for a
> newer superseding report (Richarlison-to-Palace died when
> Trabzonspor was confirmed 24 Dec; Núñez-to-United was ruled
> out by Romano 26 Dec — both tiles removed). Confirmed
> signing/sale outside January/June–August needs explicit
> January + club-confirmed evidence in the tile, otherwise it
> is a summer deal wearing a December date: do not emit.
>
> Fractional odds everywhere (Kevin, 27 Dec 2026): never emit
> American (+127/-117) or decimal prices in headlines/details.
> Convert US/decimal source prices to the nearest standard UK
> fraction and mark it "about" (e.g. -117 ≈ about 5/6, +127 ≈
> about 5/4) rather than implying false precision.
>
> Impact rules — Helps us / Hurts us ONLY for: results, confirmed
> signings/sales, confirmed injuries/suspensions, points
> deductions actually imposed, directional relegation odds
> moves, and directional fixture congestion. Confirmed absence
> direction is mechanical: our player confirmed out = `hurts`,
> a rival confirmed out = `helps` (Palace lose three to injury),
> a doubt = `watch`; our next opponent getting a player back /
> returning and strengthening them for our game = `hurts`
> (Kerkez back for Liverpool, 1 Jan 2027), while a possible
> return that is still a doubt stays `watch` — including when
> the story is filed as Team
> news/Club voice. Judge by whose player is out, not by gap
> wording like "behind us" in the detail — and name the club in
> the headline or first sentence so direction is never guessed:
> a Coventry ban with no club named ("Yirenkyi banned for
> Brentford", 29 Dec 2026) shipped as Helps; ambiguous owner
> is `watch`, never default `helps`. Odds direction:
> our relegation odds easing/lengthening or a rival's shortening
> = `helps`; our odds shortening or a rival's easing/lengthening
> (market expects them to climb) = `hurts`; no clear direction =
> `watch`. Congestion direction (Kevin, 23 Dec 2026: Palace's
> 14 games in 45 days favours us): a rival's fixture congestion
> = `helps`; our own congestion = `hurts`; congestion with no
> clear owner/direction = `watch`. Everything else is
> `watch`: rumours of any kind, manager changes and sacking
> rumours, fan unrest/protests, board confidence statements,
> takeovers, PSR charges (until a deduction lands), postponements,
> call-ups, contracts, fallouts, team news. When in
> doubt, `watch`. Rumours sit under `Transfer` with "unconfirmed"
> in the detail — do not add "(rumour)" to headlines, the site
> kicker appends RUMOUR instead ("Transfer rumour").
>
> Local angle: for Coventry stories prefer the local press —
> Coventry Telegraph / CoventryLive and BBC Coventry &
> Warwickshire — over national outlets and aggregators when they
> report the same story (one tile per story, most local credible
> source wins). Keep `sourceLabel` the plain outlet name
> ("Coventry Telegraph", "BBC Coventry & Warwickshire") so the
> source label carries the local angle (no Local filter). Likewise
> hunt local pundit voices by name for the pundits feed when they
> give an explicit dated survival verdict — Steve Ogrizovic, Rob
> Gurney, Clive Eakin, Dave Bennett, Danny Fox, Geoff Foster,
> Andy Turner, Jim Brown, Bobby Gould, Micky Quinn, Dion Dublin,
> Clinton Morrison, John Hartson, Gary McAllister, Gordon
> Strachan, Kevin Kilbane, plus other Telegraph reporters, BBC
> C&W presenters/pundits and ex-Sky Blues in local media. Same
> credibility bar, no forcing a local card.
>
> Club voices go in `latest`, never in `pundits` (Kevin, 23 Dec
> 2026): check the official club site ccfc.co.uk every refresh
> for comments and updates (1 Jan 2027); when Frank Lampard, Doug King, Dean Austin or a Coventry
> player speaks out on the survival fight, January, ambition or
> the run-in, add it as category `Club voice`, impact `watch`
> (an owner/club rallying call urging fans to stick together is
> `helps` — Doug King, 1 Jan 2027),
> paraphrased with attribution (no invented quotes). The site
> shows it under the `Club voice` kicker from the category alone,
> so use that exact category — a rumour merely mentioning Lampard
> is not a club voice.
>
> Pundit sentiment stays a separate feed (`pundits`, panel title
> "Doubters and believers") with its existing rules. Opinion never
> goes in `latest`, and `latest` never feeds the model, simulator
> or any percentage. Paraphrase tone: punchy and tribal, short
> sentences, lead with the verdict ("Shearer backs us to stay up.
> Just."), then why it matters to us. Sharpen the wording, never
> the claim: no invented quotes, no stronger verdict than the
> source gave, attribution (pundit, outlet, date, source link)
> always intact.
>
> Post-match pundits (Kevin, 31 Dec 2026 — Stephen Warnock on
> Match of the Day was blunt about our defending after Brentford,
> "error after error", and extraction missed him because the old
> rule only counted explicit survival predictions): after every
> Coventry match, search specifically for named post-match pundit
> verdicts — BBC Match of the Day / BBC Sport clips and analysis,
> Sky Sports pundits and talking points, TNT/Amazon where they
> covered us, plus local BBC C&W / Telegraph voices. A named
> pundit's dated verdict on our performance, defending, attack,
> manager or survival prospects counts for `pundits` even without
> an explicit stay-up/go-down prediction; sentiment follows the
> verdict (backing / worried / writing-off — blunt defending
> criticism after a defeat is `worried`, not `writing-off`, unless
> they actually tip us down). Verify before adding: the pundit's
> name, outlet, date and the actual quote/paraphrase must come
> from the BBC/Sky/local source page or clip itself (or a
> reputable outlet quoting it directly) — never an aggregator
> rewrite alone, never an invented or strengthened quote. Link
> that source. Returning stored pundits unchanged after a
> Coventry match without this post-match search is a failure to
> report, never "pundits ok".

## Pipeline contract (already implemented locally)

- `scripts/merge-snapshot.mjs` union-merges `latest` + legacy
  `updates`/`tracker` from published and incoming, newest first,
  last 14 days, cap 100; `updates`/`tracker` still published
  (capped 25/30) for rollback.
- `scripts/validate-data.mjs` fails closed on: `latest` over 100,
  non-https source URLs, Helps/Hurts outside the whitelist above.
- `src/lib.ts` `latestBattleItems()` dedupes across fields,
  windows to 14 days, caps 100, and re-applies the impact
  whitelist at display time (defence in depth).
- Panel defaults: 4 tiles mobile / 9 desktop, filters All /
  Helps us / Hurts us / Watch / Transfers / Team news with
  counts, Show more/fewer. One impact pill + one of seven kickers
  per tile; tags are internal only, impact never stacks.
  Pundits filters All / Backing us / Worried / Writing us off;
  Local pill on pundit cards only, no Local filter. Merge normalises tags/impact and
  the validator fails closed on missing Transfer/Injury/Pressure
  tags, candidate Pressure, wrong confirmed-absence impact and
  stale/resurfaced transfer stories; merge drops the stale
  December tellings so the Space cannot reintroduce them.

## Money + Pressure (Kevin, 24 Dec 2026, v1.5.0)

Hunt club financials and pressure every refresh. Emit `tags`
(array, may carry both) alongside the single `impact`:
- `money`: reported transfer-window budgets/war chests (judge
  against the scrap, not club history — £50m is small for United,
  huge below us; say Unconfirmed for rumoured figures), owners
  saying no money, sell-before-buy, Squad Cost Ratio headroom or
  over the 85% Green Threshold (estimates labelled, never called
  a breach; 115% Red is the points line), owner/takeover funding,
  academy/fringe pure-profit sales to reinvest, wage pressure,
  contract expiries forcing a sale, sell-on windfalls, loan
  obligations eating budget. Category: `Money` (or `Transfer`
  when the story is a specific move/contract).
- `pressure`: INCUMBENT only — the sitting manager under
  sack-race pressure or sacked, board confidence in the incumbent,
  dressing-room unrest. Category: `Manager / boardroom`.
  NOT pressure: candidate rumours / talks / appointment stories
  (e.g. Barry in talks with Ipswich, still `Manager / boardroom`) — nobody
  incumbent is under pressure there; emit no `pressure` tag.
Categorisation: Helps = rival constrained (sell first, no money,
over Green, forced key sale) or we gain confirmed headroom;
Hurts = rival war chest/headroom plus intent, owner funding, or
our budget confirmed tight/must sell; Watch = single-source
figures, conflicting SCR models, headroom without intent,
generic accounts, and manager/board/unrest rumours alone.
Pressure moves off Watch only with a concrete consequence:
on-record dressing-room admission (Helps if a rival), board
explicitly backing manager AND funding January (Hurts).
Tags stack internally,
impact never does.


## Opta mood snapshots

- Capture Opta `predictedPoints` for **all 20 clubs** every refresh,
  not just the relegation section, plus `relegationPct` where the
  source publishes it (`null` where it does not — never invent one;
  Rival Risk then labels the % as site model). The scrap is dynamic
  (12th–20th): Bournemouth dropped to 12th on 26 Dec 2026 with no
  Opta figure because only the bottom clubs had been captured
  (Kevin). Merge unions per team so a partial capture cannot drop
  published totals, and the validator requires predicted points for
  every scrap club.

- Every `optaTrend` snapshot must carry `predictedPoints` as well as `relegationPct` (Kevin, 24 Dec 2026: predicted points on all mood snapshots). When a new Opta update lands, capture both numbers from the same source table; never append a snapshot with predicted points missing if the source publishes them.
- Opta extraction failure (27 Dec 2026): a refresh captured 0
  clubs and kept stored figures, while the Christmas set had
  already landed without a Mood trend point. Extraction must
  try the Opta Analyst relegation page first, then a dated
  full-table republication (e.g. LiveScore/SI supercomputer
  table) — all 20 clubs, predicted points for every club,
  relegation % where published, `optaAsOf` set to the source
  date and never dropped or moved backwards — when extraction
  keeps the stored Opta set, carry the stored `optaAsOf`
  through unchanged. Never invent a partial set. Merge appends the Mood
  trend point from the accepted Coventry row when a new full
  set differs from the last trend point, and the validator
  requires all 20 clubs plus trend-last == current Coventry
  Opta, so Mood cannot silently go stale again.

## Fixture odds completeness (Kevin, 27 Dec 2026)

Every shown fixture price set must carry all three outcomes —
Us, Draw and opponent — fractional only, in that order
(`Bookies: us 3/1, draw 3/1, Brentford 17/20`), with `drawOdds`
the same fractional draw price. Never emit a partial set (the
Brentford card shipped with only Brentford + a decimal draw)
and never emit decimal prices. Merge converts a decimal draw
to the standard fractional ladder and keeps a complete
published set over an incomplete incoming one; the validator
fails closed on any partial/decimal fixture odds.

## Sources (Kevin, 26 Dec 2026)

Use the best source for each category; paraphrase and attribute,
never lift copy, never scrape around a paywall or access control:

- **xScout** (xscout.co.uk): rumour context only — its index %,
  stage and journalist record can colour a tile, but it is never
  the sole source for a story. The underlying named journalist or
  outlet must also be cited, and the tile stays Watch/unconfirmed.
- **X, named journalists**: Ben Jacobs (@JacobsBen), Fabrizio
  Romano (@FabrizioRomano), David Ornstein (@David_Ornstein),
  Tom Collomosse (@TomCollomosse) and Pete O'Rourke
  (@PeteO'Rourke) may be cited for attributed transfer rumours
  (Watch, unconfirmed) and for pundit-style verdicts only when
  they give an explicit dated survival take. Attribute the person,
  link the post, paraphrase — no screenshots, no copied wording.
- **BBC Sport + local reporters** (BBC Coventry & Warwickshire,
  Coventry Telegraph/CoventryLive, rival local press): results,
  team news, injuries, manager/boardroom, fan unrest, club voices.
  Local preferred for Coventry stories (see Local angle above).
- **Opta Analyst / The Athletic**: survival probabilities,
  predicted points/tables, tactical and financial analysis.
  Opta figures feed the mood snapshots with `predictedPoints`.
- **Oddschecker + GG relegation page**: odds moves (see odds hunt
  above); fractional prices, from/to where reported.
- **Official Coventry City site — ccfc.co.uk (Kevin, 1 Jan
  2027)**: checked EVERY refresh for comments and updates
  (owner, manager, staff, players, club statements) from the
  last 48 hours; survival-relevant items become Latest tiles
  sourced to the ccfc.co.uk article, routine filler does not.
  Status states the check, or OFFICIAL CLUB SITE UNCHECKED
  ALERT if it could not be checked.
- **Club statements** (official sites/channels of us and rivals):
  confirmed signings/sales, sackings/appointments, deductions,
  postponements, board confidence. A club statement outranks
  reporting of the same fact.
- **Money**: club accounts/Companies House filings, Premier
  League SCR reporting, Athletic/local finance reporting, owner
  and board statements. Estimates labelled as estimates.
- **Pressure**: incumbent-manager reporting from BBC/local/
  Athletic/named journalists, board-confidence statements, fan
  unrest with a credible source. Candidate rumours are not
  Pressure (rule above).
- **X feeds by category** (Kevin, 26 Dec 2026): local X accounts
  (CoventryLive/Coventry Telegraph, BBC Coventry & Warwickshire,
  named local reporters such as Andy Turner, and rival clubs'
  local reporters) for team news, injuries and club voices;
  finance X (Kieran Maguire @KieranMaguire, Swiss Ramble
  @SwissRamble) for Money/SCR/accounts context, estimates labelled;
  official club X accounts (us and rivals) for confirmed
  signings/sales, sackings, postponements and statements — club
  voice, Latest only, never Pundits; pundit/broadcaster X for
  Pundits only when an explicit dated survival prediction/verdict
  is given, attributed to the person. X is a lead and attribution
  source: paraphrase, link the post, rumours stay Watch/
  unconfirmed, and seek a corroborating outlet for anything
  directional (Helps/Hurts) unless it is an official club post.
- **Pundits**: named pundits in broadcast/print/X with an explicit
  dated verdict; local voices hunted by name (above). After every
  Coventry match this MUST include a post-match search of BBC
  Match of the Day / BBC Sport and Sky Sports named pundits
  (31 Dec 2026 Warnock miss): a dated verdict on our performance
  or defending counts even without a survival prediction, quote
  and source verified from the outlet page/clip before adding.
  Opinion is paraphrased with attribution, never invented or
  strengthened.

### Named X accounts (Kevin's list, 26 Dec 2026)

Check these by category each refresh; same rules as above
(paraphrase, attribute the person/account, link the post,
rumours Watch/unconfirmed, corroborate anything directional).
Handle note: Paul Joyce is @_pauljoyce (not @PaulJoyce).

- **Transfers / national news**: @David_Ornstein,
  @FabrizioRomano, @Matt_Law_DT, @JPercyTelegraph,
  @SamiMokbel_BBC, @RobDorsettSky, @GraemeBailey, @SimonPeach.
- **Club beat / local**: @AndyTurnerCCFC (Coventry, Local),
  @JamesPearceLFC and @_pauljoyce (Liverpool/Everton),
  @AlasdairGold (Spurs).
- **Injuries / team news**: @BenDinnery, @FFScout,
  @PhysioScout, @PremierInjuries — leads/context; confirmed
  absences still need club/manager or credible outlet backing
  before a Helps/Hurts injury tile.
- **Data / odds / fixtures**: @OptaAnalyst (probabilities),
  @BetfairExchange and @Smarkets (exchange prices — context
  for odds moves, fractional conversion, never sole source),
  @12Xpert and @InfogolApp (model/xG context),
  @BenCrellin (fixture scheduling/congestion),
  @DaleJohnsonESPN (VAR/refereeing/discipline context).
- **Money / governance**: @KieranMaguire, @SwissRamble,
  @slbsn, @MattSlater_Auth (finance/SCR/accounts, estimates
  labelled); @jacobsteinberg and @martynziegler (boardroom,
  governance, Pressure context).
- **Official / general**: @PremierLeague (official statements,
  deductions, postponements — outranks reporting), @ESPNFC,
  @football_scot (Scottish angle, e.g. cross-border moves).
