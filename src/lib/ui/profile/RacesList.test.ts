/**
 * Recent races as the server renders it, the sub-screen Profile → Running and Muay Thai and
 * onboarding's Running question both open (moved out of SpecificsEditor in v2/05d, unchanged): a
 * row per race, its name and time, each a sheet; "Add a race" as a link; a save's errors on the
 * races they were for, by the races' places when it answered, and one about the list as a red line.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import RacesList from './RacesList.svelte';
import { runningDraft, TIME_FORMAT, type SpecificsDraft } from './specifics';

const at = new Date('2026-11-01T08:00:00Z');

const draft = (): SpecificsDraft => ({
	running: runningDraft(
		{
			unit: 'km',
			weeklyDistance: null,
			runsPerWeek: null,
			longestRun: null,
			easyPaceSeconds: null,
			races: [
				{
					id: 'race-10k',
					distance: '10k',
					customDistance: null,
					distanceMetres: 10000,
					timeSeconds: 2910,
					racedOn: null,
					eventName: null
				},
				{
					id: 'race-other',
					distance: 'other',
					customDistance: 12,
					distanceMetres: 12000,
					timeSeconds: 3490,
					racedOn: null,
					eventName: null
				}
			],
			notes: null,
			updatedAt: at
		},
		'km'
	),
	muayThai: null
});

/** The list without the race sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const draw = (value: SpecificsDraft, errors = {}, places: string[] = []) =>
	render(RacesList, { props: { value, errors, places, announce: () => {} } }).body;

describe('RacesList', () => {
	it('lists each race by its distance with its time, then Add a race', () => {
		const html = page(draw(draft()));
		expect(text(html)).toBe('10K 48:30 12 km 58:10 Add a race');
		expect(html.match(/data-testid="race"/g)).toHaveLength(2);
		expect(html).toContain('data-testid="add-race"');
	});

	it('puts a save’s errors on the race they were for, by its place when the save answered', () => {
		const value = draft();
		// The save answered with the races as [10K, 12 km]; the 12 km race's time was refused.
		const places = value.running!.races.map((r) => r.key);
		value.running!.races[1]!.time = 'abc';
		const html = page(
			draw(value, { 'running.races.1.timeSeconds': 'Enter your time as h:mm:ss or mm:ss' }, places)
		);
		const invalid = [
			...html.matchAll(/<button[^>]*aria-invalid="true"[^>]*>([\s\S]*?)<\/button>/g)
		].map(([, inner]) => text(inner!));
		expect(invalid).toEqual(['12 km abc']);
		// What was typed is not a time: the line under the row says how to type one.
		expect(text(html)).toContain(TIME_FORMAT);

		// The 10K removed since: the error stays with the 12 km race, now first.
		value.running!.races.splice(0, 1);
		const after = page(
			draw(value, { 'running.races.1.timeSeconds': 'Enter your time as h:mm:ss or mm:ss' }, places)
		);
		expect(text(after)).toBe(`12 km abc ${TIME_FORMAT} Add a race`);
	});

	it('shows an error about the whole list as one red line under it', () => {
		const html = page(draw(draft(), { 'running.races': 'Too many races' }));
		expect(html).toMatch(/<p class="error[^"]*" role="alert">Too many races<\/p>/);
	});

	it('shows nothing without running', () => {
		expect(text(draw({ running: null, muayThai: null }))).toBe('');
	});
});
