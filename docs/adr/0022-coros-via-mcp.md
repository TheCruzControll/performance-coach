# 0022 — COROS through its MCP: a daily pull, stored snapshots, runs into the training log

- **Status:** Accepted (2026-12-07). The plan and its findings are in
  `plan/coros-fitness-sync.md`. Built in steps: the capture script and parsers, storage, connect,
  the sync and cron and the coach's fitness read (#917), then, once the owner had recorded a run
  to capture, importing runs into the training log and the coach's activity read.
- **Context:** The owner wears a COROS PACE 4 Pro and follows Runna plans. They want the coach to
  know their fitness (VO2max, running level, threshold pace, race predictions, recovery, training
  load, sleep, HRV, resting heart rate) and what they ran, and they will not log runs in the app.
  COROS offers three ways in. The Partner API has webhooks but is granted only to companies with a
  user base. Manual FIT export carries activities but no fitness estimates. The COROS MCP server
  is self-service for one user over OAuth 2.0, with dynamic client registration and PKCE, and
  reads everything above, but it has no push. Runna has no public API; its workouts reach the
  watch, and COROS records the runs.

## Decision

- **Pull, store, read from the store.** A server-side gateway talks to the MCP. A sync takes one
  dated fitness snapshot and stores it (`coros_fitness_snapshots`, one per owner per day). The
  coach reads stored rows through `get_coros_fitness`. No coach turn, workout or page load waits
  on COROS (PRD §15).
- **The gateway is an interface** (`src/lib/server/coros/gateway.ts`), as the LLM provider is:
  `live.ts` speaks OAuth and the MCP over plain `fetch`, and `mock.ts` answers the same way every
  time with no network. `COROS_MODE` picks one. Unset, it is `live` in production and `mock`
  elsewhere.
- **The MCP is stateless JSON-RPC, and its answers are text.** Each `tools/call` is one POST
  with the bearer token. No session header is needed. A tool's text arrives JSON-encoded inside
  `content[0].text` and is decoded twice. Pure parsers (`src/lib/domain/coros/parse.ts`) turn the
  text into typed fields. A figure COROS has not estimated is null, never 0. A line no parser
  knows becomes a warning stored with the snapshot, so a format change shows up. Each snapshot
  keeps the raw text, so a parser fix can re-read old days.
- **Tokens at rest are sealed** with AES-256-GCM under `COROS_TOKEN_KEY`, through the backup
  key's cipher. The AAD binds the key id and the column, so an access token's ciphertext cannot
  be opened as a refresh token. The refresh token rotates on every use, so a sync stores the new
  pair before it calls any tool. A refused refresh marks the connection `reauth_needed`.
- **Signing in keeps OAuth state server-side.** Only the auth files may write cookies, so the
  state and PKCE verifier live in `coros_oauth_pending`: one row per owner, kept 10 minutes,
  taken once by the callback (`/api/coros/callback`, an owner route). Each Connect registers a
  fresh public client for this deployment's callback URL.
- **One sync at a time** through a lease column on the connection (`sync_started_at`, 10
  minutes), not an advisory lock, so no pooled connection is held across network calls. The
  daily cron (`/api/cron/coros`, `17 16 * * *` UTC, after the owner's night is processed in
  Pacific time) and Profile → COROS's Sync now both take it.
- **Runs become training-log workouts** through the services a logged run uses (`startWorkout`,
  `logRun`, `finishWorkout`). Each gets a UUIDv5 client id from the COROS activity id, so a
  re-import is a replay. It is matched to that day's planned run when one is open. Only runs are
  imported; other sports stay in `coros_activities` for the coach. After an import the app wins:
  an edited workout is not overwritten, and a deleted one is not brought back. A workout sent
  from Runna carries Runna's name in COROS's Location line, which chooses among several planned
  runs. The moving duration and COROS's recorded finish are kept separately so a paused run's
  elapsed time is not shortened. Where a run started is in COROS's answer and is never stored.
- **Only complete activity fetches advance the backfill.** A malformed list is not an empty
  list; full list pages are split into smaller inclusive date ranges. A failed detail or lap
  request does not create a known activity, and later syncs retry from the last complete range.
  The bounded work per sync and an irreducibly full single day are reported as partial. The
  training-log link is retained after deletion to prevent reimport, but the coach does not
  cite the deleted workout.
- **Left out of backups:** `coros_connections`, whose refresh token is stale once restored, and
  `coros_oauth_pending`, a single-use row. Snapshots and activities are backed up.

## Consequences

- No webhook: data is at most a day old unless the owner presses Sync now.
  Each sync reads the current recovery level from `queryEvoLab` alongside separate overview
  and training load requests. Resting HR comes from `queryDailyHealthData`. The importer reads
  `queryActivitySummary` for totals and `queryActivityLapData` for splits.
- A new watch may lack VO2max, race predictions, training load or recovery. The coach leaves
  missing estimates blank. The fixtures cover both new watches and populated EvoLab reports.
- Rotating `COROS_TOKEN_KEY` means reconnecting COROS, nothing else.
- Adding the `coros` source type changed the system prompt's grammar clause, so the prompt
  version moved and every thread starts a new segment on its next turn.
