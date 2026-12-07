/** PRD §6, exercise substitutions and feedback. */
import type { Context, Requirement } from '../types.ts';

const SUBSTITUTE = 'e2e/workout-substitute.serial.e2e.ts';
const PAIN = 'e2e/workout-pain.serial.e2e.ts';
const PAIN_WORDS = 'never suggests carrying on through pain, names no diagnosis, and offers Stop';
const PAIN_ONE_CHOICE =
	'one choice: Stop, its sentence names the next exercise, the footnote links Profile';
const SWAP_INJURY = 'Swap it for today leaves out what a knee injury rules out';
const PAIN_JOURNEY =
	'journey 6: the knee report is in the memory panel, and a pain message gets the safety block with no banned phrase';
const COACH_JOURNEY = 'e2e/coach-journey.serial.e2e.ts';
const DISLIKE_CONFIRMED =
	'confirmed: a lasting dislike, the plan swaps from today, and Profile lists it';

const ACTIONS = [
	'src/routes/workout/ExerciseActionsSheet.svelte',
	'src/lib/domain/workout/substitution.ts'
];
const PAIN_SHEET = ['src/routes/workout/PainSheet.svelte', 'src/lib/domain/workout/copy.ts'];

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '6.1',
		quote: 'Quick in-workout actions: machine unavailable',
		surface: 'screen',
		meets: ACTIONS,
		proof: [
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title:
					'swaps for this session only: the substitute logs as itself, never with the planned load'
			},
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title:
					'offline, the substitute’s load comes from its last top set, and the swap syncs once back online'
			}
		]
	},
	{
		id: '6.2',
		quote: "I don't like this exercise",
		surface: 'screen',
		meets: ACTIONS,
		proof: [
			{ kind: 'e2e', file: SUBSTITUTE, title: DISLIKE_CONFIRMED },
			{ kind: 'e2e', file: SUBSTITUTE, title: 'asks first: Cancel changes nothing' }
		]
	},
	{
		id: '6.3',
		quote: 'this hurts',
		surface: 'screen',
		meets: [...PAIN_SHEET, 'src/routes/workout/actions.ts'],
		proof: [
			{
				kind: 'e2e',
				file: PAIN,
				title:
					'Stop: the exercise reads Stopped, its sets are skipped, and the report is stored as stopped with no details'
			},
			{ kind: 'e2e', file: PAIN, title: PAIN_ONE_CHOICE }
		]
	},
	{
		id: '6.4',
		quote: 'suggest an alternative',
		surface: 'screen',
		meets: ACTIONS,
		proof: [
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title: 'an assisted alternative asks for assistance and stores it, with no weight or e1RM'
			},
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title: 'with bodyweight only nothing fits the power clean: why, and Skip exercise'
			}
		]
	},
	{
		id: '6.5',
		quote: 'skip this exercise',
		surface: 'screen',
		meets: ACTIONS,
		proof: [
			{
				kind: 'e2e',
				file: SUBSTITUTE,
				title: 'Skip exercise skips the remaining sets and moves on'
			}
		]
	},
	{
		id: '6.6',
		quote: 'Alternatives preserve the purpose of the original (same muscles / training intent)',
		surface: 'system',
		meets: ['src/lib/domain/programming/alternatives.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/alternatives.test.ts',
				title: 'offers the same kind of movement only with a primary muscle in common'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/alternatives.test.ts',
				title: 'puts the group first, then the same kind of movement, and never the exercise itself'
			}
		]
	},
	{
		id: '6.7',
		quote: 'equivalents for other disciplines where possible',
		surface: 'screen',
		meets: [
			'src/routes/workout/SessionActionsSheet.svelte',
			'src/routes/workout/session-actions.ts',
			'src/lib/domain/workout/substitution.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/swap.test.ts',
				title:
					'ends the run and starts a zone 2 bike on the same planned session, each applied once'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/workout/substitution.test.ts',
				title:
					'steps a Muay Thai format down: sparring to pad work, then technique; pad work to technique'
			}
		],
		gap: {
			why: 'No Playwright test opens a run’s or a class’s options (SessionActionsSheet): Swap to a zone 2 bike and Swap to a lighter session are proven only below the screen, by the sync dispatcher and the domain.',
			closes:
				'An e2e in workout-run.serial.e2e.ts and workout-other.serial.e2e.ts that taps session-action-swap, picks the bike or the lighter format, and finds it in Postgres with the planned session completed once.',
			who: 'agent'
		}
	},
	{
		id: '6.8',
		quote: 'Persist explicit preferences so rejected exercises are not re-prescribed.',
		surface: 'system',
		meets: ['src/lib/domain/programming/eligibility.ts', 'src/lib/domain/workout/substitution.ts'],
		proof: [
			{ kind: 'e2e', file: SUBSTITUTE, title: DISLIKE_CONFIRMED },
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 4: a dislike said to the coach is in Profile, and accepted, out of next week'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-preferences.test.ts',
				title: 'keeps it out of M3’s generator and the start kit’s alternatives'
			}
		]
	},
	{
		id: '6.9',
		quote: '**Pain**: never "push through"',
		surface: 'screen',
		meets: [...PAIN_SHEET, 'src/lib/server/agent/policy.ts', 'src/lib/domain/coach/safety.ts'],
		proof: [
			{ kind: 'e2e', file: PAIN, title: PAIN_WORDS },
			{ kind: 'e2e', file: COACH_JOURNEY, title: PAIN_JOURNEY }
		]
	},
	{
		id: '6.10',
		quote: 'offer a safer alternative or stopping the movement',
		surface: 'screen',
		meets: [
			...PAIN_SHEET,
			'src/routes/workout/ExerciseActionsSheet.svelte',
			'src/lib/domain/programming/eligibility.ts'
		],
		proof: [
			{ kind: 'e2e', file: PAIN, title: PAIN_ONE_CHOICE },
			{ kind: 'e2e', file: SUBSTITUTE, title: SWAP_INJURY },
			{ kind: 'e2e', file: COACH_JOURNEY, title: PAIN_JOURNEY }
		]
	},
	{
		id: '6.11',
		quote: 'no medical diagnoses',
		surface: 'screen',
		meets: [...PAIN_SHEET, 'src/lib/domain/coach/safety.ts'],
		proof: [
			{ kind: 'e2e', file: PAIN, title: PAIN_WORDS },
			{ kind: 'e2e', file: COACH_JOURNEY, title: PAIN_JOURNEY }
		]
	}
];
