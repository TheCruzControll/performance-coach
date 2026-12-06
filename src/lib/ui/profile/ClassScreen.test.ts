/**
 * A class's own screen as the server renders it, the sub-screen Profile → Schedule → Classes and
 * onboarding's Classes question both open (moved out of ScheduleEditor in v2/05e, unchanged): what
 * it is, then its kind, days, time, length and how hard as rows, each with its answer, then
 * "Remove this class"; the class's errors on its own rows. Nothing for a class that has gone.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
import type { Commitment } from '#lib/domain/profile/types.ts';
import ClassScreen from './ClassScreen.svelte';
import { blankCommitment, scheduleDraft, type ScheduleDraft } from './schedule';

const muayThai: Commitment = {
	id: '7d0f3c1e-8a4b-4c2d-9e6f-1a2b3c4d5e6f',
	discipline: 'muay_thai',
	label: 'Muay Thai class',
	days: ['thu', 'tue'],
	timeOfDay: 'evening',
	durationMinutes: 90,
	intensity: 'hard',
	notes: null
};

const draft = (): ScheduleDraft =>
	scheduleDraft({
		daysPerWeek: 4,
		availableDays: [],
		preferredTimes: [],
		sessionMinutes: 60,
		constraints: null,
		commitments: [muayThai],
		updatedAt: null
	});

const draw = (value: ScheduleDraft, key: string, errors: FieldErrors = {}) =>
	render(ClassScreen, {
		props: { value, key, errors, disciplines: ['strength', 'muay_thai'], announce: () => {} }
	}).body;

/** The screen without the rows' sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

/** Each row button's words, in order, and its markup. */
const rows = (html: string) =>
	[...page(html).matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map(([, attrs, inner]) => ({
		attrs: attrs!,
		words: text(inner!)
	}));

describe('a class’s screen', () => {
	it('is its name, then its kind, days, time, length and how hard as rows, then Remove', () => {
		const html = draw(draft(), muayThai.id);
		expect(page(html)).toMatch(/<input[^>]*data-testid="commitment-label"[^>]*>/);
		expect(page(html)).toMatch(/value="Muay Thai class"/);
		expect(rows(html).map((r) => r.words)).toEqual([
			'Kind of training Muay Thai',
			'Days Tuesday, Thursday',
			'Time Evening',
			'How long 90 minutes',
			'How hard Hard',
			'Remove this class'
		]);
		expect(rows(html).map((r) => /data-testid="([^"]+)"/.exec(r.attrs)?.[1])).toEqual([
			'commitment-kind',
			'commitment-days',
			'commitment-time',
			'commitment-length',
			'commitment-intensity',
			'commitment-remove'
		]);
	});

	it('asks a new class each answer: Choose and Add until told, how hard Not sure', () => {
		const value = draft();
		const added = blankCommitment(['strength', 'muay_thai'], value.commitments);
		value.commitments.push(added);
		expect(rows(draw(value, added.key)).map((r) => r.words)).toEqual([
			'Kind of training Muay Thai',
			'Days Choose',
			'Time Choose',
			'How long Add',
			'How hard Not sure',
			'Remove this class'
		]);
	});

	it('shows the class’s own errors on its rows, each marked invalid', () => {
		const html = page(
			draw(draft(), muayThai.id, {
				label: 'Name the commitment',
				days: 'Pick at least one day'
			})
		);
		expect(text(html)).toContain('Name the commitment');
		expect(text(html)).toContain('Pick at least one day');
		const days = rows(html).find((r) => r.attrs.includes('data-testid="commitment-days"'))!;
		expect(days.attrs).toContain('aria-invalid="true"');
	});

	it('shows nothing for a class no longer in the draft', () => {
		expect(text(page(draw(draft(), 'gone')))).toBe('');
	});
});
