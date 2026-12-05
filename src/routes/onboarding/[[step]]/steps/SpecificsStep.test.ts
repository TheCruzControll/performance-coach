/**
 * Onboarding's Running and Muay Thai step as the server renders it: the question shown decides the
 * part. Running is a line per number, each its answer or "Add" with no chevron, then "Add a recent
 * race" (muted, no chevron) or, with races, "Recent races" and how many. Muay Thai is its three
 * numbers, no fights reading "None". Every field the step edits shows a refusal of it in a line of
 * the question that asks it; the fields it posts back as they loaded are listed, and nothing else.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { SCHEMAS, validate, type FieldErrors } from '#lib/domain/profile/schemas.ts';
import type { SectionContext } from '#lib/ui/profile/editors.ts';
import RacesList from '#lib/ui/profile/RacesList.svelte';
import {
	muayThaiDraft,
	newRace,
	runningDraft,
	TIME_FORMAT,
	type SpecificsDraft
} from '#lib/ui/profile/specifics.ts';
import { questionOf, questionsFor } from '../../questions';
import SpecificsStep from './SpecificsStep.svelte';

const context: SectionContext = {
	disciplines: ['distance_running', 'muay_thai'],
	units: { weight: 'kg', distance: 'km' }
};

const blank = (): SpecificsDraft => ({
	running: runningDraft(null, 'km'),
	muayThai: muayThaiDraft(null)
});

const draw = (value: SpecificsDraft, question: string, errors: FieldErrors = {}) =>
	render(SpecificsStep, { props: { value, errors, context, question, setup: true } }).body;

/** The page without the sheets, which are closed: what is read, in order. */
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
		words: text(inner!),
		chevron: inner!.includes('chevron-right')
	}));

describe('the Running question', () => {
	it('is a line per number, each Add until told, then Add a recent race, none with a chevron', () => {
		const list = rows(draw(blank(), 'running'));
		expect(list.map((r) => r.words)).toEqual([
			'In a week Add',
			'Runs a week Add',
			'Longest run Add',
			'Easy pace Add',
			'Max heart rate Add',
			'Resting heart rate Add',
			'Threshold heart rate Add',
			'Add a recent race'
		]);
		expect(list.some((r) => r.chevron)).toBe(false);
		expect(list.map((r) => /data-testid="([^"]+)"/.exec(r.attrs)?.[1])).toEqual([
			'run-week-distance',
			'run-week-runs',
			'run-longest',
			'run-pace',
			'hr-max',
			'hr-resting',
			'hr-threshold',
			'races-row'
		]);
		// The way in to the races is a muted line, not an answer.
		expect(list.at(-1)!.attrs).toContain('data-muted=""');
		// Not Muay Thai's, and no "Add running" or "Add Muay Thai".
		expect(text(page(draw(blank(), 'running')))).not.toMatch(/Sessions a week|Add Muay Thai/);
	});

	it('says each answer as Profile’s rows do, and the races with how many', () => {
		const value = blank();
		const run = value.running!;
		Object.assign(run, { weeklyDistance: 24, runsPerWeek: 3, longestRun: 12, easyPace: '5:45' });
		run.heartRate = { max: 188, resting: 52, threshold: 170 };
		run.races.push({ ...newRace(), distance: '10k', time: '48:30' });
		run.races.push({ ...newRace(), distance: 'half_marathon', time: '1:45:30' });
		const list = rows(draw(value, 'running'));
		expect(list.map((r) => r.words)).toEqual([
			'In a week 24 km',
			'Runs a week 3',
			'Longest run 12 km',
			'Easy pace 5:45 a km',
			'Max heart rate 188 bpm',
			'Resting heart rate 52 bpm',
			'Threshold heart rate 170 bpm',
			'Recent races 2 races'
		]);
		// With races, the line opens them as Profile's does: a chevron, not muted.
		expect(list.at(-1)!.chevron).toBe(true);
		expect(list.at(-1)!.attrs).not.toContain('data-muted');
	});
});

describe('the Muay Thai question', () => {
	it('is a week’s sessions and sparring, and fights so far, Add until told', () => {
		const list = rows(draw(blank(), 'muay-thai'));
		expect(list.map((r) => r.words)).toEqual([
			'Sessions a week Add',
			'Sparring a week Add',
			'Fights so far Add'
		]);
		expect(text(page(draw(blank(), 'muay-thai')))).not.toMatch(/In a week|Add a recent race/);
	});

	it('reads no fights as None, never as a 0', () => {
		const value = blank();
		Object.assign(value.muayThai!, { sessionsPerWeek: 3, sparringPerWeek: 1, fights: 0 });
		expect(rows(draw(value, 'muay-thai')).map((r) => r.words)).toEqual([
			'Sessions a week 3',
			'Sparring a week 1',
			'Fights so far None'
		]);
	});
});

describe('a refused save', () => {
	/** A draft with a race, its time a time, so the schema's own words show. */
	const value = () => {
		const draft = blank();
		draft.running!.races.push({ ...newRace(), distance: '10k', time: '48:30' });
		return draft;
	};
	/** Every field the schema can refuse, each refused: the schema's own keys and words. */
	const refused = (() => {
		const result = validate(SCHEMAS.specifics, {
			running: {
				unit: 'yards',
				weeklyDistance: -1,
				runsPerWeek: -1,
				longestRun: -1,
				easyPaceSeconds: 1,
				heartRate: { max: 1, resting: 1, threshold: 1 },
				races: [
					{
						distance: 'mile-ish',
						customDistance: -1,
						timeSeconds: 1,
						racedOn: 'soon',
						eventName: 'x'.repeat(81)
					}
				],
				notes: 'x'.repeat(301)
			},
			muayThai: { sessionsPerWeek: -1, sparringPerWeek: -1, fights: -1, notes: 'x'.repeat(301) }
		});
		if (result.ok) throw new Error('every field was meant to be refused');
		return result.errors;
	})();
	/** Posted back as they loaded, never edited here (nor on Profile's screen). */
	const POSTED_BACK = [
		'running.unit',
		'running.races.0.eventName',
		'running.notes',
		'muayThai.notes'
	];
	const questions = questionsFor('specifics', { running: true, muayThai: true });

	it('names every field: each one the step edits, or one it posts back as it loaded', () => {
		const edited = Object.keys(refused).filter((key) => !POSTED_BACK.includes(key));
		expect(edited.sort()).toEqual(
			[
				'running.weeklyDistance',
				'running.runsPerWeek',
				'running.longestRun',
				'running.easyPaceSeconds',
				'running.heartRate.max',
				'running.heartRate.resting',
				'running.heartRate.threshold',
				'running.races.0.distance',
				'running.races.0.customDistance',
				'running.races.0.timeSeconds',
				'running.races.0.racedOn',
				'muayThai.sessionsPerWeek',
				'muayThai.sparringPerWeek',
				'muayThai.fights'
			].sort()
		);
		for (const key of POSTED_BACK) expect(refused, key).toHaveProperty([key]);
	});

	it('shows each edited field’s refusal in a line of the question that asks it', () => {
		for (const [key, message] of Object.entries(refused)) {
			if (POSTED_BACK.includes(key)) continue;
			const holder = questionOf(questions, [key]);
			expect(holder?.id, key).toBe(key.startsWith('muayThai.') ? 'muay-thai' : 'running');
			const errors = { [key]: message };
			const html = page(draw(value(), holder!.id, errors));
			if (!key.startsWith('running.races.')) {
				// The number's own row: invalid, its error one line under it.
				expect(text(html), key).toContain(message);
				expect(html, key).toContain('aria-invalid="true"');
				continue;
			}
			// A race's: its line says so, and Recent races shows it on the race's own row.
			const line = rows(html).find((r) => r.attrs.includes('data-testid="races-row"'))!;
			expect(line.words, key).toBe('Recent races Needs an answer');
			expect(line.attrs, key).toContain('aria-invalid="true"');
			const draft = value();
			const list = render(RacesList, {
				props: {
					value: draft,
					errors,
					places: draft.running!.races.map((r) => r.key),
					announce: () => {}
				}
			}).body;
			expect(text(page(list)), key).toContain(message);
		}
	});

	it('says how to type a race time that is not one, on the race’s row', () => {
		const draft = value();
		draft.running!.races[0]!.time = 'abc';
		const list = render(RacesList, {
			props: {
				value: draft,
				errors: { 'running.races.0.timeSeconds': refused['running.races.0.timeSeconds']! },
				places: draft.running!.races.map((r) => r.key),
				announce: () => {}
			}
		}).body;
		expect(text(page(list))).toContain(TIME_FORMAT);
	});
});
