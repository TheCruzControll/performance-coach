/**
 * PRD §15, performance engineering. The owner decided on 2026-11-22 not to test performance in
 * CI: `pnpm budgets` (build job) and `pnpm db:explain` (integration job) still run on every full
 * CI run, while Lighthouse and the `perf` Playwright project (e2e/perf*.e2e.ts) run locally only.
 * A number recorded from a run before the code it describes changed is a gap.
 */
import type { Context, Requirement, RowGap } from '../types.ts';

const PERF = 'docs/performance.md';
const PLATFORM = 'e2e/platform.e2e.ts';
const WORKOUT_LOG = 'e2e/workout-log.e2e.ts';
const OFFLINE_JOURNEY = 'e2e/journey-offline.serial.e2e.ts';
const SCREENS_CASES = 'scripts/explain/screens.cases.ts';
const ANALYTICS_CASES = 'scripts/explain/analytics.cases.ts';
const TURN = 'tests/integration/coach/turn.test.ts';

/**
 * A plan gate in the `explain` Vitest project (`pnpm db:explain`, CI's integration job): EXPLAIN
 * ANALYZE on a two-year dataset, failing a sequential scan of a large relation or a declared
 * index the plan does not use.
 */
const PLAN_GATE = { kind: 'integration', file: ANALYTICS_CASES, title: 'setFacts' } as const;
/** The same project's timed loads: median and p95 of timed runs, a page load over 300 ms fails. */
const TIMED_LOADS = {
	kind: 'integration',
	file: ANALYTICS_CASES,
	title: 'warm-ups, then the median and p95 of'
} as const;

/** `pnpm budgets` in CI's build job: the record, and the guard that CI runs it. */
const BUDGETS_RUN = {
	kind: 'unit',
	file: 'scripts/ci-workflow.test.ts',
	title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
} as const;
const BUDGETS_RECORD = {
	kind: 'measured',
	file: PERF,
	text: 'Every route passes, and the script ends with "budgets: all within budget".'
} as const;
/** `pnpm db:explain` in CI's integration job: every plan and page-load gate. */
const EXPLAIN_RECORD = {
	kind: 'measured',
	file: PERF,
	text: 'The report has 147 passing gates and none failing.'
} as const;
const LIGHTHOUSE_RECORD = {
	kind: 'measured',
	file: PERF,
	text: 'lighthouse: all thresholds met'
} as const;
const MAIN_THREAD_RECORD = {
	kind: 'measured',
	file: PERF,
	text: 'Measured after the perf project was isolated'
} as const;
const SET_LOGGING_RECORD = {
	kind: 'measured',
	file: PERF,
	text: 'a set shows as done in a median of **36.5 ms, p95 42.4 ms**'
} as const;

/** The lab numbers for the app's screens are older than the screens. */
const STALE_LAB: RowGap = {
	why: "Lighthouse and the 4× CPU main-thread budget run locally only since the owner's 2026-11-22 decision. Their recorded numbers come from runs on 47ec0cd (2026-11-05) and e93d417 (run 42737223258, 2026-11-09), before the Instrument v2 redesign and the Mona Sans and Hubot Sans fonts (13 commits to src/lib/ui/styles and the fonts since 2026-11-20 alone). The Progress, review, exercise and M7 Train screens were never measured (docs/performance.md, 'Not measured on main').",
	closes:
		'`pnpm lighthouse --runs 5 --assert` and `E2E_PERF_ALONE=1 pnpm test:e2e --project=perf` run on the current head, every screen included, with the numbers and the head recorded in docs/performance.md',
	who: 'agent'
};

/** The workout's timings were recorded once, before most of the workout code that ships now. */
const STALE_WORKOUT: RowGap = {
	why: "Only e2e/perf-workout.e2e.ts times the workout's taps, swipes and rest controls at 4× CPU, and it runs locally only. Its one recorded green run is 42939723798 on 3150095 (2026-11-10); 90 commits have changed src/routes/workout, src/lib/ui/workout and src/lib/client/workout since.",
	closes:
		"`E2E_PERF_ALONE=1 pnpm test:e2e --project=perf` run on the current head, with e2e/perf-workout.e2e.ts's confirmation p95 and INP p75 recorded in docs/performance.md against that head",
	who: 'agent'
};

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '15.1',
		quote: 'Frontend: fast initial loads',
		surface: 'system',
		meets: ['scripts/check-budgets.ts', 'src/hooks.server.ts'],
		proof: [LIGHTHOUSE_RECORD, MAIN_THREAD_RECORD],
		gap: STALE_LAB
	},
	{
		id: '15.2',
		quote: 'minimal JS',
		surface: 'system',
		meets: ['scripts/check-budgets.ts', 'vite.config.ts'],
		proof: [BUDGETS_RUN, BUDGETS_RECORD]
	},
	{
		id: '15.3',
		quote: 'efficient rendering/state',
		surface: 'system',
		meets: ['e2e/load-budget.ts', 'e2e/perf.e2e.ts'],
		proof: [MAIN_THREAD_RECORD],
		gap: STALE_LAB
	},
	{
		id: '15.4',
		quote: 'smooth interactions',
		surface: 'screen',
		meets: ['src/lib/ui/workout', 'src/lib/client/vitals.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-navigation.e2e.ts',
				title:
					'the card follows the mouse 1:1, resists past the first exercise, and springs back when let go short'
			},
			{ kind: 'measured', file: PERF, text: '**INP p75** on `/workout`: **88 ms**' }
		],
		gap: {
			...STALE_WORKOUT,
			why: `INP is measured only by the local perf project: /workout's 88 ms p75 and the coach screen's timings. No other screen's INP is measured, and there is no production p75. ${STALE_WORKOUT.why}`
		}
	},
	{
		id: '15.5',
		quote: 'minimal layout shift',
		surface: 'screen',
		meets: ['src/lib/ui/fonts.ts', 'src/lib/client/workout/prepaint.ts'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'the logger never moves between sets, and nothing shifts'
			},
			{
				kind: 'e2e',
				file: 'e2e/design-charts.e2e.ts',
				title: 'the plot box is reserved: nothing moves when the body arrives'
			},
			{
				kind: 'e2e',
				file: 'e2e/icons.e2e.ts',
				title: 'a sprite that arrives late moves nothing: icons keep their boxes'
			}
		],
		gap: {
			why: "The e2e specs hold named boxes still in chosen moments, but no CLS is measured on the current head: Lighthouse's 0.000 predates the font change to Mona Sans and Hubot Sans, whose CLS has not been re-measured (docs/known-issues.md, 'The new fonts' CLS is not re-measured').",
			closes:
				"A Lighthouse run of every screen on the current head with each route's CLS recorded in docs/performance.md",
			who: 'agent'
		}
	},
	{
		id: '15.6',
		quote: 'optimized assets',
		surface: 'system',
		meets: ['src/lib/ui/fonts.ts', 'src/lib/client/sw-precache.ts', 'scripts/check-budgets.ts'],
		proof: [
			{ kind: 'e2e', file: PLATFORM, title: 'preloads one font file, the Mona Sans latin face' },
			BUDGETS_RUN
		]
	},
	{
		id: '15.7',
		quote: 'lazy loading',
		surface: 'screen',
		meets: ['src/lib/client/vitals.ts', 'src/lib/ui/charts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/design-charts.e2e.ts',
				title: 'no chart code loads until Show charts is pressed'
			},
			{
				kind: 'e2e',
				file: 'e2e/plate-calculator.e2e.ts',
				title: 'on a cold page the first tap opens the sheet, whose code is fetched on intent'
			}
		]
	},
	{
		id: '15.8',
		quote: 'efficient fetching/caching',
		surface: 'screen',
		meets: ['src/service-worker/index.ts', 'src/lib/client/workout/reconcile.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-strength.e2e.ts',
				title:
					'a reload restores the same exercise, and nothing is read from /api/workouts but the reconcile'
			},
			{
				kind: 'e2e',
				file: 'e2e/icons.e2e.ts',
				title: 'offline, switching tabs still draws every icon: the sprite is precached'
			}
		]
	},
	{
		id: '15.9',
		quote: 'no unnecessary requests',
		surface: 'screen',
		meets: ['src/hooks.server.ts', 'scripts/check-budgets.ts'],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'first paint waits for no stylesheet request, and the styles come before the hints'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-strength.e2e.ts',
				title:
					'a reload restores the same exercise, and nothing is read from /api/workouts but the reconcile'
			}
		],
		gap: {
			why: 'Two properties are pinned: first paint waits for no stylesheet request on five pages, and a workout reload reads nothing from /api/workouts but its reconcile. No test lists the requests a screen makes, so a duplicate or unused fetch on Today, Train, Progress, Coach or Profile would pass.',
			closes:
				'An e2e that loads each tab and fails on a repeated request or a request whose data the screen does not use, with an allow-list for the beacons and the sprite',
			who: 'agent'
		}
	},
	{
		id: '15.10',
		quote: 'responsive during workouts',
		surface: 'screen',
		meets: ['src/routes/workout', 'src/lib/client/workout/store.ts'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title:
					'logging never waits for the network: with every /api request aborted, rows complete in the same frame'
			},
			SET_LOGGING_RECORD
		],
		gap: STALE_WORKOUT
	},
	{
		id: '15.11',
		quote: 'Logging a set',
		surface: 'screen',
		meets: ['src/lib/ui/workout/SetLogger.svelte', 'src/lib/client/workout/store.ts'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'three leg-press sets: weight, reps and RPE, each done in the frame after the tap'
			},
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title:
					'the first Complete set once the store can write is done in the frame after the tap, however slow the store loads'
			}
		]
	},
	{
		id: '15.12',
		quote: 'starting a timer',
		surface: 'screen',
		meets: ['src/lib/ui/workout/RestTimer.svelte', 'src/lib/domain/workout/timers.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-rest.e2e.ts',
				title:
					'a leg press set starts its 2:00; it counts down, survives a reload, pauses, adds 30 s, resets and skips'
			}
		],
		gap: {
			...STALE_WORKOUT,
			why: `The functional spec checks that the timer starts, not how soon. ${STALE_WORKOUT.why}`
		}
	},
	{
		id: '15.13',
		quote: 'switching exercises must feel **instantaneous**',
		surface: 'screen',
		meets: ['src/routes/workout'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-navigation.e2e.ts',
				title: 'Next and Previous move in workout order, each disabled at its end'
			}
		],
		gap: {
			...STALE_WORKOUT,
			why: `The functional spec checks that Next, Previous and swipes move, not how soon. ${STALE_WORKOUT.why}`
		}
	},
	{
		id: '15.14',
		quote: 'optimistic UI + reliable persistence + error recovery',
		surface: 'screen',
		meets: ['src/lib/client/workout/store.ts', 'src/lib/client/workout/sync.ts'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title:
					'logging never waits for the network: with every /api request aborted, rows complete in the same frame'
			},
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'a failed write reads "Not saved on this device", and Retry writes it once'
			},
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title: 'the sync answers 500, then 200: retried, and the sets land once'
			}
		]
	},
	{
		id: '15.15',
		quote: 'No needless spinners.',
		surface: 'screen',
		meets: ['src/lib/ui/components/Spinner.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'three leg-press sets: weight, reps and RPE, each done in the frame after the tap'
			}
		],
		gap: {
			why: "Set logging is shown to need no spinner. No test checks any other screen for a spinner shown on work that finishes at once; the plate calculator's delayed spinner is only captured in a screenshot, never asserted.",
			closes:
				"An e2e that answers a screen's save or sheet load within its beat and asserts no `.spinner` appears (Button's loading state, the coach chips, the sheets)",
			who: 'agent'
		}
	},
	{
		id: '15.16',
		quote: 'Backend: low latency',
		surface: 'system',
		meets: ['src/lib/server/services', SCREENS_CASES],
		proof: [
			{ kind: 'integration', file: SCREENS_CASES, title: '/today, with its streamed plan' },
			EXPLAIN_RECORD
		],
		gap: {
			why: "Every load stays under the explain run's 300 ms gate, but the project's own 150 ms target is missed by /progress overview at 'all' (median 192.0 ms); M7 still adds +33.5 ms to Train's load on CI (41.8 ms with the findings, 8.4 ms without, run 47504256339, one run on one client), over its +10 ms target; and nothing is timed on Neon, where M7's evaluation context still puts about 29 round trips on Train's path (docs/known-issues.md, 'M7 still adds CPU and round trips to Train's load').",
			closes:
				"Train timed on the preview Neon branch, and M7's share of Train's load within +10 ms (the evaluation context read in fewer statements) or accepted by the owner; and /progress overview at 'all' with a median under 150 ms in `pnpm db:explain`, or the owner moving that target",
			who: 'agent'
		}
	},
	{
		id: '15.17',
		quote: 'efficient queries, indexes',
		surface: 'system',
		meets: ['scripts/explain/plan-check.ts', 'drizzle'],
		proof: [
			{ kind: 'integration', file: ANALYTICS_CASES, title: 'setFacts' },
			{
				kind: 'integration',
				file: SCREENS_CASES,
				title: '/today, with its streamed plan'
			},
			{
				kind: 'measured',
				file: PERF,
				text: 'The report has 147 passing gates and none failing.'
			}
		]
	},
	{
		id: '15.18',
		quote: 'indexes, pooling',
		surface: 'system',
		meets: ['src/lib/server/db/client.ts', 'scripts/explain/plan-check.ts'],
		proof: [
			PLAN_GATE,
			{
				kind: 'integration',
				file: 'tests/integration/one-query-per-client.test.ts',
				title: 'lets the pool run queries together: each one gets a connection of its own'
			}
		]
	},
	{
		id: '15.19',
		quote: 'efficient tool execution',
		surface: 'coach',
		meets: ['src/lib/server/agent/tools', 'src/lib/server/services/coach/memory-records.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/memory-records.test.ts',
				title: 'queries in all'
			}
		],
		gap: {
			why: "The memory read's query count is capped, but no coach tool's time is measured: the M7 plan's timing pairs for the periodisation tools and the re-plan preview (m7/55, m7/56) were never built (docs/performance.md, M7 'Not measured on main').",
			closes:
				'`pnpm db:explain` cases that time each periodisation tool and the re-plan preview on the two-year dataset, with a gate',
			who: 'agent'
		}
	},
	{
		id: '15.20',
		quote: 'avoid needless LLM calls',
		surface: 'coach',
		meets: ['src/lib/server/agent/turn.ts', 'src/lib/server/agent/rollover.ts'],
		proof: [
			{
				kind: 'integration',
				file: TURN,
				title: 'answers a retried send from the stored answer, with no new run or model call'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/narrate.test.ts',
				title: 'returns the stored write-up on a second call, with no new run'
			},
			// #692: a send that meets the summary made ahead before its note is stored waits for it,
			// and the two make one summary call between them, not two.
			{
				kind: 'integration',
				file: 'tests/integration/coach/first-words.test.ts',
				title:
					'a send never finds the summary ahead finished before its note is stored, so makes no second summary'
			}
		]
	},
	{
		id: '15.21',
		quote: 'LLM calls, caching',
		surface: 'system',
		meets: ['src/lib/server/agent/turn.ts', 'src/service-worker/index.ts'],
		proof: [
			{
				kind: 'integration',
				file: TURN,
				title:
					'replays turn 1 byte for byte as turn 2’s prefix, and the mock reads it from the cache'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.e2e.ts',
				title:
					'Cache Storage holds the prerendered /workout, and no dynamic page, data or API answer'
			}
		],
		gap: {
			why: "The turn test reads a cache hit from the MockProvider (`cacheReadTokens > 0` is the mock's own accounting). Whether the real API's prompt cache hits on turn 2 is asserted only by the live suite's conversation 1 (tests/live/coach.live.test.ts), which is opt-in, never in CI, and has never been run against the real model (docs/testing.md).",
			closes:
				'`LIVE_LLM=1 pnpm test:live` run against the real model, with conversation 1 passing and its cache read and cost recorded in docs/testing.md',
			who: 'owner'
		}
	},
	{
		id: '15.22',
		quote: 'background processing for expensive work',
		surface: 'system',
		meets: ['src/routes/api/cron/backup', 'src/lib/server/agent/turn.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/cron.e2e.ts',
				title: 'the bearer runs one verified backup whose file matches Postgres'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/first-words.test.ts',
				title:
					'summarises after the answer that fills the segment, so the next turn starts with no summary call'
			}
		],
		gap: {
			why: "The coach's summary after an answer, handed to waitUntil (TurnOptions.after), is proven made in that work on real Postgres (tests/integration/coach/first-words.test.ts: the next turn's first words come before the summary call would end, with no summary call of its own; its open faults are on row 14.17). The backup cron is not: production has it switched off (it answers 503 until BLOB_READ_WRITE_TOKEN, CRON_SECRET and BACKUP_ENCRYPTION_KEY are set).",
			closes:
				"The backup cron's gap closed (row 14.27): the secrets set in production and a backup it took recorded",
			who: 'owner'
		}
	},
	{
		id: '15.23',
		quote: 'efficient sync',
		surface: 'system',
		meets: ['src/lib/server/services/workouts/sync.ts', 'src/lib/client/workout/sync.ts'],
		proof: [
			{
				kind: 'integration',
				file: SCREENS_CASES,
				title: "POST /api/workouts/sync, a new workout's start and"
			},
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title:
					'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate'
			}
		]
	},
	{
		id: '15.24',
		quote: 'safe concurrency',
		surface: 'system',
		meets: ['src/lib/server/services/workouts/sync.ts', 'src/lib/server/db/repositories/sync.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/sync.test.ts',
				title: 'the same batch on two connections at once gives one row per set'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/proposals.test.ts',
				title: 'stores one of two identical proposals created at once on separate connections'
			},
			{ kind: 'model', file: 'verification/workout-sync/WorkoutSync.tla' }
		]
	},
	{
		id: '15.25',
		quote: '**Core workout logging never depends on the AI agent.**',
		surface: 'system',
		meets: ['eslint.config.js', 'scripts/client-secret-scan.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/coach-journey.serial.e2e.ts',
				title:
					'journey 7: the coach unavailable, while a set logged in the workout reaches Postgres'
			},
			{
				kind: 'unit',
				file: 'scripts/workout-boundaries.test.ts',
				title:
					'core workout logging cannot reach the agent or an LLM › importing the agent is an error in'
			},
			{
				kind: 'unit',
				file: 'scripts/client-secret-scan.test.ts',
				title:
					'passes when no workout route can load a coach module, not via the router entry either'
			}
		]
	},
	{
		id: '15.26',
		quote: 'Measure: Lighthouse',
		surface: 'process',
		meets: ['scripts/lighthouse.ts'],
		proof: [LIGHTHOUSE_RECORD],
		gap: STALE_LAB
	},
	{
		id: '15.27',
		quote: 'DevTools',
		surface: 'process',
		meets: ['e2e/load-budget.ts'],
		proof: [MAIN_THREAD_RECORD],
		gap: STALE_LAB
	},
	{
		id: '15.28',
		quote: 'Playwright perf',
		surface: 'process',
		meets: ['e2e/perf-workout.e2e.ts', 'e2e/perf.e2e.ts', 'e2e/perf-coach.e2e.ts'],
		proof: [SET_LOGGING_RECORD],
		gap: {
			why: `The perf project (eight e2e/perf*.e2e.ts specs) runs in no CI leg (scripts/ci-legs.ts) and has no recorded run on the current head. ${STALE_WORKOUT.why}`,
			closes: STALE_WORKOUT.closes,
			who: 'agent'
		}
	},
	{
		id: '15.29',
		quote: ', Web Vitals',
		surface: 'system',
		meets: [
			'src/lib/client/vitals.ts',
			'src/routes/api/vitals',
			'src/lib/server/services/vitals.ts'
		],
		proof: [
			{ kind: 'e2e', file: PLATFORM, title: 'real-user vitals are beaconed from the browser' },
			{ kind: 'e2e', file: PLATFORM, title: '/api/vitals stores a posted metric in Postgres' }
		]
	},
	{
		id: '15.30',
		quote: 'backend tracing/latency',
		surface: 'system',
		meets: ['src/lib/server/observability/timing.ts', 'src/hooks.server.ts'],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'pages carry Server-Timing, a request id and security headers'
			}
		]
	},
	{
		id: '15.31',
		quote: 'query analysis',
		surface: 'system',
		meets: ['scripts/explain/history.explain.ts', 'scripts/explain/plan-check.ts'],
		proof: [
			PLAN_GATE,
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'run test:unit, test:integration and db:explain once each, unit tests apart'
			},
			EXPLAIN_RECORD
		]
	},
	{
		id: '15.32',
		quote: 'Track LCP',
		surface: 'system',
		meets: ['src/lib/client/vitals.ts', 'src/lib/server/services/vitals.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/client/vitals.test.ts',
				title: 'attributes load metrics to the landing page'
			}
		],
		gap: {
			why: 'The browser e2e sees TTFB, FCP and INP reach web_vitals; LCP is covered only by the unit test of its attribution, so no test shows an LCP row being stored.',
			closes:
				'An e2e in e2e/platform.e2e.ts that asserts an LCP row for the landing page reaches web_vitals',
			who: 'agent'
		}
	},
	{
		id: '15.33',
		quote: 'INP',
		surface: 'system',
		meets: ['src/lib/client/vitals.ts', 'src/lib/client/visits.ts'],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'vitals are attributed to the screen where they happened'
			}
		]
	},
	{
		id: '15.34',
		quote: 'CLS',
		surface: 'system',
		meets: ['src/lib/client/vitals.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/client/vitals.test.ts',
				title: 'attributes CLS to the screen of its largest shift'
			}
		],
		gap: {
			why: 'CLS is covered only by the unit test of its attribution; no browser test shows a CLS row being stored.',
			closes:
				'An e2e in e2e/platform.e2e.ts that causes a shift and asserts its CLS row in web_vitals',
			who: 'agent'
		}
	},
	{
		id: '15.35',
		quote: 'TTFB',
		surface: 'system',
		meets: ['src/lib/client/vitals.ts'],
		proof: [
			{ kind: 'e2e', file: PLATFORM, title: 'real-user vitals are beaconed from the browser' }
		]
	},
	{
		id: '15.36',
		quote: 'API latency',
		surface: 'system',
		meets: ['src/lib/server/observability/timing.ts', SCREENS_CASES],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: '/api/health reports the database up via a real query'
			},
			{
				kind: 'integration',
				file: SCREENS_CASES,
				title: "POST /api/workouts/sync, a new workout's start and"
			}
		]
	},
	{
		id: '15.37',
		quote: 'bundle size',
		surface: 'system',
		meets: ['scripts/check-budgets.ts'],
		proof: [BUDGETS_RUN, BUDGETS_RECORD]
	},
	{
		id: '15.38',
		quote: 'DB query performance',
		surface: 'system',
		meets: ['scripts/explain/history.explain.ts'],
		proof: [TIMED_LOADS, EXPLAIN_RECORD]
	},
	{
		id: '15.39',
		quote: 'Core Web Vitals "good" at p75 once RUM exists',
		surface: 'system',
		meets: [
			'src/lib/server/services/vitals.ts',
			'src/routes/(app)/profile/about/speed/+page.svelte'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/vitals.test.ts',
				title: 'summarises metrics at p75 per metric'
			}
		],
		gap: {
			why: "RUM has collected in production since M2's cutover, but no p75 is recorded anywhere: docs/performance.md's Targets table still reads 'no field data yet' for INP, and its RUM section has no numbers.",
			closes:
				"The owner reads Profile → About this app → Speed (the last 7 days' p75 of LCP, INP and CLS) and records each, with the date, in docs/performance.md",
			who: 'owner'
		}
	},
	{
		id: '15.40',
		quote: 'Set budgets.',
		surface: 'process',
		meets: ['scripts/check-budgets.ts', 'e2e/load-budget.ts'],
		proof: [
			{ kind: 'record', file: PERF, text: 'reads the SvelteKit build output and fails CI when a' },
			BUDGETS_RUN
		]
	},
	{
		id: '15.41',
		quote: '**Document real measurements — no unevidenced claims.**',
		surface: 'process',
		meets: [PERF],
		proof: [EXPLAIN_RECORD, BUDGETS_RECORD],
		gap: {
			why: 'docs/performance.md records real runs, each named, but many describe older code: the Lighthouse and main-thread tables, the M4 workout timings, the M1 targets table ("tightest: `/train` 55.5 / 60 KB") and the M2 server timings. docs/known-issues.md lists Progress\'s budgets after v2/06a, the new fonts\' CLS and chart chunk sizes as unmeasured. The explain artifacts the M6 and M7 query tables cite expire on 2026-12-07.',
			closes:
				'A performance pass on the current head that re-measures each stale table (or marks it with its head), records chart chunk sizes, and copies the cited explain tables before their artifacts expire',
			who: 'agent'
		}
	}
];
