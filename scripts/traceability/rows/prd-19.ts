/** PRD §19, the testing philosophy: test kinds, integration examples, Playwright journeys. */
import type { Context, Requirement } from '../types.ts';

/** The nightly CI run on the current head (e66acfbd), the only run of the full Chromium suite. */
const NIGHTLY = 'CI run 47404061725 (schedule, e66acfbd, 2026-12-04)';

const STRENGTH = 'e2e/journey-strength.serial.e2e.ts';
const J1 =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const GENERATED_START =
	'a week 1 the generator built: its first strength session asks for a load by RPE, invents none, and a logged set reaches Postgres';
const PROGRAM = 'e2e/program-journey.serial.e2e.ts';
const BLANK_1RM =
	'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted';
const WEEKLY = 'e2e/journey-weekly-review.serial.e2e.ts';
const WEEKLY_JOURNEY =
	'journey: log today’s last session → review the week from Today → a half step and one left out → next week in Train, History and the inbox';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '19.1',
		quote:
			'Priority: (1) end-to-end browser tests, (2) integration tests, (3) critical business-logic tests',
		surface: 'process',
		meets: ['playwright.config.ts', 'vite.config.ts'],
		proof: [
			{
				kind: 'record',
				file: 'docs/testing.md',
				text: 'Priorities follow PRD §19: end-to-end browser tests first, then integration tests against a real database, then unit tests for calculations.'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'run test:unit, test:integration and db:explain once each, unit tests apart'
			}
		]
	},
	{
		id: '19.2',
		quote: '(4) performance tests',
		surface: 'system',
		meets: ['e2e/perf.e2e.ts', 'e2e/load-budget.ts', 'scripts/check-budgets.ts'],
		proof: [
			{ kind: 'e2e', file: 'e2e/perf.e2e.ts', title: 'main-thread budget (4× CPU)' },
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			}
		],
		gap: {
			why: 'Only the bundle budgets run in CI. The perf project (main-thread and INP budgets) and Lighthouse run locally only, by the owner’s decision (scripts/ci-legs.ts), and docs/performance.md lists M7’s screens as not measured on `main`',
			closes:
				'A perf-project and Lighthouse run on the current head recorded in docs/performance.md, or the owner’s decision to keep performance out of CI written into docs/decisions.md',
			who: 'decision'
		}
	},
	{
		id: '19.3',
		quote: '(5) regression tests',
		surface: 'process',
		meets: ['.github/workflows/ci.yml', 'scripts/ci-legs.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'runs main nightly, each run in a group of its own'
			}
		],
		gap: {
			why: `Pull requests run only the e2e/journey-* specs; the rest of the suite is a regression run only nightly, and the nightly on the current head (${NIGHTLY}) fails 5 tests: profile-goals, profile-specifics, today-plan, today-desktop and workout-prepaint.desktop. It has failed every night since at least 2026-11-29`,
			closes: 'A green nightly CI run on the current head',
			who: 'agent'
		}
	},
	{
		id: '19.4',
		quote: 'Unit tests for calculations/important logic only.',
		surface: 'process',
		meets: ['vite.config.ts'],
		proof: [
			{
				kind: 'record',
				file: 'docs/testing.md',
				text: 'Deterministic, no I/O. Current coverage: units (exact kg/lb, km/mi, rounding, pace, durations)'
			}
		],
		gap: {
			why: 'The doc lists what the unit tests cover; nothing checks the PRD’s “only”. The unit project also runs the repo guards in scripts/*.test.ts (CI workflow YAML, docs, file layout), which are neither calculations nor business logic',
			closes:
				'The owner accepts repo guards as unit tests in docs/decisions.md, or they move to a project of their own and the unit project holds domain and calculation tests only',
			who: 'decision'
		}
	},
	{
		id: '19.5',
		quote: 'create profile → DB',
		surface: 'system',
		meets: ['src/lib/server/services/profile/profile.ts', 'src/routes/onboarding/[[step]]'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/onboarding-actions.test.ts',
				title: 'saves the section, marks the step done and redirects to the next step'
			},
			{
				kind: 'integration',
				file: 'tests/integration/profile/profile.test.ts',
				title: 'starts from the owner’s name with kg/km, then saves name and units'
			}
		]
	},
	{
		id: '19.6',
		quote: 'create program',
		surface: 'system',
		meets: ['src/lib/server/services/programs/store.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-store.test.ts',
				title: 'runs the brief chain: profile → program → version 1 → blocks and weeks → read back'
			}
		]
	},
	{
		id: '19.7',
		quote: 'generate workout',
		surface: 'system',
		meets: [
			'src/lib/server/services/programming/preview.ts',
			'src/lib/server/services/programming/build.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/programming.test.ts',
				title:
					'runs the brief chain for a hybrid profile: M2 services → preview → build → planned week'
			}
		]
	},
	{
		id: '19.8',
		quote: 'log sets',
		surface: 'system',
		meets: ['src/lib/server/services/training/log.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/log-sets.test.ts',
				title: 'stores a replay once, returning the stored row as a matching duplicate'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/log-sets.test.ts',
				title: 'stores the e1RM of 5 @ RPE 8, and none for a warm-up'
			}
		]
	},
	{
		id: '19.9',
		quote: 'persist history',
		surface: 'system',
		meets: [
			'src/lib/server/services/workouts/history.ts',
			'src/lib/server/services/training/history.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/sync.test.ts',
				title: 'a finish replayed completes the workout once, with no extra audit row'
			},
			{
				kind: 'integration',
				file: 'tests/integration/workouts/history.test.ts',
				title: 'lists completed workouts newest first, paged without gaps or duplicates'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/history.test.ts',
				title: 'lists an exercise newest first, every set once across pages, deleted sets left out'
			},
			{ kind: 'e2e', file: STRENGTH, title: J1 }
		]
	},
	{
		id: '19.10',
		quote: 'retrieve performance',
		surface: 'system',
		meets: [
			'src/lib/server/services/analytics/exercise.ts',
			'src/lib/server/services/analytics/records.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/analytics/exercise.test.ts',
				title:
					"the rep-max table equals SQL's maximum per rep count, its first day and the record it beat"
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/history.test.ts',
				title:
					'equal the domain metrics on the same rows, for one exercise and for all, retired ones included'
			}
		]
	},
	{
		id: '19.11',
		quote: 'update preferences',
		surface: 'system',
		meets: ['src/lib/server/services/training/preferences.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/preferences.test.ts',
				title:
					'links a catalogue name or alias, keeps unknown text unlinked, and records the source'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/preferences.test.ts',
				title: 'keeps its source, link and reason while the save keeps it; removing it deletes it'
			}
		]
	},
	{
		id: '19.12',
		quote: 'save AI recommendations',
		surface: 'system',
		meets: ['src/lib/server/services/coach/proposals.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/proposals.test.ts',
				title: 'stores every kind proposed against the program with its summary, rows and base'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/proposals.test.ts',
				title: 'takes only the id, and runs the stored proposal’s applier in its own transaction'
			}
		]
	},
	{
		id: '19.13',
		quote: 'weekly review',
		surface: 'system',
		meets: ['src/lib/server/services/reviews/weekly.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title:
					'computes adherence, RPE deviation, verdicts and hard sets as the domain functions do over SQL rows'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title: 'stores it with its snapshot, inputs digest and versions, once'
			}
		]
	},
	{
		id: '19.14',
		quote: 'new cycle',
		surface: 'system',
		meets: [
			'src/lib/server/services/reviews/next-cycle.ts',
			'src/lib/server/services/programs/next-block.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/reviews/next-cycle.test.ts',
				title:
					'plans the previewed block as one version: the outline lineage, e1RM loads, kept and rotated exercises'
			},
			{
				kind: 'integration',
				file: 'tests/integration/programs/next-block.test.ts',
				title:
					'plans the outline block with its lineage, its weeks inside its dates, the rest shared'
			}
		]
	},
	{
		id: '19.15',
		quote: 'sync local workouts',
		surface: 'system',
		meets: ['src/lib/server/services/workouts/sync.ts', 'src/routes/api/workouts/sync'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/sync.test.ts',
				title:
					'the same mutation id twice gives one row; the second is a duplicate with the canonical row and no audit row'
			},
			{
				kind: 'integration',
				file: 'tests/integration/workouts/sync.test.ts',
				title: 'the same batch on two connections at once gives one row per set'
			}
		]
	},
	{
		id: '19.16',
		quote: 'Use an isolated test DB.',
		surface: 'system',
		meets: [
			'tests/integration/global-setup.ts',
			'src/lib/server/db/migrate.ts',
			'tests/integration/helpers.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/migrations.test.ts',
				title: 'are all applied to the test database'
			}
		],
		gap: {
			why: 'The one proof asserts that the migrations were applied to whichever database the tests connect to, not that it is a database of its own. The isolation is code: tests/integration/global-setup.ts resets TEST_DATABASE_URL (default coach_test) and resetDatabase refuses a name not ending in _test, _e2e or _explain. No test asserts that refusal or that the integration project never reaches the dev database',
			closes:
				'An integration or unit test that resetDatabase refuses a database such as coach_dev, and that the integration project’s connection names a _test database',
			who: 'agent'
		}
	},
	{
		id: '19.17',
		quote: 'Mock the LLM for deterministic logic',
		surface: 'system',
		meets: ['src/lib/server/agent/provider/mock.ts', 'src/lib/server/agent/provider/select.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/server/agent/provider/mock.test.ts',
				title: 'gives identical bytes and usage for the same script and conversation'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/turn.test.ts',
				title:
					'replays turn 1 byte for byte as turn 2’s prefix, and the mock reads it from the cache'
			}
		]
	},
	{
		id: '19.18',
		quote: 'include real agent-integration tests where appropriate',
		surface: 'coach',
		meets: ['tests/live/coach.live.test.ts', 'tests/live/first-words.live.test.ts'],
		proof: [
			{
				kind: 'live',
				file: 'tests/live/coach.live.test.ts',
				title:
					'1. grounding and caching: quotes the bench from Postgres, then reads the cache on turn 2'
			}
		],
		gap: {
			why: 'The live suite (six conversations, capped at $1) has never run against the real model (docs/milestones.md, M5 "Still open"); CI never runs it, and its dry mode plays the MockProvider',
			closes:
				'A `LIVE_LLM=1 pnpm test:live` run with the owner’s key, its result and cost recorded in docs/milestones.md',
			who: 'owner'
		}
	},
	{
		id: '19.19',
		quote: 'login via supported auth test flow',
		surface: 'screen',
		meets: ['src/routes/api/auth/signin', 'src/lib/server/auth'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/auth.e2e.ts',
				title: 'sign-in with a passkey returns to the page that asked for it'
			},
			{
				kind: 'e2e',
				file: 'e2e/auth.setup.ts',
				title: 'owner completes first-run setup with a real passkey'
			}
		]
	},
	{
		id: '19.20',
		quote: 'auth test flow; onboarding',
		surface: 'screen',
		meets: ['src/routes/onboarding/[[step]]'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/onboarding.serial.e2e.ts',
				title:
					'a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after'
			},
			{ kind: 'e2e', file: PROGRAM, title: BLANK_1RM }
		]
	},
	{
		id: '19.21',
		quote: 'leaving 1RMs blank',
		surface: 'screen',
		meets: ['src/routes/onboarding/[[step]]', 'src/lib/server/services/programming/build.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM, title: BLANK_1RM },
			{
				kind: 'e2e',
				file: 'e2e/onboarding.serial.e2e.ts',
				title:
					'a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after'
			}
		]
	},
	{
		id: '19.22',
		quote: 'generate week-1 baseline program',
		surface: 'screen',
		meets: ['src/routes/(app)/today', 'src/lib/server/services/programming/build.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM, title: BLANK_1RM },
			{
				kind: 'e2e',
				file: PROGRAM,
				title:
					'measured 1RMs: every main lift is a percentage of the measured 1RM with a load in kg, never RPE alone'
			}
		]
	},
	{
		id: '19.23',
		quote: 'start workout',
		surface: 'screen',
		meets: ['src/routes/workout', 'src/routes/(app)/today'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: J1 },
			{ kind: 'e2e', file: STRENGTH, title: GENERATED_START }
		]
	},
	{
		id: '19.24',
		quote: 'log sets/reps/RPE',
		surface: 'screen',
		meets: ['src/lib/ui/workout/SetLogger.svelte', 'src/lib/ui/workout/RpeChips.svelte'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.25',
		quote: 'rest timer',
		surface: 'screen',
		meets: ['src/lib/ui/workout/RestTimer.svelte', 'src/lib/domain/workout/timers.ts'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.26',
		quote: 'plate calculator',
		surface: 'screen',
		meets: ['src/lib/ui/components/training/PlateCalculator.svelte', 'src/lib/domain/plates.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: J1 },
			{
				kind: 'e2e',
				file: 'e2e/plate-calculator.e2e.ts',
				title: 'on a cold page the first tap opens the sheet, whose code is fetched on intent'
			}
		]
	},
	{
		id: '19.27',
		quote: 'substitute an unavailable exercise',
		surface: 'screen',
		meets: [
			'src/lib/server/services/workouts/apply',
			'src/lib/server/services/programs/alternatives.ts'
		],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.28',
		quote: 'refresh and restore active workout',
		surface: 'screen',
		meets: ['src/lib/client/workout/store.ts'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.29',
		quote: 'complete workout',
		surface: 'screen',
		meets: ['src/routes/workout'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.30',
		quote: 'view history',
		surface: 'screen',
		meets: ['src/routes/(app)/progress/workouts', 'src/lib/ui/workout/ExerciseHistorySheet.svelte'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: J1 }]
	},
	{
		id: '19.31',
		quote: 'weekly review; generate next week',
		surface: 'screen',
		meets: ['src/routes/(app)/progress/reviews', 'src/lib/server/services/reviews/weekly.ts'],
		proof: [{ kind: 'e2e', file: WEEKLY, title: WEEKLY_JOURNEY }]
	},
	{
		id: '19.32',
		quote: 'generate next week',
		surface: 'screen',
		meets: ['src/lib/server/services/reviews/next-week.ts', 'src/routes/(app)/train'],
		proof: [
			{ kind: 'e2e', file: WEEKLY, title: WEEKLY_JOURNEY },
			{
				kind: 'e2e',
				file: WEEKLY,
				title:
					'the passed changes are struck through, the rest are applied, and Train lists only those'
			}
		]
	},
	{
		id: '19.33',
		quote: 'multiple concurrent disciplines',
		surface: 'screen',
		meets: ['src/lib/domain/programming/other.ts', 'src/lib/domain/programming/running.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/journey-run-muay-thai.serial.e2e.ts',
				title: 'a structured run and a Muay Thai class: logged from Today, synced, and in History'
			}
		],
		gap: {
			why: 'e2e/journeys.ts still marks this journey `pending: journey-concurrent-disciplines`, and M7’s criterion 2 says it was never built. The run and Muay Thai journey logs a run and a class from a seeded fixture program; no journey builds a program for concurrent goals and follows it across the disciplines',
			closes:
				'A journey-concurrent-disciplines spec (onboarding with strength, running and Muay Thai goals, the generated week, a session of each logged) mapped in e2e/journeys.ts',
			who: 'agent'
		}
	},
	{
		id: '19.34',
		quote: 'iPhone-sized viewports',
		surface: 'screen',
		meets: ['playwright.config.ts', 'src/lib/ui/styles'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/shell.e2e.ts',
				title: 'shell renders with the bottom navigation inside the safe viewport'
			},
			{ kind: 'e2e', file: STRENGTH, title: J1 }
		]
	},
	{
		id: '19.35',
		quote: 'desktop (1440 × 900) for the shell and every main screen',
		surface: 'screen',
		meets: ['e2e/desktop.ts', 'src/routes/(app)/+layout.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/shell.desktop.e2e.ts',
				title: 'at 1440 px a readable screen is 560 px of text starting 200 px right of the rail'
			},
			{ kind: 'e2e', file: 'e2e/screens.desktop.e2e.ts', title: 'signed in' },
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'scrolls nothing sideways from 1024 to 1920 px'
			}
		],
		gap: {
			why: `The desktop project runs only in the nightly, and on the current head (${NIGHTLY}) two desktop tests fail: today-desktop’s 'the first block complete: Nothing yet in the one column' and workout-prepaint.desktop’s 'a reload paints the card in the main column before any script'. screens.desktop.e2e.ts opens each screen in the setup owner’s state only`,
			closes: 'Both desktop tests green in a nightly run on the current head',
			who: 'agent'
		}
	},
	{
		id: '19.36',
		quote: 'Screenshots/artifacts in CI.',
		surface: 'process',
		meets: ['.github/workflows/ci.yml'],
		proof: [
			{
				kind: 'record',
				file: 'docs/testing.md',
				text: 'Artifacts: failure screenshots + traces in `test-results/`, key-screen screenshots in `test-results/screens/<project>/`, HTML report in `playwright-report/` (all uploaded by CI).'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'upload each run’s files under a name of its own, hidden files included'
			}
		]
	},
	{
		id: '19.37',
		quote: 'Every milestone has explicit acceptance criteria',
		surface: 'process',
		meets: ['docs/milestones.md', 'scripts/lib/milestones.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/milestones.test.ts',
				title: 'reads the real milestones: nine rows and a section with criteria for each'
			}
		]
	},
	{
		id: '19.38',
		quote: 'compiling ≠ done',
		surface: 'process',
		meets: ['docs/milestones.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/milestones.md',
				text: '"Done" means the acceptance criteria were verified by running them — compiling is not done.'
			}
		],
		gap: {
			why: 'The doc states the rule and nothing enforces it: a milestone’s Done cell is a self-report. docs/milestones.md reads M2 Done while criteria M2.7 and M2.8 are unmet (rows M2.7, M2.8), and M1 Done while six of its ten criteria rows carry gaps. scripts/milestones.test.ts checks that each milestone has criteria, not that a Done one has them met',
			closes:
				'A check that fails when docs/milestones.md marks a milestone Done while a row of the matrix for one of its criteria has a gap (the traceability check, with §21’s rests)',
			who: 'agent'
		}
	},
	{
		id: '19.39',
		quote: 'PRs include evidence',
		surface: 'process',
		meets: ['.github/pull_request_template.md'],
		proof: [
			{
				kind: 'record',
				file: '.github/pull_request_template.md',
				text: '## Evidence <!-- Paste real output. Never claim a check passed without running it. -->'
			}
		],
		gap: {
			why: 'The template has an Evidence section; nothing checks that a pull request uses it, and the pull requests do not: of the 30 most recent merged (#633 to #662), 4 have an Evidence section, 3 a Decisions section and none an Acceptance criteria section (most use Why, What and Checks). No workflow reads a PR body',
			closes:
				'The owner picks the PR shape that is required (the template’s, or the Why, What and Checks one in use), and a CI check fails a pull request whose body lacks it',
			who: 'decision'
		}
	},
	{
		id: '19.40',
		quote: 'never claim tests passed unless executed',
		surface: 'process',
		meets: ['docs/testing.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/testing.md',
				text: 'Never claim a suite passed without running it.'
			}
		],
		gap: {
			why: 'A doc sentence and a template comment state a conduct rule; no check can tell a claimed pass from a run one. The nearest mechanism is the matrix itself, whose proofs must exist and contain the words they cite, and which is not yet strict',
			closes:
				'The owner accepts the rule, the template and feature-slice’s step 8 (read the PR’s own check results) as the practice, or a CI check ties the Evidence section’s claims to the run',
			who: 'decision'
		}
	}
];
