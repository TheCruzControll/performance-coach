import { describe, expect, it } from 'vitest';
import {
	eventGoalSchema,
	generalGoalSchema,
	SCHEMAS,
	validate,
	type FieldErrors
} from '#lib/domain/profile/schemas.ts';
import type { Goal } from '#lib/domain/profile/types.ts';
import { lineErrors, setupGoalWords, unplacedErrors } from './goal-setup';
import { goalDraft, newGoal, type GoalDraft } from './goals';

/** A goal as the services return it. */
const stored = (fields: Partial<Goal> = {}): Goal => ({
	id: '3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13',
	kind: 'event',
	title: 'First Muay Thai fight',
	disciplines: ['muay_thai'],
	customDiscipline: null,
	status: 'active',
	priority: 1,
	eventType: 'Muay Thai fight',
	eventDate: '2027-03-14',
	weightClass: '−71 kg',
	targetPerformance: 'Win, stay composed for 3 rounds',
	requirements: 'Make weight the day before',
	focus: null,
	measure: null,
	targetDate: null,
	notes: null,
	createdAt: new Date('2026-11-01T08:00:00Z'),
	updatedAt: new Date('2026-11-01T08:00:00Z'),
	...fields
});

describe('setupGoalWords', () => {
	const fight = goalDraft(stored({ eventDate: '2027-03-14' }));
	const ids = (draft: GoalDraft) => setupGoalWords(draft).map((line) => line.id);

	it('asks an event When, Training, Type, Target and Rules, in that order', () => {
		expect(setupGoalWords(fight)).toEqual([
			{
				id: 'when',
				label: 'When',
				answer: 'Sunday 14 March',
				placeholder: 'Add',
				required: true,
				fields: ['eventDate']
			},
			{
				id: 'training',
				label: 'Training',
				answer: 'Muay Thai',
				placeholder: 'Add',
				required: true,
				fields: ['disciplines', 'customDiscipline']
			},
			{
				id: 'type',
				label: 'Type',
				answer: 'Muay Thai fight',
				placeholder: 'Add',
				required: true,
				fields: ['eventType']
			},
			{
				id: 'target',
				label: 'Target',
				answer: 'Win, stay composed for 3 rounds',
				placeholder: 'Add',
				required: false,
				fields: ['targetPerformance']
			},
			{
				id: 'rules',
				label: 'Rules',
				answer: '−71 kg, Make weight the day before',
				placeholder: 'Weight class, notes',
				required: false,
				fields: ['weightClass', 'requirements']
			}
		]);
	});

	it('asks a general goal Training, Improve, Measured by and By when', () => {
		const general = {
			...newGoal('general'),
			disciplines: ['strength', 'running'],
			focus: 'Deadlift strength',
			measure: 'e1RM trend',
			targetDate: '2027-06-30'
		} satisfies GoalDraft;
		expect(
			setupGoalWords(general).map(({ id, label, answer, required }) => ({
				id,
				label,
				answer,
				required
			}))
		).toEqual([
			{ id: 'training', label: 'Training', answer: 'Strength, Running', required: true },
			{ id: 'improve', label: 'Improve', answer: 'Deadlift strength', required: true },
			{ id: 'measure', label: 'Measured by', answer: 'e1RM trend', required: true },
			{ id: 'by', label: 'By when', answer: 'Wednesday 30 June', required: false }
		]);
	});

	it('has no answer for a blank line, so it shows its placeholder', () => {
		const blank = newGoal();
		expect(setupGoalWords(blank).map((line) => [line.id, line.answer, line.placeholder])).toEqual([
			['when', null, 'Add'],
			['training', null, 'Add'],
			['type', null, 'Add'],
			['target', null, 'Add'],
			['rules', null, 'Weight class, notes']
		]);
		// Spaces alone are no answer; a date still being typed is not a day yet.
		const spaces = { ...blank, eventType: '   ', weightClass: ' ', eventDate: '2027-03' };
		const words = setupGoalWords(spaces);
		expect(words.find((line) => line.id === 'type')?.answer).toBeNull();
		expect(words.find((line) => line.id === 'rules')?.answer).toBeNull();
		expect(words.find((line) => line.id === 'when')?.answer).toBeNull();
	});

	it('names your own discipline by its name, and says Custom until it has one', () => {
		const own = { ...fight, disciplines: ['muay_thai', 'custom'] } satisfies GoalDraft;
		const training = (draft: GoalDraft) =>
			setupGoalWords(draft).find((line) => line.id === 'training')?.answer;
		expect(training({ ...own, customDiscipline: 'Bouldering' })).toBe('Muay Thai, Bouldering');
		expect(training({ ...own, customDiscipline: '' })).toBe('Muay Thai, Custom');
	});

	it('gives each line its own id, which keys the form’s rows', () => {
		for (const draft of [fight, newGoal('general')]) {
			expect(new Set(ids(draft)).size).toBe(ids(draft).length);
		}
	});

	describe('where the shared schema’s refusals show', () => {
		const over = (max: number) => 'x'.repeat(max + 1);

		/** A goal of each kind the shared schema saves as it is. */
		const valid = {
			event: { ...fight, title: 'A fight' },
			general: {
				...newGoal('general'),
				title: 'A stronger deadlift',
				disciplines: ['strength'],
				focus: 'Deadlift strength',
				measure: 'e1RM trend',
				targetDate: '2027-06-30'
			}
		} satisfies Record<GoalDraft['kind'], GoalDraft>;

		/** Changes to a valid goal that the schema refuses, and the key it refuses each under. */
		type Refusal = [key: string, change: Partial<Record<keyof GoalDraft, unknown>>];
		const common: Refusal[] = [
			['kind', { kind: 'race' }],
			['title', { title: '' }],
			['title', { title: over(80) }],
			['disciplines', { disciplines: [] }],
			['disciplines', { disciplines: ['strength', 'strength'] }],
			['disciplines.0', { disciplines: ['fencing'] }],
			['customDiscipline', { disciplines: ['custom'], customDiscipline: '' }],
			['customDiscipline', { disciplines: ['custom'], customDiscipline: '   ' }],
			['customDiscipline', { disciplines: ['custom'], customDiscipline: over(40) }],
			['status', { status: 'lost' }],
			['notes', { notes: over(500) }]
		];
		const refusals: Record<GoalDraft['kind'], Refusal[]> = {
			event: [
				...common,
				['eventType', { eventType: '' }],
				['eventType', { eventType: over(60) }],
				['eventDate', { eventDate: '' }],
				['eventDate', { eventDate: '2027-02-30' }],
				['eventDate', { eventDate: '14/03/2027' }],
				['eventDate', { eventDate: '1899-12-31' }],
				['weightClass', { weightClass: over(40) }],
				['targetPerformance', { targetPerformance: over(200) }],
				['requirements', { requirements: over(500) }]
			],
			general: [
				...common,
				['focus', { focus: '' }],
				['focus', { focus: over(200) }],
				['measure', { measure: '' }],
				['measure', { measure: over(200) }],
				['targetDate', { targetDate: '2027-02-30' }],
				['targetDate', { targetDate: 'next June' }],
				['targetDate', { targetDate: '2101-01-01' }]
			]
		};
		/** What no line holds: the name has its own field; the rest reach the red line above Save. */
		const unplaced = ['kind', 'status', 'notes'];

		const refused = (draft: unknown): FieldErrors => {
			const result = validate(SCHEMAS.goal, draft);
			return result.ok ? {} : result.errors;
		};
		/** The form's lines for a goal of this kind: which fields they hold depends on nothing else. */
		const linesOf = (kind: GoalDraft['kind']) => setupGoalWords(valid[kind]);
		const holding = (kind: GoalDraft['kind'], key: string) =>
			linesOf(kind).filter((line) =>
				line.fields.some((field) => key === field || key.startsWith(`${field}.`))
			);

		it('starts from goals the schema saves as they are', () => {
			for (const draft of Object.values(valid)) expect(refused(draft)).toEqual({});
		});

		it('tries a refusal of every field of each kind', () => {
			const shapes = { event: eventGoalSchema.shape, general: generalGoalSchema.shape };
			for (const kind of ['event', 'general'] as const) {
				const tried = new Set(refusals[kind].map(([key]) => key.split('.')[0]));
				expect([...tried].sort(), kind).toEqual(Object.keys(shapes[kind]).sort());
			}
		});

		it('holds every field the shared schema can refuse, but the name, on exactly one line', () => {
			for (const kind of ['event', 'general'] as const) {
				for (const [key, change] of refusals[kind]) {
					if (key === 'title' || unplaced.includes(key)) continue;
					const draft = { ...valid[kind], ...change } as GoalDraft;
					const errors = refused(draft);
					const what = `${kind}: ${JSON.stringify(change).slice(0, 60)}`;
					// The schema refuses this field and nothing else, on the one line that holds it.
					expect(Object.keys(errors), what).toEqual([key]);
					const lines = holding(kind, key);
					expect(lines, what).toHaveLength(1);
					expect(lineErrors(lines[0]!, errors), what).toEqual([errors[key]]);
					expect(unplacedErrors(linesOf(kind), errors), what).toEqual([]);
				}
			}
		});

		it('says what no line holds, the kind, a status or notes, in the red line above Save', () => {
			for (const kind of ['event', 'general'] as const) {
				for (const [key, change] of refusals[kind]) {
					if (!unplaced.includes(key)) continue;
					const draft = { ...valid[kind], ...change } as GoalDraft;
					const errors = refused(draft);
					const what = `${kind}: ${key}`;
					expect(Object.keys(errors), what).toEqual([key]);
					expect(holding(kind, key), what).toEqual([]);
					expect(unplacedErrors(linesOf(kind), errors), what).toEqual([errors[key]]);
				}
			}
		});

		it('leaves the name to its own field, and a refusal of the goal as a whole to the save', () => {
			for (const kind of ['event', 'general'] as const) {
				for (const [key, change] of refusals[kind]) {
					if (key !== 'title') continue;
					const errors = refused({ ...valid[kind], ...change });
					expect(Object.keys(errors), kind).toEqual(['title']);
					expect(holding(kind, 'title'), kind).toEqual([]);
					expect(unplacedErrors(linesOf(kind), errors), kind).toEqual([]);
				}
				// The save says a refusal of the whole goal itself (save's `failed`), not twice.
				expect(unplacedErrors(linesOf(kind), { '': 'Something went wrong' })).toEqual([]);
			}
		});
	});
});
