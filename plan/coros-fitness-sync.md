# COROS fitness sync

## Context

The owner wears a COROS PACE 4 Pro and follows Runna plans. They want the coach to know their
current fitness (VO2max, Running Fitness, threshold pace, race predictions, recovery, training
load, resting HR, HRV, sleep) and the activities they have done. **COROS runs become completed
workouts in the training log**, because the owner won't log runs in the app. COROS is the
record of every run, so History, Today's "completed" and adherence count them. Fitness metrics
are for the coach only. There is no new Progress screen, because the COROS app already has one. Syncs run daily on a cron and on demand from a
"Sync now" button. The account is in the US region.

What COROS offers (read from support.coros.com and github.com/coroslab/COROS-MCP, 2026-12):

| Path                  | Who can use it                             | Push / webhook | Fitness metrics            |
| --------------------- | ------------------------------------------ | -------------- | -------------------------- |
| Partner API           | Companies with a user base, by application | Yes (~5 min)   | Daily data + FIT           |
| **COROS MCP + OAuth** | Anyone, self-service, single user          | No, we poll    | Yes, all of them           |
| Manual FIT export     | Anyone                                     | No             | Activities only, no VO2max |

There is no webhook for us. The MCP server is the path:

- Endpoint `https://mcpus.coros.com/mcp`, MCP over Streamable HTTP.
- OAuth 2.0 with dynamic client registration (`https://mcpus.coros.com/connect/register`), PKCE
  S256, scopes `openid mcp.tools offline_access`.
- Access token lasts 30 days. The refresh token lasts 180 days and **rotates on every refresh**.
- FIT downloads are capped at 50 per 24 h. We don't use FIT.

Runna has no public API. Its workouts go to the watch, and COROS records the runs, so COROS
covers what was actually run. Runna's plan itself stays out of reach.

MCP tools we call:

| Snapshot field                                          | Tool                                                                                     |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| VO2max, running level, threshold pace, race predictions | `queryEvoLab` (`section=overview`)                                                       |
| Training load and its assessment                        | `queryEvoLab` (`section=trainingLoad`, `days`)                                           |
| Recovery %, level, hours to full                        | `queryEvoLab` (`section=recovery`, current)                                              |
| Resting HR                                              | `queryDailyHealthData` (`metrics=heartRate`, `days`)                                     |
| Sleep HRV and its status                                | `querySleepHrv` (max 7 days)                                                             |
| Sleep score and duration                                | `querySleepOverview`                                                                     |
| Activities                                              | `querySportRecords`, then `queryActivitySummary` and `queryActivityLapData` per activity |

**Main risk.** Most tools return formatted text, not JSON (lap data is JSON). Parsers are built
against real output captured in the prototype, and each snapshot also keeps the raw text so it
can be reparsed later.

## S0 findings (2026-12-07, captured against the owner's account)

- **Dynamic registration and the localhost redirect both work.** `POST /connect/register` with
  `token_endpoint_auth_method: none` returns a `client_id` at once. The token response has
  `access_token`, `refresh_token`, `id_token`, `scope`, `token_type` and `expires_in`.
- **The MCP is plain JSON and stateless.** `initialize` returns `application/json`, sends no
  `mcp-session-id`, and the server is `mcp-server 1.0.0` on protocol `2025-06-18`. A `fetch`
  per call is enough, with no SDK.
- **Results are text, JSON-encoded twice.** `content[0].text` is a JSON string literal
  (`"\"Fitness Assessment Overview\\n...\""`), with no `structuredContent`. Parse it in two
  steps: `JSON.parse(text)`, then the text parser.
- **The account has almost no data yet, because the watch is new.** Fitness has only `Threshold
Pace: 4:45 /km`, with no VO2max, running level or race predictions. Training load says "No
  training load assessment data found." Recovery is `-1%` and `Unknown`. Sport records says
  "No sport records found from ... to ...". Resting HR, sleep, HRV and daily health have real
  values. The empty and unknown outputs are fixtures too.
- **Sport codes come from the tool description.** Runs are `100` outdoor, `101` indoor, `102`
  trail and `103` track. `104` hike and `105` mountain climb are not runs. Strength is `402`,
  and boxing is `906`.
- **Still to capture: an activity list, its detail and laps, and a full fitness overview.** These
  need a recorded activity, and COROS needs some runs before it estimates VO2max. Rerunning
  `node scripts/coros-capture.ts` after the first run reuses the saved token and captures them.
  S5, which imports runs, waits for that capture. S1 to S4 don't.

## S5 findings (2026-12-08, captured after the owner's first run)

- **The activity list is text, one numbered record per activity.** Each ends with
  `LabelId: <id> | SportType: <code>` and carries `Time Window: startTimestamp=… |
endTimestamp=…` in epoch seconds, so the start time needs no time zone.
- **Runna's workout name arrives as COROS's `Location`** ("2.5mi Easy Run"). That is the name
  the import matches planned runs on.
- **The list includes start coordinates.** They are dropped before anything is stored.
- **Detail is text; laps are JSON.** A lap's distance is in centimetres and its pace in seconds
  per km. Of the lap groups, the one with the most laps is the watch's own splits.
- **Recovery and training load are real shapes now.** Recovery reads `Estimated Full Recovery:
12h`. Training load reads `Comment`, `Short-Term Load` and `Long-Term Load` under a bare date,
  with no ratio line, and both loads 0 on a new watch. VO2max and race predictions are still
  not estimated.
- **A read tool must be named `get_…`** (the catalogue's test), so the coach's activity read is
  `get_coros_activities`, not `list_coros_activities` as first planned.

## Approach

Pull on a schedule, store, and read from the store. A server-side COROS client speaks MCP with a
stored, encrypted token pair. A sync takes one dated fitness snapshot and upserts new activities.
Two new coach read tools read the stored rows. No coach turn and no workout ever waits on COROS
(PRD §15, agent principle 5).

Every COROS activity is stored raw in `coros_activities`. **Runs** (road, trail, treadmill,
track) are also imported into the workout log through the services the app already uses.

**Decisions made without asking (say so if any is wrong):**

- **Only runs go into the log.** COROS strength, Muay Thai and other sports stay in
  `coros_activities` for the coach. You log those in the app, and importing them too would make
  duplicates.
- **The log takes totals only.** That means distance, time and average HR, but not segments.
  Laps stay in `coros_activities.laps` for the coach. The catch is that interval pace in the run
  analytics needs interval segments, so an imported interval session counts for mileage but not
  for interval pace. That goes in known issues and is a later slice if it matters.
- **The app wins after an import.** If you edit an imported workout, a re-sync never overwrites
  it. If you delete one, a re-sync never brings it back.

### Data shape

- `coros_connections`, one row per owner: `user_id` (PK), `mcp_url`, `client_id` (from dynamic
  registration), `access_token_enc`, `access_expires_at`, `refresh_token_enc`, `connected_at`,
  `last_sync_at`, `last_sync_status` (`ok | partial | failed | reauth_needed`), `last_sync_error`.
  Tokens are sealed with the AES-256-GCM envelope under a new `COROS_TOKEN_KEY`.
- `coros_fitness_snapshots`: `user_id`, `taken_on` (date in the owner's zone), `taken_at`,
  `vo2max`, `running_level`, `threshold_pace_s_per_km`, `race_predictions` (jsonb, distance →
  seconds), `recovery_pct`, `recovery_level`, `hours_to_full_recovery`, `training_load` (jsonb),
  `resting_hr`, `hrv_ms`, `hrv_status`, `sleep_score`, `sleep_s`, `raw` (jsonb, tool → text),
  `parse_warnings` (text[]). Unique on `(user_id, taken_on)`, upserted, so a same-day re-sync
  replaces the snapshot instead of adding one.
- `coros_activities`: `user_id`, `label_id`, `sport_type` (COROS code), `sport` (our mapped
  name, unknown → `other`), `started_at`, `distance_m`, `duration_s`, `avg_pace_s_per_km`,
  `avg_hr`, `max_hr`, `calories`, `training_load`, `laps` (jsonb), `notes` (COROS feedback text),
  `raw`, `imported_at`, `workout_id` (null unless imported into the log). Unique on
  `(user_id, label_id)`, upserted.
- `workouts` and `run_records`: **no schema change.** An imported workout's `client_id` is a
  UUIDv5 of `coros:<label_id>`, so the existing idempotent services treat a re-import as a
  replay. Provenance is `coros_activities.workout_id`.

Parsers live in pure domain code (`src/lib/domain/coros/`): text in, a typed result plus warnings
out. A field that doesn't parse becomes null with a warning and never fails the sync.

### Sync (`syncCoros({ now, trigger: 'cron' | 'button' })`)

1. Take a Postgres advisory lock, so the cron and the button never run at once. A second caller
   gets `already_running`.
2. If the access token expires within a day, refresh it, and **commit the rotated refresh token
   before any other call**. A crash after that loses nothing. A 401 or `invalid_grant` sets
   `reauth_needed` and stops.
3. Call the six snapshot tools and upsert today's snapshot. A tool that fails leaves its fields
   null, and the status becomes `partial`.
4. Activities: `querySportRecords` from `activities_synced_to − 2 days` (the first sync goes
   back 90 days) to today. Validate the list header, count and record identities before treating
   a range as complete. Split saturated date ranges; report an irreducibly full day as partial.
   For each `label_id` not already stored, get its detail and laps before upserting. Failed calls
   do not mark an activity known. Cap one sync at 40 new activities and 60 list calls, advancing
   only through complete ranges, so the next sync resumes without losing the unfinished range.
5. Import each stored run that has no `workout_id` yet (next section).
6. Write `last_sync_*`.

### Import a run into the log

This is the existing path a run logged in the app takes, so analytics, History and Today need no
changes:

1. `clientId = uuidv5('coros:' + labelId)`. If a workout with that `client_id` exists and is
   deleted, skip it, because you removed it on purpose.
2. **Match a planned session.** Take the active program's current version and call
   `plannedSessionsInRange(day, day)` for the run's local date. Keep the run-kind sessions whose
   lineage has no completed workout yet. If exactly one is left, link it. If there are several,
   take the one whose session type the activity's name suggests ("Tempo", "Interval", "Long",
   "Recovery", "Easy", which is how Runna names its workouts), and otherwise the first by
   position. If none is left, the run goes in off plan.
3. Session type: the planned session's type, else one inferred from the name, else `easy_run`.
   Discipline `running`. The title is the planned session's title or the COROS activity name.
4. `startWorkout`, then `logRun` (distance, duration, avg HR, the COROS notes), then
   `finishWorkout` (`completed`, `finishedAt = started + elapsed`). Each one is a replay if it
   runs again. All of it happens in one transaction, which also sets
   `coros_activities.workout_id`.
5. The audit actor stays `owner`, since it's your own watch. COROS as the source is recorded
   through `workout_id`.

The offline sync (ADR 0012) is not touched. The device's outbox never sees these workouts, they
have their own `client_id`s, and this goes through `startWorkout`, `logRun` and `finishWorkout`,
not through `logSet`, `editSet` or `insertSet`. So `verify-workout-sync` isn't triggered. It runs
once anyway as a check.

### Coach

- `get_coros_fitness`: the latest snapshot with `taken_at` and how stale it is, and 8-week series
  for VO2max, resting HR, HRV and training load. Values are facts with source `coros`. Too little
  data returns `insufficient_data`, never a zero.
- `list_coros_activities`: a date range, defaulting to 14 days. Laps only when the coach asks for
  one activity. COROS notes go out as `untrusted` text.
- Both register in the tool registry, and `docs/coach-tools.md` is regenerated.

### Owner-facing surface (minimal)

A "COROS" row on Profile shows Connect or Disconnect, the last sync time and status, and the
**Sync now** button. Nothing else. `reauth_needed` reads "Reconnect COROS".

## Files to modify

- `src/lib/domain/coros/` (new): `types.ts`, `parse.ts` (plus tests on real fixtures), `sports.ts`
  (COROS sport code → our sport).
- `src/lib/server/coros/` (new): `client.ts` (MCP over HTTP, `tools/call`), `oauth.ts` (register,
  PKCE, exchange, refresh), `tokens.ts` (seal and unseal with the envelope), `mock.ts`
  (deterministic fake MCP for tests and dev).
- `src/lib/server/db/schema/coros.ts` (new), its repository, a new `drizzle/00NN_coros.sql`.
- `src/lib/server/services/coros/` (new): `sync.ts`, `connection.ts`, `facts.ts`, `import.ts`
  (run → workout, planned-session matching).
- `src/lib/domain/coros/match.ts` (new, pure): choose a planned session and infer a session type
  from the activity's name, with unit tests.
- `src/lib/server/agent/tools/coros.ts` (new), plus `registry.ts`.
- Routes: `src/routes/api/coros/connect/+server.ts`, `.../callback/+server.ts`,
  `.../sync/+server.ts` (POST, owner session), `.../disconnect/+server.ts`,
  `src/routes/api/cron/coros/+server.ts`.
- `vercel.json` (second cron), `src/lib/server/env.ts`, `.env.example` (`COROS_TOKEN_KEY`,
  `COROS_MCP_URL`, `COROS_MODE=mock|live`).
- The Profile page row.
- Docs: a new ADR `docs/adr/0022-coros-via-mcp.md` and its row in `docs/adr/README.md`,
  `docs/decisions.md`, `docs/security.md` (a third-party token at rest), `docs/environment.md`,
  `docs/progress.md`, `docs/known-issues.md` (text parsing, Runna's plan unreachable).

## Reuse

- `src/lib/server/backup/envelope.ts`: AES-256-GCM sealing for the tokens. `key.ts` is the
  pattern for loading the key.
- `src/lib/server/auth/cron.ts`: `verifyCronRequest` and `cronRefusal`, copied from
  `src/routes/api/cron/backup/+server.ts`.
- `src/lib/server/services/errors.ts`: `recordServerError` for sync failures (kind `cron`).
- `src/lib/server/agent/tools/define.ts` and `output.ts`: `defineTool`, `metric`, `untrusted`,
  and `toolError`. `tools/weight.ts` is the closest model for a facts-with-source read tool.
- `src/lib/domain/calendar.ts`: `IsoDate` and `addDays` for `taken_on` and the windows.
- The backup run's lock, as the pattern for the advisory lock.
- `src/lib/server/services/training/log.ts`: `startWorkout`, `logRun` and `finishWorkout`, which
  are idempotent by `client_id` and do the import with no new write path.
- `createProgramsRepository(...).currentProgram` and `plannedSessionsInRange`, as
  `getTodayPlan` uses them in `src/lib/server/services/programs/read.ts`, for matching.
- `SESSION_TYPES` in `src/lib/domain/training/vocabulary.ts` for the inferred run type.

## Steps

The steps don't depend on `feature-slice` or `run-queue`. They need two things, both from the
repo rather than those skills:

- **Each step is its own PR, and CI is green before it merges.** A merge to `main` deploys
  production and migrates its database, so CI is the gate. This machine has 8 GB, so the full
  suites run in CI, not here.
- **A git worktree under `../pc-wt/`**, so other sessions sharing the main checkout aren't
  disturbed.

I open each PR, wait for CI, and merge it (or you do). There's no queue row and no train.

One catch: `CLAUDE.md` says "Merge only through `feature-slice`'s gate." Building this without
that skill breaks the rule as written. Either keep the rule and use the skill for this work,
or change that line in `CLAUDE.md` to "merge only with green CI". The second is a one-line edit
and can land with S2. Whether to keep those skills at all is a separate call that doesn't block
this work.

- [ ] **S0 Prototype (blocked on the owner, about 2 minutes).** A local script runs dynamic
      registration with PKCE against `mcpus.coros.com`, and the owner signs in once. It then
      dumps the raw output of every tool above to `tests/fixtures/coros/*.txt`, then
      `tools/list` and `initialize` (to confirm Streamable HTTP and the session header), and
      notes whether the localhost redirect is accepted. This fixes the parser shapes and the
      client before any schema lands.
- [ ] **S1 Domain parsers** on the fixtures, with unit tests. Sport code mapping.
- [ ] **S2 Storage.** Schema, migration, repository, token sealing, env.
- [ ] **S3 Connect.** OAuth routes and the mock MCP, plus the Profile row (Connect, Disconnect,
      status).
- [ ] **S4 Sync.** The service, Sync now, the cron, the lock, refresh and rotation.
- [ ] **S5 Import runs into the log.** The domain matcher, `import.ts`, and wiring into the sync.
- [ ] **S6 Coach tools.** `get_coros_fitness` and `list_coros_activities`, the registry, and the
      generated docs.
- [ ] **S7 Docs.** The ADR, security, env, progress, known issues (interval pace for imported
      runs, Runna's plan unreachable).

## Verification

- Unit: each parser on the captured fixtures, plus a mangled fixture that gives nulls and
  warnings, not a throw.
- Integration (real Postgres, mock MCP): running sync twice gives the same rows. Rotation stores
  the new refresh token before the snapshot calls. `invalid_grant` gives `reauth_needed`. A second
  concurrent sync gets `already_running`. One failing tool gives `partial` and the other fields
  still filled.
- Integration, import: a COROS run on a day with one planned run links to it, and that session
  reads completed through its lineage. A run with no planned run goes in off plan. Importing
  twice gives one workout. An edited imported workout keeps your edit after a re-sync. A deleted
  one stays deleted. A COROS strength session is stored but never imported.
- Unit: the matcher on Runna-style names ("Tempo Run", "Intervals", "Long Run") and on several
  planned runs in one day.
- E2E (mock): Profile shows Connect, then connected, then Sync now updates "last synced". The coach
  answers "what's my VO2max" from the mock's value, citing source `coros`.
- Live, in production after the merge: the owner connects and presses Sync now. Asked "what's my
  VO2max and what did I run this week", the coach matches the COROS app. This week's runs show in
  History, and Today marks the matching planned runs completed. The next morning, the
  cron's run shows in `last_sync_at`. `verify-coach` keeps the evidence.
