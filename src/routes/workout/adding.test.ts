/**
 * Add an exercise and Add my own as the server renders them (v2/11e): two screens in the set's
 * place, each a section named by its one h1, which the strength view focuses; the picker's loading
 * rows before its library is read, and the form's rows. What a tap, a key or the library does is
 * the e2e's (workout-add-exercise, workout-custom-exercise).
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import CustomExerciseSheet from './CustomExerciseSheet.svelte';
import ExercisePicker from './ExercisePicker.svelte';

const html = (body: string) =>
	body
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ class="[^"]*"/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '')
		.replace(/ data-aside=""/g, ' data-aside');

const picker = (props: Record<string, unknown> = {}) =>
	html(
		render(ExercisePicker, {
			props: { view: {}, store: {}, onpicked: () => {}, onown: () => {}, ...props } as never
		}).body
	);

const form = (props: Record<string, unknown> = {}) =>
	html(render(CustomExerciseSheet, { props: { as: 'screen', ...props } as never }).body);

describe('ExercisePicker', () => {
	it('is a screen named by its heading, and loading shows three rows with no words above them', () => {
		const body = picker();
		expect(body).toMatch(
			/<section aria-labelledby="picker-title" data-aside[^>]*data-testid="exercise-picker"/
		);
		expect(body).toContain('<h1 id="picker-title" tabindex="-1">Add an exercise</h1>');
		expect(body).toContain('data-testid="picker-loading"');
		expect(body).toContain('aria-busy="true"');
		// The field and Add my own wait for the library.
		expect(body).not.toContain('picker-search');
		expect(body).not.toContain('picker-add-own');
	});

	it('is hidden while the form shows in its place, and drawn otherwise', () => {
		expect(picker({ hidden: true })).toMatch(/<section[^>]* hidden[ >=]/);
		expect(picker()).not.toMatch(/<section[^>]* hidden[ >=]/);
	});
});

describe('CustomExerciseSheet as a screen', () => {
	it('is "Your own exercise": the name, a row for each choice and one Add it', () => {
		const body = form();
		expect(body).toContain(
			'<section aria-labelledby="custom-title" data-aside data-testid="custom-exercise"'
		);
		expect(body).toContain('<h1 id="custom-title" tabindex="-1">Your own exercise</h1>');
		for (const id of [
			'custom-name',
			'custom-measure',
			'custom-load',
			'custom-pattern',
			'custom-more-toggle'
		]) {
			expect(body).toContain(`data-testid="${id}"`);
		}
		// A bout is asked only for a time-measured exercise.
		expect(body).not.toContain('custom-seconds');
		expect(body).toMatch(/data-testid="custom-save">\s*<span>Add it<\/span>/);
		expect(body).toContain('No muscles yet · No equipment');
	});

	it('says Use it instead when it replaces an exercise, and starts from its movement', () => {
		const body = form({ replaced: { name: 'Power clean', pattern: 'olympic' } });
		expect(body).toMatch(/data-testid="custom-save">\s*<span>Use it instead<\/span>/);
		expect(body).toContain('Olympic lift');
		expect(body).toContain('Glutes, Quads · No equipment');
	});

	it('starts with the name it is given', () => {
		expect(form({ name: 'sled push' })).toMatch(/value="sled push"/);
	});
});
