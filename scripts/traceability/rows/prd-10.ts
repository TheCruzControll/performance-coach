/** PRD §10, analytics and dashboard. */
import type { Context, Requirement } from '../types.ts';

const OVERVIEW = 'e2e/progress.serial.e2e.ts';
const STRENGTH = 'e2e/progress-strength.serial.e2e.ts';
const EXERCISE = 'e2e/progress-exercise.serial.e2e.ts';
const RUNNING = 'e2e/progress-running.serial.e2e.ts';
const GENERAL = 'e2e/progress-general.serial.e2e.ts';

const STRENGTH_ORACLES = 'lifts, tonnage, muscle groups, RPE and PRs equal the oracles';
const EXERCISE_ORACLES = 'the best e1RM, the rep maxes and the PRs equal the oracles';
const RUNNING_ORACLES = 'mileage, the longest run and pace by type equal the oracles in km';
const GENERAL_ORACLES =
	'adherence, sessions and minutes by discipline, load and Muay Thai equal the oracles';
const KPIS =
	'the KPI tiles equal the oracles, the week so far set against the same days of last week';
const VERDICTS = 'each verdict says its words and its window, at 12 weeks and at 4';

/** Strength and Running (v2/14e): one sentence, one chart and their rows, from their screens. */
const STRENGTH_VIEW = 'src/routes/(app)/progress/screens/strength.ts';
const EXERCISE_VIEW = 'src/routes/(app)/progress/exercises/[id]/ExerciseTrends.svelte';
const RUNNING_VIEW = 'src/routes/(app)/progress/screens/running.ts';
/** Training load, Consistency and Recovery (v2/14f): the General tab's figures, a view each. */
const LOAD_VIEW = 'src/routes/(app)/progress/screens/load.ts';
const CONSISTENCY_VIEW = 'src/routes/(app)/progress/screens/consistency.ts';
const RECOVERY_VIEW = 'src/routes/(app)/progress/screens/recovery.ts';
/** The home (v2/14c): one sentence, one chart and the list, drawn from screens/home.ts. */
const HOME_SCREEN = 'src/routes/(app)/progress/ProgressScreen.svelte';
const HOME_DATA = 'src/routes/(app)/progress/screens/home.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '10.1',
		quote: '**Strength**: e1RM trends',
		surface: 'screen',
		meets: [STRENGTH_VIEW, EXERCISE_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: STRENGTH_ORACLES },
			{
				kind: 'e2e',
				file: EXERCISE,
				title: 'the keyboard scrubs the chart to a week, its value the oracle’s'
			}
		]
	},
	{
		id: '10.2',
		quote: 'weight/rep progression',
		surface: 'screen',
		meets: [EXERCISE_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [
			{ kind: 'e2e', file: EXERCISE, title: EXERCISE_ORACLES },
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/strength.test.ts',
				title: 'takes the heaviest working set, and the reps at the load used most'
			}
		],
		gap: {
			why: 'The exercise page’s rep maxes (best weight at each rep count) are checked against SQL, but its “Top sets” list, the weight × reps of each week that shows the progression over time, is asserted by no Playwright test; only the domain function is unit-tested.',
			closes:
				'A progress-exercise.serial.e2e.ts assertion that each top-set row (data-testid="top-set") equals the twelve-weeks oracle’s heaviest working set and reps per week.',
			who: 'agent'
		}
	},
	{
		id: '10.3',
		quote: 'progression, PRs',
		surface: 'screen',
		meets: [STRENGTH_VIEW, EXERCISE_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: STRENGTH_ORACLES },
			{ kind: 'e2e', file: EXERCISE, title: EXERCISE_ORACLES }
		]
	},
	{
		id: '10.4',
		quote: 'weekly volume',
		surface: 'screen',
		meets: [STRENGTH_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: STRENGTH_ORACLES },
			{ kind: 'e2e', file: OVERVIEW, title: KPIS }
		]
	},
	{
		id: '10.5',
		quote: 'sets per muscle group',
		surface: 'screen',
		meets: [STRENGTH_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: STRENGTH_ORACLES },
			{
				kind: 'e2e',
				file: STRENGTH,
				title: 'the deload week’s range is the full range scaled by its volume'
			}
		]
	},
	{
		id: '10.6',
		quote: 'avg RPE.',
		surface: 'screen',
		meets: [STRENGTH_VIEW, 'src/lib/domain/analytics/strength.ts'],
		proof: [{ kind: 'e2e', file: STRENGTH, title: STRENGTH_ORACLES }]
	},
	{
		id: '10.7',
		quote: '**Running**: weekly mileage',
		surface: 'screen',
		meets: [RUNNING_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{ kind: 'e2e', file: RUNNING, title: RUNNING_ORACLES },
			{ kind: 'e2e', file: RUNNING, title: 'a mile owner sees the same figures converted exactly' }
		]
	},
	{
		id: '10.8',
		quote: 'distance trends',
		surface: 'screen',
		meets: [RUNNING_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{ kind: 'e2e', file: RUNNING, title: RUNNING_ORACLES },
			{ kind: 'e2e', file: OVERVIEW, title: VERDICTS }
		]
	},
	{
		id: '10.9',
		quote: 'pace trends',
		surface: 'screen',
		meets: [RUNNING_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{ kind: 'e2e', file: RUNNING, title: RUNNING_ORACLES },
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/running.test.ts',
				title:
					'gives each type its runs, a weekly pace with gaps and the period pace, pooled by distance'
			}
		],
		gap: {
			why: 'Playwright checks each run type’s pace over the whole period, not its trend: each type’s weekly paces (its table twin under How it’s worked out) and its verdict are asserted by no test.',
			closes:
				'A progress-running.serial.e2e.ts assertion that each run type’s pace chart table twin holds the oracle’s weekly pace, week by week.',
			who: 'agent'
		}
	},
	{
		id: '10.10',
		quote: 'long-run progression',
		surface: 'screen',
		meets: [RUNNING_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{ kind: 'e2e', file: RUNNING, title: RUNNING_ORACLES },
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/running.test.ts',
				title:
					'flags a long run more than 10 % longer than the one before, across a week without one'
			}
		],
		gap: {
			why: 'Playwright checks only the period’s single longest run; the long run week by week (the chart-long-run twin on the Running numbers page, /progress/running/numbers) and its jump line are asserted by no test.',
			closes:
				'A progress-running.serial.e2e.ts assertion that the long-run chart’s table twin holds each week’s long run from the oracle.',
			who: 'agent'
		}
	},
	{
		id: '10.11',
		quote: 'race performance',
		surface: 'screen',
		meets: [RUNNING_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{
				kind: 'e2e',
				file: RUNNING,
				title: 'best efforts and the reported race are labelled by their source'
			}
		]
	},
	{
		id: '10.12',
		quote: 'frequency.',
		surface: 'screen',
		meets: [RUNNING_VIEW, CONSISTENCY_VIEW, 'src/lib/domain/analytics/running.ts'],
		proof: [
			{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES },
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/running.test.ts',
				title:
					'gives runs per week over the complete weeks, by type, with the week in progress apart'
			}
		]
	},
	{
		id: '10.13',
		quote: '**General**: weekly sessions',
		surface: 'screen',
		meets: [CONSISTENCY_VIEW, 'src/lib/domain/analytics/adherence.ts'],
		proof: [
			{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES },
			{ kind: 'e2e', file: OVERVIEW, title: KPIS }
		]
	},
	{
		id: '10.14',
		quote: 'total time',
		surface: 'screen',
		meets: [LOAD_VIEW, 'src/lib/domain/analytics/adherence.ts'],
		proof: [{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES }]
	},
	{
		id: '10.15',
		quote: 'adherence',
		surface: 'screen',
		meets: [CONSISTENCY_VIEW, 'src/lib/domain/analytics/adherence.ts'],
		proof: [
			{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES },
			{ kind: 'e2e', file: OVERVIEW, title: KPIS }
		]
	},
	{
		id: '10.16',
		quote: 'session RPE',
		surface: 'screen',
		meets: [
			'src/routes/(app)/progress/general-data.ts',
			'src/routes/(app)/progress/workouts/[[id]]/history.server.ts'
		],
		proof: [
			{ kind: 'e2e', file: OVERVIEW, title: KPIS },
			{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES }
		],
		gap: {
			why: 'The dashboards show session RPE only multiplied into the training load (minutes × session RPE); no figure or trend of session RPE itself is drawn, and a single workout’s session RPE shows only on its history page.',
			closes:
				'The owner decides whether session-RPE load meets “session RPE”; if not, a Training load figure of the mean session RPE by week, and a progress-general assertion of it against the oracle.',
			who: 'decision'
		}
	},
	{
		id: '10.17',
		quote: 'workload trends',
		surface: 'screen',
		meets: [LOAD_VIEW, 'src/lib/domain/analytics/workload.ts'],
		proof: [
			{ kind: 'e2e', file: GENERAL, title: GENERAL_ORACLES },
			{
				kind: 'e2e',
				file: GENERAL,
				title: 'the acute:chronic ratio carries its caveat in words, with today’s ratio'
			}
		]
	},
	{
		id: '10.18',
		quote: 'recovery notes',
		surface: 'screen',
		meets: [RECOVERY_VIEW, 'src/lib/domain/analytics/workload.ts'],
		proof: [
			{ kind: 'e2e', file: GENERAL, title: 'a note with markup prints as text, never as markup' }
		],
		gap: {
			why: 'Progress → Recovery prints the recovery notes it is given, but only test fixtures write one: no route or component records a recovery note (S2 in docs/known-issues.md, marked in e2e/season-story.ts act 5), so the owner’s dashboard never holds one.',
			closes:
				'S2 fixed: the owner records a recovery note (sleep, soreness, energy) on a screen, act 5’s knownDefect(‘S2’) marker becomes a plain assertion, and an e2e finds the note on Progress → Recovery.',
			who: 'agent'
		}
	},
	{
		id: '10.19',
		quote: 'Easy to see whether the owner is improving',
		surface: 'screen',
		meets: [HOME_SCREEN, HOME_DATA, 'src/lib/domain/analytics/trend.ts'],
		proof: [
			{ kind: 'e2e', file: OVERVIEW, title: VERDICTS },
			{ kind: 'e2e', file: EXERCISE, title: EXERCISE_ORACLES }
		],
		gap: {
			why: 'Progress shows whether strength, running and training in general improve (the verdicts at 12 weeks and at 4, the exercise page’s e1RM), but not body weight: weigh-ins and a weight target are recorded on Profile and read by the coach, and no screen shows the trend, its rate or the target (S1 in docs/known-issues.md, marked in e2e/season-story.ts act 6).',
			closes:
				'S1 fixed: Progress shows the weight trend against its target, act 6’s knownDefect(‘S1’) marker becomes a plain assertion, and an e2e compares the trend with the weigh-ins.',
			who: 'agent'
		}
	},
	{
		id: '10.20',
		quote: 'metrics always with context',
		surface: 'screen',
		meets: [HOME_SCREEN, HOME_DATA, 'src/lib/domain/analytics/metrics.ts'],
		proof: [
			{ kind: 'e2e', file: OVERVIEW, title: VERDICTS },
			{ kind: 'e2e', file: OVERVIEW, title: KPIS },
			{
				kind: 'e2e',
				file: GENERAL,
				title: 'the acute:chronic ratio carries its caveat in words, with today’s ratio'
			}
		]
	},
	{
		id: '10.21',
		quote: 'the coach references these analytics in decisions',
		surface: 'coach',
		meets: ['src/lib/server/agent/tools/analytics.ts', 'src/lib/server/agent/reviews/narrate.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/reviews/narrate.test.ts',
				title:
					'writes it up in its own thread from one read-only turn grounded in the reviewed week'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/analytics-parity.test.ts',
				title:
					'gives a week as the views give it, at the period that holds it, and their load ratio'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title: 'is an M5 program_adjustment whose evidence.source names the review'
			}
		],
		gap: {
			why: 'Every coach-turn proof runs the MockProvider, whose script decides to call the analytics tools; no live turn shows the real model reading the analytics before it recommends or proposes a change. The deterministic review proposals do cite their analytics.',
			closes:
				'A tests/live/coach.live.test.ts case in which a request for a training change makes the real model call get_performance_trends or get_training_load and cite a returned figure in its proposal, run with pnpm test:live on the current head.',
			who: 'agent'
		}
	}
];
