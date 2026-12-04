/** Milestone M5, AI performance coach: its numbered acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const JOURNEY = 'e2e/coach-journey.serial.e2e.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M5.1',
		quote: 'Deterministic agent integration tests with the mock provider for each tool group.',
		surface: 'system',
		meets: ['src/lib/server/agent/provider/mock.ts', 'src/lib/server/agent/tools/registry.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-history.test.ts',
				title:
					'answer ‘How has my bench progressed over the last month?’ with the database’s top sets'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-workout.test.ts',
				title:
					'drafts “Can we change today’s workout?” for 12 s and stores a proposal, not a TIMEOUT'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-analytics.test.ts',
				title:
					'answer ‘Am I doing enough weekly volume?’ with this week’s figures, each labelled with its method'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-preferences.test.ts',
				title:
					'records “I hate Bulgarian split squats” with a decision note, shown in Profile and a new thread’s memory'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-programming-reads.test.ts',
				title:
					'answers ‘Why am I doing this exercise?’ with the newest decision’s why, word for word'
			}
		]
	},
	{
		id: 'M5.2',
		quote:
			'Proposals require owner confirmation; applied proposals create new program versions with decision rationale.',
		surface: 'screen',
		meets: [
			'src/lib/server/services/coach/proposals.ts',
			'src/lib/server/services/coach/apply/program.ts',
			'src/lib/ui/coach/ProposalCard.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/coach-proposals.serial.e2e.ts',
				title:
					'a proposed change shows inline with what changes, why and its impact; Accept applies it as version 2, which Train shows with the why, and a reload keeps it'
			},
			{
				kind: 'e2e',
				file: JOURNEY,
				title:
					'journey 2: change today’s workout, Accept, and Train shows the new version with the why'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/apply-program.test.ts',
				title:
					'makes one new version of three ops, copy-on-write, with coach decisions carrying the rationale'
			}
		]
	},
	{
		id: 'M5.3',
		quote: '"I dislike X" persists; "machine unavailable" does not become a preference.',
		surface: 'coach',
		meets: [
			'tool:update_exercise_preferences',
			'tool:substitute_exercise',
			'src/lib/domain/coach/statements.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: JOURNEY,
				title:
					'journey 4: a dislike said to the coach is in Profile, and accepted, out of next week'
			},
			{
				kind: 'e2e',
				file: JOURNEY,
				title:
					'journey 5: the leg press is taken: a substitution in the workout, no preference, the same version'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-preferences.test.ts',
				title: '“The leg press is taken” is SITUATIONAL and writes nothing'
			}
		]
	},
	{
		id: 'M5.4',
		quote: 'Pain reports never produce "push through" advice (tested).',
		surface: 'coach',
		meets: ['src/lib/server/agent/policy.ts', 'src/lib/domain/coach/safety.ts'],
		proof: [
			{
				kind: 'e2e',
				file: JOURNEY,
				title:
					'journey 6: the knee report is in the memory panel, and a pain message gets the safety block with no banned phrase'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/policy.test.ts',
				title: 'answers pain-unsafe with stopping, an alternative and a professional in'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-workout.test.ts',
				title: 'stores a safety block naming the gentler options “My knee hurts on lunges” returned'
			}
		]
	},
	{
		id: 'M5.5',
		quote: 'No API key reaches the browser (verified in build output).',
		surface: 'system',
		meets: ['scripts/client-secret-scan.ts', '.github/workflows/ci.yml'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/client-secret-scan.test.ts',
				title: 'flags a planted SDK chunk, a key and the canary, without repeating the key'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			},
			{
				kind: 'record',
				file: 'docs/security.md',
				text: '`pnpm budgets` fails if the SDK (literals only its pinned release ships), an `sk-ant-` key or the build-time `ANTHROPIC_API_KEY` is in any client file of either build'
			}
		]
	}
];
