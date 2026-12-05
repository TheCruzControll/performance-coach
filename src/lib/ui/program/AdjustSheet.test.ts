/**
 * Adjust's body as the server renders it as it opens (Instrument v2, v2/08b2; Paper, 4 · Train
 * "Shorter or easier", "Weight", "Another field"): one stepper, its label kept for assistive tech,
 * 'Planned …' under it, and every other field of the row as a row with its value; a run's segments
 * or an exercise's prescriptions picked first. No reason field: the host's Add a reason takes it.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { AdjustSegment, AdjustSet, AdjustValues } from './session-words';
import AdjustSheet from './AdjustSheet.svelte';

/** The body's text, its tags and Svelte's comments gone, its spaces collapsed. */
const text = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const body = (values: AdjustValues, exercise?: string) =>
	render(AdjustSheet, {
		props: {
			sessionLineage: '00000000-0000-4000-8000-000000000081',
			version: 1,
			values,
			exercise,
			name: 'Barbell row'
		}
	}).body;

/** The stepper's label, kept for assistive tech only. */
const hiddenLabel = (name: string) =>
	new RegExp(`<label class="label[^"]*visually-hidden[^"]*"[^>]*>${name}</label>`);

/** Each row's test id and words, in order. */
const rows = (html: string) =>
	[...html.matchAll(/data-testid="adjust-row-(\w+)"[^>]*>([\s\S]*?)<\/button>/g)].map(
		([, key, inner]) => [key, text(inner!)]
	);

const row: AdjustSet = {
	position: 1,
	label: 'Working sets · 3 × 8–10',
	sets: 3,
	repsMin: 8,
	repsMax: 10,
	targetRpe: 7,
	load: null,
	restSeconds: 90
};

const segment = (over: Partial<AdjustSegment>): AdjustSegment => ({
	position: 1,
	label: 'Warm-up 10:00',
	distanceMetres: null,
	durationSeconds: null,
	paceMinSecondsPerKm: null,
	paceMaxSecondsPerKm: null,
	targetRpe: null,
	repeats: null,
	...over
});

describe('AdjustSheet', () => {
	it('opens a set with no load on Sets, the rest as rows', () => {
		const html = body({ kind: 'strength', exercises: { row: [row] } }, 'row');
		expect(html.match(/role="spinbutton"/g)).toHaveLength(1);
		expect(html).toMatch(hiddenLabel('Sets'));
		expect(html).toMatch(/data-testid="adjust-sets"/);
		expect(html).toMatch(/aria-valuenow="3"/);
		expect(html).toMatch(/<span class="unit[^"]*" aria-hidden="true">sets<\/span>/);
		expect(html).toContain('Planned 3</p>');
		expect(rows(html)).toEqual([
			['repsMin', 'Reps, at least 8'],
			['repsMax', 'Reps, at most 10'],
			['targetRpe', 'Effort RPE 7'],
			['restSeconds', 'Rest 1:30']
		]);
		// One prescription: nothing to pick. No reason field of its own.
		expect(html).not.toContain('data-testid="adjust-rows"');
		expect(html).not.toContain('<textarea');
	});

	it('opens a loaded set on its Weight, and an exercise with several prescriptions on a pick', () => {
		const loaded: AdjustSet = { ...row, load: { value: 72.5, unit: 'kg' } };
		const second: AdjustSet = { ...row, position: 2, label: 'Back-off sets · 2 × 8–10' };
		const html = body({ kind: 'strength', exercises: { row: [loaded, second] } }, 'row');
		expect(html).toContain('data-testid="adjust-rows"');
		expect(html).toMatch(hiddenLabel('Load'));
		expect(html).toContain('Planned 72.5 kg</p>');
		expect(rows(html).map(([key]) => key)).toEqual([
			'sets',
			'repsMin',
			'repsMax',
			'targetRpe',
			'restSeconds'
		]);
	});

	it('opens a run on its repeated segment’s Distance, with Repeats and paces as rows', () => {
		const html = body({
			kind: 'run',
			paceUnit: 'km',
			segments: [
				segment({ durationSeconds: 600, targetRpe: 3 }),
				segment({
					position: 2,
					label: '6 × Interval 400 m',
					repeats: 6,
					distanceMetres: 400,
					paceMinSecondsPerKm: 225,
					paceMaxSecondsPerKm: 240
				})
			]
		});
		expect(html).toMatch(/<legend[^>]*>Segment<\/legend>/);
		expect(html).toMatch(hiddenLabel('Distance'));
		expect(html).toMatch(/aria-valuenow="400"/);
		expect(html).toContain('Planned 400 m</p>');
		expect(rows(html)).toEqual([
			['repeats', 'Repeats 6'],
			['paceMinSecondsPerKm', 'Fastest pace 3:45 per km'],
			['paceMaxSecondsPerKm', 'Slowest pace 4:00 per km']
		]);
	});

	it('opens a class on its Length, with Effort as its row', () => {
		const html = body({ kind: 'other', durationMinutes: 90, targetRpe: 7 });
		expect(html).toMatch(hiddenLabel('Duration'));
		expect(html).toContain('Planned 90 min</p>');
		expect(rows(html)).toEqual([['targetRpe', 'Effort RPE 7']]);
	});
});
