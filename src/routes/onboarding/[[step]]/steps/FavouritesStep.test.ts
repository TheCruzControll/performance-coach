/**
 * Onboarding's exercises as the server renders them (Paper, 2 · First run, "Exercises"): one list,
 * each exercise liked a line led by "More", then "Add one you like"; each one to swap out led by
 * "Less", then "Add one to swap out". The add lines are muted, with no chevron, and keep the lead
 * column empty; each exercise has its remove ×. A full list's add line is not a button, and says
 * why; a refused save says why under the list it is about.
 */
import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
import type { SectionContext } from '#lib/ui/profile/editors.ts';
import { LIST_MAX, type ExercisesDraft } from '#lib/ui/profile/exercise-preferences.ts';
import FavouritesStep from './FavouritesStep.svelte';

const context: SectionContext = {
	disciplines: ['strength'],
	units: { weight: 'kg', distance: 'km' }
};

const draw = (value: ExercisesDraft, errors: FieldErrors = {}) =>
	render(FavouritesStep, {
		props: { value, errors, context, question: 'favourites', setup: true }
	}).body;

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

/** Each row in order: a button, or a static or disabled row's div; its markup and its words. */
const rows = (html: string) =>
	[...html.matchAll(/<(button|div) ([^>]*\bclass="row\b[^"]*"[^>]*)>([\s\S]*?)<\/\1>/g)].map(
		([, tag, attrs, inner]) => ({
			tag: tag!,
			attrs: attrs!,
			lead: /<span class="lead[^"]*">([^<]*)<\/span>/.exec(inner!)?.[1],
			words: text(inner!),
			chevron: inner!.includes('chevron-right')
		})
	);

const draft = (likes: string[], dislikes: string[]): ExercisesDraft => ({
	likes,
	dislikes,
	reasons: {}
});

describe('FavouritesStep', () => {
	it('with none told, is the two add lines, muted, with no chevron, the lead column kept', () => {
		const html = draw(draft([], []));
		expect(text(html)).toBe('Add one you like Add one to swap out');
		const [likes, dislikes] = rows(html);
		for (const [row, testid] of [
			[likes!, 'add-likes'],
			[dislikes!, 'add-dislikes']
		] as const) {
			expect(row.tag).toBe('button');
			expect(row.attrs).toContain(`data-testid="${testid}"`);
			expect(row.attrs).toContain('data-muted=""');
			expect(row.chevron).toBe(false);
			expect(row.lead).toBe('');
		}
		expect(html).not.toContain('role="alert"');
	});

	it('leads each liked exercise with More and each one to swap out with Less, each with its ×', () => {
		const html = draw(draft(['Front squat', 'Turkish get-up'], ['Burpees']));
		expect(rows(html).map(({ lead, words }) => [lead, words.replace(/^(More|Less) /, '')])).toEqual(
			[
				['More', 'Front squat'],
				['More', 'Turkish get-up'],
				['', 'Add one you like'],
				['Less', 'Burpees'],
				['', 'Add one to swap out']
			]
		);
		const exercises = rows(html).filter((r) => r.lead);
		for (const row of exercises) {
			// A fact, not a way in: no chevron, and the × is the one control.
			expect(row.tag).toBe('div');
			expect(row.chevron).toBe(false);
		}
		expect(exercises.map((r) => /data-testid="([^"]+)"/.exec(r.attrs)?.[1])).toEqual([
			'likes-row',
			'likes-row',
			'dislikes-row'
		]);
		for (const name of ['Front squat', 'Turkish get-up', 'Burpees']) {
			expect(html).toContain(`aria-label="Remove ${name}"`);
		}
		// Profile's note about pain is not here: the question's lede says what the list is for.
		expect(html).not.toContain('Pain or an injury');
	});

	it('at 30 a list, its add line is not a button and says it is the most a list holds', () => {
		const full = Array.from({ length: LIST_MAX }, (_, i) => `Exercise ${i + 1}`);
		const html = draw(draft(full, []));
		const add = rows(html).find((r) => r.attrs.includes('data-testid="add-likes"'))!;
		expect(add.tag).toBe('div');
		expect(add.attrs).toContain('aria-disabled="true"');
		expect(text(html)).toContain(
			'Add one you like That’s the most a list holds. Add one to swap out'
		);
		expect(rows(html).find((r) => r.attrs.includes('data-testid="add-dislikes"'))!.tag).toBe(
			'button'
		);
	});

	it('at 30 a list, its add line opens nothing, so the pick that fills it closes the search on a ×', () => {
		const full = Array.from({ length: LIST_MAX }, (_, i) => `Exercise ${i + 1}`);
		const [likes, dislikes] = ['add-likes', 'add-dislikes'].map((testid) =>
			rows(draw(draft(full, []))).find((r) => r.attrs.includes(testid))!
		);
		// No `data-opens`: closing the search finds no add line to focus, and falls back to the ×.
		expect(likes!.attrs).not.toContain('data-opens');
		expect(dislikes!.attrs).toContain('data-opens="add:dislikes"');
		expect(draw(draft(full, []))).toContain('aria-label="Remove Exercise 30"');
	});

	it('says the cap in Profile’s type: a caption in tertiary, as Profile → Exercises does', () => {
		const html = draw(
			draft(
				Array.from({ length: LIST_MAX }, (_, i) => `E${i}`),
				[]
			)
		);
		expect(html).toMatch(/<p class="note[^"]*">That’s the most a list holds\.<\/p>/);
		const css = readFileSync(new URL('./FavouritesStep.svelte', import.meta.url), 'utf8');
		const profile = readFileSync(
			new URL('../../../../lib/ui/profile/ExercisesEditor.svelte', import.meta.url),
			'utf8'
		);
		const note = (source: string) =>
			/\.note \{([^}]*)\}/
				.exec(source)![1]!
				.split(';')
				.map((rule) => rule.trim())
				.filter((rule) => rule.startsWith('font:') || rule.startsWith('color:'));
		expect(note(css)).toEqual(note(profile));
	});

	it('says why a save was refused under the list the exercise is in, and about both under the second', () => {
		const one = draw(draft(['Front squat'], ['Burpees']), {
			'items.1.exercise': 'Up to 80 characters'
		});
		expect(text(one)).toBe(
			'More Front squat Add one you like Less Burpees Add one to swap out Up to 80 characters'
		);
		expect(one).toMatch(/<p class="error[^"]*" role="alert">Up to 80 characters<\/p>/);
		const both = draw(draft(['Front squat'], ['front squat']), {
			items: 'Each exercise once — it can’t be liked and disliked'
		});
		expect(text(both)).toMatch(/Add one to swap out Each exercise once/);
	});
});
