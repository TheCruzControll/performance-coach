/**
 * Onboarding's week as the server renders it: the question shown decides the part. Days is the
 * seven days as one tick list, Monday first. Session length is the xl stepper at the suggestion
 * until told, its unit under it. Time of day is the six times as the same tick list, no fixed time
 * worded as Paper draws it. Classes is a line per class with its days and time, then "Add a class
 * or fixed session" (muted, no chevron), then "Tell me something else about your week" (muted
 * while empty). Every field the schema can refuse shows its refusal in a line of the question that
 * asks it; the field it posts back as it loaded is listed, and nothing else.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { SCHEMAS, validate, type FieldErrors } from '#lib/domain/profile/schemas.ts';
import type { Commitment, Schedule } from '#lib/domain/profile/types.ts';
import type { SectionContext } from '#lib/ui/profile/editors.ts';
import {
	blankCommitment,
	MAX_COMMITMENTS,
	scheduleDraft,
	type ScheduleDraft
} from '#lib/ui/profile/schedule.ts';
import { questionOf, questionsFor } from '../../questions';
import ScheduleStep from './ScheduleStep.svelte';

const context: SectionContext = {
	disciplines: ['strength', 'muay_thai'],
	units: { weight: 'kg', distance: 'km' }
};

const nothing: Schedule = {
	daysPerWeek: null,
	availableDays: [],
	preferredTimes: [],
	sessionMinutes: null,
	constraints: null,
	commitments: [],
	updatedAt: null
};

const muayThai: Commitment = {
	id: '7d0f3c1e-8a4b-4c2d-9e6f-1a2b3c4d5e6f',
	discipline: 'muay_thai',
	label: 'Muay Thai class',
	days: ['tue', 'thu'],
	timeOfDay: 'evening',
	durationMinutes: 90,
	intensity: 'hard',
	notes: null
};

const blank = (): ScheduleDraft => scheduleDraft(nothing);

const draw = (value: ScheduleDraft, question: string, errors: FieldErrors = {}) =>
	render(ScheduleStep, { props: { value, errors, context, question, setup: true } }).body;

/** The page without the sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const inputs = (html: string, type: string) =>
	[...page(html).matchAll(new RegExp(`<input[^>]*type="${type}"[^>]*>`, 'g'))].map(([tag]) => tag);

/** Each tick's words, in order: the label in the face after its input. */
const ticks = (html: string) =>
	[...page(html).matchAll(/<span class="label[^"]*">([^<]+)<\/span>/g)].map(([, words]) => words);

/** Each row in order: a button, or a disabled row's div; its markup and its words. */
const rows = (html: string) =>
	[...page(html).matchAll(/<(button|div) ([^>]*\bclass="row\b[^"]*"[^>]*)>([\s\S]*?)<\/\1>/g)].map(
		([, tag, attrs, inner]) => ({
			tag: tag!,
			attrs: attrs!,
			words: text(inner!),
			chevron: inner!.includes('chevron-right')
		})
	);

describe('Days', () => {
	it('is the seven days as one tick list, Monday first, the days ticked checked', () => {
		const html = draw({ ...blank(), availableDays: ['sat', 'tue'] }, 'days');
		const boxes = inputs(html, 'checkbox');
		expect(boxes.map((b) => /value="([^"]+)"/.exec(b)?.[1])).toEqual([
			'mon',
			'tue',
			'wed',
			'thu',
			'fri',
			'sat',
			'sun'
		]);
		expect(ticks(html)).toEqual([
			'Monday',
			'Tuesday',
			'Wednesday',
			'Thursday',
			'Friday',
			'Saturday',
			'Sunday'
		]);
		expect(boxes.filter((b) => /\bchecked\b/.test(b))).toHaveLength(2);
		expect(page(html)).toMatch(/<fieldset[^>]*data-testid="available-days"/);
		expect(page(html)).toMatch(/<legend class="visually-hidden[^"]*">Which days\?<\/legend>/);
		expect(inputs(html, 'radio')).toEqual([]);
		expect(page(html)).not.toContain('role="spinbutton"');
	});

	it('is the first question where none is named (a body rendered alone)', () => {
		const html = render(ScheduleStep, {
			props: { value: blank(), errors: {}, context, setup: true }
		}).body;
		expect(page(html)).toMatch(/data-testid="available-days"/);
	});
});

describe('Session length', () => {
	it('is the xl stepper at the suggested hour until told, its unit under it, its label hidden', () => {
		const html = page(draw(blank(), 'length'));
		expect(html).toMatch(
			/<div class="stepper[^"]*"[^>]*data-size="xl"[^>]*data-testid="session-minutes"/
		);
		expect(html).toMatch(
			/<label class="[^"]*\bvisually-hidden\b[^"]*"[^>]*>How long is a session\?<\/label>/
		);
		const field = /<input[^>]*role="spinbutton"[^>]*>/.exec(html)![0];
		expect(field).toContain('value="60"');
		expect(field).toContain('aria-valuemin="10"');
		expect(field).toContain('aria-valuemax="300"');
		expect(field).toContain('aria-valuetext="60 minutes"');
		expect(html).toMatch(/<span class="unit[^"]*" aria-hidden="true">minutes<\/span>/);
		// The owner's own number once told.
		expect(page(draw({ ...blank(), sessionMinutes: 75 }, 'length'))).toContain('value="75"');
	});
});

describe('Time of day', () => {
	it('is the six times as one tick list, no fixed time in Paper’s words', () => {
		const html = draw({ ...blank(), preferredTimes: ['evening'] }, 'times');
		expect(ticks(html)).toEqual([
			'Early morning',
			'Morning',
			'Midday',
			'Afternoon',
			'Evening',
			'It changes week to week'
		]);
		expect(inputs(html, 'checkbox').filter((b) => /\bchecked\b/.test(b))).toHaveLength(1);
		expect(page(html)).toMatch(/<fieldset[^>]*data-testid="preferred-times"/);
		expect(page(html)).toMatch(/<legend class="visually-hidden[^"]*">When in the day\?<\/legend>/);
		expect(text(page(html))).not.toContain('It varies');
	});
});

describe('Classes', () => {
	it('is a line per class with its days and time, then the add line and the note line', () => {
		const value = scheduleDraft({ ...nothing, commitments: [muayThai] });
		const list = rows(draw(value, 'classes'));
		expect(list.map((r) => r.words)).toEqual([
			'Muay Thai class Tue, Thu, evening',
			'Add a class or fixed session',
			'Tell me something else about your week'
		]);
		expect(list.map((r) => /data-testid="([^"]+)"/.exec(r.attrs)?.[1])).toEqual([
			'commitment',
			'add-commitment',
			'schedule-constraints'
		]);
		// A class opens its screen; the add line is a way in, muted with no chevron; the note line
		// is muted while empty and opens its sheet.
		expect(list[0]!.chevron).toBe(true);
		expect(list[0]!.attrs).toContain('data-opens="class:7d0f3c1e-8a4b-4c2d-9e6f-1a2b3c4d5e6f"');
		expect(list[1]!.chevron).toBe(false);
		expect(list[1]!.attrs).toContain('data-muted=""');
		expect(list[2]!.attrs).toContain('data-muted=""');
		expect(list[2]!.attrs).toContain('aria-haspopup="dialog"');
	});

	it('is the add line and the note line alone with no class yet; a note reads on its line', () => {
		expect(rows(draw(blank(), 'classes')).map((r) => r.words)).toEqual([
			'Add a class or fixed session',
			'Tell me something else about your week'
		]);
		const told = rows(
			draw({ ...blank(), constraints: 'Night shifts every other week' }, 'classes')
		);
		expect(told.at(-1)!.words).toBe('Tell me something else about your week Night shifts…');
		expect(told.at(-1)!.attrs).not.toContain('data-muted');
	});

	it('names a class not yet named New class, and a class without a day has no answer yet', () => {
		const value = blank();
		value.commitments.push(blankCommitment(context.disciplines, value.commitments));
		expect(rows(draw(value, 'classes'))[0]!.words).toBe('New class');
	});

	it('stops adding at the schema’s limit, and says so', () => {
		const value = blank();
		for (let i = 0; i < MAX_COMMITMENTS; i++) {
			value.commitments.push({
				...blankCommitment(context.disciplines, value.commitments),
				label: `Class ${i + 1}`,
				days: ['mon']
			});
		}
		const html = page(draw(value, 'classes'));
		const add = rows(html).find((r) => r.attrs.includes('data-testid="add-commitment"'))!;
		expect(add.tag).toBe('div');
		expect(add.attrs).toContain('aria-disabled="true"');
		expect(rows(html).filter((r) => r.attrs.includes('data-testid="commitment"'))).toHaveLength(
			MAX_COMMITMENTS
		);
		expect(text(html)).toContain('That’s the most the coach plans around.');
		expect(text(page(draw(blank(), 'classes')))).not.toContain('That’s the most');
	});
});

describe('a refused save', () => {
	/** Every field the schema can refuse, each refused: the schema's own keys and words. */
	const refused = (() => {
		const result = validate(SCHEMAS.schedule, {
			daysPerWeek: 9,
			availableDays: ['someday'],
			preferredTimes: ['dawn'],
			sessionMinutes: 5,
			constraints: 'x'.repeat(501),
			commitments: [
				{
					id: 'not-an-id',
					discipline: 'darts',
					label: '',
					days: [],
					timeOfDay: 'dusk',
					durationMinutes: 5,
					intensity: 'brutal',
					notes: 'x'.repeat(201)
				}
			]
		});
		if (result.ok) throw new Error('every field was meant to be refused');
		return result.errors;
	})();
	/** Posted back as they loaded, never edited here (nor on Profile's screen). */
	const POSTED_BACK = ['commitments.0.id', 'commitments.0.notes'];
	const questions = questionsFor('schedule', { running: false, muayThai: false });
	/** A draft with one class, where the class's errors land (by its place). */
	const value = () => {
		const draft = blank();
		draft.commitments.push(blankCommitment(context.disciplines, draft.commitments));
		return draft;
	};

	it('names every field: each one the step edits, or one it posts back as it loaded', () => {
		const edited = Object.keys(refused).filter((key) => !POSTED_BACK.includes(key));
		expect(edited.sort()).toEqual(
			[
				'daysPerWeek',
				'availableDays.0',
				'preferredTimes.0',
				'sessionMinutes',
				'constraints',
				'commitments.0.discipline',
				'commitments.0.label',
				'commitments.0.days',
				'commitments.0.timeOfDay',
				'commitments.0.durationMinutes',
				'commitments.0.intensity'
			].sort()
		);
		for (const key of POSTED_BACK) expect(refused, key).toHaveProperty([key]);
	});

	it('shows each edited field’s refusal in a line of the question that asks it', () => {
		for (const [key, message] of Object.entries(refused)) {
			if (POSTED_BACK.includes(key)) continue;
			const holder = questionOf(questions, [key]);
			const id = key.startsWith('commitments.') || key === 'constraints' ? 'classes' : undefined;
			expect(holder?.id, key).toBe(
				id ??
					(key === 'sessionMinutes'
						? 'length'
						: key.startsWith('preferredTimes')
							? 'times'
							: 'days')
			);
			const html = page(draw(value(), holder!.id, { [key]: message }));
			if (!key.startsWith('commitments.')) {
				expect(text(html), key).toContain(message);
				expect(html, key).toContain('aria-invalid="true"');
				continue;
			}
			// A class's: its line says so, marked invalid (its screen shows the field: ClassScreen).
			const line = rows(html).find((r) => r.attrs.includes('data-testid="commitment"'))!;
			expect(line.words, key).toBe('New class Needs an answer');
			expect(line.attrs, key).toContain('aria-invalid="true"');
		}
	});

	it('shows an error about the classes as a whole as one red line', () => {
		const html = page(draw(blank(), 'classes', { commitments: 'Too many commitments' }));
		expect(html).toMatch(/<p class="error[^"]*" role="alert">Too many commitments<\/p>/);
	});
});
