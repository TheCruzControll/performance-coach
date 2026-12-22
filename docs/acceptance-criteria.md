# Acceptance criteria

[Linear](https://linear.app/niko-cruz/project/performance-coach-5ab897bf0400) holds the backlog and milestone status.
This file preserves the numbered checks from the [product brief](product-requirements.md)
for the [traceability matrix](traceability.md). It can be checked offline.
The [original evidence](https://linear.app/niko-cruz/document/historical-acceptance-evidence-m1-m9-1f02fe3b47d6)
records what ran on each revision. Scope changes are noted next to the affected criteria.

"Done" means the acceptance criteria were verified by running them — compiling is not done.

## M1 — Foundation & infrastructure [§14–16, §19–21]

Evidence: PR #1 (its CI run included Chromium, WebKit and Lighthouse). See [performance measurements](performance.md).

Acceptance criteria

1. `pnpm install --frozen-lockfile` succeeds from a clean clone; `pnpm check` and `pnpm lint`
   report 0 errors.
2. `pnpm test:unit` and `pnpm test:integration` pass; integration tests run against a real local
   Postgres test database with committed Drizzle migrations applied.
3. `pnpm build` (Vercel adapter) and `pnpm build:node` (Node adapter) succeed.
4. `pnpm test:e2e` passes on an iPhone-sized viewport against the production Node server: shell
   renders with bottom nav, navigation between all tabs works, `/api/health` reports `db: up` via
   a real query, no console errors, the manifest is served and the service worker registers.
5. Design-system foundations exist and are documented: dark-first tokens with light support,
   self-hosted fonts, the listed primitives; screens look premium on an iPhone viewport.
6. Budget script passes; a local Lighthouse mobile run is recorded with real numbers in
   `docs/performance.md`.
7. Observability works: `Server-Timing` on responses, `/api/vitals` stores metrics in Postgres,
   server errors are logged and recorded.
8. CI workflows exist and are valid; the backup workflow skips gracefully without secrets; deployed builds migrate first (`scripts/vercel-build.sh`).
9. Documentation set exists and is accurate.
10. Code is separated into domain / server db / services / agent / auth / client / ui / routes;
    all work committed with Conventional Commits; no secrets or build output.

## M2 — Authentication & profile [§3, §13]

Production cutover shipped in PR #50 on 2026-11-06 as `b708ab3`. The check `curl -sI https://coach.nikocruz.com` answered `HTTP/2 200`. The owner later dropped email sign-in and desktop WebKit. See the [decision log](decisions.md).

Acceptance criteria

1. Playwright: sign in through the supported auth test flow; unauthenticated requests to app
   routes redirect and to `/api/*` return 401.
2. Playwright: complete onboarding leaving every 1RM blank; profile persists across reload.
3. Integration: profile, goals (with priorities) and preferences round-trip through services.
4. Security review of auth code (no hand-rolled crypto; secrets server-side only).
5. Screens designed for empty, loading, error states on an iPhone viewport.
6. Sign-out clears everything the device holds for the account (Cache Storage entries other than
   the versioned app shell, and any IndexedDB data once it exists); `/api/vitals` and
   `/api/client-errors` require a session; then, and only then, the same PR removes the
   production guards in `vercel.json` (docs/deployment.md) and adds a post-deploy smoke check.
7. Email sign-in link: Playwright requests a link from the sign-in screen, reads it from the test
   mail adapter, taps to sign in and lands on Today; integration tests on real Postgres refuse a
   used, expired, concurrently used or merely prefetched link; the request never carries an
   address and only `OWNER_EMAIL` is ever mailed; requests are rate-limited; adding a passkey after
   a link sign-in still asks for a passkey; without `RESEND_API_KEY` or `OWNER_EMAIL` the option is
   hidden and the endpoint answers 404.
8. Desktop: at 1440 × 900 the shell (a navigation rail) and every M2 screen are laid out for the
   width, with Playwright desktop specs and screenshots in CI on Chromium and WebKit; the iPhone
   viewport and its specs are unchanged; no route's initial JS grows past its budget.

## M3 — Training data model & program management [§2, §5, §9, §11]

The data model and program tools shipped across 49 changes from PR #41 to PR #233.

Acceptance criteria

1. Migrations committed; indexes for history queries; new programming never overwrites history
   (versioned rows + timestamps) — proven by integration tests.
2. Integration: create profile → program → planned week → retrieve; exercise history queries.
3. Concurrent disciplines represented in one week (strength + running + Muay Thai).
4. Query plans checked for the main history queries (`EXPLAIN` evidence in PR).

## M4 — Workout application [§7, §8, §9, §15, §16, §18]

The workout implementation spans PR #87 through PR #410. See the [device checklist](testing.md).

Acceptance criteria

1. Playwright: start workout, log sets/reps/RPE, rest timer, plate calculator, substitute an
   unavailable exercise, **refresh mid-workout and restore**, complete workout, view history
   (iPhone viewport; the same screens laid out for desktop too).
2. Persistence tests: offline logging, reconnect sync, failed-sync recovery, no duplicate sets.
3. Logging a set is optimistic (< 100 ms to visual confirmation, measured) and never depends on
   the agent.
4. INP p75 ≤ 200 ms on the workout screen in local measurements.

## M5 — AI performance coach [§4, §6, §12]

PR #449 launched the coach. Production use is separate from a recorded evaluation with `pnpm test:live`.

Acceptance criteria

1. Deterministic agent integration tests with the mock provider for each tool group.
2. Proposals require owner confirmation; applied proposals create new program versions with
   decision rationale.
3. "I dislike X" persists; "machine unavailable" does not become a preference.
4. Pain reports never produce "push through" advice (tested).
5. No API key reaches the browser (verified in build output).

## M6 — Analytics & reviews [§10, §11]

Analytics and reviews shipped across 61 changes from PR #119 to PR #482. See [performance measurements](performance.md).

Acceptance criteria

1. Analytics computed by tested domain functions (e1RM trends, volume per muscle, mileage, load).
2. Playwright: weekly review and "generate next week" journeys (iPhone and desktop viewports).
3. Charts accessible (text alternatives) and within budgets.

## M7 — Advanced coaching [§2, §5]

Advanced coaching shipped across 67 changes from PR #259 to PR #634. See the [season journey tests](testing.md).

Acceptance criteria

1. Scenario tests (mock provider + domain rules) for the PRD §5 conflict examples.
2. Multiple concurrent disciplines journey in Playwright.

## M8 — Performance & design refinement [§15–17]

The owner removed the council rounds on 2026-11-22. The original brief remains below for comparison. See the [scope decision](../plan/queue.md#m9-hardening-and-release).

Acceptance criteria

1. Council reports with scores, evidence and resolved issues (criteria held by the orchestrator).
2. Core Web Vitals "good" at p75 from RUM; budgets still green.

## M9 — Final QA & production release [§13, §19, §22]

Production is live. The [restore procedure](deployment.md) and [test inventory](testing.md) describe how to verify the release.

Acceptance criteria

1. Full e2e suite green on Chromium + WebKit, iPhone and desktop viewports, against a
   production-like deployment.
2. Restore drill from an encrypted backup into a Neon branch documented with timestamps.
3. Owner sign-off on the deployed app.
