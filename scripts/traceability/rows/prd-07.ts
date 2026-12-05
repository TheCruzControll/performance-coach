/** PRD §7, the workout application and its interface. */
import type { Context, Requirement } from '../types.ts';

const STRENGTH_JOURNEY = 'e2e/journey-strength.serial.e2e.ts';
const J1 =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const STRENGTH = 'e2e/workout-strength.e2e.ts';
const BACK_SQUAT =
	'the back squat asks to work up to a set of 5 @ RPE 7, with no weight, and shows last time';
const LEG_PRESS =
	'the leg press shows 3 × 10 @ RPE 7 and its rest, and says it has no previous sets';
const LOG = 'e2e/workout-log.e2e.ts';
const THREE_SETS =
	'three leg-press sets: weight, reps and RPE, each done in the frame after the tap';
const SETS = 'e2e/workout-sets.e2e.ts';
const RUN = 'e2e/workout-run.serial.e2e.ts';
const INTERVAL_RUN =
	'the interval run segment by segment: pace as typed, a reload restores it, Postgres has the totals and 14 segments';
const RUN_THAI = 'e2e/journey-run-muay-thai.serial.e2e.ts';
const RUN_THAI_JOURNEY =
	'a structured run and a Muay Thai class: logged from Today, synced, and in History';
const OTHER = 'e2e/workout-other.serial.e2e.ts';
const CLASS = 'the class: 90 min, RPE 8, rounds 6, sparred yes, and Postgres has those metrics';
const OWN_METRIC =
	'an ad-hoc conditioning session with a metric of the owner’s own: Bike calories 120';
const SHELL_DESKTOP = 'e2e/shell.desktop.e2e.ts';
const MAIN_DESKTOP = 'e2e/main-screens.desktop.e2e.ts';
const PERFORMANCE = 'docs/performance.md';

const STRENGTH_VIEW = [
	'src/routes/workout/StrengthView.svelte',
	'src/lib/ui/workout/ExerciseCard.svelte'
];
const LOGGER = ['src/lib/ui/workout/SetLogger.svelte', 'src/routes/workout/Logger.svelte'];
const SET_EDITOR = [
	'src/routes/workout/SetEditor.svelte',
	'src/routes/workout/SetEditSheet.svelte'
];
const RUN_VIEW = ['src/routes/workout/run/RunView.svelte', 'src/routes/workout/run/run-log.ts'];
const OTHER_VIEW = [
	'src/routes/workout/session/OtherView.svelte',
	'src/routes/workout/session/SessionFields.svelte'
];
const SHELL = ['src/routes/(app)/AppShell.svelte', 'src/lib/ui/components/AppNav.svelte'];

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '7.1',
		quote: 'Designed primarily for **iPhone**, for someone actively training in a gym',
		surface: 'screen',
		meets: ['src/routes/workout/Shell.svelte', ...STRENGTH_VIEW],
		proof: [{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 }],
		gap: {
			why: "Every workout spec runs in an emulated iPhone 15 Pro viewport (playwright.config.ts), never on a phone. The real-device checklist's workout item (docs/testing.md, item 8: a whole session one-handed, a locked phone, airplane mode, the home-screen app) has not been run (docs/known-issues.md, 'M4 is not signed off').",
			closes:
				"The owner runs docs/testing.md's real-device item 8 on an iPhone and records the result.",
			who: 'owner'
		}
	},
	{
		id: '7.2',
		quote: 'The workout screen is simple, fast, easy between sets',
		surface: 'screen',
		meets: STRENGTH_VIEW,
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{ kind: 'e2e', file: LOG, title: 'the logger never moves between sets, and nothing shifts' },
			{
				kind: 'measured',
				file: PERFORMANCE,
				text: 'a set shows as done in a median of **36.5 ms, p95 42.4 ms**'
			}
		],
		gap: {
			why: "Simple and easy between sets are a judgement no test makes: the owner's review of journey-strength's screenshot set (strength-*, mobile and desktop) is not recorded (docs/milestones.md, M4 'Still open').",
			closes:
				"The owner's review of the strength-* screenshots, recorded in docs/milestones.md's M4 section.",
			who: 'owner'
		}
	},
	{
		id: '7.3',
		quote: 'Every screen also works in a desktop browser',
		surface: 'screen',
		meets: SHELL,
		proof: [
			{ kind: 'e2e', file: MAIN_DESKTOP, title: 'scrolls nothing sideways from 1024 to 1920 px' },
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{
				kind: 'e2e',
				file: 'e2e/journey-offline.serial.e2e.ts',
				title:
					'a whole workout with the network off in a 1440 × 900 window, moved through from the side list: every set synced once, and Postgres holds exactly those sets'
			},
			{
				kind: 'e2e',
				file: 'e2e/persistence-matrix.serial.e2e.ts',
				title:
					'killed with SIGKILL mid-workout in a 1440 × 900 window and relaunched: the side list marks the exercise with its planned sets done, the rest timer docks atop the main column, and it syncs exactly 6 rows'
			},
			{
				kind: 'e2e',
				file: 'e2e/review-next-week.serial.e2e.ts',
				title:
					'a plan changed since the review, decided beside the reviews list: Generate applies nothing, and the superseded card stays in the review’s column'
			},
			{
				kind: 'e2e',
				file: 'e2e/next-cycle.serial.e2e.ts',
				title:
					'a profile changed since the preview, beside the reviews list: the refreshed notice sits in the review’s column, and Try again starts the fresh one'
			},
			{
				kind: 'e2e',
				file: 'e2e/review-narrative.serial.e2e.ts',
				title:
					'an ungrounded fact beside the reviews list: the policy’s replacement shows in the review’s column, never the fact as stated'
			}
		],
		gap: {
			why: 'The main screens are laid out and the strength journey runs in a 1440 × 900 window, and each failure path the evidence run drives (scripts/ci-legs.ts FAILURE_PATHS) now has a desktop case beside its phone one, in the same spec: a whole workout logged offline and synced, the browser killed mid-set and relaunched, a stale next-week and next-block proposal, and an ungrounded fact shown as the policy’s replacement. The recorded full run (47504256339 on 2818d6d0) predates those five cases, so it shows none of them passing.',
			closes:
				'A full run recorded with `node scripts/traceability/record-run.ts <runId>` that passes the five desktop cases in serial-chromium; then this gap is deleted.',
			who: 'agent'
		}
	},
	{
		id: '7.4',
		quote: 'navigation in a rail beside the content',
		surface: 'screen',
		meets: SHELL,
		proof: [
			{
				kind: 'e2e',
				file: SHELL_DESKTOP,
				title:
					'is a full-height rail on the canvas at the left, a hairline at its right and no brand mark, and nothing is fixed to the bottom edge'
			},
			{
				kind: 'e2e',
				file: SHELL_DESKTOP,
				title: 'keeps the four tabs and Profile in order, one current, and moves between the tabs'
			}
		]
	},
	{
		id: '7.5',
		quote: 'the content centred at a readable width',
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte', 'src/lib/ui/styles/layout.css'],
		proof: [
			{
				kind: 'e2e',
				file: SHELL_DESKTOP,
				title: 'at 1440 px a readable screen is 560 px of text starting 200 px right of the rail'
			},
			{
				kind: 'e2e',
				file: SHELL_DESKTOP,
				title: 'Coach and Security keep the readable column, centred beside the rail'
			}
		]
	},
	{
		id: '7.6',
		quote: 'pointer hover and keyboard focus states',
		surface: 'screen',
		meets: ['src/lib/ui/styles/base.css', 'src/lib/ui/components/Button.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/primitives.desktop.e2e.ts',
				title:
					'a mouse over a Button, ListRow, Tab, choice, day, Toggle or stepper changes its paint'
			},
			{
				kind: 'e2e',
				file: SHELL_DESKTOP,
				title: 'Tab goes from the skip link through the rail to the content, each with a ring'
			}
		]
	},
	{
		id: '7.7',
		quote: 'wider layouts where the width helps (analytics, a list beside its editor)',
		surface: 'screen',
		meets: ['src/routes/(app)/progress/view-layout.ts', 'src/routes/(app)/profile/[section]'],
		proof: [
			{
				kind: 'e2e',
				file: MAIN_DESKTOP,
				title: 'is wide: the view nav and the period picker share one row over the view'
			},
			{
				kind: 'e2e',
				file: 'e2e/profile-desktop.serial.e2e.ts',
				title:
					'a section opens beside the list, saves from its column, and is still there after a reload and in Postgres'
			}
		]
	},
	{
		id: '7.8',
		quote: 'Strength display per exercise: name',
		surface: 'screen',
		meets: STRENGTH_VIEW,
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT },
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 }
		]
	},
	{
		id: '7.9',
		quote: 'target sets × reps',
		surface: 'screen',
		meets: STRENGTH_VIEW,
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT },
			{ kind: 'e2e', file: STRENGTH, title: LEG_PRESS }
		]
	},
	{
		id: '7.10',
		quote: 'target RPE',
		surface: 'screen',
		meets: STRENGTH_VIEW,
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT },
			{ kind: 'e2e', file: STRENGTH, title: LEG_PRESS }
		]
	},
	{
		id: '7.11',
		quote: 'prescribed weight',
		surface: 'screen',
		meets: [...STRENGTH_VIEW, 'src/lib/ui/workout/SetRow.svelte'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT }]
	},
	{
		id: '7.12',
		quote: 'previous performance,',
		surface: 'screen',
		meets: [...STRENGTH_VIEW, 'src/lib/client/workout/previous.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT },
			{ kind: 'e2e', file: STRENGTH, title: LEG_PRESS }
		]
	},
	{
		id: '7.13',
		quote: 'rest timer',
		surface: 'screen',
		meets: [...STRENGTH_VIEW, 'src/lib/ui/workout/RestTimer.svelte'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: LEG_PRESS },
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT }
		]
	},
	{
		id: '7.14',
		quote: 'running: distance, pace, duration, target intensity',
		surface: 'screen',
		meets: RUN_VIEW,
		proof: [
			{ kind: 'e2e', file: RUN, title: INTERVAL_RUN },
			{
				kind: 'unit',
				file: 'src/routes/workout/run/run-log.test.ts',
				title: 'says what a target asks for, and its pace in the owner’s unit'
			}
		],
		gap: {
			why: "The run's e2e tests assert what was run (distance, time, pace, totals) and the segment's name, but none reads a planned segment's target on /workout/run ('400 m · 3:45–4:00 /km', 'Zone 2', 'RPE 7'): the target intensity is proven by run-log's unit test only.",
			closes:
				"An assertion in e2e/workout-run.serial.e2e.ts that the warm-up's target reads '10:00 · Zone 2' and an interval's '400 m · 3:45–4:00 /km' before they are logged.",
			who: 'agent'
		}
	},
	{
		id: '7.15',
		quote: 'Other disciplines show their relevant metrics',
		surface: 'screen',
		meets: OTHER_VIEW,
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-start.serial.e2e.ts',
				title: 'the class starts on its own route with its plan'
			},
			{ kind: 'e2e', file: RUN_THAI, title: RUN_THAI_JOURNEY }
		]
	},
	{
		id: '7.16',
		quote: 'Strength set logging: weight, reps, actual RPE',
		surface: 'screen',
		meets: [...LOGGER, 'src/lib/ui/workout/RpeChips.svelte'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{ kind: 'e2e', file: LOG, title: THREE_SETS }
		]
	},
	{
		id: '7.17',
		quote: 'Complete a set',
		surface: 'screen',
		meets: LOGGER,
		proof: [
			{ kind: 'e2e', file: LOG, title: THREE_SETS },
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 }
		]
	},
	{
		id: '7.18',
		quote: 'edit a completed set',
		surface: 'screen',
		meets: SET_EDITOR,
		proof: [
			{
				kind: 'e2e',
				file: SETS,
				title: 'the row shows 4, and one absolute set.edit is queued after its set.log'
			},
			{
				kind: 'e2e',
				file: 'e2e/journey-offline.serial.e2e.ts',
				title:
					'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate'
			}
		]
	},
	{
		id: '7.19',
		quote: 'skip a set',
		surface: 'screen',
		meets: SET_EDITOR,
		proof: [
			{
				kind: 'e2e',
				file: SETS,
				title:
					'skip: a set.skip, the row reads Skipped; deleting the skip makes it the set at hand again'
			}
		]
	},
	{
		id: '7.20',
		quote: 'record missed reps',
		surface: 'screen',
		meets: SET_EDITOR,
		proof: [
			{
				kind: 'e2e',
				file: SETS,
				title: '3 of 5 reps: Missed reps opens prefilled from the target, and the set.log records 2'
			}
		]
	},
	{
		id: '7.21',
		quote: 'add extra sets',
		surface: 'screen',
		meets: [...LOGGER, ...SET_EDITOR],
		proof: [
			{
				kind: 'e2e',
				file: SETS,
				title: 'an extra set: is_extra in its set.log; deleted after the confirmation, its row goes'
			}
		]
	},
	{
		id: '7.22',
		quote: '**Extremely fast**',
		surface: 'screen',
		meets: [...LOGGER, 'src/lib/client/workout/store.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/perf-workout.e2e.ts',
				title: 'with swipes, sheets and rest controls'
			},
			{
				kind: 'measured',
				file: PERFORMANCE,
				text: 'a set shows as done in a median of **36.5 ms, p95 42.4 ms**'
			},
			{ kind: 'e2e', file: LOG, title: THREE_SETS }
		],
		gap: {
			why: "The speed is measured by e2e/perf-workout.e2e.ts in the perf project, which CI does not run. Its numbers come from one green run (42939723798, measured 2026-11-10) on an older head; #370 asks for two and the second is not recorded (docs/performance.md, 'One green run so far').",
			closes:
				"A second green perf run on the current head, its set-done median and p95 recorded in docs/performance.md's M4 (workout) section.",
			who: 'agent'
		}
	},
	{
		id: '7.23',
		quote: 'buttons, numeric inputs, sensible defaults over typing',
		surface: 'screen',
		meets: [
			...LOGGER,
			'src/lib/ui/components/NumberStepper.svelte',
			'src/lib/ui/workout/RpeChips.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: LOG,
				title:
					'steppers and chips are at least 44 px; nothing scrolls sideways at 393 px or 150 % text'
			},
			{ kind: 'e2e', file: LOG, title: THREE_SETS }
		]
	},
	{
		id: '7.24',
		quote: 'prefilled values',
		surface: 'screen',
		meets: ['src/lib/domain/workout/prefill.ts', ...LOGGER],
		proof: [
			{ kind: 'e2e', file: LOG, title: THREE_SETS },
			{
				kind: 'e2e',
				file: LOG,
				title:
					'logging never waits for the network: with every /api request aborted, rows complete in the same frame'
			}
		]
	},
	{
		id: '7.25',
		quote: 'previous performance visible for comparison',
		surface: 'screen',
		meets: [...STRENGTH_VIEW, 'src/lib/client/workout/previous.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: BACK_SQUAT },
			{
				kind: 'e2e',
				file: 'e2e/workout-substitute.serial.e2e.ts',
				title: 'shows the substitute’s own last session inline, attached so a reload keeps it'
			}
		]
	},
	{
		id: '7.26',
		quote: 'Running logging: distance, duration, pace',
		surface: 'screen',
		meets: [...RUN_VIEW, 'src/routes/workout/run/SegmentFields.svelte'],
		proof: [
			{ kind: 'e2e', file: RUN, title: INTERVAL_RUN },
			{ kind: 'e2e', file: RUN_THAI, title: RUN_THAI_JOURNEY }
		]
	},
	{
		id: '7.27',
		quote: 'HR (optional)',
		surface: 'screen',
		meets: ['src/routes/workout/run/SegmentFields.svelte'],
		proof: [{ kind: 'e2e', file: RUN, title: INTERVAL_RUN }]
	},
	{
		id: '7.28',
		quote: '(optional), RPE, notes',
		surface: 'screen',
		meets: ['src/routes/workout/run/RunView.svelte'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/runs-other.test.ts',
				title:
					'a first segment before any run.log makes the run’s record with empty totals; a later run.log sets them'
			}
		],
		gap: {
			why: "A run's RPE chips and notes field (RunView.svelte) are touched by no Playwright test: the run specs and journey never pick a run RPE or type a note, so only the integration test proves that a run.log carrying them is stored.",
			closes:
				"A step in e2e/workout-run.serial.e2e.ts that picks the run's RPE and types a note, reloads, and reads both from run_records in Postgres.",
			who: 'agent'
		}
	},
	{
		id: '7.29',
		quote: 'structured multi-segment runs (warmup, intervals, recovery, cooldown)',
		surface: 'screen',
		meets: RUN_VIEW,
		proof: [
			{ kind: 'e2e', file: RUN_THAI, title: RUN_THAI_JOURNEY },
			{ kind: 'e2e', file: RUN, title: INTERVAL_RUN }
		]
	},
	{
		id: '7.30',
		quote: 'General sessions: type, duration, RPE',
		surface: 'screen',
		meets: OTHER_VIEW,
		proof: [
			{ kind: 'e2e', file: RUN_THAI, title: RUN_THAI_JOURNEY },
			{ kind: 'e2e', file: OTHER, title: CLASS }
		]
	},
	{
		id: '7.31',
		quote: 'notes, custom metrics',
		surface: 'screen',
		meets: [...OTHER_VIEW, 'src/routes/workout/session/AddMetricForm.svelte'],
		proof: [
			{ kind: 'e2e', file: OTHER, title: OWN_METRIC },
			{
				kind: 'e2e',
				file: OTHER,
				title: 'a reload restores what was changed and not saved, and nothing was sent'
			},
			{
				kind: 'integration',
				file: 'tests/integration/workouts/runs-other.test.ts',
				title:
					'a Muay Thai class round-trips; a second other.log updates the one record with one audit row'
			}
		]
	},
	{
		id: '7.32',
		quote: 'Extensible data model',
		surface: 'system',
		meets: ['src/lib/server/db/schema/training-log.ts', 'src/lib/domain/training/types.ts'],
		proof: [
			{ kind: 'e2e', file: OTHER, title: OWN_METRIC },
			{
				kind: 'integration',
				file: 'tests/integration/training/log-schema.test.ts',
				title: 'are accepted at every edge, and the open lists stay open'
			}
		]
	}
];
