import { describe, expect, it } from 'vitest';
import { SCHEMAS, validate } from '#lib/domain/profile/schemas.ts';
import type { Goal } from '#lib/domain/profile/types.ts';
import {
	goalDraft,
	goalLine,
	goalSummary,
	goalWhen,
	newGoal,
	pastWhen,
	setupGoalWords,
	shortIsoDate,
	weeksUntil,
	type GoalDraft
} from './goals';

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

describe('newGoal', () => {
	it('is a blank event goal, which the shared schema refuses with a message per field', () => {
		const draft = newGoal();
		expect(draft.kind).toBe('event');
		expect(draft.id).toBeUndefined();
		expect(validate(SCHEMAS.goal, draft)).toEqual({
			ok: false,
			errors: {
				title: 'Give this goal a name',
				disciplines: 'Pick at least one discipline',
				eventType: 'What kind of event is it?',
				eventDate: 'Pick the event date'
			}
		});
	});

	it('starts a general goal blank too, which the schema refuses until it says what and how', () => {
		const draft = newGoal('general');
		expect(draft).toEqual({ ...newGoal(), kind: 'general' });
		expect(validate(SCHEMAS.goal, draft)).toEqual({
			ok: false,
			errors: {
				title: 'Give this goal a name',
				disciplines: 'Pick at least one discipline',
				focus: 'What do you want to improve?',
				measure: 'How will you know it’s working?'
			}
		});
	});
});

describe('goalDraft', () => {
	it('edits an event goal as stored, every empty field as ""', () => {
		const goal = stored({ weightClass: null, targetPerformance: null, requirements: null });
		expect(goalDraft(goal)).toEqual({
			id: goal.id,
			kind: 'event',
			title: 'First Muay Thai fight',
			disciplines: ['muay_thai'],
			customDiscipline: '',
			eventType: 'Muay Thai fight',
			eventDate: '2027-03-14',
			weightClass: '',
			targetPerformance: '',
			requirements: '',
			focus: '',
			measure: '',
			targetDate: '',
			notes: '',
			status: 'active'
		} satisfies GoalDraft);
	});

	it('keeps a goal’s status, so a save posts it back as stored unless it was changed', () => {
		for (const status of ['paused', 'achieved', 'dropped'] as const) {
			const draft = goalDraft(stored({ status, priority: status === 'paused' ? 1 : null }));
			expect(draft.status).toBe(status);
			const result = validate(SCHEMAS.goal, draft);
			expect(result.ok && result.data.status, status).toBe(status);
		}
		expect(newGoal().status).toBe('active');
		expect(newGoal('general').status).toBe('active');
	});

	it('round-trips: a new goal filled in saves as the goal that edits as the same draft', () => {
		const filled: GoalDraft = {
			...newGoal(),
			title: 'First Muay Thai fight',
			disciplines: ['muay_thai', 'custom'],
			customDiscipline: 'Clinch work',
			eventType: 'Muay Thai fight',
			eventDate: '2027-03-14',
			weightClass: '−71 kg'
		};
		const result = validate(SCHEMAS.goal, filled);
		if (!result.ok) throw new Error(JSON.stringify(result.errors));
		// Blank optional fields are stored as null; the other kind's fields are not stored at all.
		expect(result.data).toEqual({
			kind: 'event',
			title: 'First Muay Thai fight',
			disciplines: ['muay_thai', 'custom'],
			customDiscipline: 'Clinch work',
			notes: null,
			eventType: 'Muay Thai fight',
			eventDate: '2027-03-14',
			weightClass: '−71 kg',
			targetPerformance: null,
			requirements: null,
			status: 'active'
		});
		const goal = stored({ ...result.data, focus: null, measure: null, targetDate: null });
		expect(goalDraft(goal)).toEqual({ ...filled, id: goal.id });
	});

	it('edits a general goal as stored, and posts back the notes the sheet does not show', () => {
		const general = stored({
			kind: 'general',
			title: 'Keep my strength',
			disciplines: ['strength'],
			eventType: null,
			eventDate: null,
			weightClass: null,
			targetPerformance: null,
			requirements: null,
			focus: 'Hold squat and deadlift',
			measure: 'Top sets at RPE 8 stay within 5%',
			targetDate: '2027-06-30',
			notes: 'Through fight camp'
		});
		const result = validate(SCHEMAS.goal, goalDraft(general));
		expect(result).toEqual({
			ok: true,
			data: {
				kind: 'general',
				title: 'Keep my strength',
				disciplines: ['strength'],
				customDiscipline: null,
				notes: 'Through fight camp',
				focus: 'Hold squat and deadlift',
				measure: 'Top sets at RPE 8 stay within 5%',
				targetDate: '2027-06-30',
				status: 'active'
			}
		});
	});

	it('copies the disciplines, so ticking one never edits the loaded goal', () => {
		const goal = stored();
		goalDraft(goal).disciplines.push('running');
		expect(goal.disciplines).toEqual(['muay_thai']);
	});
});

describe('goalSummary', () => {
	it('says what an event goal is, when and in which weight class', () => {
		expect(goalSummary(stored())).toBe('Muay Thai fight · 14 Mar 2027 · −71 kg');
	});

	it('leaves out what an event goal does not have', () => {
		const marathon = stored({ eventType: 'Marathon', eventDate: '2027-12-05', weightClass: null });
		expect(goalSummary(marathon)).toBe('Marathon · 5 Dec 2027');
	});

	it('says what a general goal improves and how it is measured', () => {
		const general = stored({
			kind: 'general',
			eventType: null,
			eventDate: null,
			weightClass: null,
			focus: 'Deadlift strength',
			measure: 'e1RM trend'
		});
		expect(goalSummary(general)).toBe('Deadlift strength · e1RM trend');
	});

	it('says by when a general goal is due, when it has a target date', () => {
		const general = stored({
			kind: 'general',
			eventType: null,
			eventDate: null,
			weightClass: null,
			focus: 'Deadlift strength',
			measure: 'e1RM trend',
			targetDate: '2027-06-30'
		});
		expect(goalSummary(general)).toBe('Deadlift strength · e1RM trend · by 30 Jun 2027');
	});
});

describe('goalWhen', () => {
	/** The device's date: 10 January 2027. */
	const today = new Date(2027, 0, 10);
	const general = (targetDate: string | null) =>
		stored({
			kind: 'general',
			eventType: null,
			eventDate: null,
			weightClass: null,
			focus: 'Deadlift strength',
			measure: 'e1RM trend',
			targetDate
		});

	it('gives an event’s day and month, and its year only when it is not this year’s', () => {
		expect(goalWhen(stored({ eventDate: '2027-03-14' }), today)).toBe('14 Mar');
		expect(goalWhen(stored({ eventDate: '2028-03-14' }), today)).toBe('14 Mar 2028');
	});

	it('gives a general goal’s target month, with the year only when it is not this year’s', () => {
		expect(goalWhen(general('2027-06-30'), today)).toBe('By June');
		expect(goalWhen(general('2028-01-31'), today)).toBe('By January 2028');
	});

	it('says Ongoing for a general goal without a date', () => {
		expect(goalWhen(general(null), today)).toBe('Ongoing');
	});

	it('says Paused for a paused goal, whatever its date', () => {
		expect(goalWhen(stored({ eventDate: '2027-03-14', status: 'paused' }), today)).toBe('Paused');
	});
});

describe('goalLine', () => {
	/** The device's date: 10 January 2027. */
	const today = new Date(2027, 0, 10);
	const general = (targetDate: string | null, fields: Partial<Goal> = {}) =>
		stored({
			kind: 'general',
			eventType: null,
			eventDate: null,
			weightClass: null,
			focus: 'Deadlift strength',
			measure: 'e1RM trend',
			targetDate,
			...fields
		});

	it('says when a goal is for as a sentence, then its place in line', () => {
		expect(goalLine(general('2027-06-30', { priority: 2 }), today)).toBe(
			'By June. Second in line.'
		);
		expect(goalLine(stored({ eventDate: '2027-03-14', priority: 1 }), today)).toBe(
			'14 Mar. First in line.'
		);
		expect(goalLine(general(null, { priority: 3 }), today)).toBe('Third in line.');
	});

	it('leaves out an ongoing goal’s when, and numbers a place past third', () => {
		expect(goalLine(general(null, { priority: 4 }), today)).toBe('Number 4 in line.');
	});

	it('says a paused goal is paused, in place of its place', () => {
		expect(goalLine(general('2027-06-30', { priority: 2, status: 'paused' }), today)).toBe(
			'Paused.'
		);
	});

	it('says how a past goal ended', () => {
		expect(goalLine(stored({ status: 'achieved', priority: null }), today)).toBe('Done.');
		expect(goalLine(stored({ status: 'dropped', priority: null }), today)).toBe('Dropped.');
	});
});

describe('pastWhen', () => {
	it('says an achieved goal is done and a dropped one dropped', () => {
		expect(pastWhen({ status: 'achieved' })).toBe('Done');
		expect(pastWhen({ status: 'dropped' })).toBe('Dropped');
	});
});

describe('shortIsoDate', () => {
	it('writes the day, the month’s short name and the year, without a leading zero', () => {
		expect(shortIsoDate('2027-03-14')).toBe('14 Mar 2027');
		expect(shortIsoDate('2027-01-05')).toBe('5 Jan 2027');
		expect(shortIsoDate('2026-12-31')).toBe('31 Dec 2026');
	});

	it('is blank for no date', () => {
		expect(shortIsoDate(null)).toBe('');
		expect(shortIsoDate('')).toBe('');
	});
});

describe('weeksUntil', () => {
	/** A device's local date: midday, so no time zone moves it to another day. */
	const on = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0);

	it('counts whole weeks to the date, rounding down', () => {
		expect(weeksUntil('2026-11-21', on(2026, 11, 7))).toBe(2);
		expect(weeksUntil('2026-11-20', on(2026, 11, 7))).toBe(1);
		expect(weeksUntil('2026-11-14', on(2026, 11, 7))).toBe(1);
		expect(weeksUntil('2026-11-13', on(2026, 11, 7))).toBe(0);
	});

	it('is 0 on the day itself, and null once the date has passed or there is none', () => {
		expect(weeksUntil('2026-11-07', on(2026, 11, 7))).toBe(0);
		expect(weeksUntil('2026-11-06', on(2026, 11, 7))).toBeNull();
		expect(weeksUntil(null, on(2026, 11, 7))).toBeNull();
	});

	it('reads the device’s calendar day, whatever the time on its clock', () => {
		expect(weeksUntil('2026-11-14', new Date(2026, 10, 7, 0, 1))).toBe(1);
		expect(weeksUntil('2026-11-14', new Date(2026, 10, 7, 23, 59))).toBe(1);
		expect(weeksUntil('2026-11-07', new Date(2026, 10, 7, 23, 59))).toBe(0);
	});

	it('counts across month and year ends, and over a daylight-saving change', () => {
		// 31 Jan → 28 Feb is 28 days; 28 Dec → 4 Jan is 7 days across the new year.
		expect(weeksUntil('2027-02-28', on(2027, 1, 31))).toBe(4);
		expect(weeksUntil('2027-01-04', on(2026, 12, 28))).toBe(1);
		expect(weeksUntil('2027-01-03', on(2026, 12, 28))).toBe(0);
		// 14 March 2027 is three weeks after 21 February, with a clock change in between in the US.
		expect(weeksUntil('2027-03-14', on(2027, 2, 21))).toBe(3);
		expect(weeksUntil('2027-03-14', on(2026, 3, 14))).toBe(52);
	});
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

	it('holds every field the shared schema can refuse, but the name, on one line', () => {
		// The schema's messages for a blank goal of each kind, by field: each lands on a line.
		for (const kind of ['event', 'general'] as const) {
			const draft = {
				...newGoal(kind),
				title: 'A goal',
				disciplines: ['custom']
			} satisfies GoalDraft;
			const result = validate(SCHEMAS.goal, draft);
			expect(result.ok).toBe(false);
			const held = setupGoalWords(draft).flatMap((line) => line.fields as string[]);
			const errors = result.ok ? {} : result.errors;
			expect(Object.keys(errors).length).toBeGreaterThan(0);
			for (const field of Object.keys(errors)) expect(held, `${kind}: ${field}`).toContain(field);
		}
	});
});
