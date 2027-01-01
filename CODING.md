# Coding guidelines

How code changes are made on the Coventry City Survival Tracker.
Agreed 24 December 2026 (Kevin): commercial standard, tests with
every fix, live code never replaced unless the gate passes.

## Toolchain (pinned)

- Bun **1.4.4** (`.bun-version`; CI reads it via
  `bun-version-file`), Node **>= 24** for scripts.
- Dependencies are exact-pinned in `package.json` and locked in
  `bun.lock`. Install with `bun install --frozen-lockfile`.
  Dependabot proposes bumps weekly; patch auto-merges on green,
  minor/major need a human look.

## Checks (all in the publish gate)

```bash
bun run lint          # Biome: errors block, warnings monitored
bun run format:check  # Biome formatter (config JSON, see below)
bun run typecheck     # tsc strict, tsconfig.json
bun test tests/       # unit / pipeline / data / SEO / security
bun run coverage      # lib.ts coverage threshold (see below)
bun run test:all      # the full gate: all of the above + visual,
                      # E2E, axe/Lighthouse, data validator
```

Nothing publishes unless `test:all --strict-visual` passes, and
the GitHub Actions deploy gate re-runs tests before Pages updates.

## Lint and format

- **Biome** is the linter and formatter (`biome.json`): recommended
  rules, 2-space indent, double quotes, semicolons, 100-col lines.
  `.editorconfig` carries the same basics for editors.
- Lint **errors block** publishing. Policy (1 Jan 2027):
  `useExhaustiveDependencies` and unused imports/vars/params are
  **errors** — stale closures and dead code never ship. Remaining
  warnings (128 on 1 Jan, down from 142) are deliberate, monitored
  debt: non-null assertions on validated data, index keys on
  static lists, template-curly strings in source-search tests,
  a11y patterns axe already covers. Do not add new warnings
  without a reason, and never silence a rule globally to make a
  change pass. Site-specific suppressions use `biome-ignore`
  with the reason on the same line.
- Tailwind ships via `bun-plugin-tailwind` (self-contained;
  CSS banner v4.1.14 on 1 Jan 2027). There is deliberately no
  `tailwindcss` devDependency — it was unused and lied about
  the shipped version. Monthly review checks plugin releases.
- GitHub Actions are pinned by full SHA with a version comment;
  Dependabot proposes bumps. Workflow files cannot be pushed
  by the publish helper (no workflow scope) — Kevin pastes
  them via the GitHub UI.
- Formatter: adopted 24 Dec 2026. The existing tree is
  grandfathered — a full-tree reformat would bury real changes and
  break string-matched UI tests, so it is a separate deliberate
  batch, not a drive-by. Until then: format new files and any file
  you substantially rewrite (`bunx biome format --write <file>`),
  and the gate format-checks the config JSON that machines rewrite.

## TypeScript

- `tsconfig.json` is **strict** (plus `noImplicitOverride`,
  `noFallthroughCasesInSwitch`). React types are real
  (`@types/react(-dom)`), so JSX is checked, not `any`.
- Not yet on: `noUncheckedIndexedAccess` and
  `exactOptionalPropertyTypes` — both flag real-but-benign patterns
  across App.tsx/lib.ts today. Turning them on is a planned,
  separate tightening batch; do not add new code that would make
  it harder (prefer `?.`/`??` over `!` on data you have not
  validated).

## Coverage

- `src/lib.ts` (the model/logic core) has a coverage threshold in
  the gate: **lines >= 90%, functions >= 92%** from
  `tests/lib.test.ts` (`scripts/coverage-check.mjs`; measured
  91.8% / 93.7% on 24 Dec 2026). It is a ratchet — raise it when
  coverage rises, never lower it to make a change pass.
- No whole-repo percentage: App.tsx is covered by E2E, visual and
  axe checks, so blending it in would be a vanity number.

## Code rules

- **Every bug fix gets a test** that would have caught it,
  including a UI/E2E check when the bug was visible (Kevin,
  23 Dec 2026, standing rule).
- Fan voice "us/we", honest hedging ("could", "~"), fractional
  odds, whole-% in the hero/rivals and 1dp only in Method.
  Never orphan a single word on a line; 44px tap targets.
- One story, one tile, one impact (Helps/Hurts/Watch); tags
  (Local/Club/£ Money/Pressure) may stack. Pressure is
  incumbent-only — candidate rumours are not pressure.
- Data is untrusted editorial input: escape it, validate it
  (`scripts/validate-data.mjs` fails closed), never render raw
  HTML from it. No secrets in the repo, ever — it is public.
- CSP meta on the main pages: only self + GoatCounter + Google
  Fonts. Adding a third-party origin means updating the CSP, the
  dev-quality test and this file in the same change.
- What's new is functionality only; full detail goes in
  `CHANGELOG.md`. Version bumps via `scripts/bump-version.mjs`;
  routine data checks never bump.
- **All docs human-legible** (Kevin, 24 Dec 2026): every Markdown
  doc (README, CODING, BUS-FACTOR, HARDENING, TESTING, ROLLBACK,
  ROADMAP, refresh prompt, changelog) must read clearly to a human
  picking the project up cold — plain English, current process,
  no stale instructions, no unexplained jargon or agent shorthand.
  When process changes, update the docs in the same change; mark
  historical docs superseded rather than leaving them to mislead.
  ROADMAP is the merged to-do: done items are removed, not ticked.

## Monitoring

- Daily GitHub watch: open PRs, CodeQL alerts, failing Actions
  (including lint/format/typecheck once the workflow update is
  pasted in) — message only when something is new.
- Daytime hourly uptime/smoke (paused 23:00–06:00), daily
  error-alert check, Monday traffic
  digest. Silence means healthy.
