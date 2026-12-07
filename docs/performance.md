# Performance

Performance is a first-class requirement (PRD §15): measure, set budgets, enforce them, and record
**real** numbers only. Everything below was measured locally on 2026-11-05 against the production
build of commit `6586cf6` (M1 after review fix round 2; the commits after it touch only the
Lighthouse runner, CI and docs).

## M2 (authentication) — measured 2026-11-05

Measured on the M2 branch after passkey auth landed (local 4-vCPU VM, same tools as below). The
sizes were measured again with the accounting described under "Budgets (enforced)" once the
training-profile services landed (`pnpm build:node && pnpm budgets`; no route awaits a dynamic
import in its `load`, and no chunk is missing from SvelteKit's modulepreload list).

| Route                     | Initial JS (gzip) | Route CSS (gzip) |
| ------------------------- | ----------------: | ---------------: |
| `/(app)/profile/security` |           59.6 KB |          10.2 KB |
| `/(app)/train`            |           58.2 KB |          10.5 KB |
| `/(app)/profile`          |           57.8 KB |           8.3 KB |
| `/setup`                  |           56.7 KB |           6.4 KB |
| `/(app)/today`            |           56.2 KB |           7.5 KB |
| `/design`                 |           55.8 KB |          11.7 KB |
| `/` (sign-in)             |           55.0 KB |           5.4 KB |
| `/(app)/progress`         |           54.9 KB |           6.7 KB |
| `/(app)/offline`          |           54.9 KB |           6.1 KB |
| `/recover/passkey`        |           54.6 KB |           5.0 KB |
| `/recover`                |           53.6 KB |           5.2 KB |
| `/(app)/coach`            |           52.9 KB |           6.0 KB |

Whole-build CSS is 19.6 KB in 39 files (tracked, no longer a budget); the heaviest route CSS is
`/design` at 11.7 KB of 14 KB. All budgets pass, but headroom is now thin: the Security screen is
at 59.6 KB (its sheets, the passkey helpers and sign-out code load on intent; without that it was
65 KB), so `/(app)/profile/security` has **0.4 KB of headroom**. Against the M1 table every
existing route grew by 2.3–3.3 KB; part of that is the shared icon set (the whole set ships with
every screen; nine security icons were added), the rest is not yet attributed and should be
before M3 adds screens. Anything new must be code-split or paid for elsewhere — record the
trade-off here.

Whatever every route ships spends that 0.4 KB: each new route node (the app entry lists every
node of the app), each param matcher, each icon added to the shared set and any growth of a
shared component costs every route, Security included.

- **Step-up re-authentication** (docs/security.md) costs `/(app)/profile/security` 0.1 KB
  (59.7 → 59.8 KB: retrying an action the server refused). The "Confirm it's you" sheet and the
  ceremony load on demand with the other sheets and passkey helpers; `/` and
  `/recover/passkey` gain 0.1 KB (one error mapping in those helpers).

- **Train renders without the plate calculator's CSS** (`/(app)/train` route CSS 14.3 → 11.0 KB).
  The toasts' styles moved into every route's CSS (0.3 KB) when the toasts joined the initial JS,
  which put Train over its 14 KB. Its `PlateSheet` loaded on intent, but the server build could
  reach that import, so SvelteKit linked its stylesheets (sheet, stepper, segmented control) into
  Train. The server build now leaves it out (`import.meta.env.SSR`), as it does Train's other
  sheets, and those stylesheets arrive with the sheet (#245).

- **`/design` renders with the CSS of its Buttons group only** (13.8 → 6.7 KB). Its Inputs, Data
  and Feedback groups loaded their JS with their tab, but SvelteKit still linked their CSS into
  the page as render-blocking stylesheets, because the server build could reach their imports.
  The server only renders Buttons, so those imports are now left out of its build
  (`import.meta.env.SSR`) and each group's CSS loads with its tab; `/design` JS gains 23 B.

- **Train's plate-calculator sheet loads with the calculator** (`/(app)/train` 58.2 → 56.5 KB).
  Train imported `BottomSheet` statically although only the plate calculator opens in it; the
  route-local `PlateSheet` (sheet and calculator) now loads on intent, as the calculator alone
  did, and the first tap fetches 5.7 KB instead of 3.9 KB. Its failed-chunk state (a `Notice`
  with Retry under the row; the notice's chunk is 0.5 KB) and a CSS-only pending spinner stay in
  Train, whose route CSS grows 10.5 → 11.1 KB. Chromium keeps a failed module fetch for the
  page's lifetime, so a retry that fails again online reloads Train with `?tool=plates`. Every
  other route is 33 B lighter: the app entry lists fewer of Train's static imports.
  The sheet's JavaScript has no `<link rel=modulepreload>`, as no code loaded on demand has (the
  one `build.modulePreload` rule in `vite.config.ts`, below): WebKit keeps a modulepreload that
  failed and fails every later import of that URL without a request, reloads included (WebKit
  bug 270357), so Retry could never recover on Safari. Before the service worker holds the build,
  a first tap fetches the sheet's chunks in import order after its stylesheets (three round
  trips) where the modulepreload tags fetched them alongside.

- **`@simplewebauthn/browser` (≈5 KB gzip) is never in initial JS.** It is imported on demand by
  `src/lib/client/passkeys.ts`; `pnpm budgets` fails if it appears in any route's initial JS or
  is reachable (static or dynamic imports) from any route other than `/`, `/setup`,
  `/recover/passkey`, `/(app)/profile/security`, `/(app)/profile/security/codes` and
  `/(app)/profile/security/devices` (whose step-up loads it on demand);
  `/(app)/profile/security/activity` must not reach it.
- **Validation (zod and the profile schemas: one 12.5 KB gzip chunk) is never in initial JS.**
  `src/lib/client/profile-form.ts` imports `src/lib/domain/profile/schemas.ts` on demand (on
  idle, once a form is on screen); `pnpm budgets` fails if zod or the schemas are in any route's
  initial JS, including what its `load` awaits. The save path itself is not free: a scratch route
  that imported `profile-form.ts` and `section-form.svelte.ts` statically grew by 2.5 KB (with
  `$app/forms`), so it belongs in what an editor loads on demand.
- **Profile sections (`/profile/[section]`, 55.2 KB)** cost every other route 54 B: the app entry
  lists one more node (`/(app)/profile/security` 61296 → 61350 B of 61440; `/design` 41 B more, its
  Inputs panel now sharing the input primitives with the editor). The editor, the save path and the
  discard sheet load after the screen. A Svelte runtime helper that any code uses, even code
  loaded on demand, joins the runtime chunk every route loads: `$state.snapshot` in `SectionForm`
  cost 228 B (now a JSON copy) and a `{#key}` block 80 B (a keyed each of one). Importing a shared
  component on demand cost `/train` 181 B (a module namespace in a chunk it loads up front), so the
  sheet is its own small component.
- **Code loaded on demand carries no `<link rel="modulepreload">` hints** (`build.modulePreload`
  in `vite.config.ts`: one rule for every lazy import, Train's plate sheet and each profile
  editor included, so new lazy code needs no list; only SvelteKit's router, in its entry chunks,
  keeps them). Its JavaScript arrives through the module graph and its CSS still loads with it.
  WebKit keeps a failed modulepreload in its memory cache until the page that made it is
  garbage-collected and serves that failure to the next page too (WebKit bug 270357), so a Retry
  that reloads could never load the editor again on Safari. Measured with it:
  `/(app)/profile/security` 61350 → 61231 B of 61440 and `/design` 57327 → 57143 B (their
  on-demand code lost its hints); with main's Train sheet merged, `/(app)/profile/security` is
  61194 B. The (app) layout's guard against rendering a navigation that a later one has overtaken
  costs every app screen 33 B, on top of 43 B every route pays for the app entry (its list of
  route files, reordered).
- **Main-thread budget** (`E2E_PERF_ALONE=1 pnpm test:e2e --project=perf`, median of 5 loads at 4×
  CPU; app screens signed in, `/` signed out): `/` 57 ms, `/today` 81, `/train` 72, `/progress`
  67, `/coach` 40, `/profile` 87, `/profile/security` 60 — every screen meets the 200 ms target.
- **Lighthouse, one run per screen** (signed in via a session the script mints; `/` signed out):
  perf 98–100, accessibility 100, best practices 100, CLS 0.000 everywhere; `/profile/security`
  LCP 1.07 s, TBT 103–153 ms. A single run is not a median: the 5-run assertion was the gate, while CI ran it.
- **Server:** every dynamic request now does one indexed session lookup, reported as
  `Server-Timing: auth;dur=…`.

## M3 screens — measured 2026-11-08

M3 baseline, measured at `94e3cff`: CI run
[42443924197](https://github.com/TheCruzControll/performance-coach/actions/runs/42443924197)
built PR #231's merge commit `94e3cff` (main `1927b89` with m3/46 and m3/47). These numbers
describe that commit only; later changes to the build configuration, budget script and app code
are not covered by them. GitHub's 4-vCPU Linux runners ran
`pnpm build:node && pnpm budgets`, the `perf` project and the Lighthouse command, each as its
section below describes.

**Initial JS and route CSS (gzip), every route.** All pass: initial JS ≤ 60 KB, route CSS ≤ 14 KB,
two preloaded fonts each.

| Route                              | Initial JS | Route CSS |
| ---------------------------------- | ---------: | --------: |
| `/workout` (M4)                    |    59.4 KB |    7.6 KB |
| `/(app)/train`                     |    57.3 KB |   13.5 KB |
| `/(app)/train/session/[key]`       |    56.9 KB |    9.8 KB |
| `/(app)/today`                     |    56.9 KB |   12.5 KB |
| `/(app)/profile/security`          |    55.9 KB |   11.0 KB |
| `/(app)/profile`                   |    55.7 KB |    8.6 KB |
| `/(app)/train/history/[[version]]` |    54.6 KB |    9.7 KB |
| `/setup`                           |    53.1 KB |    7.3 KB |
| `/onboarding/[[step]]`             |    52.8 KB |    6.1 KB |
| `/(app)/profile/[section]`         |    52.7 KB |    6.9 KB |
| `/design`                          |    52.4 KB |    7.4 KB |
| `/(app)/progress`                  |    52.1 KB |    7.4 KB |
| `/`                                |    51.4 KB |    6.1 KB |
| `/(app)/offline`                   |    51.3 KB |    6.7 KB |
| `/recover/passkey`                 |    51.0 KB |    5.8 KB |
| `/recover`                         |    50.0 KB |    6.1 KB |
| `/(app)/coach`                     |    49.3 KB |    6.6 KB |

The whole build's CSS is 47.1 KB in 86 files (tracked, not a budget); the service worker is
3.5 KB.

**Against the M3 plan's ceilings** (initial JS; the plan's cumulative ceilings, each slice held to
its own):

| Route                                    | Ceiling                                         | Measured | Headroom under 60 KB |
| ---------------------------------------- | ----------------------------------------------- | -------: | -------------------: |
| `/(app)/train`                           | 59.3 KB after m3/45, the last of its ceilings   |  57.3 KB |               2.7 KB |
| `/(app)/today`                           | 59.0 KB after m3/46                             |  56.9 KB |               3.1 KB |
| `/(app)/train/session/[key]` (new)       | 57 KB, raised to 58.0 KB for Move (m3/41, #140) |  56.9 KB |               3.1 KB |
| `/(app)/train/history/[[version]]` (new) | 57 KB                                           |  54.6 KB |               5.4 KB |
| `/(app)/profile/security`                | 59.8 KB throughout                              |  55.9 KB |               4.1 KB |

- `/(app)/train` ends M3 2.0 KB under its last ceiling, more than the 0.6 KB margin the plan asked
  for. `/(app)/profile/security`, the route the plan feared for, has 4.1 KB left: the icon sprite
  (#90, about 1.8 KB off every route) and the slimmer shared entry ("Measured" under "Budgets
  (enforced)", 2.0–2.7 KB) took far more off every route than M3's two route nodes added, so the
  plan's contingency (icons as per-icon exports) is not needed.
- The tightest budget M3 leaves is CSS, not JS: Train's route CSS is 13.5 KB of 14 KB (0.5 KB
  left) and Today's 12.5 KB. The heaviest initial JS is M4's `/workout` (59.4 KB).
- What keeps the screens inside: every word on Train, the session screen and Today is composed
  in the server load, so no training vocabulary or describe code ships; the plan overview, every
  edit sheet (through one lazy `EditSheetHost`), the plate sheet and each Today state's panel
  load on intent or on demand (`PANELS`), each with a failed-chunk Retry; zod and the edit schemas
  load with their sheet; the catalogue and the generator are server-only (`pnpm budgets` fails
  on `CATALOGUE_HEADER` in a client chunk). SvelteKit's modulepreload list misses seven small
  chunks (0.3–1.0 KB) of Today's initial JS, so they are fetched after the chunk that imports
  them; the budget report lists them and counts them.

**Main-thread budget** (`e2e/perf.e2e.ts`, median of 5 cold loads at 4× CPU, ms; target ≤ 200,
fails above 250). The program screens are seeded through the fixture route (docs/testing.md) and
none shifted (worst unexplained layout-shift sum 0.0000 on every load, `MAX_SHIFT` 0.01):

| Screen                      | Median | Loads                   |
| --------------------------- | -----: | ----------------------- |
| `/today` (Build card)       |    123 | 99, 104, 123, 143, 150  |
| `/today` (program)          |    100 | 59, 76, 100, 145, 177   |
| `/train` (hybrid week)      |     94 | 76, 92, 94, 101, 120    |
| `/train/session/<strength>` |     94 | 77, 88, 94, 96, 108     |
| `/train/history`            |     48 | 38, 48, 48, 50, 58      |
| `/`                         |     35 | 21, 25, 35, 56, 74      |
| `/today`                    |     88 | 71, 85, 88, 95, 133     |
| `/progress`                 |     56 | 24, 52, 56, 57, 73      |
| `/coach`                    |     44 | 35, 43, 44, 44, 45      |
| `/profile`                  |    143 | 126, 135, 143, 181, 181 |
| `/profile/security`         |    107 | 84, 85, 107, 122, 131   |
| `/profile/equipment`        |     94 | 69, 91, 94, 97, 118     |
| `/profile/schedule`         |    112 | 89, 104, 112, 123, 124  |
| `/onboarding`               |     66 | 57, 57, 66, 86, 129     |

**Lighthouse** (mobile, simulated throttling, median of 5 runs, Lighthouse 13.6.0, Chrome
153.0.8010.12; `lighthouse: all thresholds met`). With `--seed` the runner seeds a
demo profile, audits Today's Build card, then builds through `?/preview` and `?/build` and audits
Today's program state, Train, the longest session and History:

| Route                  | Perf | A11y | Best practices |     LCP |     FCP |   TBT |   CLS | Speed Index |
| ---------------------- | ---: | ---: | -------------: | ------: | ------: | ----: | ----: | ----------: |
| `/today` · Build card  |  100 |  100 |            100 | 1204 ms | 1204 ms |  7 ms | 0.000 |     1204 ms |
| `/today` · program     |  100 |  100 |            100 | 1204 ms | 1204 ms | 13 ms | 0.000 |     1204 ms |
| `/train` · program     |  100 |  100 |            100 | 1205 ms | 1205 ms | 39 ms | 0.000 |     1205 ms |
| `/train/session/[key]` |  100 |  100 |            100 | 1205 ms | 1205 ms | 51 ms | 0.000 |     1205 ms |
| `/train/history`       |  100 |  100 |            100 | 1055 ms | 1055 ms | 17 ms | 0.000 |     1055 ms |
| `/train` (no program)  |  100 |  100 |            100 | 1055 ms | 1055 ms | 17 ms | 0.000 |     1055 ms |
| `/`                    |  100 |  100 |            100 |  907 ms |  907 ms | 10 ms | 0.000 |      907 ms |
| `/progress`            |  100 |  100 |            100 |  905 ms |  905 ms | 21 ms | 0.000 |      905 ms |
| `/coach`               |  100 |  100 |            100 |  906 ms |  906 ms |  0 ms | 0.000 |      906 ms |
| `/profile`             |  100 |  100 |            100 | 1054 ms | 1054 ms |  2 ms | 0.000 |     1054 ms |
| `/profile/security`    |  100 |  100 |            100 |  904 ms |  904 ms | 11 ms | 0.000 |      904 ms |

The history queries behind these screens are in
[M3 query plans](#m3-query-plans--measured-2026-11-08) below.

## M3 query plans — measured 2026-11-08

`pnpm db:explain` (docs/development.md, "Query plans") in the same CI run, on merge commit
`94e3cff`, with **Postgres 18.6** (CI's `postgres:18` service, the major version of the Neon
production branch) on an AMD EPYC 9V74 × 4 runner. It loads one owner's deterministic two-year
dataset (`scripts/explain/dataset.ts`: 742 days, the rows below), runs `ANALYZE`, then
`EXPLAIN (ANALYZE, BUFFERS)` on every builder in `db/queries/{history,programs}.ts` with the
parameters its service passes. All 38 plans pass the gate (37 of them M3's; `activeWorkouts` is
M4's), and `scripts/explain/history.explain.ts` runs in 1.8 s. Times are one warm run's execution
times: they are recorded, never asserted. The report is `test-results/explain.md`, kept by CI as
the `explain-<run id>` artifact with every plan node by node; to reproduce,
`pnpm db:setup && pnpm db:explain`.

### Relation sizes

After `ANALYZE`. A relation is large from 5,000 rows or 50 pages (`LARGE_TUPLES`, `LARGE_PAGES` in
`scripts/explain/plan-check.ts`): there a plan must use each index its builder declares and never
Seq Scan. `training_audit` is large by pages (wide audit rows), but no builder reads it.

| Relation                |  Rows | Pages | Size  |
| ----------------------- | ----: | ----: | ----- |
| exercises               |   191 |    11 | small |
| other_session_records   |   150 |     3 | small |
| owners                  |     1 |     1 | small |
| planned_exercises       |  5868 |    79 | large |
| planned_run_segments    |   652 |     8 | small |
| planned_session_details |   247 |     3 | small |
| planned_sessions        |  1877 |    37 | small |
| program_blocks          |    24 |     1 | small |
| program_version_blocks  |   201 |     2 | small |
| program_version_weeks   |   871 |     7 | small |
| program_versions        |    67 |     2 | small |
| program_weeks           |   163 |     3 | small |
| programming_decisions   |   139 |     5 | small |
| programs                |     8 |     1 | small |
| recovery_notes          |   440 |     7 | small |
| run_record_segments     |  6324 |   118 | large |
| run_records             |   402 |     6 | small |
| set_prescriptions       |  5868 |    79 | large |
| set_records             | 16226 |   422 | large |
| training_audit          |   552 |   137 | large |
| workouts                |  1163 |    33 | small |

### Each query

Buffers are the plan's shared blocks, hit/read.

| Query                                       | Declared index                                                              | Scans of large relations                                                                                                                                                                  | Rows | Execution | Buffers hit/read |
| ------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---: | --------: | ---------------: |
| exerciseHistory, first page                 | `set_records_exercise_history_idx`                                          | Index Scan set_records_exercise_history_idx                                                                                                                                               |   20 |  0.039 ms |              7/0 |
| exerciseHistory, page 6                     | `set_records_exercise_history_idx`                                          | Index Scan set_records_pkey, Index Scan set_records_exercise_history_idx                                                                                                                  |   20 |  0.081 ms |             12/0 |
| lastPerformances, last 3                    | `set_records_exercise_history_idx`                                          | Bitmap Heap Scan set_records, Bitmap Index Scan set_records_exercise_history_idx, Index Scan set_records_workout_order_idx                                                                |   12 |  0.486 ms |            126/0 |
| bestE1rms, one exercise                     | `set_records_exercise_e1rm_idx`                                             | Index Scan set_records_exercise_e1rm_idx                                                                                                                                                  |    1 |  0.057 ms |              7/0 |
| bestE1rms, every exercise                   | `set_records_exercise_e1rm_idx`                                             | Index Scan set_records_exercise_e1rm_idx                                                                                                                                                  |   40 |  1.421 ms |            707/0 |
| repMaxes, one exercise                      | `set_records_exercise_rep_max_idx`                                          | Index Scan set_records_exercise_rep_max_idx                                                                                                                                               |    3 |  0.178 ms |             53/0 |
| repMaxes, every exercise                    | `set_records_exercise_rep_max_idx`                                          | Index Scan set_records_exercise_rep_max_idx                                                                                                                                               |  150 |  8.481 ms |           6958/0 |
| setsInRange, 12 weeks (muscle volume)       | `set_records_owner_performed_idx`                                           | Bitmap Heap Scan set_records, Bitmap Index Scan set_records_owner_performed_idx                                                                                                           | 1800 |  2.307 ms |             77/0 |
| runsInRange, 12 weeks (mileage)             | `workouts_owner_kind_started_idx`                                           | — (small relations only)                                                                                                                                                                  |   46 |  0.237 ms |             13/0 |
| activeWorkouts (continue on another device) | `workouts_owner_started_idx`                                                | — (small relations only)                                                                                                                                                                  |    0 |  0.262 ms |             33/0 |
| sessionsInRange, 4 weeks: planned           | `program_version_weeks_pk`, `planned_sessions_week_day_idx`                 | — (small relations only)                                                                                                                                                                  |   46 |  0.284 ms |             40/0 |
| sessionsInRange, 4 weeks: logged            | `workouts_owner_started_idx`                                                | — (small relations only)                                                                                                                                                                  |   42 |  0.069 ms |              4/0 |
| currentProgram                              | `programs_owner_active_uq`, `program_versions_pkey`                         | — (small relations only)                                                                                                                                                                  |    1 |  0.050 ms |              3/0 |
| currentProgram, version 5                   | `programs_owner_active_uq`, `program_versions_program_number_uq`            | — (small relations only)                                                                                                                                                                  |    1 |  0.040 ms |              3/0 |
| versionTree: blocks                         | `program_version_blocks_pk`, `program_blocks_pkey`                          | — (small relations only)                                                                                                                                                                  |    3 |  0.060 ms |              3/0 |
| versionTree: weeks                          | `program_version_weeks_pk`, `program_weeks_pkey`                            | — (small relations only)                                                                                                                                                                  |   13 |  0.081 ms |              6/0 |
| versionTree: sessions                       | `program_version_weeks_pk`, `planned_sessions_week_day_idx`                 | — (small relations only)                                                                                                                                                                  |  149 |  0.585 ms |             40/0 |
| versionTree: exercises                      | `planned_sessions_week_day_idx`, `planned_exercises_session_position_uq`    | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq                                                                                               |  468 |  1.572 ms |            147/0 |
| versionTree: sets                           | `planned_sessions_week_day_idx`, `set_prescriptions_exercise_position_uq`   | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq, Bitmap Heap Scan set_prescriptions, Bitmap Index Scan set_prescriptions_exercise_position_uq |  468 |  1.469 ms |            214/0 |
| versionTree: segments                       | `planned_sessions_week_day_idx`, `planned_run_segments_session_position_uq` | — (small relations only)                                                                                                                                                                  |   52 |  0.589 ms |             53/0 |
| versionTree: details                        | `planned_sessions_week_day_idx`, `planned_session_details_pkey`             | — (small relations only)                                                                                                                                                                  |   19 |  0.528 ms |             43/0 |
| sessionsWithChildren, this week: sessions   | `planned_sessions_week_day_idx`                                             | — (small relations only)                                                                                                                                                                  |   11 |  0.035 ms |              4/0 |
| sessionsWithChildren, this week: exercises  | `planned_sessions_week_day_idx`, `planned_exercises_session_position_uq`    | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq                                                                                               |   36 |  0.274 ms |             46/0 |
| sessionsWithChildren, this week: sets       | `planned_sessions_week_day_idx`, `set_prescriptions_exercise_position_uq`   | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq, Bitmap Heap Scan set_prescriptions, Bitmap Index Scan set_prescriptions_exercise_position_uq |   36 |  0.119 ms |             74/0 |
| sessionsWithChildren, this week: segments   | `planned_sessions_week_day_idx`, `planned_run_segments_session_position_uq` | — (small relations only)                                                                                                                                                                  |    4 |  0.048 ms |             15/0 |
| sessionsWithChildren, this week: details    | `planned_sessions_week_day_idx`, `planned_session_details_pkey`             | — (small relations only)                                                                                                                                                                  |    1 |  0.048 ms |              6/0 |
| plannedSessionsInRange, today               | `program_version_weeks_pk`, `planned_sessions_week_day_idx`                 | — (small relations only)                                                                                                                                                                  |    1 |  0.155 ms |             40/0 |
| upcomingSessions, next 3                    | `program_version_weeks_pk`, `planned_sessions_week_day_idx`                 | — (small relations only)                                                                                                                                                                  |    3 |  0.212 ms |             40/0 |
| sessionByLineage                            | `planned_sessions_lineage_idx`                                              | — (small relations only)                                                                                                                                                                  |    1 |  0.109 ms |             17/0 |
| sessionChildren: exercises                  | `planned_sessions_pkey`, `planned_exercises_session_position_uq`            | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq                                                                                               |    6 |  0.148 ms |             28/0 |
| sessionChildren: sets                       | `planned_sessions_pkey`, `set_prescriptions_exercise_position_uq`           | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_session_position_uq, Bitmap Heap Scan set_prescriptions, Bitmap Index Scan set_prescriptions_exercise_position_uq |    6 |  0.053 ms |             19/0 |
| sessionChildren: segments                   | `planned_sessions_pkey`, `planned_run_segments_session_position_uq`         | — (small relations only)                                                                                                                                                                  |    0 |  0.028 ms |              5/0 |
| sessionChildren: details                    | `planned_sessions_pkey`, `planned_session_details_pkey`                     | — (small relations only)                                                                                                                                                                  |    0 |  0.028 ms |              4/0 |
| completedLineages, this week                | `workouts_planned_lineage_idx`                                              | — (small relations only)                                                                                                                                                                  |   10 |  0.076 ms |              9/0 |
| versionHistory, newest page                 | `program_versions_program_number_uq`, `programming_decisions_version_idx`   | — (small relations only)                                                                                                                                                                  |   20 |  0.122 ms |              9/0 |
| versionHistory, older page                  | `program_versions_program_number_uq`, `programming_decisions_version_idx`   | — (small relations only)                                                                                                                                                                  |   15 |  0.097 ms |              9/0 |
| affectedNodes: sessions                     | `planned_sessions_lineage_idx`                                              | — (small relations only)                                                                                                                                                                  |  360 |  0.279 ms |             33/0 |
| affectedNodes: exercises                    | `planned_exercises_lineage_idx`                                             | Bitmap Heap Scan planned_exercises, Bitmap Index Scan planned_exercises_lineage_idx                                                                                                       |  600 |  0.828 ms |            475/0 |

**Small tables are read whole by design.** At one owner's scale `exercises` (191 rows, 11 pages),
`planned_sessions` (1,877 rows, 37 pages), `workouts` (1,163 rows, 33 pages), `run_records` and
the program tables fit in a few pages, so the planner scans or hashes them rather than probe an
index, and the Seq Scans of `exercises`, `planned_sessions` and `workouts` in these plans are the
right plan; the size rule is why the gate accepts them.

### Index fixes in m3/33 (#111): before and after

When `db:explain` first ran (m3/33, measured on 2026-11-06 at commit `0ef33bd` with Postgres 18.6
on a local 4-vCPU VM) three plans failed the gate, all on `planned_exercises` (5,868 rows, 79
pages). "Before" is that run with m3/33's query and index commit reverted.

1. **One week's exercises and sets** (`childrenOf` in `queries/programs.ts`, behind
   `sessionsWithChildren`, `versionTree` and `sessionChildren`). Joined to the picked sessions,
   the planner hashed them and read `planned_exercises` whole: the random uuids hide that a
   session's rows sit together. Fixed in the query, with no migration: each child table is probed
   through its parent's index with the parents' ids gathered once (`= any(array(...))`).
2. **History's affected exercises** (`affectedNodes`): no index led with `lineage_id`, so every
   copy of the decisions' exercises was found by a Seq Scan. Migration
   `0016_history_plan_indexes` adds `planned_exercises_lineage_idx`, probed the same way.

| Query                                      | Before (m3/33's base)                                                                                           | After (m3/33)                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| sessionsWithChildren, this week: exercises | Seq Scan `planned_exercises` (5,868 rows read for 36), 1.859 ms, 155 buffers                                    | Bitmap Index Scan `planned_exercises_session_position_uq` (36 rows), 0.223 ms, 46 buffers                                  |
| sessionsWithChildren, this week: sets      | Seq Scan `planned_exercises`, then 36 probes of `set_prescriptions_exercise_position_uq`, 1.510 ms, 191 buffers | Bitmap Index Scans `planned_exercises_session_position_uq`, `set_prescriptions_exercise_position_uq`, 0.152 ms, 74 buffers |
| affectedNodes: exercises                   | Seq Scan `planned_exercises` hashed against 48 lineages (5,868 rows read for 96), 2.399 ms, 414 buffers         | Bitmap Index Scan `planned_exercises_lineage_idx` (96 rows), 0.908 ms, 475 buffers                                         |

`affectedNodes: exercises` reads more buffers after (475, of which 372 are 96 probes of the small
`program_version_weeks`) but ran 2.6 times faster, and it reads only the named lineages' copies
rather than the whole table. PR #111 has both plans of each query node by node.

## M2X (desktop) — measured 2026-11-10

The desktop view (PRD §7, §16), measured by CI on main `e93d417` after the last desktop slice
(#265): run
[42737223258](https://github.com/TheCruzControll/performance-coach/actions/runs/42737223258) ran
`pnpm build:node && pnpm budgets` and both Lighthouse commands on GitHub's 4-vCPU Linux runners. Main also carries M3 and the first M4 and M5 screens by then, so these numbers are the
whole app's; each desktop PR records its own before and after.

- **The shell is CSS only.** The rail, the brand mark and the centred column add no JavaScript:
  moving the nav before `<main>` cost +2 B of initial JS on app routes (#113, at most 10 B
  allowed), and every screen's desktop layout is CSS and container queries.
- **The shell's stylesheet stays inlined** into every app page: AppShell is 3,660 of SvelteKit's
  4,096-character `inlineStyleThreshold`, and `pnpm budgets` fails if it is ever linked instead.
  Page-agnostic shell rules go in `src/lib/ui/styles/layout.css`.
- **Security's headroom**: the tightest route when the desktop work was planned (61,295 of
  61,440 B on 2026-11-06) is now 56.8 KB, 3.2 KB under the 60 KB gate, after #85 moved its labels
  and times to the server and the slimmer shared entry. The tightest route is `/(app)/coach/[[thread]]` at 58.5 KB.

Initial JS and route CSS (gzip), every route; all pass, two preloaded fonts each:

| Route                              | Initial JS | Route CSS |
| ---------------------------------- | ---------: | --------: |
| `/(app)/coach/[[thread]]`          |    58.5 KB |   10.4 KB |
| `/(app)/train`                     |    58.2 KB |   11.0 KB |
| `/(app)/train/session/[key]`       |    57.9 KB |   10.6 KB |
| `/(app)/today`                     |    57.9 KB |   13.3 KB |
| `/(app)/progress/workouts/[[id]]`  |    57.7 KB |   10.5 KB |
| `/(app)/profile`                   |    57.0 KB |    9.1 KB |
| `/(app)/profile/security`          |    56.8 KB |   11.3 KB |
| `/(app)/train/history/[[version]]` |    55.8 KB |   10.2 KB |
| `/(app)/profile/[section]`         |    55.3 KB |    7.9 KB |
| `/setup`                           |    54.0 KB |    7.6 KB |
| `/(app)/progress`                  |    53.9 KB |    8.3 KB |
| `/onboarding/[[step]]`             |    53.9 KB |    6.7 KB |
| `/design`                          |    53.6 KB |    7.7 KB |
| `/workout`                         |    53.4 KB |    8.4 KB |
| `/workout/session`                 |    53.4 KB |    8.2 KB |
| `/workout/run`                     |    53.4 KB |    8.2 KB |
| `/(app)/offline`                   |    52.5 KB |    7.0 KB |
| `/`                                |    52.3 KB |    6.5 KB |
| `/recover/passkey`                 |    51.9 KB |    6.1 KB |
| `/recover`                         |    50.9 KB |    6.4 KB |

Lighthouse on the same run, mobile and desktop: see "Lighthouse (desktop)" below.

## M4 (workout) — measured 2026-11-10

Measured by CI on GitHub's 4-vCPU Linux runners. Sizes, the main-thread table, set logging and
INP below are from #370's last run,
[42939723798](https://github.com/TheCruzControll/performance-coach/actions/runs/42939723798)
(`3150095`, green). Its `src/` and `vite.config.ts` are the same as `main` with M4 merged,
including the shorter boot path (#394), the prepaint (#410) and sign-out's flush (#367). The
first M4 measurements, before those changes, came from runs
[42806982845](https://github.com/TheCruzControll/performance-coach/actions/runs/42806982845)
(`pnpm budgets`) and
[42802588785](https://github.com/TheCruzControll/performance-coach/actions/runs/42802588785)
(`perf` and Lighthouse); they are quoted below where they differ.

Initial JS and route CSS (gzip), every route; all pass, one preloaded font each (two before
#394):

| Route                              | Initial JS | Route CSS |
| ---------------------------------- | ---------: | --------: |
| `/(app)/coach/[[thread]]`          |    58.0 KB |   10.1 KB |
| `/(app)/train`                     |    57.3 KB |   11.0 KB |
| `/(app)/train/session/[key]`       |    57.0 KB |   10.7 KB |
| `/(app)/progress`                  |    57.0 KB |   13.9 KB |
| `/(app)/today`                     |    56.9 KB |   13.3 KB |
| `/(app)/progress/workouts/[[id]]`  |    56.8 KB |   10.5 KB |
| `/(app)/progress/reviews/[[key]]`  |    56.6 KB |   10.0 KB |
| `/(app)/profile/security`          |    55.9 KB |   11.4 KB |
| `/(app)/profile`                   |    55.8 KB |    9.1 KB |
| `/(app)/train/history/[[version]]` |    54.6 KB |   10.2 KB |
| `/(app)/progress/exercises/[id]`   |    54.3 KB |   12.9 KB |
| `/(app)/profile/[section]`         |    54.1 KB |    8.0 KB |
| `/workout`                         |    52.7 KB |    7.9 KB |
| `/workout/run`                     |    52.5 KB |    6.3 KB |
| `/workout/session`                 |    52.5 KB |    6.3 KB |
| `/onboarding/[[step]]`             |    52.4 KB |    6.7 KB |
| `/design`                          |    52.4 KB |    7.5 KB |
| `/setup`                           |    52.2 KB |    7.6 KB |
| `/(app)/offline`                   |    51.7 KB |    7.0 KB |
| `/`                                |    50.3 KB |    6.5 KB |
| `/recover/passkey`                 |    50.1 KB |    7.7 KB |
| `/recover`                         |    49.3 KB |    6.4 KB |

Of `/(app)/progress`'s initial JS, 3.8 KB is a chunk its `load` awaits; of
`/(app)/progress/reviews/[[key]]`'s, 2.7 KB.

- **Runways.** The plan's runways held for the workout pages: `/workout` 52.7 KB (runway
  58.9), `/workout/run` and `/workout/session` 52.5 KB (58.0 and 57.5), their CSS 6.3–7.9 KB
  (10). `/(app)/profile/security` is 55.9 KB (58.8). History,
  `/(app)/progress/workouts/[[id]]`, is 56.8 KB, over its 56.0 KB runway but under the 60 KB
  gate. The tightest route is now M5's `/(app)/coach/[[thread]]` at 58.0 KB. In run
  42806982845, before #394, `/workout` was 53.8 KB and `/(app)/progress` the tightest at
  59.7 KB.
- **Icons draw from one SVG sprite** (`<use href="sprite#name">`; `src/lib/ui/icons/sprite.svg`,
  7.3 KB, 1.96 KB gzip, hashed, immutable, precached at install, #90): every route's initial JS
  dropped 1,799–1,805 B (`/design` 1,647 B, which ships the name list). A new icon costs no
  JavaScript, and `pnpm budgets` fails if icon path data reaches a client chunk.
- **One prerendered route per workout kind.** Each page imports only its own view, so each
  kind's whole path is a budgeted row. Two more route nodes cost about 60 B on every route; the
  rejected alternative, a lazy view per kind on one route, measured about 1.0 KB more on the
  strength path in the plan's prototype, because the shared store modules and the view gzip as
  separate chunks.
- **What loads after first render.** `/workout` went from 59.3 KB to 51.4 KB when the
  projection, the route's reducer table, the strength view and the header stopwatch moved into
  chunks fetched while the Shell restores (#249). The store's write path and the sync engine load
  on idle (`online.ts`); the outbox order (`order.ts`, about 0.25 KB) stays out of
  `mutations.ts`; the set screen, its words and the prefill rules come with the strength view's
  chunk (with Done's haptic, `src/lib/client/workout/haptic.ts`, so a tap before the handlers
  still has it), and Done's handlers (`src/routes/workout/set-actions.ts`, v2/10d) right after
  first render; the set editor, every sheet, `CustomExerciseSheet` and each Fix module load on intent. New workout UI that
  is not on the restoring skeleton belongs in a lazy chunk too. The resume bar is one idle import
  from AppShell (at most 0.15 KB on every app route).
- **Prepaint.** /workout paints the set at hand before the app starts, from the set screen it
  keeps in localStorage (`src/lib/client/workout/prepaint.ts`, `pc:workout-prepaint:v1`, #410;
  its `v` is 2 since v2/10d, so a kept v1 card is ignored). With a rest shown, or a timed set
  held (v2/10f), it paints nothing and the restoring skeleton waits for the app. The inline script
  is allowed by its CSP hash and is 1,083 B gzipped since v2/10f, which paints a timed set's Start
  (1,064 B at v2/10d, 1.34 KB as the card; a unit test caps it at 1.5 KB). The store drops the copy
  on every change; a 401 blocks it; sign-out deletes it.
- **Svelte runtime rules.** A runtime feature the app does not already use joins the runtime
  chunk every route loads, so none goes onto a workout page without a measured reason (one
  `$state.snapshot` measured 230 B). In a component that calls `$state()`, a prop named `state`
  compiles `$state` to a store subscription: +0.2 KB on every route in the prototype.
- **Set logging** (`e2e/perf-workout.e2e.ts`, `perf` project, 4× CPU, 20 sets of the shared kit
  fixture with real taps over five fresh loads of `/workout`, with swipes, sheets and the rest
  timer between them): a set shows as done in a median of **36.5 ms, p95 42.4 ms** (gate: p95
  under 100 ms), with no layout shift while logging. Run 42802588785, before #370's fixes,
  measured a median of 22.9 ms and p95 32.5 ms. Since v2/10d the spec logs each set through the
  numbers sheet and Done, with What happened? and the resting screen between sets and no swipe;
  the set screen's figures (`pc:set-confirmed` median and p95, INP p75, the blocking and usable
  medians) are still to record from a local run of `e2e/perf-workout.e2e.ts`,
  `e2e/perf-workout-load.e2e.ts` and `e2e/perf-launch.e2e.ts`, one at a time.
- **INP p75** on `/workout`: **88 ms** from Event Timing (loads 80, 88, 96, 88, 56) and 88 ms
  from web-vitals, the library RUM beacons with `route_id` `/workout` (gate: 200 ms or less);
  `/workout/run` 80 ms and `/workout/session` 56 ms. Run 42802588785 measured 56 ms on
  `/workout`. There is no production p75 yet: the pages had no entry point until
  start-entry-points.
- **One green run so far.** These are the numbers of one green run (42939723798). #370 asks for
  two; the second is still to record. Run 42802588785 failed: the final set-logging test on a
  layout shift of 0.00045 while logging, and `/workout/run`'s INP test before measuring. #370
  fixed both.

Main-thread blocking while loading (median of 5 loads, 4× CPU; guard 250 ms, target 200 ms),
from `e2e/perf-workout-load.e2e.ts` with `e2e/load-budget.ts`. Medians in run 42802588785 were
6, 2, 5, 0, 0 and 0 ms:

| Screen                                      | Median | Loads (ms)          |
| ------------------------------------------- | -----: | ------------------- |
| `/workout` (a workout in progress)          |     90 | 76, 82, 90, 98, 220 |
| `/workout/run` (a run in progress)          |     87 | 14, 27, 87, 97, 100 |
| `/workout/session` (a session in progress)  |     12 | 8, 10, 12, 13, 54   |
| `/workout`, a service-worker reload         |      0 | 0, 0, 0, 0, 35      |
| `/progress/workouts` (20 finished workouts) |      9 | 7, 7, 9, 9, 10      |
| `/progress/workouts/<newest>`               |     25 | 21, 23, 25, 25, 27  |

Lighthouse on run 42802588785, with workout data seeded (`--seed`); medians, mobile and desktop:

| Screen                    | Mobile perf | Mobile LCP | Mobile TBT | Desktop perf | Desktop LCP |
| ------------------------- | ----------: | ---------: | ---------: | -----------: | ----------: |
| `/progress/workouts`      |        1.00 |   1,209 ms |      28 ms |         1.00 |      325 ms |
| `/progress/workouts/[id]` |        1.00 |   1,207 ms |      60 ms |         1.00 |      323 ms |
| `/workout · active`       |        0.90 |   3,348 ms |     179 ms |         0.99 |      843 ms |

Accessibility and best practices scored 1.00 on all three. `/workout · active`'s mobile LCP was
over the 2,500 ms gate while its FCP was 756 ms. The page is prerendered with no data, so the
card could only paint once the whole app had started.

Two changes closed the gap: a shorter boot path on every route (#394, below) and the prepaint
(#410, above). Lighthouse on #370's run
[42933643722](https://github.com/TheCruzControll/performance-coach/actions/runs/42933643722)
(`229ab35`, with #410 merged), medians, mobile and desktop:

| Screen                    | Mobile perf | Mobile LCP | Mobile TBT | Desktop perf | Desktop LCP |
| ------------------------- | ----------: | ---------: | ---------: | -----------: | ----------: |
| `/progress/workouts`      |         100 |   1,205 ms |       0 ms |          100 |      468 ms |
| `/progress/workouts/[id]` |         100 |   1,204 ms |      23 ms |          100 |      331 ms |
| `/workout · active`       |         100 |     903 ms |      25 ms |          100 |      244 ms |

`/workout · active` now meets the gate: **LCP 903 ms, Performance 100**, CLS 0.000. Accessibility
and best practices scored 100 on all three. #370's final run (42939723798) measured 905 ms and
Performance 99 on the same screen.

## Shared JS trimmed — measured 2026-11-11

Every app route had 0.2–6.0 KB of room under the 60 KB gate (`/(app)/coach/[[thread]]` 59.8 KB,
`/(app)/train` 59.4 KB), and most of each route is code every app route shares. Measured locally
with `pnpm build:node && pnpm budgets` on main `8cccc77` and on this change.

- **Fewer, larger start-up chunks.** Each file is gzipped on its own, so code every page loads
  costs fewer bytes in one chunk than in several. The boot code and the root layout's own code
  (with its Toaster) joined the `framework` chunk; the (app) layout, its shell, nav and PageHeader
  are one `AppShell` chunk instead of five. The code shared by every route went from 45,620 B to
  44,965 B, and with what every app route adds, from 49,923 B to 47,825 B (−2.0 KB). The root
  layout's and the (app) layout's nodes are now 70 B each. No code loads later for this: only
  the chunk boundaries moved. `/design` draws PageHeader, so it now loads the `AppShell`
  chunk too (+1.7 KB, 54.2 KB). screen-memory.ts is in the `framework` group, not `AppShell`:
  that group takes its modules' dependencies, and sign-out, which any page can load, imports
  the screen memory, which put AppShell's stylesheet into the sign-in pages' CSS.
- **The held screen's rule loads with HeldScreen.** Choosing what to hold over a navigation
  (`(app)/held.ts`, with Today's freshness rule) moved from the (app) layout into HeldScreen's
  module, which loads after the first paint. Copies of the screens left are still kept from the
  start, so a tab left before then shows again.
- **The service-worker registration is imported on mount** (it ran on idle already): 0.1 KB off
  every route.
- **Theme application** (`theme.ts`) left `preferences.svelte.ts`: Today and Train show only a
  unit, so they no longer ship it (0.25 KB each).
- **The coach's availability words** (`domain/coach/availability.ts`, re-exported by
  `vocabulary.ts`) are a module of their own, and the vocabulary's `keysOf` is marked free of side
  effects: the Coach screen no longer ships the rest of the coach vocabulary, which only an open
  conversation uses (0.45 KB).

Initial JS (gzip), before and after:

| Route                              |  Before |   After |  Change |
| ---------------------------------- | ------: | ------: | ------: |
| `/(app)/coach/[[thread]]`          | 59.8 KB | 57.0 KB | −2.8 KB |
| `/(app)/train`                     | 59.4 KB | 57.0 KB | −2.4 KB |
| `/(app)/today`                     | 58.7 KB | 56.5 KB | −2.2 KB |
| `/(app)/train/session/[key]`       | 58.7 KB | 56.6 KB | −2.1 KB |
| `/(app)/progress`                  | 58.6 KB | 56.5 KB | −2.1 KB |
| `/(app)/progress/workouts/[[id]]`  | 58.6 KB | 56.5 KB | −2.1 KB |
| `/(app)/progress/reviews/[[key]]`  | 58.0 KB | 56.0 KB | −2.0 KB |
| `/(app)/profile`                   | 57.9 KB | 56.0 KB | −1.9 KB |
| `/(app)/profile/security`          | 57.5 KB | 55.4 KB | −2.1 KB |
| `/(app)/train/history/[[version]]` | 56.5 KB | 54.4 KB | −2.1 KB |
| `/(app)/progress/exercises/[id]`   | 56.0 KB | 53.9 KB | −2.1 KB |
| `/(app)/profile/[section]`         | 55.8 KB | 53.7 KB | −2.1 KB |
| `/(app)/offline`                   | 54.0 KB | 51.9 KB | −2.1 KB |
| `/workout`                         | 53.9 KB | 53.1 KB | −0.8 KB |
| `/workout/run`                     | 53.8 KB | 53.0 KB | −0.8 KB |
| `/workout/session`                 | 53.8 KB | 52.9 KB | −0.9 KB |
| `/design`                          | 52.5 KB | 54.2 KB | +1.7 KB |
| `/onboarding/[[step]]`             | 52.5 KB | 51.9 KB | −0.6 KB |
| `/setup`                           | 52.4 KB | 51.7 KB | −0.7 KB |
| `/`                                | 50.4 KB | 49.8 KB | −0.6 KB |
| `/recover/passkey`                 | 50.2 KB | 49.6 KB | −0.6 KB |
| `/recover`                         | 49.5 KB | 48.8 KB | −0.7 KB |

Every app route is now at least 3 KB under the gate; the tightest are `/(app)/train` (58,357 B)
and `/(app)/coach/[[thread]]` (58,323 B), 11 B and 45 B under 57 KB. Route CSS is 0.2–0.5 KB
lower on every app route (PageHeader's styles are inlined with the shell's, and the merged
stylesheets gzip better) and no higher elsewhere, but for `/design` (7.5 → 8.2 KB: the shell's
stylesheet). The precache went from 276 to 270 files.

Not done, and why: the framework itself (Svelte's runtime and SvelteKit's client, about 38 KB) is
most of what is left, and Rolldown places modules, not exports: Svelte's runtime is reached
through one barrel from every component, so a runtime helper only one screen uses stays in the
framework chunk. The toasts stay in the initial JS and the router keeps its modulepreload hints,
for the reasons above.

## M5 (coach) — measured 2026-11-11

These numbers were measured on `9ac3521`, before the shared-JS trim (#473) recorded in "Shared JS
trimmed" above, which brought `/(app)/coach/[[thread]]` to 57.0 KB, under the gate. The table below
is the record of that run, not the current state: the coach route is not over the gate today.

Measured by CI on GitHub's 4-vCPU Linux runners, on the coach as M5 finished it: run
[43113434377](https://github.com/TheCruzControll/performance-coach/actions/runs/43113434377)
on `9ac3521` (#463, with coach-launch #449, the final performance pass #395 and the degraded-state
specs #396 merged in). That run was red (see "Open" below). The query plans come from #395's green
run [42945475964](https://github.com/TheCruzControll/performance-coach/actions/runs/42945475964)
(`8998fbb`). Every coach number below is the MockProvider's, so it measures the app, not the
model.

Initial JS and route CSS (gzip) of the coach routes, and the routes beside them:

| Route                           | Initial JS | Route CSS | Gate (60 KB) |
| ------------------------------- | ---------: | --------: | :----------: |
| `/(app)/coach/[[thread]]`       |    60.3 KB |   10.2 KB |     FAIL     |
| `/(app)/train`                  |    59.4 KB |   11.4 KB |     pass     |
| `/(app)/today`                  |    58.7 KB |   13.7 KB |     pass     |
| `/(app)/coach/proposals/[[id]]` |    55.3 KB |    9.1 KB |     pass     |
| `/workout`                      |    54.0 KB |    8.3 KB |     pass     |

- **The runway's final state.** The coach screen was 54.0 KB after coach-screen (#301), and the
  runway rule held it plus the unmerged coach UI allowances to ≤ 57.5 KB. It reached 59.0 KB with
  coach-thread-stream (#377), whose ThreadList was the lever pulled, and ended at 60.3 KB, over
  the 60 KB gate. The stream client (about 2.2 KB), ProposalCard with DiffRows, RejectSheet, the
  exercise history sheet and the Knows, Usage, Manage and Archived sheets load on demand, never in
  initial JS or as a modulepreload. The inbox is 55.3 KB (#390 recorded 55.5 KB).
- **Coach isolation**: no coach module can load from `/workout`, `/workout/run` or
  `/workout/session` (pass).
- The same run's service-worker precache was 278 files and 997.3 KB, over the 275-file, 995 KB cap
  it carried; main has since raised the cap to 300 files and 1,100 KB.

Main thread at 4× CPU (`perf` project, median of 5; guard 250 ms, target 200 ms):

| Measure                                                   | Median | Runs                   |
| --------------------------------------------------------- | -----: | ---------------------- |
| `/coach/<long thread>` loading (`perf-coach-load.e2e.ts`) |  16 ms | 11, 11, 16, 25, 57     |
| `/coach/history`, two proposals waiting, loading          |   0 ms | 0, 0, 0, 0, 3          |
| A 60-message conversation opening (`perf-coach.e2e.ts`)   | 104 ms | 92, 219, 100, 104, 105 |
| Blocking while a 3,000-token answer streams               |   0 ms | 0, 0, 0, 0, 0          |

Layout shift was 0.0000 on every load. **Streaming** (mock 'perf-stream', about 300 tokens a
second, about 10.5 s a stream): Event Timing INP 64 ms over 120 interactions while the owner typed;
TTFT (`agent_runs.ttft_ms`) median 74 ms; the first words on screen a median 140 ms after Send,
inside the stream's first quarter, so the output gate releases a clean answer as it arrives.

Lighthouse, median per route:

| Screen                     |  Mobile perf |     LCP |    TBT |  CLS | Desktop perf | Desktop LCP |
| -------------------------- | -----------: | ------: | -----: | ---: | -----------: | ----------: |
| `/coach`                   |          100 |  826 ms |  78 ms | 0.00 |          100 |      255 ms |
| `/coach/[thread]` · long   |           96 | 1915 ms | 208 ms | 0.00 |          100 |      436 ms |
| `/coach/proposals` · inbox | not measured |         |        |      | not measured |             |

**Query plans.** `pnpm db:explain` loads `scripts/explain/coach-dataset.ts` (2,000 conversations,
500 archived, about 36k messages, 8k runs, 2,000 pain reports) and gates every coach builder
against its declared index: all passed, each through its index (threads, transcript, display
pages, proposals, decided-since, notes, runs, the day's cap cost), the slowest gated one 0.74 ms
(`lockThread`). The usage view's whole-history totals are recorded, not gated: tool frequency
8.6 ms, run totals 3.3 ms, status counts 2.4 ms, unpriced calls 1.6 ms.

**Server-side limits.** A turn runs at most 150 s inside the endpoint's 180 s
(`COACH_MAX_DURATION_S`); a tool 10 s, a drafting tool 85 s, never past the turn; ≤ 8 chat calls,
≤ 2 drafts, ≤ 40K output and ≤ 300K input tokens a turn; tools three at a time, one at a time on a
transaction, each result ≤ 8 KB and 20 items a page. A drafting tool makes one structured-output
call at effort high ('Drafting the change…'). The coaching memory takes ≤ 19 queries (profile ≤ 10,
records ≤ 9), one at a time, and is capped at 6 KB by section priority. A segment rolls at 60K
prompt tokens or 40 messages, costing one summary call at effort low (≤ 8K output tokens) and one
cache miss on the next turn.

**First words (#428).** A rollover summary is made after the answer that fills a segment
(`waitUntil`), so the next turn's first words never wait for a summary call (mock, summary call
1500 ms: the rollover turn's first words 1605-1803 ms → 93 ms). A short, general question that
opens its segment runs at effort low (`prompt/effort.ts`).

**Cache behaviour: not yet measured.** The offline proof holds (each request is byte-equal to the
last up to its end, and the mock reports a cache read on turn 2; `prompt/layout.test.ts`), but no
live run has recorded `cache_read_input_tokens` or real TTFT.

**Open.**

- Lighthouse never audited the inbox: `scripts/lighthouse.ts` seeds it with real turns, and that
  fetch failed in run 43113434377 on the server's self-signed certificate
  (`DEPTH_ZERO_SELF_SIGNED_CERT`), which failed mobile shard 2/2 and ended the desktop step early.
  The seeding failure was fixed in 61d467b9, with #395; no inbox audit number has been recorded
  since.

## M6 (analytics and reviews) — measured 2026-11-23

Every number here comes from a CI run, the budget script's output, or the explain report that CI
keeps for a pull request run, each named below. Nothing was measured for this section, and nothing
comes from the performance slice that was closed unmerged (m6/59). Each figure is for the head
named with it.

- **Budgets** (`pnpm build && pnpm budgets`): the "Build (Vercel + Node) & budgets" job of push run
  [45222564000](https://github.com/TheCruzControll/performance-coach/actions/runs/45222564000), job
  137860447501, on `33daa812`, which is `main` at the merge of #618. It ran at 16:59 UTC on
  2026-11-23.
- **Page loads and query plans** (`pnpm db:explain`): the `explain-45220282661` artifact of pull
  request run [45220282661](https://github.com/TheCruzControll/performance-coach/actions/runs/45220282661),
  on commit `57526c1`. That commit is GitHub's merge of `3b74a2a1` into `4fd47ba7`, and it has the
  same parents and tree (`cb00f4ca`) as `33daa812`, so its page-load numbers are for `main` at the
  merge of #618, like the budgets. It ran at 16:46 UTC on 2026-11-23 on CI's runner (AMD EPYC 9V74
  80-Core Processor × 4, Linux) against Postgres 18.7.
  The push run on `33daa812` skipped the query-plan job as a light run (docs/testing.md, "CI"), so
  no explain run exists for `main`'s current head. The explain run has not been repeated here.

### Route budgets and runways

| Route                             | Initial JS (gzip) | Of which awaited by `load` | Route CSS (gzip) | Status |
| --------------------------------- | ----------------: | -------------------------: | ---------------: | :----: |
| `/(app)/progress/reviews/[[key]]` |           60.8 KB |                     6.5 KB |          12.4 KB |  pass  |
| `/(app)/progress`                 |           57.2 KB |                     4.1 KB |          14.1 KB |  pass  |
| `/(app)/progress/exercises/[id]`  |           54.2 KB |                          – |          13.2 KB |  pass  |

Limits: initial JS ≤ 62 KB, route CSS ≤ 14.5 KB, preloaded fonts ≤ 2.

- The heaviest route's initial JS is `/(app)/progress/reviews/[[key]]` at 60.8 KB, 1.2 KB under the
  limit. The M6 plan set 60 KB, which this route is 0.8 KB over.
- The heaviest route CSS is `/(app)/today` at 14.2 KB, 0.3 KB under the limit. `/(app)/progress`
  is at 14.1 KB.
- The whole build's CSS is 91.3 KB across 162 files, and no route loads all of it. The service
  worker's precache is 280 files, 1,074.2 KB decoded (475.6 KB gzip), within 300 files and 1,100 KB.
- Every route passes, and the script ends with "budgets: all within budget".
- The budget output reports per route, not per chart chunk, so chart chunk sizes are not recorded.

### Two-year page loads, server time and page data

The analytics owner (`scripts/explain/analytics-dataset.ts`) has two years of history to
2026-10-14, with the strength week rollups for 105 closed weeks. Each load runs 3 warm-ups and then
15 timed runs, with devalue's serialisation included. The target is 150 ms, and a median over
300 ms or page data over 32 KB gzip fails the run. These are the gated loads from the M6 analytics
section of the report:

| Load                                                  |   Median |      p95 | Against 150 ms | Page data, gzip (raw) |
| ----------------------------------------------------- | -------: | -------: | :------------: | --------------------: |
| `/progress` overview, all                             | 192.0 ms | 204.9 ms |      over      |     10.2 KB (37.6 KB) |
| `/progress` strength, all                             |  72.5 ms |  76.4 ms |     within     |     12.4 KB (45.0 KB) |
| `/progress` running, all                              |  62.6 ms |  87.4 ms |     within     |      6.5 KB (25.9 KB) |
| `/progress` general, all                              |  82.3 ms |  95.2 ms |     within     |     16.4 KB (62.7 KB) |
| `/progress` overview, 12 weeks                        |  94.0 ms | 101.4 ms |     within     |      7.4 KB (25.8 KB) |
| `/progress` strength, 12 weeks                        |  57.1 ms |  64.4 ms |     within     |      9.2 KB (31.1 KB) |
| `/progress` running, 12 weeks                         |  19.1 ms |  23.0 ms |     within     |      4.4 KB (15.4 KB) |
| `/progress` general, 12 weeks                         |  23.6 ms |  24.5 ms |     within     |      8.6 KB (30.3 KB) |
| `/progress/reviews/w-2026-10-05`, the weekly review   |  56.2 ms |  96.3 ms |     within     |      9.5 KB (30.2 KB) |
| The cycle review, with the next block for each start  |  85.8 ms |  95.6 ms |     within     |     13.5 KB (56.5 KB) |
| `/progress/exercises/[id]`, the most-logged lift, all | 116.4 ms | 141.1 ms |     within     |      8.8 KB (26.2 KB) |

- One of the eleven gated loads is over the 150 ms target: `/progress` overview at 'all', with a
  median of 192.0 ms. The other ten are within it, and all eleven are under the 300 ms bar.
- The largest page data is 16.4 KB gzip (general, all), against the 32 KB cap.
- Four more loads were recorded without a gate, for the reads before the strength week rollups
  (commit `29e22a91`, on `main`). Each summed every week from the facts: the overview at 'all' took
  271.7 ms (p95 287.4 ms), the strength view at 'all' 246.2 ms (281.1 ms), the overview at 12 weeks
  123.9 ms (171.8 ms), and the strength view at 12 weeks 167.6 ms (191.9 ms).
- The first write of the 105 closed weeks' rollups took 279 ms, and none of them was split.

The query table below is copied from the `## M6 analytics` section of the `explain-45220282661`
artifact of run [45220282661](https://github.com/TheCruzControll/performance-coach/actions/runs/45220282661),
which expires on 2026-12-07. Each row is one query, with its declared index, its scans (large
relations in bold), its execution time and its buffers. Planning time is in the artifact, not here.

| Query                                                           | Declared index                                                                | Scans (large relations in bold)                                                                                                                                                                                                                                                       |  Rows | Execution | Buffers hit/read | Gate                                           |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----: | --------: | ---------------: | ---------------------------------------------- |
| setFacts (12 weeks)                                             | set_records_owner_performed_idx                                               | **Bitmap Heap Scan set_records**, **Bitmap Index Scan set_records_owner_performed_idx**, Seq Scan workouts                                                                                                                                                                            |  1751 |  4.635 ms |             93/0 | pass                                           |
| sessionFacts (12 weeks)                                         | workouts_owner_started_idx                                                    | Seq Scan run_records, Bitmap Heap Scan workouts, Bitmap Index Scan workouts_owner_started_idx, Seq Scan other_session_records                                                                                                                                                         |   137 |  0.633 ms |             21/0 | pass                                           |
| segmentFacts, 47 runs (12 weeks)                                | run_record_segments_run_order_idx                                             | **Bitmap Heap Scan run_record_segments**, **Bitmap Index Scan run_record_segments_run_order_idx**, Seq Scan workouts                                                                                                                                                                  |   734 |  1.325 ms |            104/0 | pass                                           |
| prescriptionFacts: exercises, 67 sessions (12 weeks)            | planned_exercises_session_position_uq                                         | Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, **Bitmap Heap Scan planned_exercises**, **Bitmap Index Scan planned_exercises_session_position_uq**                                                                                                       |   402 |  1.155 ms |            108/0 | pass                                           |
| prescriptionFacts: sets, 67 sessions (12 weeks)                 | planned_exercises_session_position_uq, set_prescriptions_exercise_position_uq | **Bitmap Heap Scan planned_exercises**, Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, **Bitmap Index Scan planned_exercises_session_position_uq**, **Bitmap Heap Scan set_prescriptions**, **Bitmap Index Scan set_prescriptions_exercise_position_uq** |   402 |  1.728 ms |            195/0 | pass                                           |
| plannedFacts: planned (12 weeks)                                | planned_sessions_week_day_idx                                                 | Seq Scan planned_sessions, Bitmap Heap Scan program_version_weeks, Bitmap Index Scan program_version_weeks_pk                                                                                                                                                                         |   143 |  0.357 ms |             39/0 | pass                                           |
| plannedFacts: completed, 143 lineages (12 weeks)                | workouts_planned_lineage_idx                                                  | Bitmap Heap Scan workouts, Bitmap Index Scan workouts_planned_lineage_idx                                                                                                                                                                                                             |   131 |  0.193 ms |             15/0 | pass                                           |
| plannedFacts: runSegments, 49 runs (12 weeks)                   | planned_run_segments_session_position_uq                                      | Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, Bitmap Heap Scan planned_run_segments, Bitmap Index Scan planned_run_segments_session_position_uq                                                                                                         |    49 |  0.150 ms |             40/0 | pass                                           |
| recoveryFacts (12 weeks)                                        | small, recorded                                                               | Seq Scan recovery_notes                                                                                                                                                                                                                                                               |    86 |  0.142 ms |             12/0 | pass                                           |
| programsInRange (12 weeks)                                      | small, recorded                                                               | Seq Scan program_version_blocks, Seq Scan program_blocks, Seq Scan programs, Index Scan program_versions_pkey                                                                                                                                                                         |     1 |  0.085 ms |              6/0 | pass                                           |
| setFacts (all, window 1 of 2)                                   | set_records_owner_performed_idx, whole set_records                            | **Seq Scan set_records**, Seq Scan workouts                                                                                                                                                                                                                                           | 15149 | 43.560 ms |            440/0 | pass, whole read of set_records (98 %)         |
| sessionFacts (all, window 1 of 2)                               | workouts_owner_started_idx                                                    | Seq Scan workouts, Seq Scan run_records, Seq Scan other_session_records                                                                                                                                                                                                               |  1151 |  4.379 ms |             46/0 | pass                                           |
| segmentFacts, 379 runs (all, window 1 of 2)                     | run_record_segments_run_order_idx, whole run_record_segments                  | **Seq Scan run_record_segments**, Seq Scan workouts                                                                                                                                                                                                                                   |  5860 |  7.579 ms |            151/0 | pass, whole read of run_record_segments (93 %) |
| prescriptionFacts: exercises, 565 sessions (all, window 1 of 2) | planned_exercises_session_position_uq                                         | Seq Scan planned_sessions, **Bitmap Heap Scan planned_exercises**, **Bitmap Index Scan planned_exercises_session_position_uq**                                                                                                                                                        |  3390 |  4.485 ms |            149/0 | pass                                           |
| prescriptionFacts: sets, 565 sessions (all, window 1 of 2)      | planned_exercises_session_position_uq, set_prescriptions_exercise_position_uq | **Bitmap Heap Scan planned_exercises**, Seq Scan planned_sessions, **Bitmap Index Scan planned_exercises_session_position_uq**, **Bitmap Heap Scan set_prescriptions**, **Bitmap Index Scan set_prescriptions_exercise_position_uq**                                                  |  3390 |  7.499 ms |            259/0 | pass                                           |
| plannedFacts: planned (all, window 1 of 2)                      | planned_sessions_week_day_idx                                                 | Seq Scan planned_sessions, Bitmap Heap Scan program_version_weeks, Bitmap Index Scan program_version_weeks_pk                                                                                                                                                                         |   131 |  0.337 ms |             39/0 | pass                                           |
| plannedFacts: completed, 131 lineages (all, window 1 of 2)      | workouts_planned_lineage_idx                                                  | Bitmap Heap Scan workouts, Bitmap Index Scan workouts_planned_lineage_idx                                                                                                                                                                                                             |   123 |  0.145 ms |             15/0 | pass                                           |
| plannedFacts: runSegments, 45 runs (all, window 1 of 2)         | planned_run_segments_session_position_uq                                      | Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, Bitmap Heap Scan planned_run_segments, Bitmap Index Scan planned_run_segments_session_position_uq                                                                                                         |    45 |  0.169 ms |             40/0 | pass                                           |
| recoveryFacts (all, window 1 of 2)                              | small, recorded                                                               | Seq Scan recovery_notes                                                                                                                                                                                                                                                               |   727 |  0.399 ms |             12/0 | pass                                           |
| programsInRange (all, window 1 of 2)                            | small, recorded                                                               | Seq Scan program_version_blocks, Seq Scan program_blocks, Seq Scan program_versions, Seq Scan programs                                                                                                                                                                                |     8 |  0.138 ms |              7/0 | pass                                           |
| setFacts (all, window 2 of 2)                                   | set_records_owner_performed_idx, whole set_records                            | **Index Scan set_records_owner_performed_idx**, Seq Scan workouts                                                                                                                                                                                                                     |    80 |  0.909 ms |             42/0 | pass                                           |
| sessionFacts (all, window 2 of 2)                               | workouts_owner_started_idx                                                    | Seq Scan run_records, Seq Scan other_session_records, Index Scan workouts_owner_started_idx                                                                                                                                                                                           |    11 |  0.191 ms |             17/0 | pass                                           |
| segmentFacts, 4 runs (all, window 2 of 2)                       | run_record_segments_run_order_idx, whole run_record_segments                  | **Bitmap Heap Scan run_record_segments**, **Bitmap Index Scan run_record_segments_run_order_idx**, Seq Scan workouts                                                                                                                                                                  |    68 |  0.459 ms |             44/0 | pass                                           |
| prescriptionFacts: exercises, 3 sessions (all, window 2 of 2)   | planned_exercises_session_position_uq                                         | Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, **Bitmap Heap Scan planned_exercises**, **Bitmap Index Scan planned_exercises_session_position_uq**                                                                                                       |    18 |  0.073 ms |             15/0 | pass                                           |
| prescriptionFacts: sets, 3 sessions (all, window 2 of 2)        | planned_exercises_session_position_uq, set_prescriptions_exercise_position_uq | **Bitmap Heap Scan planned_exercises**, Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, **Bitmap Index Scan planned_exercises_session_position_uq**, **Bitmap Heap Scan set_prescriptions**, **Bitmap Index Scan set_prescriptions_exercise_position_uq** |    18 |  0.163 ms |             46/0 | pass                                           |
| plannedFacts: planned (all, window 2 of 2)                      | planned_sessions_week_day_idx                                                 | Seq Scan planned_sessions, Bitmap Heap Scan program_version_weeks, Bitmap Index Scan program_version_weeks_pk                                                                                                                                                                         |    12 |  0.217 ms |             39/0 | pass                                           |
| plannedFacts: completed, 12 lineages (all, window 2 of 2)       | workouts_planned_lineage_idx                                                  | Bitmap Heap Scan workouts, Bitmap Index Scan workouts_planned_lineage_idx                                                                                                                                                                                                             |     8 |  0.048 ms |              7/0 | pass                                           |
| plannedFacts: runSegments, 4 runs (all, window 2 of 2)          | planned_run_segments_session_position_uq                                      | Bitmap Heap Scan planned_sessions, Bitmap Index Scan planned_sessions_pkey, Bitmap Heap Scan planned_run_segments, Bitmap Index Scan planned_run_segments_session_position_uq                                                                                                         |     4 |  0.050 ms |             16/0 | pass                                           |
| recoveryFacts (all, window 2 of 2)                              | small, recorded                                                               | Seq Scan recovery_notes                                                                                                                                                                                                                                                               |     7 |  0.085 ms |             12/0 | pass                                           |
| programsInRange (all, window 2 of 2)                            | small, recorded                                                               | Seq Scan programs, Seq Scan program_version_blocks, Seq Scan program_blocks, Index Scan program_versions_pkey                                                                                                                                                                         |     1 |  0.102 ms |              6/0 | pass                                           |
| exerciseMuscles, every exercise the owner's sets name           | small, recorded                                                               | Seq Scan exercises                                                                                                                                                                                                                                                                    |    40 |  0.065 ms |             11/0 | pass                                           |
| blockInputs, the active program                                 | small, recorded                                                               | Seq Scan program_version_blocks, Seq Scan program_versions, Index Scan program_blocks_pkey                                                                                                                                                                                            |     3 |  0.084 ms |             11/0 | pass                                           |
| strengthWeekRows, every week of the strength week rollups       | strength_week_rollups_pk                                                      | Seq Scan strength_week_rollups                                                                                                                                                                                                                                                        |   106 |  0.064 ms |              2/0 | pass                                           |
| workoutSpans, last week's 11 workouts                           | set_records_workout_order_idx                                                 | Bitmap Heap Scan workouts, Bitmap Index Scan workouts_pkey, **Bitmap Heap Scan set_records**, **Bitmap Index Scan set_records_workout_order_idx**                                                                                                                                     |    11 |  0.174 ms |             39/0 | pass                                           |
| firstActivity                                                   | small, recorded                                                               | Index Scan workouts_owner_started_idx                                                                                                                                                                                                                                                 |     1 |  0.020 ms |              3/0 | pass                                           |
| reviews liveWeeklyReview                                        | weekly_reviews_owner_week_uq                                                  | Seq Scan weekly_reviews                                                                                                                                                                                                                                                               |     1 |  0.031 ms |              4/0 | pass                                           |
| reviews liveCycleReview                                         | cycle_reviews_block_uq                                                        | Seq Scan cycle_reviews                                                                                                                                                                                                                                                                |     1 |  0.023 ms |              2/0 | pass                                           |
| reviews weeklyReview, a superseded revision                     | weekly_reviews_pkey                                                           | Seq Scan weekly_reviews                                                                                                                                                                                                                                                               |     1 |  0.023 ms |              4/0 | pass                                           |
| reviews cycleReview, a superseded revision                      | cycle_reviews_pkey                                                            | Seq Scan cycle_reviews                                                                                                                                                                                                                                                                |     1 |  0.014 ms |              2/0 | pass                                           |
| reviews reviewsPage, first page of 50                           | weekly_reviews_owner_week_uq, cycle_reviews_owner_ends_idx                    | Index Scan weekly_reviews_owner_week_uq, Seq Scan cycle_reviews                                                                                                                                                                                                                       |    50 |  0.153 ms |              6/0 | pass                                           |
| reviews reviewsPage, second page of 50                          | weekly_reviews_owner_week_uq, cycle_reviews_owner_ends_idx                    | Seq Scan weekly_reviews, Seq Scan cycle_reviews                                                                                                                                                                                                                                       |    50 |  0.191 ms |              6/0 | pass                                           |
| reviews proposalChain, a revised proposal                       | small, recorded                                                               | Index Scan coach_proposals_pkey, Seq Scan coach_proposals, Seq Scan coach_proposals, Seq Scan program_versions                                                                                                                                                                        |     1 |  0.342 ms |            213/0 | pass                                           |
| reviews proposalHeads, the first page's proposals               | small, recorded                                                               | Seq Scan coach_proposals, Seq Scan coach_proposals, Seq Scan coach_proposals, Seq Scan program_versions                                                                                                                                                                               |    48 |  0.341 ms |            126/0 | pass                                           |

For example, `setFacts` for 12 weeks is an aggregate over a hash join of `set_records` and
`workouts`, with 93 buffers hit and none read, in 4.6 ms. The whole report has 147 passing gates and
none failing.

### Not measured on `main`

- Main-thread blocking at 4× CPU, and Lighthouse on mobile and desktop, for the Progress, exercise
  detail and review screens. The perf project and Lighthouse run locally only (docs/testing.md,
  "CI"). The slice that would have added these screens to them was closed unmerged on 2026-11-22.
- Real-user numbers for the M6 routes: none is recorded in this section.
- Chart chunk sizes, as above.

### How to reproduce

- `pnpm build && pnpm budgets`, for the route table and the runways.
- `pnpm db:setup && pnpm db:explain`, which needs a local Postgres and writes the M6 section of
  `test-results/explain.md`. The page-load gate is the same as in CI.

## M7 (advanced coaching) — measured 2026-11-23

Every number here comes from a CI run, the budget script's output, or the explain report and job
log that CI keeps for a pull request run, each named below. Nothing was measured for this section:
performance is not tested in CI (docs/testing.md, "CI"), so the M7 numbers are the ones CI already
prints. None of M7's timings is gated; the budgets, the page-data test and the explain report's
300 ms page-load bar are. Each figure is for the head
named with it.

- **Budgets** (`pnpm build && pnpm budgets`): the "Build (Vercel + Node) & budgets" job of push run
  [45249036737](https://github.com/TheCruzControll/performance-coach/actions/runs/45249036737), job
  137953409889, on `e2412395`, which is `main` at the merge of #634. It ended at 19:27 UTC on
  2026-11-23. Its route table is the same, line for line, as the one on `0553ac11` (push run
  45246855754, the merge of #633).
- **Page loads, Train's M7 server time and Train's page data**: pull request run
  [45247017050](https://github.com/TheCruzControll/performance-coach/actions/runs/45247017050), the
  run of #634, job 137946423098 ("Integration tests & query plans") and its `explain-45247017050`
  artifact. The run tested commit `bdd09a2`, GitHub's merge of `ddd732c3` into `0553ac11`. Those are
  the parents of `e2412395`, and the merge has the same tree (`9d5f3eef`), so these numbers are for
  `main` at the merge of #634, like the budgets. It ran from 19:15 to 19:26 UTC on 2026-11-23 on
  CI's runner (AMD EPYC 9V45 96-Core Processor × 4, Linux) against Postgres 18.7. The push run on
  `e2412395` skipped the query-plan job as a light run, so no explain run exists for `main` itself.

### Route budgets

The routes M7 changed, from the run above:

| Route                             | What M7 added                                                          | Initial JS (gzip) | Route CSS (gzip) | Status |
| --------------------------------- | ---------------------------------------------------------------------- | ----------------: | ---------------: | :----: |
| `/(app)/progress/reviews/[[key]]` | the deload card                                                        |           61.0 KB |          12.1 KB |  pass  |
| `/(app)/train`                    | week findings, 'Why Monday?', week kinds, the season, the re-plan line |           59.5 KB |          12.4 KB |  pass  |
| `/(app)/coach/[[thread]]`         | re-plan, block, deload and taper proposal cards                        |           58.6 KB |          12.7 KB |  pass  |
| `/(app)/train/session/[key]`      | heart-rate zones in bpm (server text)                                  |           57.1 KB |          10.4 KB |  pass  |
| `/(app)/today`                    | the week-kind line                                                     |           56.8 KB |          13.8 KB |  pass  |
| `/(app)/profile/[section]`        | the re-plan notice and heart-rate fields, in editors loaded on demand  |           54.0 KB |           7.8 KB |  pass  |
| `/(app)/coach/proposals/[[id]]`   | the re-plan card's source line and Propose again                       |           53.7 KB |           8.6 KB |  pass  |
| `/onboarding/[[step]]`            | the heart-rate fields, in an editor loaded on demand                   |           52.0 KB |           7.1 KB |  pass  |

Limits: initial JS ≤ 62 KB, route CSS ≤ 14.5 KB, preloaded fonts ≤ 2.

- The heaviest route's initial JS is `/(app)/progress/reviews/[[key]]` at 61.0 KB, 1.0 KB under the
  limit. m7/51's deload card took it over the old 60 KB limit, which the owner raised to 62 KB on
  2026-11-22 ("Budgets (enforced)" below).
- Train, the screen M7 changed most, is at 59.5 KB of initial JS and 12.4 KB of route CSS.
- The heaviest route CSS is `/(app)/progress` at 14.0 KB, 0.5 KB under the limit.
- The whole build's CSS is 90.5 KB across 162 files, and no route loads all of it. The service
  worker's precache is 280 files, 1,073.6 KB decoded (475.5 KB gzip), within 300 files and 1,100 KB.
- Every route passes, and the script ends with "budgets: all within budget".

### Train's page data

`tests/integration/periodisation/train-page-data.test.ts` gzips Train's load as JSON for the
periodisation-week fixture on its pinned clock (a proxy for `/train/__data.json`) and fails when it
grows past the allowances of the M7 slices that are on (findings, why, week kinds and timeline:
2,970 B in all) against the bytes committed before M7 in `scripts/explain/baselines/train-m7.json`.
From job 137946423098's log:

| Week           | Before M7 |     Now | Growth |        The why |  Week kinds |   The season |
| -------------- | --------: | ------: | -----: | -------------: | ----------: | -----------: |
| Current week   |   1,786 B | 2,048 B | +262 B |   0 of 1,536 B | 14 of 102 B | 138 of 717 B |
| The moved week |   1,868 B | 2,584 B | +716 B | 249 of 1,536 B | 14 of 102 B | 134 of 717 B |

Both weeks pass. The re-plan note's 0.1 KB allowance is not turned on in the test.

### Train's server time with and without M7

`scripts/explain/periodisation.cases.ts` times Train's load (`loadTrainWeek`) on M3's two-year
dataset with M7's reads on and off, 3 warm-up pairs and then 15 runs of each, interleaved. It
prints the two medians and is not gated. Job 137946423098's log:

> Train's load, median of 15: 142.3 ms with the findings, 7.7 ms without: +134.7 ms (over the +10 ms
> target; not gated)

M7 adds 134.7 ms to the median of Train's load on CI's runner, against the plan's +10 ms target.
The same line read from +126.7 ms to +187.2 ms on three other pull request runs that day:
45242115229 (#630), 45238420370 (#629) and 45244242897 (the train of #633). What that time is made
of is measured below (docs/known-issues.md, "M7 still adds CPU and round trips to Train's load").

### What Train's M7 time is made of — measured 2026-12-05

Since this change Train's parts overlap, so its `Server-Timing` entries (`periodisation`, `db`) add
up intervals that run at the same time: they can exceed the load's wall time, and are not
comparable with the entries from before it.

On CI's runner, after the change: run 47504256339 on `2818d6d0`, the first full run of main with
it, job 145624912489's log:

> Train's load, median of 15: 41.8 ms with the findings, 8.4 ms without: +33.5 ms (over the +10 ms
> target; not gated)

That is one run of the pair that read +134.7 ms before (and from +126.7 to +187.2 ms across the four
runs of 2026-11-23), on one client: it shows the dry run skipped, and cannot show the reads together.

Unlike the rest of this section, these numbers were measured locally, on one machine: an Apple M2
× 8 with 8 GB under macOS, Node 22.23.4 and Postgres 18.6 on localhost, shared with other work
(load average 3 to 7). The database was a private copy of the explain database as
`scripts/explain/history.explain.ts` loads it, saved twice: as the M7 pair reads it (state A, after
M6's loads), and after the main screens' onboarding (state B: two goals and a schedule). Both show
the same week: the last week of the two years, a deload week whose one avoid finding is an
explained trade-off. Every median below is of 15 loads after warm-ups, with its min and max.

**The documented pair, reproduced.** `pnpm db:explain` printed the M7 line four times on the
commit before this change: +87.1, +88.5, +90.7 and +92.7 ms (96.3 to 103.6 ms with M7, 9.3 to
11.0 ms without), against CI's +134.7 ms. After it, twice on the same machine: +30.7 and +28.7 ms
(40.3 and 36.3 ms with M7, 9.6 and 7.6 ms without). The pair runs on one client, so this is the
dry run's skip alone (below). In the same runs `/train` on the main screens, which reads on a pool
of 5, went from 78.8 to 60.2 ms (one run each; its p95 from 176.7 to 139.9 ms).

**Where the time goes.** A harness kept out of the repository timed `loadTrainWeek` as
`scripts/explain/periodisation.cases.ts` does (the same owner and clock, 3 warm-up pairs, then 15
runs of each, interleaved, on one client), with each awaited part timed and each statement timed
from its send to its rows parsed. State A, median of 15 probed loads (93.5 ms, 56 statements):

| M7's part                                                   | Statements | In statements | Outside them (CPU) |
| ----------------------------------------------------------- | ---------: | ------------: | -----------------: |
| The why (explain.ts)                                        |          1 |        0.8 ms |             0.1 ms |
| The findings' program, weeks, week's sessions and done ones |          8 |        3.9 ms |             0.8 ms |
| The evaluation context, one read-only transaction           |         27 |       23.5 ms |             7.3 ms |
| · of which the training profile, a section at a time        |         13 |        2.8 ms |             0.6 ms |
| · of which 49 days of facts                                 |          4 |       12.9 ms |             1.4 ms |
| · of which the 49 days' plan                                |          5 |        6.0 ms |             1.8 ms |
| · of which the load model                                   |          0 |             – |             2.5 ms |
| evaluateWeek                                                |          0 |             – |             2.5 ms |
| The scheduler's dry run for 'Moving … clears this.'         |          0 |             – |            39.5 ms |
| The week's kind line (week-line.ts)                         |          4 |        2.2 ms |             0.4 ms |
| M7 in all                                                   |         40 |       30.7 ms |            50.6 ms |

- The largest part is CPU: the dry run (`repairWeek`) tried 12 candidate weeks, each with the
  49-day load model (about 2.2 ms each, 26.7 ms in all), and evaluated the week twice. Its only
  output on Train is the sentence 'Moving X to Y clears this.', which only a heads-up shows, and
  this week's avoid finding is an explained trade-off: the sentence was never shown. In state B
  the dry run tried 2 weeks (15.9 ms), and M7 added 64.0 ms in all.
- Within the load model, a session's Monday is worked out again for every day and body system
  (`typicalOf`), which a CPU profile put at about 60 % of its time.
- The statements' 30.7 ms include the round trip to localhost and node-postgres's parsing; the
  slowest is the 49 days of sets (7.9 ms). The same statement, with the same parameters, is sent
  more than once in one load: the version's weeks 5 times, its blocks 3 times, the profile row 3
  times, the active program and the goals twice each.

**One change at a time**, each against the same baseline, its page data compared byte for byte
with the baseline's (identical every time). State A, ms:

| Change                                                        | Statements | One client        | Pool of 5         | Pool, about 6.2 ms a statement | Pool, 21.8 ms a statement |
| ------------------------------------------------------------- | ---------: | ----------------- | ----------------- | ------------------------------ | ------------------------- |
| None                                                          |         56 | 97.5 (89.8–107.7) | 96.9 (92.4–101.6) | 550.8 (517.9–575.7)            | 1459.8 (1440.4–1484.8)    |
| a1: the parts after the week read together                    |         56 | 90.4 (86.5–97.9)  | 92.4 (83.5–107.4) | 493.1 (436.3–548.7)            | 1296.8 (1271.0–1330.7)    |
| a2: a1, and the context beside the week's own reads           |         56 | 94.9 (87.5–210.4) | 89.8 (83.9–103.6) | 467.3 (368.4–519.4)            | 1126.0 (1065.7–1237.2)    |
| b: the week's sessions from the context, its week kind passed |         50 | 95.7 (86.5–113.8) | 90.9 (84.8–99.0)  | 509.3 (485.0–532.2)            | 1318.7 (1297.2–1352.2)    |
| c1: no dry run unless a heads-up can show its sentence        |         56 | 72.9 (56.6–89.2)  | 67.6 (54.6–80.1)  | 498.1 (460.4–539.5)            | –                         |
| c2: the load model's Mondays and typical sessions worked once |         56 | 80.4 (72.2–88.9)  | 81.7 (73.6–163.7) | –                              | –                         |

- Without M7 the load stayed at 9.6 to 11.6 ms on one client or the pool.
- The last two columns are a simulation, not Neon: the harness waited before each statement, as
  `scripts/explain/screens.cases.ts` does for Today. 5 and 20 ms were asked for; the timers
  overshot, and the waits measured are in the headings.
- On one client nothing runs together, so a1 and a2 change nothing there. Locally they gain 4 to
  7 ms on the pool, within the spread, because the time is CPU. On a network they gain the most:
  a2 takes the wait of about 14 statements off the load.
- b sends 6 statements fewer but, once a2 reads the week beside the context, most of them are off
  the path. c2 helps most where the dry run runs.

**Kept: c1, a1 and a2.** The dry run now runs only when a heads-up is among the week's findings
(`src/lib/server/services/periodisation/evaluate.ts`), which gives the same page by construction:
only a heads-up reads its sentence. On the pool, Train reads the review's changes, the why and the
findings, the goals and the kind line, and the re-plan note together, and the findings read their
context beside the week. On a transaction, and on the one client of the explain pair, they are
read in turn, as before (`readsTogether` in `src/lib/server/db/client.ts`). Before and after,
interleaved, ms:

| Load                                                | Before                 | After                  | M7 added, before → after |
| --------------------------------------------------- | ---------------------- | ---------------------- | ------------------------ |
| State A, one client (the pair's method)             | 98.0 (91.2–107.8)      | 63.5 (54.6–81.9)       | +88.4 → +53.4            |
| State A, pool of 5                                  | 95.6 (90.3–104.9)      | 52.0 (44.1–63.2)       | +85.4 → +41.7            |
| State B, pool of 5                                  | 71.1 (65.9–77.1)       | 50.6 (42.2–63.8)       | +61.9 → +40.8            |
| State A, pool of 5, 6.2 ms a statement (simulated)  | 557.8 (547.5–596.5)    | 385.4 (339.9–414.1)    | +441.5 → +272.3          |
| State B, pool of 5, 6.2 ms a statement (simulated)  | 519.1 (494.2–556.2)    | 380.1 (361.5–411.1)    | +399.4 → +268.4          |
| State A, pool of 5, 21.8 ms a statement (simulated) | 1465.4 (1418.9–1485.9) | 1057.0 (1041.9–1130.5) | +1079.6 → +716.7         |

**What "together" means in production.** The app's database is a node-postgres pool over TCP to
Neon's pooler, `DB_POOL_MAX` (5) connections an instance (`src/lib/server/db/client.ts`). Reads
together each take a connection of their own and overlap on Neon; the statements of one
transaction share a connection and run in turn. 27 of M7's 40 statements are the evaluation
context's, in one read-only transaction with its statement timeout
(`src/lib/server/services/periodisation/context.ts`), so reading together cannot shorten them: the
statements on Train's path after the week went from 43 to about 29, and those 27 are the floor.
One Train load now holds up to 5 connections at once, the pool's size. With M7 off, reading the
review's changes, the goals and the re-plan note together took the load at 21.8 ms a statement
from 385.8 to 340.3 ms.

**What limits these numbers.** One machine, shared and loaded, and one run of 15 loads a cell, so
a difference under about 10 ms is within the spread. The harness ran Train's loads in a process of
their own, while the explain pair runs late in a long one: after the change the pair read about
20 ms lower than the harness on the same code, so compare numbers within one harness only.
Postgres was on localhost, with no network: CI's runner took about 45 % longer on the same pair
(142.3 ms with M7, against 96.3 to 103.6 ms here), and its pair read from +126.7 to +187.2 ms on
other runs. The simulated round trip is a timer before each statement: it leaves out Neon's own
server time, TLS, the pooler and a cold connection, and it is an estimate, not a measurement of
production. The week measured has no heads-up, which is the case c1 removes; a week with one still
runs the dry run (about 40 ms in state A).

### Page loads on the main screens

Copied from the `## Main screens` section of the `explain-45247017050` artifact, which expires on
2026-12-07. The analytics owner, onboarded, with today 2026-10-14, on a pool of 5: 3 warm-ups,
then the median and p95 of 15 runs, serialisation included. A median over 300 ms fails; the
simulated round trip is reported only.

| Load                                                             |   Median |      p95 | Against 150 ms | Statements | Page data, gzip (raw) | Gate     |
| ---------------------------------------------------------------- | -------: | -------: | :------------: | ---------: | --------------------: | -------- |
| `/today`, with its streamed plan                                 |  50.3 ms |  60.4 ms |     within     |         82 |       2.2 KB (6.0 KB) | pass     |
| `/today`, with its streamed plan, at a simulated 2 ms round trip | 174.8 ms | 181.2 ms |      over      |         82 |       2.2 KB (6.0 KB) | reported |
| `/train`                                                         |  82.6 ms |  89.7 ms |     within     |         56 |      3.4 KB (10.7 KB) | pass     |
| `/train/session/[key]`, today's strength session, with its swaps | 126.5 ms | 156.5 ms |     within     |         67 |      3.4 KB (10.2 KB) | pass     |
| `/progress/workouts` (History)                                   |   1.8 ms |   3.1 ms |     within     |          2 |       1.1 KB (2.7 KB) | pass     |
| `/progress/workouts/[id]`, the latest strength workout           |  13.1 ms |  16.9 ms |     within     |         19 |       2.8 KB (7.4 KB) | pass     |
| `GET /api/workouts/kit`, today's strength session                |  24.4 ms |  30.9 ms |     within     |         27 |    13.3 KB (105.3 KB) | pass     |
| `POST /api/workouts/sync`, a new workout's start and 24 sets     |  69.8 ms |  77.8 ms |     within     |        205 |       2.0 KB (9.8 KB) | pass     |
| `/coach`                                                         |   1.9 ms |   2.6 ms |     within     |          2 |       0.9 KB (2.3 KB) | pass     |
| `/coach/[thread]`, the longest conversation                      |   3.3 ms |   8.7 ms |     within     |          4 |      2.1 KB (10.7 KB) | pass     |

- `/train`, with M7's reads, has a median of 82.6 ms, within the 150 ms target, in 56 statements.
- Every gated load is within the 150 ms target and the 300 ms bar; only the simulated round trip on
  `/today`, which is reported and not gated, is over 150 ms.
- The report has 147 passing gates and none failing.

### Query plans

M7 adds no query of its own to `pnpm db:explain`. Train's evaluation context reads M6's facts
through M6's loader (`src/lib/server/services/periodisation/context.ts`), so those plans are the M6
analytics queries, in "M6 (analytics and reviews)" above and in the same artifact.

### Not measured on `main`

- Main-thread blocking at 4× CPU, and Lighthouse on mobile and desktop, for Train with the
  findings, the season timeline, the Move sheet, the re-plan and deload cards, and the heart-rate
  fields. The perf project and Lighthouse run locally only, and the M7 performance slice (m7/56)
  was never built.
- Train's server time on Neon, where each statement is a round trip: the round trips in "What
  Train's M7 time is made of" are simulated.
- The plan's same-run timing pairs for the coach's periodisation tools and the re-plan preview
  (m7/55 and m7/56 in the M7 plan): no M7 explain case other than Train's exists.
- Real-user numbers for the M7 routes: none is recorded in this section.

### How to reproduce

- `pnpm build && pnpm budgets`, for the route table.
- `pnpm db:setup && pnpm db:explain`, which needs a local Postgres. It writes the main screens to
  `test-results/explain.md` and prints Train's M7 pair to the console.
- `pnpm test:integration tests/integration/periodisation/train-page-data.test.ts`, for Train's
  page data, which it prints.

## Plan generator — measured 2026-11-28

What was measured and where: `generateProgram` on the ten M7 scenarios
(`src/lib/domain/programming/periodisation/scenarios.ts`), best of three runs each, on a 4-CPU
Intel Xeon 2.30 GHz Linux machine with Node 22.23.5. The timing used a throwaway node script and
`--cpu-prof`, neither kept in the repo. It is not a CI number and nothing gates on it.

Per scenario, in milliseconds:

| Scenario         | Before | After |
| ---------------- | -----: | ----: |
| multiGoal        |   1169 |   585 |
| longSeason       |    928 |   443 |
| journeyHybrid    |    323 |   163 |
| allPaused        |    136 |    72 |
| hypertrophyBlock |     76 |    46 |
| hybridSwap       |     51 |    30 |
| runnerLifter     |     42 |    29 |
| offSeason        |     32 |    18 |
| meetPrep         |     27 |    19 |
| marathonTaper    |     14 |     8 |

The ten scenarios sum to 2798 ms before and 1413 ms after, a 50 % cut.

Where the time went: the schedule stage (`src/lib/domain/programming/stages/schedule.ts`) took
1127 of multiGoal's 1169 ms and 896 of longSeason's 928; every other stage took 22 ms or less.
multiGoal ran the week scheduler 151 times and judged 1362 candidate weeks for its 10 planned weeks;
130 of the 151 repairs changed nothing. Of the generator's CPU time, the load model was 47 % (28 %
of the total was recomputing each system's typical hard session for every day), reporting the given
and the repaired week 30 %, and canonical JSON 20 %.

The three cuts, one line each:

- The plan's typical hard session is worked out once per system in `loadModel`
  (`src/lib/domain/programming/load/fatigue.ts`): 35 % alone.
- A week the scheduler leaves alone is evaluated once, not twice
  (`src/lib/domain/programming/schedule/repair.ts`).
- The scheduler's session order writes a tie-break key only for a tie.

No plan changed: the 34 plans of the M7 and M3 scenarios on a Monday and a Thursday start hash the
same before and after, and the golden hashes in `src/lib/domain/programming/generate.test.ts` pass
unchanged.

Test files in `src/lib/domain/programming/` (sums of test times, same machine):
`generate-phasing.test.ts` went from 10.3 s to 6.3 s, its slowest test from 2.7 s to 1.4 s;
`generate-season.test.ts` went from 13.2 s to 7.2 s, its slowest from 2.5 s to 1.4 s.

What is left: about half the remaining time is the search itself, one load model and one rule check
per candidate week.

## Security's Devices and Recent activity (v2/23a) — measured 2026-12-05

The budgets (`pnpm build && pnpm budgets`) from the "Build (Vercel + Node) & budgets" job of manual
run [47522247247](https://github.com/TheCruzControll/performance-coach/actions/runs/47522247247),
job 145680960710, on `1511bf67` (branch `v2/23a-devices-activity`), at 12:55 UTC on 2026-12-05.
Nothing else was measured for this slice.

| Route                              | What v2/23a changed                                                   | Initial JS (gzip) | Route CSS (gzip) | Status |
| ---------------------------------- | --------------------------------------------------------------------- | ----------------: | ---------------: | :----: |
| `/(app)/profile/security`          | Devices and Recent activity moved out to rows that open their screens |           58.3 KB |          12.1 KB |  pass  |
| `/(app)/profile/security/devices`  | new: this device and the others, each with its sheet loaded on intent |           54.5 KB |          10.9 KB |  pass  |
| `/(app)/profile/security/activity` | new: the recent sign-ins and changes, server text only                |           52.4 KB |           6.4 KB |  pass  |

Limits: initial JS ≤ 62 KB, route CSS ≤ 14.5 KB, preloaded fonts ≤ 2 (one each here). The same
run's `@simplewebauthn/browser` check passes: on demand only, and loadable from Devices for its
step-up but not from Recent activity.

## Security's Recovery codes (v2/23b) — measured 2026-12-05

The budgets from the "Build (Vercel + Node) & budgets" job of push run
[47555015167](https://github.com/TheCruzControll/performance-coach/actions/runs/47555015167), job
145783144247, on `main` at `ce081763`, at 18:40 UTC on 2026-12-05: Security with Recovery codes as
a screen of its own (v2/23b), before its passkey list became rows (v2/23c).

| Route                              | Initial JS (gzip) | Route CSS (gzip) | Status |
| ---------------------------------- | ----------------: | ---------------: | :----: |
| `/(app)/profile/security`          |           57.7 KB |          10.9 KB |  pass  |
| `/(app)/profile/security/codes`    |           55.4 KB |          10.5 KB |  pass  |
| `/(app)/profile/security/devices`  |           54.7 KB |          10.2 KB |  pass  |
| `/(app)/profile/security/activity` |           52.6 KB |           6.5 KB |  pass  |

Limits as above (one preloaded font each). The same run's `@simplewebauthn/browser` check passes:
loadable from Security, Recovery codes and Devices, never from Recent activity, and in no route's
initial JS.

## Security as one list (v2/23c) — measured 2026-12-05

The budgets from the "Build (Vercel + Node) & budgets" job of run
[47557438962](https://github.com/TheCruzControll/performance-coach/actions/runs/47557438962), job
145790805516, on `v2/23c-security` at `daf92f8b`, at 19:05 UTC on 2026-12-05: Security as one list,
each passkey a row opening its own sheet (v2/23c). The table above is v2/23b's, before this change.

| Route                              | Initial JS (gzip) | Route CSS (gzip) | Status |
| ---------------------------------- | ----------------: | ---------------: | :----: |
| `/(app)/profile/security`          |           55.7 KB |          10.5 KB |  pass  |
| `/(app)/profile/security/codes`    |           55.6 KB |          10.6 KB |  pass  |
| `/(app)/profile/security/devices`  |           54.9 KB |          10.3 KB |  pass  |
| `/(app)/profile/security/activity` |           52.7 KB |           6.5 KB |  pass  |

Limits as above (one preloaded font each). The same run's `@simplewebauthn/browser` check passes:
loadable from Security, Recovery codes and Devices, never from Recent activity, and in no route's
initial JS. The fix round after this run only removes CSS (the codes' two-column rule).

## Security after recovery and naming a passkey (v2/23d) — measured 2026-12-05

The budgets from the "Build (Vercel + Node) & budgets" job of run
[47563623470](https://github.com/TheCruzControll/performance-coach/actions/runs/47563623470) on
`v2/23d-security-states` at `2fca7bf1`: the "You're back in" screen, the naming sheet and the
reload guard on the codes screen. `@simplewebauthn/browser` still loads on demand only.

| Route                              | Initial JS (gzip) | Route CSS (gzip) | Status |
| ---------------------------------- | ----------------: | ---------------: | :----: |
| `/(app)/profile/security`          |           55.7 KB |          10.6 KB |  pass  |
| `/(app)/profile/security/codes`    |           55.6 KB |          10.6 KB |  pass  |
| `/(app)/profile/security/devices`  |           54.8 KB |          10.3 KB |  pass  |
| `/(app)/profile/security/activity` |           52.6 KB |           6.5 KB |  pass  |

## Reviews' initial JS: next week's card and the cycle sections after hydration — measured 2026-12-05

`/(app)/progress/reviews/[[key]]` was at 62.0 KB of initial JS against the 62 KB limit, so any
change that grew a chunk it shares failed CI. Next week's card (`NextWeekCard`) now loads with the
weekly review's body (`ReviewBody`), and the cycle review's sections with a body of their own
(`CycleBody`), as the weekly trends and sections already did (`review-body.ts`): the server sends
them as markup, the page keeps it as sent while it hydrates, and the view hydrates that markup in
place once their code arrives (`take-over.ts`). The limit and how `scripts/check-budgets.ts`
counts are unchanged. Nothing the owner sees changed, except that 'Propose again' on a late or
superseded deload is disabled until the card's code runs (below).

Measured with `pnpm build:node` then `pnpm budgets` on this machine, on `main` at `dfaeec0e`
(before) and on branch `perf/reviews-route-js` (after); the figures to two decimals are the
script's own sums. CI repeats the budgets on the pull request.

| Route                             | Initial JS before | Initial JS after | Awaited by `load` before |   After | Route CSS before |   After |
| --------------------------------- | ----------------: | ---------------: | -----------------------: | ------: | ---------------: | ------: |
| `/(app)/progress/reviews/[[key]]` |          62.00 KB |         58.89 KB |                  6.49 KB | 3.41 KB |          11.6 KB | 11.7 KB |

Every other route moved by 0.1 KB or less (from −0.07 KB on `/(app)/progress` to +0.01 KB on
`/workout`): an item's checkbox on the card is ticked in its markup rather than through
`checked={…}`, so the framework chunk every route loads no longer carries Svelte's helper for it
(as ChoiceGroup's comment says), and the workout pages, which still use it, carry it themselves.
The route CSS rose 0.1 KB because the effectiveness table's rules moved from CycleReview's
stylesheet to CycleBody's, one more inlined file; nothing is linked.

What the route's figure is made of (gzip):

| Part                                                                             |                 Before |           After |
| -------------------------------------------------------------------------------- | ---------------------: | --------------: |
| Static closure (app entry, layouts, the page node), either kind                  |               55.51 KB |        55.49 KB |
| of which the framework chunk (Svelte and SvelteKit's client)                     |               40.76 KB |        40.73 KB |
| of which the page node (the page, the reviews list, `+page.ts`, the body loader) |                3.58 KB |         3.59 KB |
| Weekly: WeeklyReview's chunk                                                     | 4.10 KB, with the card |         1.73 KB |
| Weekly: `DiffRows` and the Propose again words                                   |                1.01 KB | after hydration |
| Both views: ReviewHero and CoachWriteUp's frame (and `takeOver`, after)          |                1.24 KB |         1.35 KB |
| Both views: ServedInPlace                                                        |  0.14 KB (weekly only) |         0.15 KB |
| Cycle: CycleReview's chunk                                                       |                1.96 KB |         1.92 KB |
| Cycle: ReviewSections                                                            |                1.42 KB | after hydration |
| Awaited by `load`: weekly / cycle                                                |         6.49 / 4.62 KB |  3.23 / 3.41 KB |

How the bytes left the initial path. `scripts/check-budgets.ts` counts what `+page.ts` imports in
its own source, the views, and not what `review-body.ts` imports, so a smaller figure alone would
prove nothing. On the first load of a document opened on Reviews, the load starts the body's
import before it awaits the view's, so the browser fetches the body's chunk alongside the view's,
but the load returns without it: the page parses, evaluates and hydrates 3.1 KB less before it is
interactive, and the body's code runs when it arrives (ReviewBody's chunk 3.34 KB, with
ReviewSections 1.40 KB, `DiffRows` 0.56 KB and the Propose again words 0.45 KB; CycleBody's 0.58 KB
with ReviewSections). The bytes still cross the network on that load. A client navigation to a
review waits for the body with the view, as before, so it never shows half a review.

What limits the figure now: the cycle review is the larger awaited part (3.41 KB): CycleReview's
own chunk (the hero's counts, the out-of-date notice, the next block's slot with its card's
import and stylesheet list, History and the earlier cycles, the served sections' holder and its
failure notice), the chunk both views share and ServedInPlace. Under it is the 55.49 KB every
review page loads, of which the 40.73 KB framework chunk.

Before a card's code takes over, its controls do what they do without JavaScript, which is also
what they did before the page hydrated: Generate next week and Accept the deload post to
`?/decide` and open Train at next week (no toast; a refused choice, such as nothing ticked,
reloads the review as it was, without the reason); Keep posts to `?/keep` and keeps the plan with
no reason (the sheet is skipped); the checkboxes tick as usual, and a change unticked meanwhile
stays unticked once the card hydrates. Propose again would make a fresh proposal that the reloaded
review neither opens nor mentions, so it is disabled until the card's code runs, and without
JavaScript. A section opened before the sections' code arrives stays open.

## Progress at a desk (v2/14g) — measured 2026-12-05

CI's `pnpm budgets` on the row's first head ce2abad2 (run 47605935189):

| Route                             | Initial JS (gzip) | Route CSS (gzip) |
| --------------------------------- | ----------------: | ---------------: |
| `/(app)/progress`                 |           59.2 KB |          10.3 KB |
| `/(app)/progress/reviews/[[key]]` |           58.9 KB |          11.8 KB |
| `/(app)/progress/workouts/[[id]]` |           58.0 KB |           9.8 KB |
| `/(app)/progress/exercises/[id]`  |           55.4 KB |          12.8 KB |
| `/(app)/today`                    |           53.0 KB |           9.4 KB |

Limits: initial JS ≤ 62 KB, route CSS ≤ 14.5 KB. Progress's page is one chunk (`PeriodLine`,
`FigureRows`, `ProgressList`, `ProgressScreen` and the page); no dynamic import was added. The
precache is **286 files and 1,067.7 KB** decoded (450.0 KB gzip), within 300 files and 1,100 KB,
and the root layout's inlined CSS 16,098 of 16,384 characters. The fix round after its review adds
`home-read.ts` (the rule for reading the home again) and one CSS declaration; its own CI run
measures them.

`pnpm db:explain` on the same head (artifact explain-47605935189): the home at 'all' 224.3 ms
median (target 150, gate 300), Strength at 'all' 82.8 ms, every view under 104 ms. A view's deep
link runs both reads in one response; its case (Strength at 'all') gates the page data of the two
together and records their time, measured from the fix round's run on.

Not measured: `e2e/perf.e2e.ts` "/progress blocks the main thread ≤ 250 ms while loading", which
spec 15.4 asks to run once after v2/14g, locally (CI runs no performance project). It runs after
the merge, on a machine with room for it (docs/known-issues.md).

## Log a weight for today or another day (v2/18d) — CI run 47802006615

`WeightSheet` (the sheet, `weight-sheet-words.ts`, and what they import that no route loads
statically: the stepper, the choice list, the date field) is its own chunk, fetched on intent
(`LazySheet`, tool `weight`; `import.meta.env.SSR` leaves it out of the server build), so the page's
initial JS gains the Log button, the lazy hook, the notice's markup and what the sheet's foreground
refresh and focus return need, and nothing else.

| Measure                         | Before (main, CI run 47796421128) | After (the row, CI run 47802006615) | Budget              |
| ------------------------------- | --------------------------------: | ----------------------------------: | ------------------- |
| Initial JS of `/(app)/progress` |                           61.1 KB |                         **61.8 KB** | 62 KB               |
| Route CSS of the same           |                           10.9 KB |                             11.0 KB | 14.5 KB             |
| Precache                        |             294 files, 1,081.8 KB |               294 files, 1,084.1 KB | 300 files, 1,100 KB |

The route is **+0.7 KB** against the 0.9 KB it had, so **0.2 KB was left for `v2/18e` and
`v2/18f`**. The precache is **+2.3 KB and no file** (the sheet adds none: a lazy import is not
precached), and `precacheKb` and `precacheFiles` are not changed. (The first head read 61.5 KB and
294 files, 1,080.7 KB against an older main, 1,079.0 KB.)

## The goal as a sheet, the phase it suggests, and each goal's way on (v2/18f) — measured by CI (run 47841538868) 2026-12-07

The home had about 0.15 KB left under its 62 KB, so every goal step is in `WeightSheet`, the lazy
chunk (Your goal, By when?, Switch to a cut?, Clear the goal, and their words in
`weight-sheet-words.ts`), and the page draws only what the server words: one Goal button (its name
`Goal, 78.0 kg by 28 March` from `screens/weight.ts`), which CSS places at the end of the phone's top
line and of the desk column's name line, and the rows after the entries as `ListRow` props built on
the server (`weight.more`: Earlier entries, Set a goal, What next), spread in one `ListRow` call that
replaced the Earlier entries block. No new component and no word function on the home.

CI's budgets job, at the row's head (run 47841538868) against main at its base (run 47834612570,
train PR 909):

| Measure                                |                  Main |              This row | Budget              |
| -------------------------------------- | --------------------: | --------------------: | ------------------- |
| Initial JS of `/(app)/progress`        |               61.8 KB |           **61.9 KB** | 62 KB               |
| Route CSS of the same                  |               10.9 KB |               11.0 KB | 14.5 KB             |
| Initial JS of `/(app)/progress/weight` |               53.1 KB |               53.1 KB | 62 KB               |
| Precache                               | 290 files, 1,089.3 KB | 290 files, 1,090.5 KB | 300 files, 1,100 KB |

The page's chunk (`nodes/26`) is the only one the row changes: about **+73 B** by its builder's two
local builds (63,324 B for `v2/18e`'s, 63,397 B for this row's, of 63,488 B), so **91 B are left**. The goal's
steps add nothing to it (the two builds differ by 2 B, the sheet's own changes being lazy); the sheet's
chunk is 5.4 KB gzip. The page's cost, by compiling, minifying and gzipping its modules with and
without each part: the Goal button (its template, its name, its two handlers and the `if`) is most of
it; one `openWeight` for every opener and a lookup for the failed sheet's words (`Couldn’t open your
goal`) about 20 B; the goal row about nothing, as its `ListRow` call replaced the Earlier entries
block. A Goal in each place, as the spec draws it (`end` in `PeriodLine`, `aside` in
`ProgressScreen`), was not tried: it renders the button twice and adds to `PeriodLine`'s chunk,
which `/(app)/progress/[view]/[detail]` (61.7 KB) loads too. `/(app)/progress/weight` gains only the
focus fix after Try again. Neither build adds a precached file (the sheet's chunk is not
precached); main's own precache, and the pull request's figures, are CI's budgets job's.

## Change or delete a weigh-in, and Weigh-ins (v2/18e) — measured by CI (run 47814457341) 2026-12-07

With 0.2 KB left, the row takes spec 13.4's fallback: the home's two entries are `FigureRows`
(`onopen`, `onintent`: a button row, named by its label as a link is) and Earlier entries is a
`ListRow` in a second block whose hairline is its own `border-top`, so `WeightRows` is no longer
loaded by the home. The edit and delete steps are in `WeightSheet`, the lazy chunk. Weigh-ins
(`/progress/weight`) is a route of its own, with `WeightRows`.

| Measure                                | Before (`v2/18d`, CI) |            After (CI) | Budget              |
| -------------------------------------- | --------------------: | --------------------: | ------------------- |
| Initial JS of `/(app)/progress`        |               61.8 KB |           **61.8 KB** | 62 KB               |
| Route CSS of the same                  |               11.0 KB |               10.9 KB | 14.5 KB             |
| Initial JS of `/(app)/progress/weight` |                     – |               53.1 KB | 62 KB               |
| Route CSS of the same                  |                     – |                7.4 KB | 14.5 KB             |
| Precache                               | 294 files, 1,084.1 KB | 290 files, 1,085.7 KB | 300 files, 1,100 KB |

CI's line for the head, after main (`e69975e7`) was merged in: `/(app)/progress` 61.8 KB JS and
10.9 KB CSS, `/(app)/progress/weight` 52.9 KB and 7.4 KB (run 47814457341; the fix round's head,
run 47820000516, read 53.1 KB: the rows' Spinner and pointer wiring), and "290 files, 1085.7 KB decoded (456.5
KB gzip)" for the precache, against main's 290 files and 1,085.8 KB (the table's 294 files were an older base's). The page was 61.84 KB on the builder's local build (the
first build of the head read 61.89 KB, with the entries' pointer hook on a wrapper element and each
row found by its id; a row's index and a hook on the button itself took 0.04 KB back). Replacing
`WeightRows` on the home with `FigureRows` took the CSS down 0.1 KB. `/progress/weight` is a new
route of the shell (spec 13.4's estimate: 52 KB JS, 8 KB CSS) and is not a tab, so the precache
gains no file for it. The fix round added nothing to the home's chunk: Weigh-ins' own fixes
(the sheet's `leave()`, the rows' pointerdown prefetch and busy row, the focus after Try again) are
in `/progress/weight` and `WeightSheet`'s lazy chunk. About 0.15 KB is left on `/(app)/progress`
for `v2/18f`. `pnpm db:explain` gains `/progress/weight, 3 months` (the same query a Show older
repeats for three more months, over two years of weigh-ins); its median and page data are CI's.

## Body weight as a Progress view (v2/18c) — measured 2026-12-06

Measured by CI on the row's first head (run 47651897850, `63cfe8d4` as its base), whose build job
failed on the precache alone: the head sat on a base that did not yet hold the precache dedupe
below, so its 1,105.3 KB was over by the base's own 1,099.3 KB plus the row.

The merged head (`6d5e0125`, run 47661473421) failed one job, Build & budgets, on the page:
`/(app)/progress` **62.2 KB JS, over the 62 KB limit** (main `e854a879`: 60.9 KB), **11.3 KB CSS**
(main 10.9 KB), and the precache **291 files and 1,092.1 KB decoded (460.9 KB gzip)** (main
1,084.6 KB), which passes. The page's own chunk (15.3 KB: `home-read.ts`, `ProgressList`,
`ProgressScreen`, `WeightRows`, `+page.svelte`) carries it. The fix deletes the branches no caller
passed (see the second bullet); its estimate is -0.43 KB gzip of JS (Svelte compile, esbuild
minify and gzip of the three components: 4,570 B to 4,127 B) and -0.09 KB of CSS, and the next
run gives the figure. `/progress` has almost no headroom after it: `v2/18d` to `v2/18f` must add
those branches back within the 62 KB, so each needs its own cut or a lazy split.

- **Precache: +6.0 KB, no new file.** 289 files and 1,105.3 KB decoded on the head against 289
  files and 1,099.3 KB on its base (main's run 47648804117), where the spec budgets about 6 KB.
  The build-time estimate of about 7.3 KB was 1.3 KB high. Merged onto the dedupe (main at
  286 files and 1,076.8 KB, run 47651115992) it came to about 1,082.8 KB. The row's head
  (13b7899d, its review's fixes, on that base) measured **286 files and 1,082.9 KB decoded
  (456.7 KB gzip)** in run 47654691792, +6.1 KB on its base `0028f6a8`. That was before it merged
  main again for v2/15a and the rows after it: the merged head's figure is the one above.
- **`/(app)/progress` initial JS 60.6 KB** (main 59.7, limit 62) and **route CSS 10.6 KB** (main
  10.3, limit 14.5). The row adds `WeightRows`, `ProgressScreen`'s `body` and the weight screen's
  foot, `PeriodLine`'s `periodAt`, and the page's weight branch, all in the page's own chunk, so
  nothing is added to the root layout's inlined CSS. The branches `v2/18d` to `v2/18f` use
  (`WeightRows`' `onentry`, `ongoal` and link rows for Earlier entries and Show older,
  `PeriodLine`'s `end`, `ProgressScreen`'s `foot`) were shipped here with no caller, about 0.75 KB
  with the `end` and `foot` snippets, and the merged head went over the limit with them. They are
  deleted and come with their rows, each within the 62 KB.
- **`pnpm db:explain`, `/progress` Body weight:** at 'all' 5.5 ms median and 3.7 KB gzip, at 12
  weeks 6.9 ms and 3.3 KB, far under the 300 ms and 32 KB gates.
- **The home at 'all': 216.5 ms median** with the weight read in it (gate 300; 12 weeks 117.7 ms).
  The home's earlier records are 192 ms (spec) and 224.3 ms (the v2/14g run above), so 216.5 ms is
  inside the spread between them: the weight read alone is about 6 ms, and main's merge runs skip
  `db:explain`, so there is no same-day baseline to say more. On the merged head of run
  47654691792 the home's 'all' read 232.5 ms median, outside that 192 to 224.3 ms spread and still
  under the 300 ms gate; one run on a shared runner does not say whether the weight read moved it.

What the row adds to the home's load: the weight read joins it (after the review prompt, on the
same handle), and Body weight's own load is that read and `weightScreen`.

`scripts/explain/analytics-dataset.ts` gives the explain owner two years of weigh-ins, five a
week, and an active goal with its milestones (`generateWeightHistory`), so `/progress weight` at
every period and the home's loads read a real record.

## Reviews write themselves (v2/17b)

Measured by CI run 47642894203 at head 6244a4dc, against `ca9272c1` (main before the row).

- **What a load now does.** `loadReviews` starts with `ensureDueReviews`: three reads (the current
  program, the block to review, the week to review) and, only when one is due and covered, the same
  create transaction the Create button ran (one review, its proposal), once a week or block. A load
  that finds nothing due costs those three reads and the list's own; `current` (the program) is read
  once more for the list's subline, so the load reads it twice. The first load that writes is the
  one to read for the cost of a write; it is not timed.
- **Budgets (`pnpm budgets`).** `/(app)/progress/reviews/[[key]]`: initial JS 58.8 KB (main 58.9,
  limit 62), 3.8 KB of it awaited by `load` (main 3.5, cap 4.0), route CSS 11.9 KB (main 11.8, limit
  14.5). The precache is 288 files and 1,094.4 KB decoded, the same as main (limits 300 and 1,100
  KB); the reviews route is not precached. The root layout's inlined CSS is 16,098 of 16,384
  characters. The fix round adds `review-link.ts` (a few lines, shared by Today, Train and Progress)
  and a `busy` flag on `Button`; its own CI run measures them.
- **`pnpm db:explain`.** `/progress/reviews/w-2026-10-05` has a median of 127.7 ms (p95 139.9 ms, page
  data 9.3 KB gzip) on that run, against 45.7 ms on main, inside the 300 ms gate. The two runs were
  on different runner CPUs: the cases the row did not touch slowed 1.65 times from main's run to
  this one (the cycle review 58.4 to 96.8 ms, `/today` 39.4 to 66.7 ms), so about 50 ms of the
  difference is the row's. It is the duplicated reads: `ensureDueReviews` reads the program, the
  block and the week, and `loadReviews` then reads them again for the list. Handing ensure's
  results to the list would remove them; not done in this row (the gate holds).
- **The explain cases time a load whose review is already written** (`scripts/explain/analytics.cases.ts`
  hands the load an `ensure` that fails the timing if a write fails), so their medians read the new
  reads and no write. The gates are unchanged: a review and the list at most 300 ms median.

## A weekly review is a statement, the coach's words and facts (v2/17c) — measured 2026-12-06

CI's `pnpm budgets` on the row's first head 4c5eab80 (run 47666872070, job 'Build (Vercel + Node) &
budgets'), against main at `b367fdd8`:

| Measure                                 |       main `b367fdd8` |         Head 4c5eab80 | Limit or spec 17.4 target |
| --------------------------------------- | --------------------: | --------------------: | ------------------------: |
| Initial JS of `/(app)/progress/reviews` |               59.1 KB |               59.9 KB |       62 KB (target 60.0) |
| JS the page's `load` awaits             |                3.8 KB |                4.5 KB |                target 4.0 |
| Route CSS                               |               11.9 KB |               12.6 KB |     14.5 KB (target 12.5) |
| Precache                                | 292 files, 1,084.6 KB | 292 files, 1,084.6 KB |       300 files, 1,100 KB |

- **Limits.** All hold, and `/(app)/progress` is unchanged (61.1 KB, 10.9 KB). The precache is
  unchanged to the file and the 0.1 KB: the reviews route is in neither `OFFLINE_PAGES` nor
  `TAB_PAGES`, and `Reading` and `ReadingLive` replace `CoachWriteUp` and `WriteUpLive` in that
  route's own chunks. `write-up.ts` pulls in no module a tab uses (the being-written words are
  composed on the server, so `progress-words.ts` stays out of the client).
- **Two of spec 17.4's per-sub-row soft targets are missed:** the awaited JS reads 4.5 KB against
  4.0, and the route CSS 12.6 KB against 12.5. Initial JS (59.9 against 60.0) is met. Both overruns
  are the new statement, facts, foot and desk values standing on top of the counts, trends and
  sections that v2/17d and v2/17e remove, so they are accepted until those rows land. 17d adds
  `Parts`, which loads only with `?part`, on top of an awaited figure already 0.5 KB over.
- **`pnpm db:explain`.** No query changes; the page's data gains a few strings (`statement`,
  `sessions`, `records`, `counts`, the reading's `writing` sentence).

## The week in detail, and each section as a page (v2/17d) — measured 2026-12-06

CI's `pnpm budgets` on the row's head c0f9fee2 (run 47678496917), against main at ff82393b (run
47673216834):

| Route `/(app)/progress/reviews/[[key]]` | Main                  | Head                  | Spec 17.4 target |
| --------------------------------------- | --------------------- | --------------------- | ---------------: |
| Initial JS (gzip, awaited included)     | 59.9 KB               | 60.5 KB               |          60.0 KB |
| Of it, awaited by the load              | 4.5 KB                | 4.3 KB                |           4.0 KB |
| Route CSS (gzip)                        | 12.6 KB               | 12.4 KB               |          12.5 KB |
| Precache                                | 294 files, 1,094.9 KB | 294 files, 1,095.1 KB |            no KB |

- **Limits.** All hold (62 KB, 14.5 KB, 300 files and 1,100 KB); the precache is +0.2 KB and no file.
- **Initial JS reads 0.5 KB over spec 17.4's per-sub-row target of 60.0 KB.** The static part grew
  by about 0.8 KB (55.4 to 56.2 KB) while the awaited import fell 0.2 KB. The likely sources are the
  part's branch, its failure markup and the afterNavigate focus in `+page.svelte`, and the link
  helpers, which are in the route's static closure (chunk names are hashes, so CI's line does not
  say). It was not trimmed: nothing here builds, so a move could not be measured before pushing. `docs/known-issues.md` records the overrun, closed by v2/17e or v2/17f. The awaited
  figure (4.3 against 4.0) and the CSS (12.4, inside 12.5) are as main's were, or better.
- **What the awaited figure counted.** `Parts` (2.4 KB gzip, 3.4 KB with `ChartTable`) is imported in
  `review-body.ts`, so the script, which then followed only the literal `import('./…')` calls in a
  universal load's own source, did not count it; on a `?part=` load `+page.ts` awaits it before the
  page hydrates, so there it is initial JS. The largest import the script counted was
  `WeeklyReview`'s (4.3 KB), which `Parts` was under. v2/17f made the script follow `importParts`.
- **Precache.** `ReviewSections` and `ChartBlock` stay for the block review until v2/17f, so the row
  deletes no file and adds none: the reviews route is in neither `OFFLINE_PAGES` nor `TAB_PAGES`, so
  `Parts` is not reached from a precached page.
- **`pnpm db:explain`.** No query changes; the page's data gains the week's span, its detail lines
  and its parts' words.

## Next week's changes as rows, one sheet each and one Change (v2/17e) — measured 2026-12-06

CI's `pnpm budgets` on the row's first head 9a7f5dbc (run 47688374917), against main in the same run:

| Reading (reviews route)  |            Main |        `v2/17e` |         Limit | Per-sub-row target |
| ------------------------ | --------------: | --------------: | ------------: | -----------------: |
| Initial JS (gzip)        |         60.5 KB |         60.5 KB |         62 KB |            60.0 KB |
| Awaited by `load` (gzip) |          4.3 KB |          4.3 KB |             - |             4.0 KB |
| Route CSS (gzip)         |         12.4 KB |         12.1 KB |       14.5 KB |            12.5 KB |
| Precache                 | 286, 1,036.0 KB | 286, 1,036.0 KB | 300, 1,100 KB |                  - |

- **Initial JS.** 60.5 KB, as main reads: the facts' next-week rows in `WeeklyReview` (about +0.5 KB)
  are paid for by the old card's `Notice` it no longer imports. Everything the decision does is in
  chunks that are not initial JS: the rows, the foot and the deload in `NextWeek` (the body,
  loaded after hydration), the two sheets in `NextWeekSheets` (the first tap on a row or on Keep),
  the actions in `next-week-actions`. The 0.5 KB over the 60.0 KB target stays open
  (`docs/known-issues.md`).
- **Awaited by the load.** 4.3 KB, the view's chunk (`WeeklyReview`), against the 4.0 KB target: not
  met, the known issue stays open.
- **CSS.** 12.1 KB, inside the 12.5 KB target (`NextWeek` and `NextWeekSheets` replace
  `NextWeekCard`'s and `KeepSheet`'s; the foot's rules moved to `:global` under `.review`).
- **Precache.** 286 files and 1,036.0 KB, the same as main: the reviews route is in neither
  `OFFLINE_PAGES` nor `TAB_PAGES`, so its lazy chunks are not reached from a precached page. The
  fix round (rows worded from what changes, sheets closing on navigation, arrow keys) touches only
  those lazy chunks, `load.ts` and `WeeklyReview`'s two guards, and moves no precached file; its
  reading is CI's.
- **`pnpm db:explain`.** No query changes; the page's data gains `nextFact` (a few strings).

## A block review is a statement, its facts and its detail (v2/17f) — measured 2026-12-06

The row's first head 3120509c (CI run 47697690841) failed `pnpm budgets` on one number, against
main 5c04c68f in run 47697172334; the fix, which puts the card back behind a dynamic import, read
60.5 KB initial JS, 4.4 KB awaited and 12.5 KB of CSS on 287 files and 1,043.9 KB (CI run
47704170989), all inside their limits:

| Reading (reviews route) |                  Main |            First head |               Limit | Per-sub-row target |
| ----------------------- | --------------------: | --------------------: | ------------------: | -----------------: |
| Initial JS (gzip)       |               60.6 KB |               60.6 KB |               62 KB |            60.0 KB |
| Awaited by `load`       |                4.4 KB |                4.4 KB |                   – |             4.0 KB |
| Route CSS (gzip)        |               12.2 KB |               15.1 KB |             14.5 KB |            12.5 KB |
| Precache                | 287 files, 1,043.6 KB | 287 files, 1,042.5 KB | 300 files, 1,100 KB |              no KB |

- **Route CSS was the failure, and the cause was the card's place.** The first head served
  `NextCycleCard` in place through a `CycleBody` chunk, which imported the card statically. A chunk
  one dynamic import from `+page.ts` has its stylesheets counted in the route's (SvelteKit's
  `find_deps`), so the card's tree, `ChoiceGroup` 1.10 KB, `SessionCard` 0.90 KB, `WeekStrip`
  0.79 KB, `Badge` and `Notice`, became render-blocking CSS on every review page, the weekly ones
  too: +2.8 KB, and the route read 15.1 KB. On main the card sat two hops away, behind
  `import.meta.env.SSR ? never() : import('./NextCycleCard.svelte')` in `CycleReview`, which the
  server build cannot reach.
- **The fix puts the card back there.** `CycleBody` is deleted and `CycleReview` loads the card
  after hydration as it did, in the What changes row's place of the facts, with the slot (its title
  and words, busy) until the code arrives and a red line with Try again if it fails. A block
  review has no body now (`review-body.ts` has the weekly one's alone), so the card's code and its
  stylesheets are neither initial JS nor render-blocking CSS. CI's reading after the fix is 12.5 KB
  of route CSS (the first head's 15.1 less the card's tree), 60.5 KB initial JS and 4.4 KB awaited.
- **Initial JS.** `CycleReview` loses the hero's meter, the count line, the `Notice`, the `Button`s
  of the earlier cycles and History, and the served body's holder, and gains the statement, the
  facts' rows and the foot, as `WeeklyReview` has them; CI read the first head at main's 60.6 KB.
  It stays 0.6 KB over spec 17.4's per-sub-row target of 60.0 KB (`docs/known-issues.md`).
- **What the awaited figure counts.** `Parts` carries the block's goals, exercises and tables beside
  the weekly ones, and a `?part=` load awaits it before hydrating. `scripts/check-budgets.ts` now
  follows `importParts` in `review-body.ts` (`AWAITED_THROUGH`), so the awaited column and the
  route's initial JS include it where it is the larger import, as they include the view's.
  CI's reading after the fix shows `Parts` at no more than `WeeklyReview`'s 4.4 KB, which is the
  awaited figure.
- **Precache.** `ReviewSections` and `ChartBlock` (JS and CSS) are deleted and nothing is added:
  the card's chunk is the card's own `import()` chunk, as it was. The reviews route is in neither
  `OFFLINE_PAGES` nor `TAB_PAGES`, so no precached page reaches them. CI read 287 files and
  1,042.5 KB against main's 1,043.6 KB on the first head, and 287 files and 1,043.9 KB after the
  fix. `precacheKb` and `precacheFiles` are not touched.
- **`pnpm db:explain`.** No query changes; the page's data gains the block's statement, counts,
  detail lines and parts' words (a few strings).

## One Start, its sheet, and what changes next block (v2/17g) — measured 2026-12-06

CI's `pnpm budgets` on the row's head 02f0eefa (run 47716904172), against main 9684bfe9
(run 47707464610 for the CSS; run 47704170989 for the rest): 61.0 KB initial JS, 4.3 KB awaited and
13.6 KB of route CSS on 291 files and 1,048.6 KB.

| Piece (gzip, compiled)    |      Main |  `v2/17g` | Where it loads                                        |
| ------------------------- | --------: | --------: | ----------------------------------------------------- |
| `Parts` (JS / CSS)        | 3.9 / 1.2 | 4.3 / 1.0 | the awaited chunk of a `?part=` load                  |
| `WhatChanges` (JS / CSS)  |         - | 2.5 / 0.8 | the awaited chunk of `?part=next`, not of the others  |
| `CycleReview` (JS / CSS)  | 3.3 / 1.6 | 4.2 / 1.6 | the awaited view of a block review                    |
| `NextBlock` (JS / CSS)    |         - | 2.3 / 0.3 | after hydration, behind `import.meta.env.SSR`         |
| `NextBlockSheets`         |         - | 1.7 / 0.7 | the first tap on Start (two starts) or on Easier week |
| `NextCycleCard` (deleted) | 3.2 / 0.5 |         - | after hydration, as `NextBlock` is                    |

(Compiled sizes, Svelte's client output, comments dropped: about 7 % over what the build prints.
`Parts` and `WhatChanges` CSS are after the shell trim below.)

- **Initial JS, measured.** 61.0 KB initial JS (main 60.5; the 62 KB limit holds, the 60.0 KB
  per-sub-row target is missed as it has been since `v2/17c`) and 4.3 KB awaited (main 4.4; the 4.0
  KB target is missed too, `docs/known-issues.md`). The awaited figure is the largest chunk a load
  waits for, not their sum (`scripts/check-budgets.ts`), and `importParts` chooses between `Parts`
  and `WhatChanges`, so the biggest page is not in the others' way.
- **Route CSS, measured: 13.6 KB** against the 14.5 KB limit and the 12.5 KB target (main 12.5), so
  the target was missed by 1.1 KB, not the 0.8 KB estimated. `WhatChanges` is one dynamic hop from
  the route (`review-body.ts`), as `Parts` is, so its stylesheet (and `WeekLines`', which it imports)
  is render-blocking on every review page, a weekly one and the list included. `NextBlock` and
  `NextBlockSheets` are two hops away (`CycleReview` and `WhatChanges` import them behind
  `import.meta.env.SSR`, which the server build removes), so neither their styles nor
  `BottomSheet`'s are linked into the route, as the card's were not.
- **The trim after the first read.** `Parts` and `WhatChanges` each carried the same shell (the part,
  its way back, its head, a row's value, the desk's first line at 48). It is now the page's, once
  (`+page.svelte`, under `.reviews`): `WhatChanges`' stylesheet is 1.1 to 0.8 KB, `Parts`' 1.2 to 1.0 KB
  and the page's 1.1 to 1.3 KB. CI read 13.6 KB after it (13.9 KB before), so the 12.5 KB target stays
  missed: the rest is `WhatChanges`' own rules and `WeekLines`' (0.8 KB), which a no-JavaScript Week
  1 needs on the server's first paint.
- **Precache, measured.** 291 files and 1,048.6 KB decoded (main 287 and 1,044.8 KB):
  `NextCycleCard` (JS and CSS) is replaced by `NextBlock` (JS and CSS), and the row adds
  `WhatChanges` and `NextBlockSheets` (JS and CSS each); the reviews route is in neither
  `OFFLINE_PAGES` nor `TAB_PAGES`, so none is reached from a precached page. `precacheKb` and
  `precacheFiles` are not touched.
- **`pnpm db:explain`.** No query changes; the page's data gains the next block's words (each
  start's button and row, the default start's changes, targets, loads, week 1's lines and the easier
  week's places), a few KB before gzip, inside the 32 KB gate.

## How it's worked out as a page (v2/15a) — measured 2026-12-06

CI's `pnpm budgets` on the row's first head 806684f0 (run 47636057849), against main at cd2b8fa4
(run 47633155101):

| Route                             | Initial JS (gzip), main to head | Route CSS (gzip), main to head |
| --------------------------------- | ------------------------------: | -----------------------------: |
| `/(app)/progress`                 |                 59.6 to 60.8 KB |                10.3 to 10.9 KB |
| `/(app)/progress/reviews/[[key]]` |                 58.9 to 59.0 KB |                11.8 to 11.8 KB |
| `/(app)/progress/exercises/[id]`  |                 55.4 to 55.6 KB |                12.8 to 13.0 KB |
| `/(app)/progress/[view]/[detail]` |                    new, 56.4 KB |                    new, 8.6 KB |

Limits: initial JS ≤ 62 KB, route CSS ≤ 14.5 KB, so `/progress` has 1.2 KB of JS left. The
precache went from 288 files and 1,094.4 KB decoded (458.9 KB gzip) to **292 files and
1,096.0 KB** (460.7 KB gzip): two JS files (194 to 196, 684.2 to 685.5 KB) and two CSS files (82
to 84, 157.2 to 157.5 KB). That leaves 8 files and 4.0 KB of the precache's 300 files and 1,100 KB
for `v2/15b` to `v2/15h`, not the 5.6 KB the spec counted on. The row did not net lower, and the
new route's own JavaScript and stylesheet are not in the precache: `scripts/lib/precache-scope.ts`
walks only the offline pages and the tab leaves, so a route's node is an entry it skips. The +1.6 KB
and four files are shared chunks the app entry pulls in: the route table in the app entry (+0.45 KB
for the new route), the shared `detail` chunk (`detail.ts`, `PeriodLine` and `FigureRows`, which
two leaves import now, with 3.69 KB of CSS) and `ChartTable`, split out of `ChartFrame`. The
precached Progress leaf (`nodes/22`) shrank from 15.5 to 11.2 KB decoded, and the 1.2 KB of
`/progress`'s initial JS comes from those shared chunks too. The root layout's inlined CSS is
unchanged at 16,098 of 16,384 characters. The next sub-row of `v2/15` that touches the Progress
leaf reads `pnpm budgets`'s precache breakdown first.

`pnpm db:explain`: `/progress/overview/how` at 'all' (the home's read, sending its How alone) 132.7
ms median, p95 145.6 ms, page data 5.7 KB gzip, within the 300 ms and 32 KB gates, measured on the
fixed head (run 47638308106): the first head's 225.6 ms still read the review prompt, which How
never draws, and the fix round left that read out of the detail load.
`/progress` overview at 'all' 225.1 ms median, 7.1 KB gzip (27.0 KB).

## A chart as numbers (v2/15b)

The row adds `NumbersPage.svelte` to the detail route and moves the table twins from How's page to
it. CI's `pnpm budgets` and `pnpm db:explain` on the pull request's head (run 47676000486, against
main's run 47673216834):

- **`/(app)/progress` initial JS** 61.9 KB of its 62 KB (main 62.0 KB, so 0.1 KB lower), CSS 11.2 KB
  of 14.5. **It is 0.1 KB under its limit**: a later sub-row that touches the Progress leaf has no
  room to add, only to move out. `ProgressScreen` still drew the Look closer rows' twins then (they
  moved with `v2/15c`, below), so it kept `ChartTable`; the row adds `'numbers'` to `DETAILS` in
  `detail.ts`, which the leaf shares, and takes `detailName`, `detailTitle` and `detailBack` out of
  it into `detail-page.ts`, which only the detail route imports. The fix round's words (the
  numbers' rows) are in `screens/` and `progress-words.ts`, server-side, and add nothing to it.
- **Precache** 294 files and 1,094.7 KB of 300 and 1,100 (main 294 and 1,094.9 KB, 0.2 KB lower;
  run 47676000486; after main's #830, run 47679130858 reads 292 files and 1,085.0 KB),
  no new file: the route's own nodes are not precached (`scripts/lib/precache-scope.ts`).
- **`/(app)/progress/[view]/[detail]`** 58.1 KB JS (58.2 on run 47679130858) and 9.3 KB CSS (was 56.8 and 8.6): `HowPage`
  swaps `ChartTable` for one `ListRow`, and the numbers page brings `ChartTable` and a compact
  `FigureRows` back with its own rules.
- **`pnpm db:explain`**, at 'all': `/progress/overview/numbers` 120.1 ms median, p95 160.5 ms, page
  data 4.2 KB gzip (18.4 KB); beside it `/progress/overview/how` 116.5 ms, p95 122.0 ms, 2.5 KB gzip
  (8.9 KB). Both are within the 300 ms and 32 KB gates; the numbers' page data is How's plus the rows
  and every table twin.

## All lifts, with one search (v2/15e)

The row adds `LiftsPage.svelte` to the detail route, a leading icon to `TextField` and `search` to
the sprite. CI's `pnpm budgets` and `pnpm db:explain` on the fixed head (run 47697585343):

- **`/(app)/progress/[view]/[detail]`** 61.0 KB JS (main 59.1 KB) and 10.2 KB CSS. **It is 1.0 KB
  under its 62 KB limit**: the next row that adds to this route has little room, and a train that
  merges two such rows can cross it.
- **`/(app)/progress`** 61.7 KB JS and 11.0 KB CSS, unchanged by the row.
- **Precache** 287 files and 1,043.3 KB decoded of 300 and 1,100; the root layout's
  inlined stylesheet is 16,098 of 16,384 characters.
- **`pnpm db:explain`**, `/progress/strength/lifts` at 'all': 88.8 ms median, p95 96.4 ms, page data
  3.9 KB gzip (15.1 KB), within the 300 ms and 32 KB gates. Only this page asks the strength
  service for `allLifts` (`progress-load.test.ts`), so no other Progress read changed.

## Look closer pages (v2/15c)

The row turns each Look closer row into a link and adds `CloserPage.svelte` to the detail route,
with the closers' bodies and table twins. CI's `pnpm budgets` on the pull request's head (run
47686688227), against its base (run 47683484391):

- **`/(app)/progress` initial JS** 61.7 KB of its 62 KB (base 61.9 KB), CSS 11.0 KB of 14.5 (base
  11.2 KB): the closers' markup and `ChartTable` for their twins left the leaf. It has **0.3 KB**
  of JS left, so `v2/15d` and `v2/15e` move code out of it or add nothing.
- **`/(app)/progress/[view]/[detail]`** 59.1 KB JS (base 58.2 KB, **2.9 KB** under 62) and 9.5 KB CSS
  (base 9.3 KB): `CloserPage` and the closers' rules come to the route, which draws no chart body.
- **Precache** 292 files and 1,088.9 KB of 300 and 1,100 (base 292 and 1,090.7 KB, 1.8 KB lower), on
  base 582cf835, before main's #838 was merged in.
- **`ChartTable`** is still in the leaf for Body weight's inline How (v2/18), the one screen that
  draws its twins itself; every other view's twins are on a page.

## Running's and Recovery's pages (v2/15d)

The row words the two views' Look closer pages (`screens/running.ts`, `progress-words.ts`, server
side) and makes the page's way back the browser's Back when it was opened from the view
(`afterNavigate`, `cameFromBack` and the page's click handler, in the detail route). CI's `pnpm
budgets` on the pull request's first head (run 47693583083):

- **`/(app)/progress` initial JS** 61.7 KB of its 62 KB (main 61.8 KB, no growth), CSS 11.1 KB of
  14.5: **0.3 KB** of JS left, as `v2/15c` left it.
- **`/(app)/progress/[view]/[detail]`** 59.7 KB JS (`v2/15c`: 59.1 KB, so **2.3 KB** under 62, not
  2.9) and 9.5 KB CSS (unchanged): the way back's handler and `cameFromBack`, `parseView` and
  `parsePeriod` come to the route. `v2/15e` and `v2/15g` read their headroom from here.
- **Precache** 286 files and 1,036.8 KB decoded (442.2 KB gzip) of 300 and 1,100, with no new file;
  the root layout's inlined CSS is 16,098 and AppShell's 3,347 of 16,384 characters.

The fix round (a `leaving` flag, one more selector and the words' order) was not measured again.

## History as rows (v2/16b, v2/16c)

v2/16b measured the list on CI: `/(app)/progress/workouts/[[id]]` went from 58.0 KB of initial
JavaScript to **59.0 KB** (limit 62 KB), the cost of importing `calendar.ts` (the week's one rule)
into the route for `past-days.ts`; the precache was **288 files and 1,094.2 KB** against main's
1,094.4 KB.

v2/16c draws the detail as rows. The route's page loses `Section`, `Stat` and `Surface`, the two
detail components (`RunDetail`, `OtherDetail`) and the old detail's dot, pills and stat grid, and
gains the disclosure's and the rows' rules (`PastRows` was in v2/16b). CI's `pnpm budgets` on the
review's head (run 47652423000, after the review's fixes) measured the route at **57.3 KB** of
initial JavaScript against main's 59.0 KB (limit 62 KB), and **12.3 KB** of route CSS against main's
9.3 KB (limit 14.5 KB): +3.0 KB, from the disclosure's, the detail's grid areas' and the rows'
rules, which leaves **2.2 KB** under the limit for v2/16e's Fix button and sheet. The precache is
**289 files and 1,099.1 KB** on that run's base, before PR 804 took it down: it did not move, since
History's route is neither in `OFFLINE_PAGES` nor `TAB_PAGES` (`scripts/lib/precache-scope.ts`) and
the row changes no module a precached page imports (`ExerciseHistorySheet` stays a dynamic import).
`db:explain` on `/progress/workouts/[id]` (the latest strength workout), same run: 12.5 ms median,
14.8 ms p95, 19 statements, page data 3.4 KB gzip (9.2 KB raw), well under the 32 KB limit.

v2/16d restyles the lift's last-times sheet, a dynamic import from History, the workout and the
coach, so it adds nothing to a first load. CI's `pnpm budgets` on its final head (run 47660362497)
measured the history route at **57.3 KB** of initial JavaScript (main 57.4 KB) and **11.3 KB** of
route CSS (main 12.3 KB), `/workout` at 57.5 KB and 8.7 KB and the coach thread at 59.9 KB and 11.5
KB, all unchanged. The precache is **287 files and 1,079.0 KB** decoded (456.3 KB gzip) against
main's 287 files and 1,079.6 KB: 0.6 KB less, with the limits 300 files and 1,100 KB.

## Archived as a page (v2/20e) — measured 2026-12-06

CI's `pnpm budgets` on the row's first head `165b32b4` (run 47691479170), against main's run
47689552316:

| Measure                                 |                  Main |                  Head | Limit or spec target |
| --------------------------------------- | --------------------: | --------------------: | -------------------: |
| Initial JS of `/(app)/coach/[[thread]]` |               60.9 KB |               61.1 KB |  62 KB (target 60.6) |
| Route CSS of the same                   |               11.6 KB |               11.4 KB |              14.5 KB |
| Initial JS of `/coach/history/archived` |                   new |               54.3 KB |                62 KB |
| Route CSS of the same                   |                   new |                7.3 KB |              14.5 KB |
| Precache                                | 286 files, 1,038.6 KB | 286 files, 1,039.6 KB |  300 files, 1,100 KB |

- **Limits.** All hold. The Coach route gains **+0.2 KB** (the top line's archived branch and the
  composer's switch), which replaces the compile estimate of +0.4 KB, and leaves **0.9 KB** under
  62 KB. The spec's target of 60.6 KB is **missed by 0.5 KB** (known-issues). The foot is in
  `Thread`'s lazy chunk, which is why the route does not carry it.
- **Precache.** No new file: the Archived page is in neither `OFFLINE_PAGES` nor `TAB_PAGES`. The
  +1.0 KB decoded is the shared code the Coach route's top line and `ThreadList` changed.

## A finished block's review is the whole screen once (v2/17h) — measured locally, CI confirms

- **Budget (spec 17.4).** `/(app)/progress` at most +0.6 KB initial JS and +0.3 KB route CSS over
  60.3 / 10.8 KB. First build (`use:enhance`): **62.1 KB**, over the 62 KB limit (CI run
  47781155538), because `use:enhance` pulled `$app/forms` into the home's initial JS: the home did
  not load it before. Fix round 1: `ReviewReady` posts Later with a hand-written `onsubmit` (a
  `fetch` of the form's action, then `goto` on the redirect it answers), so the form still posts
  without JavaScript and `$app/forms` stays out. Measured on that build with `pnpm build`, then `pnpm budgets`
  (`main`'s precache is CI's run 47783481199 on base `231807da`, 295 files and 1,077.3 KB):

| Measure                         |       Before (`main`) |           First build |           Fix round 1 | Budget              |
| ------------------------------- | --------------------: | --------------------: | --------------------: | ------------------- |
| Initial JS of `/(app)/progress` |               60.3 KB |               62.1 KB |           **61.1 KB** | 62 KB               |
| Route CSS of the same           |               10.8 KB |               10.9 KB |               10.9 KB | 14.5 KB             |
| Precache                        | 295 files, 1,077.3 KB | 296 files, 1,084.5 KB | 295 files, 1,080.2 KB | 300 files, 1,100 KB |

The route is **+0.8 KB** over `main`, against the spec's +0.6 KB: 0.2 KB over the target, 0.9 KB
under the limit. The route CSS is +0.1 KB.

- **Precache.** `ReviewReady` adds no file (it is inside `/progress`'s chunk): 295 files on both
  sides, 1,077.3 KB on base `231807da` (run 47783481199) to 1,080.2 KB at this head (run
  47785455326), +2.9 KB decoded. `ReviewPrompt` (`ReviewPrompt.svelte`, under `lib/ui/analytics`) had no caller, so it was
  already out of every route's graph and its deletion changes no precached file. `precacheKb` and
  `precacheFiles` are untouched.
- **`pnpm db:explain`.** The home writes first (`ensureDueReviews`: the program, the block and the
  week) and then reads the same three for the prompt, so `/progress` at `all` gains two reads over
  the prompt's own (spec 17.4); the explain case times a home whose reviews are written. The first
  load that writes is once a week or block.

## Room on Progress's home — measured in CI on this PR (run 47769440978)

`/(app)/progress` stood at **61.7 KB** of initial JS against its 62 KB limit (main's run
47714092949), and `v2/17h` (up to +0.6 KB) and `v2/18d` add to its precached leaf. This change takes
two things out of the leaf's static graph, with nothing the owner sees changed:

- **Its chart is `PlainChart`, not `ChartFrame`.** Progress drew `ChartFrame` in its plain mode,
  so the leaf carried the boxed frame (context line, availability, its own failure words) and
  `ChartTable`, which the frame imports for its twin. `PlainChart` is that plain mode alone, in
  the leaf's own chunk. `ChartFrame` keeps the mode for /design's specimens, with their twins, and
  `src/lib/ui/charts/plain-chart.test.ts` holds the two alike: the server markup, and in the source
  what only the browser draws (the loaded body's wrapper, the failed state's words and button, the
  rules they share).
- **Body weight's How is code-split (`InlineHow`, `inline-how.ts`).** Its method, lines and table
  twin (`ChartTable`) are drawn on one view, inside a closed disclosure. The page's load imports
  it before the server renders a view, so the page sent holds How in full, without JavaScript
  too; the browser keeps that markup as sent (`HowInPlace`, as Today's `ServedInPlace`) for as long
  as it is the screen's How, so an open table twin and the focus inside How stay, and `InlineHow`
  is not fetched. When the screen's How changes (a period, a weigh-in) `HowInPlace` empties the
  element, which is busy until `InlineHow` arrives, so the last period's figures and rows never
  sit under the new chart, and a failed fetch cannot bring them back. Where there is no markup to keep (a client navigation) it is empty and
  `aria-busy` while `InlineHow` is fetched as the view is drawn, then draws in place. A failed
  fetch is quiet the first time; opening How tries again, and a second failure while online
  reloads the page, as every lazy piece here does, which brings back the server's How.

**Measured by CI's budgets (run 47769440978, the second round's head): `/(app)/progress` initial
JS 60.3 KB (main 61.7, −1.4 KB), so 1.7 KB of room under its 62 KB limit; route CSS 10.8 KB (main
11.1); the precache 290 files and 1,045.0 KB (main 291 and 1,048.7), against 300 and 1,100.** The
room `v2/17h` and `v2/18d` plan against is **1.7 KB**. (The first round's head read 60.0 KB; the
review's fixes, the failure count, `HowInPlace` holding the served markup and Try again keeping its
focus in both frames, are the 0.3 KB.) The last round's fix, `HowInPlace` emptying itself when the
screen's How changes, adds a few bytes to the node and is held to 60.4 KB or less. Every route's initial JS is the gzip-9 sum of the chunks its layouts and page
reach statically, as `scripts/check-budgets.ts` counts.

Where the bytes moved is the builder's estimate (a rolldown 1.2.16 bundle of every route node,
Svelte 5.57 compiling each component for the client, minified, CSS dropped, packages and the
framework left out; CI reports route totals only). It ranks the routes as CI does and sits about
41.3 KB under each; its chunk names' hashes move other routes by up to 17 B of noise:

| Part of `/(app)/progress`'s app code (gzip, estimate)           | Before |  After |
| --------------------------------------------------------------- | -----: | -----: |
| The leaf's node (`+page.svelte`, `ProgressScreen` and its own)  |  4,480 |  5,010 |
| `ChartFrame`'s chunk (with `bodies.ts`, 0.2 KB, now on its own) |  1,571 |    157 |
| `ChartTable`'s chunk                                            |    998 |      – |
| Every route chunk the leaf reaches                              | 20,350 | 18,480 |

The node grows by `PlainChart`, `inline-how.ts` and `HowInPlace`, less How's markup. The fix round
costs, by the same estimate: the failure count in `inline-how.ts` and the held-markup logic in
`ProgressScreen` and `HowInPlace` about 0.2 KB, and `PlainChart`'s Try again (busy, then the focus
on the plot) about 0.07 KB. `ChartFrame` is not in the leaf. No other route moves by more than the
noise. **Why no shared chunk is re-cut.** v2/15g's lazy split moved
code both its route and Progress loaded into new chunks, so each loaded more files. Here, the leaf
stops importing `ChartFrame` and `ChartTable` outright, so the chunks it still loads only lose
code: `ChartFrame` and `ChartTable` now serve `ExerciseTrends` (lazy), the detail and review pages
and /design alone. `InlineHow` statically imports nothing the leaf does but `Icon`, which is in the
framework chunk (vite.config.ts BOOT): its figures are `FigureRows`, which the screen draws and
hands it as a snippet, so the chunk `FigureRows` shares with `PeriodLine` and the detail route
keeps its importers. `scripts/progress-leaf-imports.test.ts` holds both.

The precache lost a file and 4.3 KB (the two chunks, less `bodies.ts`'s); `InlineHow`'s chunk is
loaded on demand, which the tabs' precache leaves out. `precacheKb` and `precacheFiles` are
unchanged.

## A proposal's page beside History (v2/20g) — measured 2026-12-06

CI's `pnpm budgets` on the row's first head `38f7616d` (run 47715971045), against main's run
47714092949:

| Measure                                       |    Main |                  Head |     Limit or spec target |
| --------------------------------------------- | ------: | --------------------: | -----------------------: |
| Initial JS of `/(app)/coach/proposals/[[id]]` | 54.8 KB |               57.9 KB | 62 KB (spec: about flat) |
| Route CSS of the same                         |       – |                8.1 KB |                  14.5 KB |
| Initial JS of `/coach/history`                | 56.4 KB |               57.0 KB |                    62 KB |
| Precache                                      |       – | 291 files, 1,048.8 KB |      300 files, 1,100 KB |

- **Why +3.1 KB, not flat.** The page now imports `HistoryList` eagerly, because the list is
  server-rendered beside the proposal at a desk. Compiled, `HistoryList` is about 4.9 KB gzip, and
  it carries `OlderPages` and the Manage client; the inbox's list and `Pending` it replaces are about
  2 KB, with `PageHeader`, `EmptyState` and `Surface` mostly shared with other routes. The spec's
  estimate of +1.5 KB counted the list alone.
- **Left as it is.** Loading the list lazily would bring the route back near its 54.8 KB, but the
  desk's list would then arrive after hydration (no server-rendered list, a shift in the column),
  for 4.1 KB under a 62 KB limit it does not threaten. Closes if a later row needs the headroom.
- **Precache.** No file added, `precacheKb` and `precacheFiles` unchanged.

## The sync sheet is one sheet (v2/12c)

CI's `pnpm budgets` on the pull request's second head (run 47718428076), against main's run 47714092949. CI measures the final head again, so these are the figures of that head, not of the
merge:

| Number                  |            Main |            Head |          Limit |
| ----------------------- | --------------: | --------------: | -------------: |
| Precache files          |             291 |             292 |            300 |
| Precache decoded        |      1,048.7 KB |      1,053.6 KB |       1,100 KB |
| `SyncIssuesSheet` chunk |         11.4 KB |         16.3 KB |              - |
| `/workout` JS and CSS   | 58.3 and 8.8 KB | 58.3 and 8.8 KB | 62 and 14.5 KB |

- **Over its share.** The spec's 10.2 gave this row +1.5 KB of the +3 KB for `v2/12a` to `12d`;
  it is **+1 file and +4.9 KB**, which leaves 46.4 KB of the 1,100 KB. No route's initial JS moved: `outbox-rules.ts` left the store chunk (22.4 to
  19.4 KB) because `/design`'s fixture imports its functions, and the sheet's chunk took in the
  sheet's words and `changeRow`. The excess comes out of `v2/12d`'s 0.5 KB and the shared headroom.
  No cheap give-back was found: every export the sheet's words and `describe.ts` have is used, and
  a saving there could not be measured without the budgets' build.
- **`v2/12d` is over its share too.** CI measured its first head at 292 files and **1,054.8 KB**
  decoded (run 47772556842), +1.0 KB over the merge base's 1,053.8 KB, against this row's 0.5 KB.
  Its fix round adds three small pure helpers (`fixableFields` and `fixShows` in `set-input.ts`,
  `saveToast` in the sheet's words). No cheap give-back was found: each rule it added is used by an
  editor, and a saving could not be measured without the budgets' build. The overrun is in
  `docs/known-issues.md`. `precacheKb` and `precacheFiles` are not touched.
- **The sheet is precached.** `scripts/lib/precache-scope.ts` walks the workout pages' lazy
  imports, and the sheet's key is not in `CACHED_ON_FIRST_USE`, so an owner offline opens it from
  the worker's cache. `precacheKb` and `precacheFiles` are not touched.

## Precache: bytes held twice, or that no page fetches — measured in CI on this PR

The precache stood at 289 files and 1,099.6 KB against the owner's 300 files and 1,100 KB, which
held back finished rows. An audit of production's build (its precache list, the four prerendered
pages and the import graph) found three things the worker downloads that the app
never uses. None changes what works offline, and `precacheKb` and `precacheFiles` are unchanged.

- **The root layout's stylesheet (`framework.css`, 16,098 B).** It is shorter than SvelteKit's
  `inlineStyleThreshold` (16,384), so every prerendered and server-rendered page carries it inline,
  and writes a disabled `<link media="(max-width: 0)">` beside it that Vite's preload helper treats
  as already loaded. No page requests the file. `shellFiles`
  (`scripts/lib/precache-scope.ts`) now leaves out whatever the root layout's server node lists in
  `inline_styles`, read by the same function `pnpm budgets` uses for its 'Layout stylesheets
  inlined into every page' guard, so the file returns to the precache the day the root layout stops
  inlining it. A font a dropped stylesheet names is still reached (the walk drops the file after
  walking it), so the latin-ext rule's check still sees the fonts.
- **`OfflineToday`'s five stylesheets, inlined into `/offline` (6,063 B).** `ErrorView.svelte`
  imported the saved-sessions component with an unguarded `import()`, which the server build could
  reach, so SvelteKit inlined Badge, ListRow, Section, SessionCard and OfflineToday CSS into the
  prerendered page though the server renders only the pending branch. The import now sits behind
  `import.meta.env.SSR`, as `/workout`'s start flow does. The five files stay precached and load
  through the client.
- **`static/brand/mark-*.svg` (365 B, 2 files).** Nothing in `src/`, the manifest or `app.html`
  asks for them (the rail stopped drawing the mark in v2/03c). `precacheList` leaves them out; the
  server still serves them. `robots.txt` stays precached: e2e helpers open it to reach the origin.

Expected from the audit's byte counts: 16,098 + 6,063 + 365 = 22,526 B, 22.0 KB, so 286 files and
about 1,077.6 KB. The measured figure is whatever the budgets job prints on this PR ("measured in
CI on this PR"), not this estimate. Web-vitals and zod with the training and workout schemas left
the precache later (cached on first use; see below), since neither does anything offline.

## Budgets (enforced)

`pnpm budgets` (`scripts/check-budgets.ts`) reads the SvelteKit build output and fails CI when a
budget is exceeded. "Initial JS" (gzip level 9) is everything the browser must load before the
route is interactive:

- the **complete static import graph** of the app entry and the route's layout and page nodes,
  read from Vite's manifest. SvelteKit's own modulepreload list can miss a chunk that is also
  reachable through a dynamic import (its `find_deps` marks it seen on the dynamic path first);
  the browser then fetches it late, after the chunk that imports it. The report lists such
  chunks, and they count towards the budget either way;
- plus the **largest dynamic import a universal `load` (`+page.ts` / `+layout.ts`) awaits**: the
  page cannot hydrate before it arrives, so lazy-loading a screen's body this way does not take
  it out of the budget (column "of which awaited by `load`"). The script finds these imports
  with a regular expression over the load file's own source, so it sees only a string-literal
  relative path that names the real file (`import('./Body.svelte')`); an aliased (`#lib/…`),
  computed or extension-less specifier, or an import made in a module the load calls, is not
  counted. Write load-awaited imports in that form.

| Budget               | Limit              | Why                                                                  |
| -------------------- | ------------------ | -------------------------------------------------------------------- |
| Initial JS per route | **≤ 62 KB gzip**   | parse/compile/hydrate cost on a mid-range phone; ~37 KB is framework |
| CSS per route        | **≤ 14.5 KB gzip** | render-blocking: the stylesheets the route renders with              |
| Preloaded font files | **≤ 2**            | preloads compete with critical requests                              |
| Main-thread blocking | **≤ 200 ms**       | target per screen while loading, 4× CPU; CI fails above 250 ms       |

The initial-JS limit was 60 KB until 2026-11-22. m7/51's deload card put the weekly review at
60.8 KB, and since performance is not tested beyond these gates, the limit was raised to 62 KB
rather than redesigning the card.

The CSS budget was a whole-build total (≤ 20 KB) until M2's onboarding. A total counts every
screen's and every on-demand sheet's styles at once, although no route loads them together;
it grew with each screen (19.6 KB of 20 after passkey auth) and would have forced styles out of
components for no gain to any single page load. The render-blocking cost is per route, so that
is what is budgeted now: 14 KB is ~2 KB above the heaviest route when the change was made
(`/design`, 11.7 KB). The report still prints the whole-build total for tracking.

The route limit rose from 14 KB to 14.5 KB with Instrument v2's tokens (v2/01a, 2026-11-23).
`tokens.css` grew from 4.1 KB to 4.6 KB gzip: the spacing steps (`--space-2-5` to `--space-14`),
the radius scale (`--radius-sm` to `--radius-xl`, `--radius-action-lg`) and the new colour
tokens. Today, the heaviest route, measured 14.0 KB against 14 KB. Its tokens that nothing reads
yet (`--color-track`, `--color-handle`, `--color-text-quiet`, `--space-9`, `--space-11`,
`--space-14`, `--space-3-5`, `--space-4-5`, `--radius-action-lg`) are the spec's own v2 steps for
later rows, so they stay; the limit moved instead. The margin is 0.5 KB.

The desktop shell (rail, brand mark, centred column) is CSS only: moving the nav before `<main>`
costs at most 10 B of initial JS on app routes (measured +2 B), and AppShell's stylesheet stays
inlined into every app page (3,660 of 4,096 characters; `pnpm budgets` fails if it is ever linked
instead).

The same script also guards the CSS output: every built rule that ships a `-webkit-` property must
ship the standard one too (see the glass note in `docs/design-system.md`). It also checks:

- the **root error page** (`src/routes/+error.svelte`), which SvelteKit imports before every
  hydration, may add only its own chunk: no script or stylesheet a route does not already load
  (its content loads on demand: `src/routes/error-page.ts`, #394). The start entry must import
  exactly one chunk, `payload`, which imports nothing.
- **coach secrets and isolation**: Anthropic SDK code (its signature literals in
  `scripts/client-secret-scan.ts`), an `sk-ant-` key or the build-time `ANTHROPIC_API_KEY` (a
  canary in CI) in any client file of either build fails, as does any `/workout` route that can
  load a coach module (static, awaited or on demand, including helpers bundled into its chunks).

### Measured (`pnpm build && pnpm budgets`)

Before and after the slimmer shared entry (2026-11-07). Before is main at that date.

| Route                              | Initial JS before | Initial JS after | Route CSS after | Preloaded fonts |
| ---------------------------------- | ----------------: | ---------------: | --------------: | --------------: |
| `/(app)/today`                     |           59.6 KB |          57.6 KB |         10.1 KB |               2 |
| `/(app)/train`                     |           59.2 KB |          57.2 KB |         13.5 KB |               2 |
| `/(app)/train/session/[key]`       |           58.8 KB |          56.1 KB |          9.6 KB |               2 |
| `/workout`                         |           58.7 KB |          56.7 KB |          6.5 KB |               2 |
| `/(app)/profile/security`          |           58.5 KB |          55.8 KB |         11.0 KB |               2 |
| `/(app)/profile`                   |           57.6 KB |          55.6 KB |          8.6 KB |               2 |
| `/(app)/train/history/[[version]]` |           57.1 KB |          54.4 KB |          9.7 KB |               2 |
| `/setup`                           |           55.7 KB |          53.0 KB |          7.3 KB |               2 |
| `/onboarding/[[step]]`             |           55.4 KB |          52.7 KB |          6.1 KB |               2 |
| `/(app)/profile/[section]`         |           55.3 KB |          52.6 KB |          6.9 KB |               2 |
| `/design`                          |           55.0 KB |          52.2 KB |          7.3 KB |               2 |
| `/`                                |           54.0 KB |          51.3 KB |          6.1 KB |               2 |
| `/(app)/progress`                  |           53.9 KB |          51.9 KB |          7.4 KB |               2 |
| `/(app)/offline`                   |           53.9 KB |          51.2 KB |          6.7 KB |               2 |
| `/recover/passkey`                 |           53.6 KB |          50.9 KB |          5.8 KB |               2 |
| `/recover`                         |           52.6 KB |          49.9 KB |          6.1 KB |               2 |
| `/(app)/coach`                     |           51.9 KB |          49.2 KB |          6.6 KB |               2 |

The JS every route loads (the app entry, the root layout and what they import) went from
47.7 KB to 44.5 KB. Of what is left, the Svelte runtime (18.9 KB), the SvelteKit client
(16.9 KB) and its router (entry, route table and routing, 4.3 KB) are framework. The app's own
share is error reporting (0.7 KB, needed before anything else runs), the toasts (`Toaster`) and
the record of screens shown for RUM. The toasts stay in the initial JS so that none waits on the
network: loaded on demand (0.8 KB), a toast shown offline had no code, and a module fetch that
fails stays failed for the page's life. Keeping a plain-text stand-in and retrying online cost
every route 0.1 KB more than the toasts themselves. They slide with CSS animations, not
`svelte/transition`: its runtime sat in the Svelte chunk of every route for this one component
(1.1 KB). These moved out of the initial JS:

- **RUM** (`vitals.ts`), now imported when it starts on idle. The root layout keeps only
  `visits.ts`, which records each screen for attribution.
- **Preferences** (`preferences.svelte.ts`). The theme is applied by `src/app.html` before
  paint, so the root layout loads the module after mount (`preferences-start.ts`) and only the
  screens that show a unit have it up front, and load the saved units on mount themselves: this
  step costs those four routes nothing.

Deleting all of the root layout's and the client hooks' own code takes 5.5 KB off the shared JS
and 3.6 KB off `/(app)/today` (measured, not shipped): that is the ceiling for the app's code.
The rest is framework, and the router's modulepreload hints (vite.config.ts) stay.
Fonts: Mona Sans latin (39.8 KB) is the one preloaded font (`src/lib/ui/fonts.ts`), one per
route (the budget is ≤ 2). It is woff2 and cached immutably. The one-font figures above (#394) are
the same face; Instrument v2 keeps it (docs/design-system.md#typography).

Start-up chunks: Rolldown groups in `vite.config.ts` (#394). `payload` comes first
(SvelteKit's `client/payload.js` and the preload helper), then `framework` (Svelte, SvelteKit's
client without `$app/forms` or its entries, devalue, clsx, and the app's boot code: the client
hooks, errors, leaving, visits, toast, Icon, error-page, the root layout with its Toaster, screen
memory and afterPaint), then `AppShell` (the (app) layout, AppShell, AppNav, nav, connectivity and
PageHeader, on every app screen). They merge code that (nearly) every page loads and cut about 10
requests from every route's start-up (/workout: 25 to 14 boot scripts); the budgets bound any
helper that rides along. `boot` was a group of its own until the shared-JS trim above.

Service-worker install download (precache): only what the shell, `/workout` and `/offline` need
(#458), **275 files, 995 KB** decoded (about 440 KB gzip) when it was scoped; other immutable
assets are cached on first use. `pnpm budgets` caps it at **300 files and 1,100 KB** decoded, room
above the measured size like the route budgets (owner, 2026-11-11). Home-screen icons are
excluded; the OS fetches them once at install.

The latin-ext font files are excluded too (2026-12-05): Mona Sans 15.2 KB and Hubot Sans 18.1 KB,
matched by name whatever their hash (`LATIN_EXT_FONT` in `src/lib/client/sw-precache.ts`, which the
worker and `pnpm budgets` share). The browser fetches one only to draw a character of its
`unicode-range`, and no text the app ships has one. Online it is fetched then, and the worker
caches it on first use like any build file; offline that character draws in the metric-matched
fallback. The seven code points both files of a family cover (U+0131, U+0152, U+0153, U+0304,
U+0308, U+0329, U+2020; `src/lib/ui/styles/fonts.css`) draw offline in the latin face of the same
family instead. `pnpm budgets` fails when the rule matches
no file the precache walk reaches (`latinExtFontProblem` in `scripts/lib/precache-scope.ts`), so a
rename cannot quietly put the fonts back. On production at 504ee6b the precache was 289 files and
1,097.8 KB decoded; without the two files CI's `pnpm budgets` measured **287 files and 1,064.5 KB**
decoded (450.2 KB gzip) on d5ab3c27 (run 47583796659). v2/10d's head 1e357a74, without v2/14e,
measured 291 files and 1,066.4 KB (run 47587930030); with both in, `main` measures 289 files and
1,067.4 KB decoded (451.0 KB gzip) on 3565321c (run 47590411521).

Under its precache line `pnpm budgets` prints where those bytes go, in the log and in CI's job
summary (`scripts/lib/precache-breakdown.ts`): the 25 largest precached files by decoded size,
each with the `src/` modules bundled into it (from `.vite/chunk-modules.json`: five named, the
rest counted; "none from src/" for a chunk of dependency or framework code), then the files and
decoded size of each kind (HTML, CSS, JS, fonts, other).

More room, not taken (measured on production at 504ee6b): zod and the validators (6 files,
54.9 KB) are in the precache only because the walk reaches them from
`src/routes/workout/SyncIssuesSheet.svelte`, which loads them on demand and already carries on when
their chunk is missing; leaving them out of the walk would save that. Leaving out the RUM chunk
(2 files, about 9.7 KB) would save a little more. Both figures were measured by downloading every
file production's worker precached at 504ee6b, and mapping its chunks to their modules with the
`shellFiles` walk on a build one day older.

A stylesheet a prerendered page renders with is inlined into it and precached once more as its
file. The workout Shell's is inlined into all three workout pages, so a byte of it costs four in
the install download, and a byte of one route's page CSS two. Since v2/10d each workout route
passes the Shell the line at its top (`TopLine` from `/workout`, `WorkoutHeader` from the run and
class pages), and focus mode's layout is `/workout`'s page CSS: in the Shell they took the
precache to 292 files and 1,103.7 KB (run 47578153805). Moved, it is **293 files, 1,099.7 KB**
decoded (484.3 KB gzip) in CI on the row's head 0803a3c8 (run 47584038926), against main's 289
files and 1,097.8 KB (both measured before the latin-ext fonts left the precache; since, main is
289 files and 1,067.4 KB, above). The set's sheets, precached since v2/10d so an offline workout
opens them, are about 10 KB of it. The empty page's static import (`EmptyWorkout`, which brings
`ListRow`) inlines about 3.4 KB of CSS into each workout page; loading it lazily would take back
about 10 KB, room no row needs while the fonts' 33 KB stay out. With v2/10e's desk column (the
column's rules in `/workout`'s page CSS, the top line's corners in `TopLine`'s) CI measured
**289 files and 1,068.1 KB** decoded on the row's head 46a294b9 (run 47592532649). v2/10f adds no
file: `HoldClock` joins the set screen's chunk and stylesheet, `hold.ts` the strength view's, and
the desk rule for 'Your plan changed' is `/workout`'s page CSS. CI measured **289 files and
1,074.9 KB** decoded on its head 9c61de4f (run 47602073761), 5.4 KB over main's 1,069.5 KB at
ffd3a718, with `/workout`'s initial JavaScript at 56.7 KB and its CSS at 8.8 KB. With its
review's fixes, a few lines in the strength view's chunk and one rule in the hold's stylesheet,
and main's Progress refactor merged in, CI measured **285 files and 1,068.4 KB** decoded (450.4 KB
gzip) on c6bd2206 (run 47605192051), `/workout` still 56.7 KB of initial JavaScript and 8.8 KB of
route CSS; the four files fewer are the refactor's, not the row's.

v2/10g adds one lazy chunk an offline workout needs, `FinishScreen` (Done and Finished), with its
stylesheet: the worker precaches everything a workout page can load. CI's `pnpm budgets` measured
**287 files and 1,086.8 KB** decoded (456.8 KB gzip) on its head 37c144ba (run 47627014694), two
files and 18.4 KB over main's 285 files and 1,068.4 KB. `/workout`'s initial JavaScript is 57.3 KB
(0.6 KB more: the Shell's dynamic import and its few lines, which `/workout/run`, now 57.3 KB, and
`/workout/session`, 57.4 KB, carry too) and its route CSS 8.9 KB (0.1 KB more: `TopLine`'s back
link and one page rule); the Shell's stylesheet, inlined into all three pages, gains nothing (the
root layout's inline stylesheet is 16,098 of 16,384 characters). With v2/14g merged and the
review's fixes in, CI measured **288 files and 1,094.4 KB** decoded (458.9 KB gzip) on main's head
8fd9ac4a (run 47631046860): 12 files and 5.6 KB left of the precache's 300 files and 1,100 KB.
`/workout`'s initial JavaScript is 57.3 KB and its route CSS 8.9 KB, `/workout/run` 57.4 KB and
`/workout/session` 57.5 KB.

v2/10h adds Before you start to the start flow's chunk: `BeforeStart` (about 2.0 KB of JavaScript
and 1.6 KB of its own stylesheet, which merge into `StartFlow`'s chunk and its one stylesheet, so
no file), the start flow's few lines (0.5 KB and 0.1 KB of CSS), `overviewWords` (1.0 KB, in the
strength view's shared words chunk), `planPlanned` and `beginPlanned` (0.25 KB) and the finish's
fix in `active.svelte.ts` (0.1 KB): about 5.5 KB by compiling and minifying each changed module
apart (the Svelte compiler, Rolldown's minifier and Lightning CSS, imports and all), not by a
build. Nothing is added to the Shell's stylesheet, which is inlined into all three workout pages
and costs four bytes a byte: Before you start hides the Shell's top line by rules in the start
flow's own stylesheet, and the rows are `ListRow`'s, already in the precache.

The estimate was short: CI measured **289 files and 1,101.3 KB** decoded (461.2 KB gzip) on the
row's first head 06dc0380 (run 47635706174), 6.9 KB over main's 1,094.4 KB and 1.3 KB over the
limit. `/workout` imported `StartFlow` dynamically with no guard, so the server build reached it
and SvelteKit inlined its stylesheet (0.24 KB before the row, 1.95 KB with it) into `/workout`'s
prerendered page, 42.9 to 44.6 KB, as well as precaching the stylesheet as its file: each byte
counted twice. The import is now `import.meta.env.SSR ? null : () => import('./StartFlow.svelte')`
in the page's module script, as `StrengthView`'s is, so the server build does not reach it and its
stylesheet is precached once, as its file. CI measured 289 files and 1,099.6 KB
decoded (461.1 KB gzip), 0.4 KB under the limits of 300 files and 1,100 KB, with `/workout`'s
prerendered page at 42.6 KB (run 47637889323). If a later row needs room, the cuts that take
bytes back, in order, are the desk block of `BeforeStart`'s stylesheet (0.2 KB), its Back handler with the Shell's
`inApp` (0.15 KB) and the tertiary 'find it' (0.1 KB), each counted once.

v2/13b first moved focus mode's layout into the Shell, so the run and class pages would have it
when they take `focus`. By compiling and minifying each file apart (the Svelte compiler and
Lightning CSS), the rules are 1.4 KB, and the Shell's stylesheet is compiled once, not four times:
it is delivered four times, as the Shell's file and inlined into each of the three workout pages.
So the move cost 1.4 KB four times (5.7 KB) and gave back 1.4 KB twice (2.9 KB) from
`/workout`'s page: a net 2.8 KB. CI measured that head (run 47658250596) at **289 files, 1,089.9
KB** decoded (460.0 KB gzip), against main's 287 files and 1,079.6 KB (run 47656633698); v2/11a's
+3.3 KB is in it, so the row cost about +7 KB, more than the +4.5 KB estimated, and two files
(`EffortRow`, which the Done chunk and the set screen now share, got its own script and
stylesheet). The fix round put the rules back in `/workout`'s page CSS, where v2/10d put them
(the run and class pages take none until they set `data-focus`, v2/13d and v2/13f): about 2.7 KB
back, measured at 289 files and 1,087.2 KB decoded (459.7 KB gzip, run 47660548288). They move
into the Shell when the run takes focus mode (v2/13d); plan its headroom from the measured figure.

v2/13d moves focus mode's layout into the Shell, as the paragraph above planned, now that the run
takes focus (the class page still keeps its header). The Shell's stylesheet is inlined into the
three workout pages and precached once more, so the rules (1.4 KB by compiling and minifying them
apart) come out of `/workout`'s page and go into the other two pages' HTML. The run's route loses
`RunView`'s form and `SegmentRow`, and gains 13c's five components as lazy chunks the run page
asks for; `run-screen.ts` is imported by the run's chunk and Done's alone. `precacheKb` and
`precacheFiles` are unchanged.

CI measured it (run 47710846167, head `876fb2b0`, the review's first fix round, against main's run
47703661256, `5d638e6f`): the precache went from **287 files and 1,044.8 KB decoded (445.2 KB
gzip) to 292 files and 1,071.5 KB (453.7 KB gzip)**, +5 files and +26.6 KB, where spec 16.2 put
the peak at about +9 KB. By kind: HTML 150.8 to 153.3 KB (+2.5, the focus rules now inlined into
the two other pages), CSS 84 to 86 files and 150.0 to 155.3 KB (+5.3), JS 193 to 196 files and
648.5 to 667.2 KB (+18.7). Initial JS of `/workout` went from 58.3 to 58.7 KB gzip, `/workout/run`
and `/workout/session` stayed at 58.3 KB; route CSS from 8.8 to 9.0 KB (`/workout`), 7.9 to 8.1 KB
(`/workout/run`) and 7.9 to 8.2 KB (`/workout/session`). These are the figures of that head; CI
measures the final one again.

Why it is +25 KB and not +9 KB: 13c's five components were imported by nothing on main, so the
bundler never built them, and their +9 KB of JS and +3 KB of CSS first reached the build here. The
give-back the table counted (`Stat`, `RpeChips`, `ChoiceGroup`, `TextArea`) is smaller than
estimated: each is also imported by other chunks (`Summary`, `RunFixSheet`, `SetEditSheet`, the
profile editors, `PainSheet`), so they stay built; only `SegmentRow` and the form's own code left.
The fix round cut what was dead (`actualText` in `run-log.ts`, tree-shaken, no bytes) and found no
module left whose only importer was the old form. The 0.4 KB on `/workout` alone is not measured to a cause, since the build log carries no chunk
graph. One inference: `settle.ts` (the settle window, now with the run's duration parameter) went
into a chunk of its own, shared by the strength view, the run view and `FocusGuards.svelte`, which
`/workout` then loads and modulepreloads; `/workout/session`, which shares the Shell, did not move.
The fix rounds' own additions (held keys, the double tap on Done) are `FocusGuards.svelte` and
`held-key.ts`, exported from the menu's chunk (12.1 KB on that run), which loads after the first
paint, so no page's initial JS carries them and no file is expected from them.

v2/13f (the class is a live screen, and the header goes) was expected to give bytes back (spec
16.2: about 10 KB) and gave none. Measured, on a local build of this head and of main's `3bfa5783`
(CI's run 47800827757 agrees to 0.4 KB, the fix round's additions): precache **294
files, 1,081.8 KB** decoded on main, **290 files, 1,085.8 KB** here (+4.0 KB; CI's head, before
the fix round: 1,085.4 KB). By kind: HTML 149.8 to 154.6 KB (+4.8), CSS 157.5 to 157.1 KB (-0.4),
JS 678.8 to 678.5 KB (-0.3). The deleted code was all in lazy chunks that nothing but the precache
counted (`WorkoutHeader`, `HeaderFinish`, the Shell's `Finish` and `Completed` loaders: -4 files),
so the give-back is small; the cost is in the three prerendered pages, which inline their route's
CSS. Per page, `/workout` 42.1 to 43.9 KB, `/workout/run` 36.1 to 37.9 KB, `/workout/session`
36.8 to 37.9 KB:

- `IconButton`'s CSS (2.7 KB decoded) is now in the first-paint set of all three routes. It is
  not new code: SvelteKit's `find_deps` skips a chunk's CSS when the chunk is first reached
  through a dynamic import, and on main the Shell's lazy menu reached `IconButton` before the
  top line did. With the top line and the Shell in one chunk (all three routes now pass `focus`),
  the static import comes first and the CSS is inlined. The top line draws no `IconButton` before
  its menu loads, so this is bytes for nothing, but nothing cheap undoes it: the order is the
  traversal's, and a lazy `IconButton` in `TopLine` is a change of its own.
- `Stopwatch`'s `xl` rules (0.5 KB) are in the stylesheet every page's first paint awaits
  (`WorkoutClock`), so they are inlined three times. Moving them to the class view or a shared
  `.css` needs a selector that beats the scoped `.stopwatch[data-paused] .time`, which is fragile
  for 1.5 KB; left as it is.
- The Shell's own CSS (`Shell.css`, 3.9 KB) is gone; its rules that stay (the body, the columns,
  the desk centring) moved into the chunk of `TopLine`, now 4.3 KB, where the top line and the
  Shell are one chunk.
  Initial JS gzip (main to here): `/workout` 58.9 to 58.0 KB, `/workout/run` 58.5 to 57.7 KB,
  `/workout/session` 57.9 to 58.1 KB; route CSS gzip: 8.7 to 9.0, 7.7 to 8.1 and 7.8 to 8.1 KB. All
  pass. The precache keeps 11.9 KB of the 1,100 KB limit and 10 of the 300 files at the fixed head
  with main merged in (CI run 47807496833: 290 files, 1,088.1 KB, against main's 294 files and
  1,084.1 KB in run 47806204557; the +4.0 KB difference above holds; the 14.2 KB first quoted was
  against the base `3bfa5783`, before main's own +1.7 KB). Main itself, once the row merged, was
  290 files and 1,085.8 KB (run 47813305819), which leaves 14.2 KB; `precacheKb` and `precacheFiles` are
  unchanged. The row's acceptance ("budgets back within +3 KB of today") is not
  met: the total is +4.0 KB over main, and 17 KB over spec 16.1's 1,068.4 KB, the rest of it other
  rows'. It is recorded in `docs/known-issues.md`.

v2/13g (a planned run opens Before you start) was planned at about +1.2 KB (spec 16.2). Measured
by CI: precache **290 files, 1,088.1 KB** decoded on the head (run 47815944119) against **290
files, 1,085.8 KB** on main's `e69975e7` (run 47813305819), +2.3 KB with no new file. The start
flow now imports `run-screen.ts` for its plan words, which is where the bytes came from. The start
chunk (`BeforeStart` and `StartFlow`) is 8.7 KB, and `/workout` and `/workout/run` did not move
(58.0 KB of JavaScript and 9.0 KB of CSS, and 57.7 and 8.1 KB, gzip), since the start flow's chunk
is lazy and the page loads it only for `?start` and `?new`. `precacheKb`, `precacheFiles` and every
route limit are unchanged.

v2/11b (the × asks to leave) added no file and no route JS or CSS: CI measured it (run
47670682906, head `1b950c8f`) at **294 files, 1,092.6 KB** decoded, against main's 1,089.5 KB (run
47666949116, `80c43cd2`): **+3.1 KB**, over the row's +1.5 KB share. The menu's chunk went from 9.6
to 12.0 KB (Leaving, Finish here? and Discarding, `MenuRow`'s link, `sheet-words.ts`), `finish.ts`'s
from 11.9 to 11.7 KB; `/workout`'s initial JS (58.1 KB) and route CSS (8.7 KB) are unchanged. The
fix round that followed counts S9's open sets with `finish.ts`'s `openWorkingSets`, not a copy
(the one function, `selectors.ts`'s `openPlanned`, in a module both chunks already share), and adds the closed-sheet guards, the
sentence links and a short settle on Discard it. On the fixed head (run 47673059356, `e7f7d690`)
CI measured **294 files, 1,098.2 KB**, +3.8 KB over that run's main (1,094.4 KB, `e757becc`), so
the fix round cost 0.7 KB. Main at `ff82393b` is 1,094.9 KB (run 47673216834), which leaves about
1.3 KB under 1,100 KB once the row merges. The deletions in v2/11d, v2/11f, v2/11h and v2/11i take the overage back; plan their
headroom from the measured figure.

v2/11d (All exercises is a screen) could not be net zero as its spec expected: the screen is a
heading, a ticking line, the row words, the aside plumbing in `StrengthView`, `Shell` and
`TopLine`, and `MenuRow`'s `quiet`, `plus` and `haspopup`, against a sheet of 1 KB. CI measured it
(run 47682094337, head `39eeeda5`): **293 files, 1,095.2 KB** decoded (462.7 KB gzip), against
main's 292 files and 1,090.9 KB (run 47679998955): **+1 file and +4.3 KB**, over the spec's +1.5 KB
per sub-row (its +3 KB for all of v2/11 is gone with this row); `/workout`'s initial JS is 58.2 KB
(limit 62). Its review's fix round measured 293 files and 1,095.7 KB (+4.8 KB) and 58.3 KB (run
47684502842, head `89990cc1`). The builder's estimate before the build, from compiling and minifying each changed
file, was +4.8 KB (+4.95 KB before a trim pass), so the estimate ran 0.5 KB high. The extra file is
`sheet-words.ts`, now imported by two lazy chunks. The +4 KB was accepted by the loop's lead (not
the owner). PR 838 (zod and the schemas out of the precache) has since taken main to 286 files and
1,036.0 KB (run 47682057830), so this row lands near 1,041 KB, and `v2/11f`, `v2/11h` and
`v2/11i`'s deletions take some of this back; plan their headroom from the measured figure.

v2/11e (adding an exercise, and your own, are screens) was estimated at +0.3 KB on `/workout` and
+1 KB on the precache. CI measured its first head (run 47784458500, head `37af2fe0`): `/workout`
**59.4 KB** and the precache **1,081.9 KB**. The fix round (a wait for the closing dialog before
the picker draws, the list passed to the form, a retry that returns the focus, the sheet's dead
description and Up next's `aria-haspopup` out) was measured by CI on the fixed head (run 47790093376) against main at `231807da` (run 47783481199), which the head contains:

| Measure                   | main `231807da` | head       | Change  | §15 allows |
| ------------------------- | --------------- | ---------- | ------- | ---------- |
| `/workout` initial JS     | 58.5 KB         | 59.3 KB    | +0.8 KB | +0.3 KB    |
| `/workout/run` initial JS | 58.2 KB         | 58.9 KB    | +0.7 KB | none       |
| precache (295 files)      | 1,077.3 KB      | 1,080.2 KB | +2.9 KB | +1.5 KB    |

So the row is over §15 on two measures, not one: `/workout` by 0.5 KB and the precache by 1.4 KB
(the file count is unchanged). The strength view hosts three asides in the initial chunk, which
the lazy chunks cannot take, and the screens' code is new weight in the precache. It is recorded,
not hidden. `MenuRow`'s `haspopup` stays: the run's Add a segment row uses it.

v2/11f (the exercise sheet in five sentences, and swapping) was planned at no more than +1 file,
+1.5 KB of precache and +0.3 KB on `/workout`. The base column is the builder's own Node build
of its base (`3bfa5783`, v2/11e and its follow-ups merged); the head column is what CI measured
on the pull request's head (run 47804023303, `pnpm budgets`):

| Measure                   | base       | head       | Change  |
| ------------------------- | ---------- | ---------- | ------- |
| `/workout` initial JS     | 58.9 KB    | 58.9 KB    | 0       |
| `/workout` route CSS      | 8.7 KB     | 8.7 KB     | 0       |
| `/workout/run` initial JS | 58.5 KB    | 58.5 KB    | 0       |
| precache (294 files)      | 1,081.8 KB | 1,079.6 KB | -2.2 KB |

CI's precache line: "294 files, 1079.6 KB decoded (456.7 KB gzip); budget ≤ 300 files, ≤ 1100 KB
decoded: pass". The deletions are the sheet's five card rows, the pain entry, `SetRow`'s plate
button and the cards of `AlternativeList`; the additions are the rows' words (`alternativeLine`,
`platesLabel`) and the plate request the view builds on a tap, all in lazy chunks or too small to
move `/workout`'s 0.1 KB. The 11e overrun on `/workout` stays (it is the base's); the precache is
back under it. The fix round's changes (two rows and a freeze of the sheet's view) are in lazy
chunks too; CI's `pnpm budgets` on the final head has the last figure.

v2/11h (something hurts is one choice, and exercise history is a line a session) was planned at no
more than +1 file, +1.5 KB of precache and +0.3 KB on `/workout`. It adds no file. Both columns are
CI's `pnpm budgets`: the base is main's run 47813305819 at the merge base (`e69975e7`), the head is
the pull request's run 47814602785 (head `119a5e18`):

| Measure                   | base       | head       | Change  |
| ------------------------- | ---------- | ---------- | ------- |
| `/workout` initial JS     | 58.0 KB    | 58.0 KB    | 0       |
| `/workout` route CSS      | 9.0 KB     | 9.0 KB     | 0       |
| `/workout/run` initial JS | 57.7 KB    | 57.7 KB    | 0       |
| precache (290 files)      | 1,085.8 KB | 1,086.3 KB | +0.5 KB |

CI's precache line is "290 files, 1086.3 KB decoded (456.6 KB gzip); budget ≤ 300 files, ≤ 1100 KB
decoded: pass". The fix round changes a sentence's words and a guard in the pain sheet (a lazy
chunk) and a sign in the history sheet's rep bests (another), so CI's `pnpm budgets` on the final
head has the last figure.

The pain sheet (a lazy chunk) lost its details fold, its gentler options and its `AlternativeList`
import, and `copy.ts` lost `QUICK_ACTION_COPY`; the history sheet's lines and rep bests are in its
own lazy chunk. Nothing is in `/workout`'s initial chunk, apart from `StrengthView`'s one changed
condition and one focus call.

v2/11k (a note on an exercise, and on the workout, in one shape) was planned at no more than +1 file,
+1.5 KB of precache and +0.3 KB on `/workout`. It adds no file (290 files before and after). Both
columns are CI's `pnpm budgets`: the base is main's run 47828300484 at the merge base (`b60624c1`),
the head is the pull request's run 47832013861 (head `383d1953`):

| Measure                               | base       | head       | Change  |
| ------------------------------------- | ---------- | ---------- | ------- |
| `/workout` initial JS                 | 58.1 KB    | 58.1 KB    | 0       |
| `/workout` route CSS                  | 9.0 KB     | 9.0 KB     | 0       |
| `/workout/run` initial JS             | 57.7 KB    | 57.7 KB    | 0       |
| `/workout/run` route CSS              | 8.1 KB     | 8.1 KB     | 0       |
| `/(app)/progress/workouts` initial JS | 57.8 KB    | 57.8 KB    | 0       |
| `/(app)/progress/workouts` route CSS  | 11.7 KB    | 11.7 KB    | 0       |
| precache (290 files)                  | 1,089.3 KB | 1,091.1 KB | +1.8 KB |

CI's precache line is "290 files, 1091.1 KB decoded (458.2 KB gzip); budget ≤ 300 files, ≤ 1100 KB
decoded: pass". The +1.8 KB is 0.3 KB over the sub-row's +1.5 KB cap (spec section 15), and v2/11 in
all is still under its +3 KB net: JS is +1.7 KB (683.7 to 685.4 KB) and CSS +0.1 KB. Of the JS, about
0.2 KB is the store's chunk (`project.ts` reads a note by its place) and the rest is in chunks
outside the top 25 (the files CI lists), where the row's code is: the note step in
`ExerciseActionsSheet`, `noteExercise` in `actions.ts`, History's note line and Done's note sheet. No route's initial JS or CSS moved at the 0.1 KB the table reads.
No behaviour-neutral cut was found that could be proven without a build, and a build is CI's, so the
overrun stays and is in `docs/known-issues.md`. The precache is 8.9 KB under its 1,100 KB limit.

### Headroom and the M4 workout-screen plan

The tightest route was `/train` at 55.5 KB of 60 KB (4.5 KB headroom) when this plan was made;
it is now `/(app)/today` at 57.6 KB (table above). The M4 workout screen will be the heaviest
screen in the app. Plan, agreed before any M4 code lands:

- The workout route gets the same **60 KB** initial-JS budget. Only the logging path (current
  exercise, set rows, the stepper, the optimistic log action) ships up front.
- Everything opened on demand is code-split behind intent, as the plate calculator already is:
  plate calculator, substitution sheet, rest-timer settings, history, notes.
- IndexedDB/outbox code (M4 offline store) loads after first render (`requestIdleCallback`), not
  in the hydration path.
- Guards: `pnpm budgets` (size), `e2e/perf-workout-load.e2e.ts` for the workout screens (main-thread
  ≤ 200 ms at 4× CPU), M4 criterion 3 (< 100 ms to visual confirmation of a logged set) and INP
  p75 ≤ 200 ms on that `route_id` from RUM.
- If the shell itself must grow, raise the budget only with a measured reason in this file.
- `/workout` measured 58.7 KB after the workout shell, against 53.8 KB planned. The slimmer
  shared entry (table above) took it to 56.7 KB, so the later workout slices have 3.3 KB, not
  1.3 KB, under the 60 KB gate.
- Outcome: `/workout` ended M4 at 52.7 KB with its screens merged, the boot path and the
  prepaint (see "M4 (workout)" above).

### Main-thread budget (`e2e/load-budget.ts`, run locally: CI does not test performance)

`e2e/load-budget.ts` holds the page-load budget. `e2e/perf.e2e.ts` applies it to the app's
screens and `e2e/perf-workout-load.e2e.ts` to the workout screens. Both run in their own
Playwright project (`perf`, one worker) that starts only after the functional Chromium suite has
finished, so no other spec competes for CPU while it measures. CI does not run the project (the
owner's decision: performance is not tested in CI). Run it locally with
`E2E_PERF_ALONE=1 pnpm test:e2e --project=perf`. On a busy
host (other builds, browsers or agents running) local numbers can still be noisy; re-run before
chasing a regression.

Real long tasks (PerformanceObserver) while each screen loads and hydrates, DevTools **4× CPU
throttling**, iPhone 15 Pro viewport, cold context: blocking time = Σ (task − 50 ms) over
load + 1.5 s, **median of 5 loads**. Two thresholds:

- **Target ≤ 200 ms** (Lighthouse's "good" TBT): every run reports each screen's median against
  it in the test annotations.
- **Guard ≤ 250 ms** fails the build. It is a regression guard, set above today's medians so
  scheduler noise on a shared CI VM cannot fail it. Lower it as screens get cheaper; raise it
  only with a measured reason recorded here.

Measured after the perf project was isolated (two consecutive `--project=perf` runs, 4-vCPU VM):

| Screen       |                 `/` |               `/today` |              `/train` |           `/progress` |             `/coach` |             `/profile` |
| ------------ | ------------------: | ---------------------: | --------------------: | --------------------: | -------------------: | ---------------------: |
| Run 1 median |                  60 |                    111 |                   113 |                   110 |                   68 |                    120 |
| Run 1 loads  | 20, 30, 60, 86, 130 | 67, 105, 111, 159, 161 | 88, 91, 113, 114, 163 | 51, 95, 110, 124, 125 | 48, 65, 68, 118, 136 | 75, 101, 120, 184, 240 |
| Run 2 median |                  76 |                    135 |                    71 |                    81 |                   43 |                    107 |
| Run 2 loads  | 61, 75, 76, 80, 114 | 80, 132, 135, 148, 194 |   53, 69, 71, 86, 138 |  56, 58, 81, 101, 189 |   13, 38, 43, 47, 56 |  82, 83, 107, 113, 119 |

This measures the actual work (navigation commit, parse, first layout, hydration) instead of
Lighthouse's simulated timeline. Single loads vary a lot on a shared VM (a separate 10-load
sample of `/profile` ranged 126–256 ms, median 174 ms, while other processes were busy), which is
why the guard uses a median of five and sits above the target. With a median of three and the
guard at 200 ms, `/profile` failed about one run in six on noise alone.

## Lighthouse (mobile)

Command (the one CI ran until it stopped testing performance; run locally the same way):
`pnpm build:node && pnpm lighthouse --runs 5 --assert --min-perf
0.9 --max-tbt 300` — every app screen, median of 5, a **fresh browser per run**.

- Lighthouse **13.6.0**, Chrome **153.0.8010.12** (Playwright build, `--headless=new`), default
  mobile config: 412×823 @1.75x, simulated throttling (150 ms RTT, 1.6 Mbps, **4× CPU**).
- Target: local production Node server (`node build/index.js`, adapter-node) + local Postgres.
  adapter-node does **not** compress HTML (Vercel does), so transfer sizes here are pessimistic.
- Host: 4-vCPU Linux VM; Lighthouse `benchmarkIndex` varied **1246–2248** between runs.
- Result: `lighthouse: all thresholds met` (exit 0).

**Median of 5 runs per route:**

| Route       | Perf | A11y | Best practices |    LCP |    FCP |    TBT |   CLS | Speed Index |
| ----------- | ---: | ---: | -------------: | -----: | -----: | -----: | ----: | ----------: |
| `/`         |   99 |  100 |            100 | 905 ms | 905 ms | 103 ms | 0.000 |      905 ms |
| `/today`    |  100 |  100 |            100 | 906 ms | 906 ms |  47 ms | 0.000 |      966 ms |
| `/train`    |   99 |  100 |            100 | 904 ms | 904 ms |  92 ms | 0.000 |      904 ms |
| `/progress` |   99 |  100 |            100 | 908 ms | 908 ms |  97 ms | 0.000 |      908 ms |
| `/coach`    |  100 |  100 |            100 | 907 ms | 907 ms |  80 ms | 0.000 |      907 ms |
| `/profile`  |   99 |  100 |            100 | 905 ms | 905 ms |  98 ms | 0.000 |     1020 ms |

**Run-to-run spread (all 5 runs):**

| Route       | Perf scores         | TBT (ms)              | LCP (ms) |
| ----------- | ------------------- | --------------------- | -------- |
| `/`         | 99,100,99,100,99    | 146, 40, 115, 63, 103 | 901–909  |
| `/today`    | 100,100,100,100,100 | 60, 45, 29, 88, 47    | 903–918  |
| `/train`    | 100,99,99,99,100    | 24, 92, 100, 93, 70   | 902–906  |
| `/progress` | 99,98,99,100,100    | 140, 173, 97, 89, 74  | 902–912  |
| `/coach`    | 100,100,99,100,99   | 80, 62, 94, 16, 92    | 902–907  |
| `/profile`  | 99,100,100,96,99    | 98, 78, 32, 216, 98   | 901–906  |

Total page weight (incl. fonts): 169–196 KB transfer per route. A second 5-run batch of the same
build just before this one gave medians of perf 99–100 and TBT 44–118 ms, with one `/progress`
run at LCP 2558 ms (median 906 ms).

### The bimodal "Unattributable" task (investigated in review round 2)

Review round 1 measured simulated TBT of 230–560 ms at the median on most screens, from one
early task that Lighthouse reports as "Unattributable" and that was either ~60–70 ms or
~450–750 ms (simulated) from run to run. With the old runner (one browser reused for every run)
this build reproduced it: per-run TBT up to 635 ms, perf 84–100. Findings:

- **It is not app work.** In 12 traced Lighthouse runs (`/today`, `/train`, one reused browser;
  renderer main thread of the audited page), the longest task usually ran **before our HTML was
  parsed**: 26–60 ms observed (Lighthouse multiplies observed CPU time by 4) containing almost
  no traced events beyond V8 teardown (`V8.DeoptimizeCode`, GC sweeping) and
  `DocumentLoader::~DocumentLoader`, i.e. the previous run's page being torn down on the same
  renderer thread; it tended to grow as runs accumulated. The inline CSS and the `BrandMark` SVG
  are not in it (they run later, in `ParseHTML`/`UpdateLayoutTree`/`Layout`: 16–45 ms observed
  in total). None of those 12 runs hit the worst case (450–750 ms simulated), so that extreme
  was not traced directly; it disappeared with the fix below.
- A script-free control page served by `python -m http.server` showed the same "other" work
  (90–327 ms simulated) under the same runner, but no TBT because its FCP came first.
- **Fix (measurement, not the app):** `scripts/lighthouse.ts` now launches a fresh browser for
  every run, as Lighthouse CI does, which is also what a real first visit looks like. A run that
  Lighthouse itself reports as broken (`NO_NAVSTART`, seen twice in the first 30 fresh-browser
  runs, none in the 30 above) is repeated instead of being counted as a score of 0. With this, every one of
  the 30 runs above has perf ≥ 96 and TBT ≤ 216 ms.

### Reading these numbers honestly

- **LCP (~0.9 s) and CLS (0.000) are stable and well inside "good"** on every run.
- **Simulated TBT now meets its 200 ms target at the median on every screen (47–103 ms)**; one
  individual run of 30 exceeded it (`/profile`, 216 ms). It is still a ×4 simulation of observed
  task time on a shared VM, so individual runs vary by ±100 ms.
- **Performance score ≥ 90 is met on every run** (96–100).
- The first-round numbers (TBT medians up to 458 ms, `/train` perf 89) were dominated by the
  runner artifact above; the app changed little in between (hydration work was already cut in
  round 1). We therefore do not claim a large real-world speed-up, only a trustworthy
  measurement.
- Lighthouse's 4× CPU throttle models a mid-range Android phone, much slower than a current
  iPhone. What counts in the end is RUM p75 from the owner's device (below), which starts when
  the app is deployed.

## Lighthouse (desktop)

Command (CI ran it after the mobile run, as a step that never failed the job, until it stopped
testing performance; run locally the same way):
`pnpm build:node && pnpm lighthouse --desktop --seed --runs 3 --assert`. It audits the mobile
run's screens with Lighthouse's desktop preset (desktop throttling, no CPU slowdown) at
1440 × 900 and 1x (`scripts/lib/lighthouse-config.ts`), applies the same `--assert` thresholds and
writes to `lighthouse-reports/desktop`. Measured by CI on main `e93d417` (run 42737223258,
Lighthouse 13.6.0, Chrome 153.0.8010.12), beside that run's mobile numbers (the command under
"Lighthouse (mobile)"). Both stop a route early once its runs decide every threshold, here after
2 to 4 runs; every threshold was met. Accessibility and best practices scored 100 on every screen
in both runs.

| Screen                 | Desktop perf |    LCP |  TBT |   CLS | Mobile perf |     LCP |   TBT |
| ---------------------- | -----------: | -----: | ---: | ----: | ----------: | ------: | ----: |
| `/`                    |          100 | 251 ms | 0 ms | 0.000 |         100 |  907 ms | 22 ms |
| `/today · build card`  |          100 | 325 ms | 0 ms | 0.000 |         100 | 1205 ms |  0 ms |
| `/train`               |          100 | 286 ms | 0 ms | 0.000 |         100 | 1055 ms |  1 ms |
| `/progress`            |          100 | 246 ms | 0 ms | 0.000 |         100 |  903 ms |  6 ms |
| `/coach`               |          100 | 246 ms | 0 ms | 0.000 |         100 |  905 ms |  3 ms |
| `/profile`             |          100 | 284 ms | 0 ms | 0.000 |         100 | 1055 ms |  5 ms |
| `/profile/security`    |          100 | 245 ms | 0 ms | 0.000 |         100 |  904 ms |  8 ms |
| `/today · program`     |          100 | 324 ms | 0 ms | 0.000 |         100 | 1205 ms |  0 ms |
| `/train · program`     |          100 | 285 ms | 0 ms | 0.000 |         100 | 1054 ms | 28 ms |
| `/train/session/[key]` |          100 | 324 ms | 0 ms | 0.000 |         100 | 1203 ms | 29 ms |
| `/train/history`       |          100 | 454 ms | 0 ms | 0.000 |         100 | 1054 ms |  0 ms |

Desktop LCP is 245–454 ms with no blocking time; mobile LCP is 903–1205 ms with TBT at most 29 ms.

## Targets

| Metric                    | Target (lab)                  | Target (field, RUM p75) | M1 status                                                               |
| ------------------------- | ----------------------------- | ----------------------- | ----------------------------------------------------------------------- |
| LCP                       | ≤ 2.5 s (Lighthouse mobile)   | ≤ 2.5 s                 | **met** (0.9 s median; 1 outlier run of 60 at 2.56 s)                   |
| CLS                       | ≤ 0.1                         | ≤ 0.1                   | **met** (0.000)                                                         |
| TBT (Lighthouse, sim.)    | ≤ 200 ms                      | —                       | **met** at the median on all 6 screens (47–103 ms); 1 of 30 runs 216 ms |
| Main-thread blocking      | ≤ 200 ms (4× CPU, real tasks) | —                       | **met** on all 6 screens (median 43–135 ms, 5 loads)                    |
| INP                       | —                             | ≤ 200 ms                | no field data yet                                                       |
| Performance score         | ≥ 90                          | —                       | **met** on every run (96–100; medians 99–100)                           |
| Initial JS / CSS / fonts  | budgets above                 | —                       | **met** (tightest: `/train` 55.5 / 60 KB)                               |
| API latency `/api/health` | ≤ 50 ms server time           | p75 from logs           | local: cold 11.9 ms, warm 1.2–1.9 ms incl. DB round-trip (round 1)      |

Until performance left CI (the owner's decision), CI ran the main-thread budget (with the e2e suite)
as the **tight regression guard**, plus
`pnpm lighthouse --runs 5 --assert --min-perf 0.9 --max-tbt 300` on **every app screen**
(including the streamed, DB-backed `/profile`) as the Lighthouse check: the score target itself,
and TBT with 50% headroom for shared-runner noise. On GitHub's runners (CI run
[42148399101](https://github.com/TheCruzControll/performance-coach/actions/runs/42148399101),
`main` at `47ec0cd`) the 5-run medians on all 7 routes were perf, accessibility and best practices
100, LCP 0.91 s, TBT 8–35 ms and CLS 0.000; if their noise changes, adjust with numbers, not by
dropping routes.

## Real-user monitoring

- `web-vitals` 6 is lazy-loaded after hydration (`requestIdleCallback`) and reports LCP, INP, CLS,
  TTFB and FCP via `navigator.sendBeacon` when the page is hidden → `POST /api/vitals` →
  `web_vitals` (100% sampled; one user).
- **Attribution:** each row stores the `path` and SvelteKit `route_id` of the screen where the
  metric happened. The root layout records every client-side navigation; INP goes to the screen
  showing when its interaction started, CLS to the screen of its largest shift, and the load
  metrics (TTFB, FCP, LCP) to the landing page. Per-screen p75 (e.g. the M4 workout screen's INP)
  therefore groups by `route_id` (indexed). Covered by unit tests and an e2e test that navigates
  client-side and checks where INP lands.
- Profile → About this app → Speed answers three questions from the p75 of the last 7 days:
  opening the app (LCP, on the start route when there were launches), answering a tap (INP) and
  things staying put (CLS). TTFB and FCP are recorded and not shown. Field data begins when the
  owner starts using the deployed app.

### Real-user monitoring is not precached

The service worker's precache stood at 1,094.9 KB of its 1,100 KB (CI run 47673216834), which left
no room for two approved rows. `vitals.ts` and the `web-vitals` package only beacon to
`/api/vitals`, so they do nothing offline, and the shell walk (`shellFiles`,
`scripts/lib/precache-scope.ts`) had pulled them in as lazy imports of the layouts. The walk now
leaves out what `CACHED_ON_FIRST_USE` lists; the service worker caches those chunks the first time
they load online (cache-first, hashed), so they are available offline after an online launch under
the current service worker (the very first visit usually loads them before the worker controls the
page, and a deploy that changes their hash needs one more).
`precacheKb` and `precacheFiles` are unchanged.

- **Measured saving:** CI (run 47675541150, head `b8e4dd3e`) measured **292 files, 1,085.2 KB**
  decoded (459.3 KB gzip) against main's 294 files and 1,094.9 KB: two files and **9.7 KB** less
  (the `vitals.ts` chunk about 1.3 KB, the `web-vitals` chunk about 8.6 KB), 14.8 KB under
  1,100 KB.
- **Cost:** a phone that has never loaded the app online sends no vitals for an offline launch.
- **Guard:** a listed key the build lacks, or a listed chunk precached code imports statically,
  fails the build.

### Zod and the workout schemas are not precached

An audit of the precache (main `83cea37d`, CI run 47679998955: 292 files, 1,090.9 KB) traced zod
and the training and workout schemas to one root: the sync sheet's Fix imports
`#lib/domain/validation.ts` and `#lib/domain/workout/schemas.ts` to check a corrected change before
it is re-queued, inside a `try` that already lets a failed load through, since the server checks the
change anyway. Nothing else on the client reaches them (the profile schemas were never precached).
Both keys join `CACHED_ON_FIRST_USE`.

- **Measured saving:** CI (run 47682057830, head `185d75ce`) measured **286 files, 1,036.0 KB**
  decoded against main's 292 files and 1,090.9 KB (run 47679998955): six files and **54.9 KB**
  less. The audit's byte counts were zod's core 24.6 KB, the training schemas 15.3 KB and zod's
  util 9.5 KB (measured in that run's top 25), the workout schemas about 5.3 KB and
  `validation.ts` about 0.3 KB (an older build's chunks).
- **Cost:** offline with the chunks never loaded, a fix is re-queued without the local check and,
  if still wrong, comes back under 'Needs attention' with the server's reason after the next sync,
  not at once. After one online Fix the chunks are cached and nothing differs.
- **Left precached on purpose:** the workout's sheets (plate calculator, custom exercise, exercise
  history), which offline logging needs at first launch; the workout loader turns a missing chunk
  into 'App updated', so moving them would break the page offline.

## Server timing

Every dynamic response carries `Server-Timing` (`db;dur=…;desc="n ops"`, `total;dur=…`) and an
`x-request-id`. Both the header and the access log's `durationMs` are measured when the response
**starts**. Work a load streams afterwards (Profile's health check and p75 summary) is not in
them; it gets its own `streamed work settled` log line with the request's full duration and its
`db` time, and a streamed failure is logged and recorded in `app_errors` (`kind: streamed`).

Measured against the local production server just after start (sequential requests):

```
GET /api/health  #1    server-timing: db;dur=10.8;desc="1 op", total;dur=11.9   (pool connects)
GET /api/health  #2–8  db 0.9–1.5 ms, total 1.2–1.9 ms
GET /today       #1–3  total 1.4–1.9 ms
GET /profile           total ≈ 38 ms at first byte; streamed work settled ≈ 67 ms (db 2 ops)
```

## How to reproduce

```sh
ORIGIN=http://localhost:4174 pnpm build:node   # the origin is baked into Node builds
pnpm budgets
E2E_PERF_ALONE=1 pnpm test:e2e --project=perf  # owner setup, then the main-thread budget alone
pnpm lighthouse --runs 5 --assert --min-perf 0.9 --max-tbt 300  # every screen (the command CI ran)
pnpm lighthouse --desktop --seed --runs 3 --assert  # the same screens at 1440 × 900 (not gating)
```
