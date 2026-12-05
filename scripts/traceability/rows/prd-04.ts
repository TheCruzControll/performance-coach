/** PRD §4, AI coach architecture. */
import type { Context, Requirement } from '../types.ts';

const JOURNEY = 'e2e/coach-journey.serial.e2e.ts';
const BENCH_JOURNEY =
	'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds';
const CHANGE_JOURNEY =
	'journey 2: change today’s workout, Accept, and Train shows the new version with the why';
const DISLIKE_JOURNEY =
	'journey 4: a dislike said to the coach is in Profile, and accepted, out of next week';
const TAKEN_JOURNEY =
	'journey 5: the leg press is taken: a substitution in the workout, no preference, the same version';
const MEMORY_PANEL = 'e2e/coach-memory-panel.serial.e2e.ts';
const NEW_THREAD_KNOWS =
	'a dislike said to the coach is in Profile, and a new conversation knows it without the old messages';
const SUBSTITUTE = 'e2e/workout-substitute.serial.e2e.ts';

const HISTORY = 'tests/integration/coach/tools-history.test.ts';
const READS = 'tests/integration/coach/tools-programming-reads.test.ts';
const PROPOSALS = 'tests/integration/coach/tools-programming-proposals.test.ts';
const PERIODISATION = 'tests/integration/coach/tools-periodisation.test.ts';
const WORKOUT = 'tests/integration/coach/tools-workout.test.ts';
const PREFERENCES = 'tests/integration/coach/tools-preferences.test.ts';
const ANALYTICS = 'tests/integration/coach/tools-analytics.test.ts';
const MEMORY_PROFILE = 'tests/integration/coach/memory-profile.test.ts';
const MEMORY_RECORDS = 'tests/integration/coach/memory-records.test.ts';

const MEMORY = ['src/lib/server/services/coach/memory.ts', 'src/lib/server/agent/memory/load.ts'];
const PROFILE_HALF =
	'lists goals, the program, the recent days, baselines, trends, preferences and constraints';
const RECOVERY_AND_REVIEWS =
	'lists recovery notes in the window and the newest weekly and cycle reviews';
const HISTORY_READS =
	'get_exercise_history and get_personal_records equal History’s reads, citing each set';
const TRAINING_AND_RUNNING =
	'get_training_history and get_running_history equal the plan, History and the mileage';
const PROGRAM_READS =
	'equal the program reads Train uses, and validate against their output schemas';
const ANALYTICS_PARITY =
	'equal the analytics service, and validate against their output schemas with every method';
const DISLIKE_RECORDED =
	'records “I hate Bulgarian split squats” with a decision note, shown in Profile and a new thread’s memory';

export const CONTEXT: readonly Context[] = [
	{
		section: '4',
		quote: 'Example tools (design real interfaces around the architecture):',
		why: 'The heading of the tool list; each tool it names below is its own row.'
	},
	{
		section: '4',
		quote: 'Capabilities:',
		why: 'The lead-in to the list of capabilities; each one it names is its own row.'
	},
	{
		section: '4',
		quote: '- History:',
		why: 'The label of a group of example tools; each tool in the group is its own row.'
	},
	{
		section: '4',
		quote: '- Programming:',
		why: 'The label of a group of example tools; each tool in the group is its own row.'
	},
	{
		section: '4',
		quote: '- Workout:',
		why: 'The label of a group of example tools; each tool in the group is its own row.'
	},
	{
		section: '4',
		quote: '- Preferences:',
		why: 'The label of a group of example tools; each tool in the group is its own row.'
	},
	{
		section: '4',
		quote: '- Analytics:',
		why: 'The label of a group of example tools; each tool in the group is its own row.'
	}
];

export const ROWS: readonly Requirement[] = [
	{
		id: '4.1',
		quote: 'A real **agent with structured tools over structured training data**',
		surface: 'coach',
		meets: [
			'src/lib/server/agent/turn.ts',
			'src/lib/server/agent/tools/registry.ts',
			'src/lib/server/agent/provider/anthropic.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/turn.test.ts',
				title:
					'stores a tool step whole (thinking, tool_use, results) and runs its tools one at a time on a transaction'
			},
			{
				kind: 'live',
				file: 'tests/live/coach.live.test.ts',
				title:
					'1. grounding and caching: quotes the bench from Postgres, then reads the cache on turn 2'
			}
		],
		gap: {
			why: 'Every passing turn runs on the MockProvider, whose scripts pick the tools and write the answer. Only the live suite shows the real model choosing tools over the data, and it has never run against the real model. As written it would also fail: it expects 29 tools where the registry holds 31 (tests/live/coach.live.test.ts, registry-complete.test.ts).',
			closes:
				'tests/live/coach.live.test.ts brought to the 31-tool registry, then `pnpm test:live` run against the real model with its result recorded in docs/testing.md.',
			who: 'owner'
		}
	},
	{
		id: '4.2',
		quote: 'not an LLM fed a long chat history',
		surface: 'system',
		meets: [...MEMORY, 'src/lib/server/agent/rollover.ts'],
		proof: [
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS },
			{
				kind: 'integration',
				file: MEMORY_PROFILE,
				title:
					'opens each new thread with a fresh snapshot from the records, and records its version'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/summaries.test.ts',
				title: 'summarises a segment at its message limit and opens the next with the summary alone'
			}
		]
	},
	{
		id: '4.3',
		quote: 'Reasoning, tools, data access, and programming logic are separated from the frontend.',
		surface: 'system',
		meets: ['eslint.config.js', 'src/lib/server/agent/turn.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title:
					'a UI component importing #lib/server/… is still an error, beside the server-only one'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title: 'a runtime import fails in the agent, a route, a client module and the domain'
			},
			{
				kind: 'unit',
				file: 'scripts/coach-index-imports.test.ts',
				title: 'reaches no package, server-only coach module or server-only domain package'
			}
		]
	},
	{
		id: '4.4',
		quote: 'create programs',
		surface: 'coach',
		meets: [
			'tool:create_training_program',
			'src/lib/server/services/coach/apply/program-create.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title: 'proposes M3’s preview for an onboarded owner, building nothing until accepted'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/apply-session.test.ts',
				title: 'builds version 1 through M3’s generator, setting program_id with applied_version_id'
			}
		]
	},
	{
		id: '4.5',
		quote: 'generate workouts',
		surface: 'coach',
		meets: [
			'tool:propose_program_adjustment',
			'tool:update_workout',
			'src/lib/domain/programming/added.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title:
					'stores “add an easy 30-minute run Thursday” as an add_session with what it brings up, and drafts nothing'
			},
			{ kind: 'e2e', file: JOURNEY, title: CHANGE_JOURNEY }
		]
	},
	{
		id: '4.6',
		quote: 'retrieve history',
		surface: 'coach',
		meets: ['src/lib/server/agent/tools/history.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: BENCH_JOURNEY },
			{ kind: 'integration', file: HISTORY, title: HISTORY_READS }
		]
	},
	{
		id: '4.7',
		quote: 'analyze completed workouts',
		surface: 'coach',
		meets: ['tool:save_workout_analysis', 'tool:get_recent_workouts'],
		proof: [
			{
				kind: 'integration',
				file: WORKOUT,
				title: 'saves a note on the workout History names, which the coaching memory reads back'
			},
			{
				kind: 'integration',
				file: HISTORY,
				title: 'get_recent_workouts equals History’s list, and with an id its detail'
			}
		]
	},
	{
		id: '4.8',
		quote: 'track performance & fatigue',
		surface: 'coach',
		meets: ['tool:get_performance_trends', 'tool:get_training_load'],
		proof: [
			{ kind: 'integration', file: ANALYTICS, title: ANALYTICS_PARITY },
			{
				kind: 'integration',
				file: ANALYTICS,
				title:
					'answer ‘How is my running affecting my lifting?’ with the trends’ changes and the load’s caveat'
			}
		]
	},
	{
		id: '4.9',
		quote: 'manage progressive overload',
		surface: 'coach',
		meets: ['src/lib/domain/programming/results.ts', 'src/lib/server/services/reviews/weekly.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/journey-weekly-review.serial.e2e.ts',
				title:
					'journey: log today’s last session → review the week from Today → a half step and one left out → next week in Train, History and the inbox'
			},
			{
				kind: 'integration',
				file: HISTORY,
				title:
					'answer ‘Should I increase my squat weight?’ with the seeded RPEs, then a recommendation'
			}
		]
	},
	{
		id: '4.10',
		quote: 'recommend substitutions',
		surface: 'coach',
		meets: ['tool:get_exercise_alternatives', 'tool:substitute_exercise'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: TAKEN_JOURNEY },
			{
				kind: 'integration',
				file: WORKOUT,
				title:
					'ranks the alternatives needing none of the leg press’s equipment first when it is unavailable'
			}
		]
	},
	{
		id: '4.11',
		quote: 'adjust future training',
		surface: 'coach',
		meets: ['tool:propose_program_adjustment', 'src/lib/server/services/coach/proposals.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: DISLIKE_JOURNEY },
			{
				kind: 'integration',
				file: PROPOSALS,
				title:
					'stores “Move my intervals to Friday” with its provenance, summary and program, and no version until accepted'
			}
		]
	},
	{
		id: '4.12',
		quote: 'weekly reviews;',
		surface: 'coach',
		meets: ['src/lib/server/agent/reviews/narrate.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/review-narrative.serial.e2e.ts',
				title: 'is written up once on opening, its numbers the review’s, in a box that never moves'
			}
		]
	},
	{
		id: '4.13',
		quote: 'manage blocks/cycles',
		surface: 'coach',
		meets: [
			'tool:plan_block',
			'tool:schedule_deload',
			'tool:plan_taper',
			'tool:create_next_training_cycle'
		],
		proof: [
			{
				kind: 'integration',
				file: PERIODISATION,
				title:
					'plan_block stores one replan proposal naming the coach’s thread, run and tool call, and answers with its card'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title:
					'folds a next_cycle accepted from the coach into the proposal, within bounds, and supersedes it'
			}
		]
	},
	{
		id: '4.14',
		quote: 'explain decisions',
		surface: 'coach',
		meets: ['tool:get_program_history', 'tool:explain_schedule_tradeoffs'],
		proof: [
			{
				kind: 'integration',
				file: PERIODISATION,
				title:
					'answer ‘Why is my week shaped like this?’ quoting the decisions, every block grounded'
			},
			{
				kind: 'integration',
				file: READS,
				title: 'lists every version newest first, each decision with its why exactly as stored'
			}
		]
	},
	{
		id: '4.15',
		quote: 'answer questions',
		surface: 'coach',
		meets: ['src/lib/server/agent/coach.ts', 'src/lib/server/agent/policy.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: BENCH_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/coach-stream.serial.e2e.ts',
				title:
					'a suggestion starts a conversation whose answer streams: chips, words, then labelled blocks with their sources'
			}
		]
	},
	{
		id: '4.16',
		quote: '`get_training_history`',
		surface: 'coach',
		meets: ['tool:get_training_history'],
		proof: [{ kind: 'integration', file: HISTORY, title: TRAINING_AND_RUNNING }]
	},
	{
		id: '4.17',
		quote: '`get_exercise_history(exercise_id)`',
		surface: 'coach',
		meets: ['tool:get_exercise_history'],
		proof: [
			{ kind: 'integration', file: HISTORY, title: HISTORY_READS },
			{ kind: 'e2e', file: JOURNEY, title: BENCH_JOURNEY }
		]
	},
	{
		id: '4.18',
		quote: '`get_running_history`',
		surface: 'coach',
		meets: ['tool:get_running_history'],
		proof: [{ kind: 'integration', file: HISTORY, title: TRAINING_AND_RUNNING }]
	},
	{
		id: '4.19',
		quote: '`get_recent_workouts`',
		surface: 'coach',
		meets: ['tool:get_recent_workouts'],
		proof: [
			{
				kind: 'integration',
				file: HISTORY,
				title: 'get_recent_workouts equals History’s list, and with an id its detail'
			}
		]
	},
	{
		id: '4.20',
		quote: '`get_personal_records`',
		surface: 'coach',
		meets: ['tool:get_personal_records'],
		proof: [{ kind: 'integration', file: HISTORY, title: HISTORY_READS }]
	},
	{
		id: '4.21',
		quote: '`get_current_program`',
		surface: 'coach',
		meets: ['tool:get_current_program'],
		proof: [{ kind: 'integration', file: READS, title: PROGRAM_READS }]
	},
	{
		id: '4.22',
		quote: '`get_current_training_week`',
		surface: 'coach',
		meets: ['tool:get_current_training_week'],
		proof: [{ kind: 'integration', file: READS, title: PROGRAM_READS }]
	},
	{
		id: '4.23',
		quote: '`get_training_schedule`',
		surface: 'coach',
		meets: ['tool:get_training_schedule'],
		proof: [
			{
				kind: 'integration',
				file: READS,
				title: 'reads the weeks from today’s on as getTrainingWeek does, two unless asked'
			}
		]
	},
	{
		id: '4.24',
		quote: '`propose_program_adjustment`',
		surface: 'coach',
		meets: ['tool:propose_program_adjustment'],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title:
					'records “I hate Bulgarian split squats, so replace them” and proposes swapping them never again'
			},
			{ kind: 'e2e', file: JOURNEY, title: DISLIKE_JOURNEY }
		]
	},
	{
		id: '4.25',
		quote: '`create_training_program`',
		surface: 'coach',
		meets: ['tool:create_training_program'],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title: 'proposes M3’s preview for an onboarded owner, building nothing until accepted'
			}
		]
	},
	{
		id: '4.26',
		quote: '`create_next_training_cycle`',
		surface: 'coach',
		meets: ['tool:create_next_training_cycle', 'src/lib/server/services/reviews/cycle.ts'],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title:
					'drafts “Plan my next cycle” at effort high for 40 s, completes, and accepting it changes no program'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title:
					'folds a next_cycle accepted from the coach into the proposal, within bounds, and supersedes it'
			}
		]
	},
	{
		id: '4.27',
		quote: '`get_current_workout`',
		surface: 'coach',
		meets: ['tool:get_current_workout'],
		proof: [
			{
				kind: 'integration',
				file: WORKOUT,
				title: 'gives the live workout, on its session, with its sets and substitutions'
			},
			{
				kind: 'integration',
				file: WORKOUT,
				title: 'gives today’s plan with each strength exercise’s ids, and no live workout'
			}
		]
	},
	{
		id: '4.28',
		quote: '`update_workout`',
		surface: 'coach',
		meets: ['tool:update_workout'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: CHANGE_JOURNEY },
			{
				kind: 'integration',
				file: WORKOUT,
				title:
					'drafts “Can we change today’s workout?” for 12 s and stores a proposal, not a TIMEOUT'
			}
		]
	},
	{
		id: '4.29',
		quote: '`substitute_exercise`',
		surface: 'coach',
		meets: ['tool:substitute_exercise'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: TAKEN_JOURNEY },
			{
				kind: 'integration',
				file: WORKOUT,
				title: 'keeps “The leg press is taken” in the session when the coach asks for from_now_on'
			}
		]
	},
	{
		id: '4.30',
		quote: '`save_workout_analysis`',
		surface: 'coach',
		meets: ['tool:save_workout_analysis'],
		proof: [
			{
				kind: 'integration',
				file: WORKOUT,
				title: 'saves a note on the workout History names, which the coaching memory reads back'
			}
		]
	},
	{
		id: '4.31',
		quote: '`get_training_preferences`',
		surface: 'coach',
		meets: ['tool:get_training_preferences'],
		proof: [
			{
				kind: 'integration',
				file: PREFERENCES,
				title: 'answers “Which exercises do I avoid?” citing each dislike and movement'
			}
		]
	},
	{
		id: '4.32',
		quote: '`update_exercise_preferences`',
		surface: 'coach',
		meets: ['tool:update_exercise_preferences'],
		proof: [
			{ kind: 'integration', file: PREFERENCES, title: DISLIKE_RECORDED },
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS }
		]
	},
	{
		id: '4.33',
		quote: '`update_training_goals`',
		surface: 'coach',
		meets: ['tool:update_training_goals'],
		proof: [
			{
				kind: 'integration',
				file: PREFERENCES,
				title:
					'“Make my marathon my top goal” is a goal_update proposal; the goals change only on accept'
			}
		]
	},
	{
		id: '4.34',
		quote: '`get_weekly_training_summary`',
		surface: 'coach',
		meets: ['tool:get_weekly_training_summary'],
		proof: [
			{ kind: 'integration', file: ANALYTICS, title: ANALYTICS_PARITY },
			{
				kind: 'integration',
				file: ANALYTICS,
				title:
					'answer ‘Am I doing enough weekly volume?’ with this week’s figures, each labelled with its method'
			}
		]
	},
	{
		id: '4.35',
		quote: '`get_training_load`',
		surface: 'coach',
		meets: ['tool:get_training_load'],
		proof: [{ kind: 'integration', file: ANALYTICS, title: ANALYTICS_PARITY }]
	},
	{
		id: '4.36',
		quote: '`get_performance_trends`',
		surface: 'coach',
		meets: ['tool:get_performance_trends'],
		proof: [{ kind: 'integration', file: ANALYTICS, title: ANALYTICS_PARITY }]
	},
	{
		id: '4.37',
		quote: '**Persistent coaching memory** (structured): goals',
		surface: 'system',
		meets: MEMORY,
		proof: [{ kind: 'integration', file: MEMORY_PROFILE, title: PROFILE_HALF }]
	},
	{
		id: '4.38',
		quote: 'active program',
		surface: 'system',
		meets: MEMORY,
		proof: [{ kind: 'integration', file: MEMORY_PROFILE, title: PROFILE_HALF }]
	},
	{
		id: '4.39',
		quote: 'history,',
		surface: 'system',
		meets: MEMORY,
		proof: [
			{
				kind: 'integration',
				file: MEMORY_PROFILE,
				title: 'sets the last 14 days planned against done, newest first'
			}
		]
	},
	{
		id: '4.40',
		quote: 'strength estimates',
		surface: 'system',
		meets: MEMORY,
		proof: [{ kind: 'integration', file: MEMORY_PROFILE, title: PROFILE_HALF }]
	},
	{
		id: '4.41',
		quote: 'performance trends',
		surface: 'system',
		meets: MEMORY,
		proof: [{ kind: 'integration', file: MEMORY_PROFILE, title: PROFILE_HALF }]
	},
	{
		id: '4.42',
		quote: 'exercise preferences',
		surface: 'system',
		meets: MEMORY,
		proof: [
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS },
			{ kind: 'integration', file: MEMORY_PROFILE, title: PROFILE_HALF }
		]
	},
	{
		id: '4.43',
		quote: 'rejected exercises',
		surface: 'system',
		meets: MEMORY,
		proof: [
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS },
			{ kind: 'integration', file: PREFERENCES, title: DISLIKE_RECORDED }
		]
	},
	{
		id: '4.44',
		quote: 'recovery patterns',
		surface: 'system',
		meets: [...MEMORY, 'src/lib/server/services/coach/memory-records.ts'],
		proof: [
			{ kind: 'integration', file: MEMORY_RECORDS, title: RECOVERY_AND_REVIEWS },
			{
				kind: 'e2e',
				file: MEMORY_PANEL,
				title: 'the knee-pain report is under recent pain reports and opens its workout in History'
			}
		],
		gap: {
			why: 'The memory carries the window’s recovery notes (sleep, soreness, energy, stress) and pain reports as logged, one line each. No pattern is drawn from them, so any pattern is the model’s own reading of raw notes. And the notes come only from test fixtures: no screen records one (S2 in docs/known-issues.md), so the owner’s memory never holds a recovery note.',
			closes:
				'S2 fixed (a screen that records a recovery note), then a decision that raw recovery notes meet "recovery patterns", or a derived recovery trend in the memory with an integration test in memory-records.test.ts.',
			who: 'decision'
		}
	},
	{
		id: '4.45',
		quote: 'previous programming decisions (with **why**)',
		surface: 'system',
		meets: MEMORY,
		proof: [
			{
				kind: 'integration',
				file: MEMORY_RECORDS,
				title: 'carries each decision with its why: the coach’s, then the program’s'
			},
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS }
		]
	},
	{
		id: '4.46',
		quote: 'decisions (with **why**), weekly reviews',
		surface: 'system',
		meets: MEMORY,
		proof: [
			{ kind: 'integration', file: MEMORY_RECORDS, title: RECOVERY_AND_REVIEWS },
			{
				kind: 'integration',
				file: 'tests/integration/coach/review-memory.test.ts',
				title:
					'lists the live revision of a refreshed review, never the superseded one, with its verdicts and decision'
			}
		]
	},
	{
		id: '4.47',
		quote: 'previous cycles',
		surface: 'system',
		meets: MEMORY,
		proof: [{ kind: 'integration', file: MEMORY_RECORDS, title: RECOVERY_AND_REVIEWS }]
	},
	{
		id: '4.48',
		quote:
			'A substitution because a machine was unavailable must **not** become a permanent preference.',
		surface: 'system',
		meets: ['src/lib/domain/coach/statements.ts', 'src/lib/domain/workout/substitution.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: TAKEN_JOURNEY },
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title:
					'swaps for this session only: the substitute logs as itself, never with the planned load'
			},
			{
				kind: 'integration',
				file: MEMORY_PROFILE,
				title: 'never lists a machine being taken (equipment_unavailable) under preferences'
			}
		]
	},
	{
		id: '4.49',
		quote: 'An explicit "I dislike this exercise" **must** persist.',
		surface: 'system',
		meets: ['tool:update_exercise_preferences', 'src/lib/domain/workout/substitution.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: DISLIKE_JOURNEY },
			{ kind: 'e2e', file: MEMORY_PANEL, title: NEW_THREAD_KNOWS },
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title: 'confirmed: a lasting dislike, the plan swaps from today, and Profile lists it'
			}
		]
	}
];
