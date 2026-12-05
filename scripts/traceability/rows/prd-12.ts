/** PRD §12, AI coach interface. */
import type { Context, Requirement } from '../types.ts';
import { SEASON, STORY } from './season.ts';

const JOURNEY = 'e2e/coach-journey.serial.e2e.ts';
const BENCH_JOURNEY =
	'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds';
const CHANGE_JOURNEY =
	'journey 2: change today’s workout, Accept, and Train shows the new version with the why';
const STREAM = 'e2e/coach-stream.serial.e2e.ts';
const STREAMED =
	'a suggestion starts a conversation whose answer streams: chips, words, then labelled blocks with their sources';
const MEMORY_PANEL = 'e2e/coach-memory-panel.serial.e2e.ts';

const HISTORY = 'tests/integration/coach/tools-history.test.ts';
const ANALYTICS = 'tests/integration/coach/tools-analytics.test.ts';

const SCREEN = 'src/routes/(app)/coach/[[thread]]/+page.svelte';
const GATE = ['src/lib/server/agent/policy.ts', 'src/lib/domain/coach/grounding.ts'];

export const CONTEXT: readonly Context[] = [
	{
		section: '12',
		quote: 'Example questions:',
		why: 'The lead-in to the example questions; each question it names is its own row.'
	}
];

export const ROWS: readonly Requirement[] = [
	{
		id: '12.1',
		quote: 'Dedicated conversational UI.',
		surface: 'screen',
		meets: [SCREEN, 'src/lib/ui/coach/Composer.svelte', 'src/lib/ui/coach/AnswerBlocks.svelte'],
		proof: [
			{ kind: 'e2e', file: STREAM, title: STREAMED },
			{
				kind: 'e2e',
				file: 'e2e/coach-screen.serial.e2e.ts',
				title: 'a stored conversation opens from Recent conversations and survives a reload'
			}
		]
	},
	{
		id: '12.2',
		quote: 'Why am I doing this exercise?',
		surface: 'coach',
		meets: ['tool:get_program_history', 'tool:get_current_training_week'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-programming-reads.test.ts',
				title:
					'answers ‘Why am I doing this exercise?’ with the newest decision’s why, word for word'
			}
		],
		gap: {
			why: 'The turn answers with the why of the newest decision in the program, whatever exercise it concerns: nothing ties the answer to the exercise asked about, and no turn asks it from an exercise (the workout’s Ask the coach, or a named lift).',
			closes:
				'An integration turn in tools-programming-reads.test.ts, and a Playwright turn from the workout’s Ask the coach, that ask why about one exercise and cite the decision that placed that exercise.',
			who: 'agent'
		}
	},
	{
		id: '12.3',
		quote: 'How has my bench progressed over the last month?',
		surface: 'coach',
		meets: ['tool:get_exercise_history'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: BENCH_JOURNEY },
			{
				kind: 'integration',
				file: HISTORY,
				title:
					'answer ‘How has my bench progressed over the last month?’ with the database’s top sets'
			}
		]
	},
	{
		id: '12.4',
		quote: 'Should I increase my squat weight?',
		surface: 'coach',
		meets: ['tool:get_exercise_history', 'tool:get_personal_records'],
		proof: [
			// Act 7, on the Coach tab after the season: the answer's first fact is the last squat
			// session, each set as Postgres holds it, nothing is marked unchecked, and its best
			// estimated 1RM is to 0.5 kg and equals the best week on Progress's squat chart.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{
				kind: 'integration',
				file: HISTORY,
				title:
					'answer ‘Should I increase my squat weight?’ with the seeded RPEs, then a recommendation'
			},
			{
				kind: 'integration',
				file: HISTORY,
				title: 'give every estimated 1RM as Progress shows it, to 0.5 kg, never the formula’s float'
			}
		]
	},
	{
		id: '12.5',
		quote: 'How is my running affecting my lifting?',
		surface: 'coach',
		meets: ['tool:get_performance_trends', 'tool:get_training_load'],
		proof: [
			{
				kind: 'integration',
				file: ANALYTICS,
				title:
					'answer ‘How is my running affecting my lifting?’ with the trends’ changes and the load’s caveat'
			}
		]
	},
	{
		id: '12.6',
		quote: "Can we change today's workout?",
		surface: 'coach',
		meets: ['tool:update_workout', 'tool:get_current_workout'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: CHANGE_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-workout.test.ts',
				title:
					'drafts “Can we change today’s workout?” for 12 s and stores a proposal, not a TIMEOUT'
			}
		]
	},
	{
		id: '12.7',
		quote: 'Am I doing enough weekly volume?',
		surface: 'coach',
		meets: ['tool:get_weekly_training_summary'],
		proof: [
			{
				kind: 'integration',
				file: ANALYTICS,
				title:
					'answer ‘Am I doing enough weekly volume?’ with this week’s figures, each labelled with its method'
			}
		]
	},
	{
		id: '12.8',
		quote: 'What should I focus on next week?',
		surface: 'coach',
		meets: ['tool:get_weekly_training_summary', 'tool:get_training_load'],
		proof: [
			{
				kind: 'integration',
				file: ANALYTICS,
				title:
					'answer ‘What should I focus on next week?’ with a recommendation from the load and the skipped session'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/review-memory.test.ts',
				title: 'cites this week’s review in ‘What should I focus on next week?’'
			}
		]
	},
	{
		id: '12.9',
		quote: 'Answers use actual training data',
		surface: 'screen',
		meets: GATE,
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: BENCH_JOURNEY },
			{ kind: 'e2e', file: STREAM, title: STREAMED },
			// Act 7, from six weeks logged through the screens: the weight answer's first fact is the
			// latest weigh-in as stored, the squat answer's the last session's sets as stored, and a
			// question the log cannot ground gets a note and no fact.
			{ kind: 'e2e', file: SEASON, title: STORY }
		]
	},
	{
		id: '12.10',
		quote: 'distinguishes **facts** (history), **calculated metrics**, and **recommendations**',
		surface: 'screen',
		meets: ['src/lib/ui/coach/AnswerBlocks.svelte', 'src/lib/domain/coach/answer.ts'],
		proof: [
			{ kind: 'e2e', file: STREAM, title: STREAMED },
			// The title is pinned and kept (rename no test), but it predates v2/19b: the body now
			// proves each kind in words alone (its kind word opens the block's text), with no mark
			// beside it, never by colour.
			{
				kind: 'e2e',
				file: 'e2e/design-coach.e2e.ts',
				title: 'labels every block kind in words, with a mark, never by colour alone'
			}
		],
		gap: {
			why: 'The labels are proven on the MockProvider’s answers and the /design gallery, which are labelled by construction. Whether the real model labels its blocks is unmeasured: docs/milestones.md lists label compliance as open, and the live suite has never run.',
			closes:
				'`pnpm test:live` against the real model, with the share of blocks that arrive labelled fact, metric or recommendation recorded in docs/testing.md.',
			who: 'owner'
		}
	},
	{
		id: '12.11',
		quote: 'Never invents workouts, numbers, or records.',
		surface: 'coach',
		meets: GATE,
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/policy.test.ts',
				title: 'turns ungrounded ids and numbers into unchecked notes, and passes grounded facts'
			},
			{
				kind: 'e2e',
				file: 'e2e/review-narrative.serial.e2e.ts',
				title: 'an ungrounded fact shows as the policy’s replacement, never as stated'
			}
		],
		gap: {
			why: 'The gate checks only fact and metric blocks, and an ungrounded one is still shown, as a note marked unchecked with its invented number in it (policy.test.ts shows 122.5 kg and 140 kg reaching the owner). A number in a note or a recommendation is not checked at all. So the app labels invention; it does not prevent it.',
			closes:
				'A decision that an unchecked note meets "never invents", or a gate that withholds ungrounded numbers in every block kind, with policy.test.ts asserting none reaches the wire.',
			who: 'decision'
		}
	},
	{
		id: '12.12',
		quote: 'Discuss decisions',
		surface: 'coach',
		meets: [
			'tool:get_coach_proposals',
			'tool:explain_schedule_tradeoffs',
			'tool:get_program_history'
		],
		proof: [
			{
				kind: 'e2e',
				file: JOURNEY,
				title:
					'journey 3: a rejection’s reason reaches the next turn’s get_coach_proposals and the memory panel'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'answer ‘Why is my week shaped like this?’ quoting the decisions, every block grounded'
			}
		]
	},
	{
		id: '12.13',
		quote: 'request changes',
		surface: 'screen',
		meets: ['src/lib/ui/coach/ProposalCard.svelte', 'src/lib/server/services/coach/proposals.ts'],
		proof: [
			{ kind: 'e2e', file: JOURNEY, title: CHANGE_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/coach-proposal-decisions.serial.e2e.ts',
				title:
					'Ask for changes sends the owner’s words to the coach: the revision’s card follows, and the original is superseded as revised'
			}
		]
	},
	{
		id: '12.14',
		quote: 'Context persists across conversations.',
		surface: 'screen',
		meets: [
			'src/lib/server/agent/memory/load.ts',
			'src/routes/(app)/coach/[[thread]]/KnowsSheet.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: MEMORY_PANEL,
				title:
					'a dislike said to the coach is in Profile, and a new conversation knows it without the old messages'
			}
		]
	}
];
