/**
 * The Name step as the server renders it: the name's field under the step's title (its label kept
 * for assistive tech only), then one line saying the units, with Change. The sheet's four pairs
 * are mounted only while it is open, so the page carries none of them.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { BasicsInput } from '#lib/domain/profile/schemas.ts';
import type { SectionContext } from '#lib/ui/profile/editors.ts';
import NameStep from './NameStep.svelte';

const context: SectionContext = { disciplines: [], units: { weight: 'kg', distance: 'km' } };

const html = (value: BasicsInput, errors = {}) =>
	render(NameStep, { props: { value, errors, context, heading: 'What’s your name?' } }).body;
const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

describe('the Name step', () => {
	it('asks the name alone, and says the units in a line, kilograms and kilometres by default', () => {
		const page = html({ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km' });
		expect(page).toMatch(/<label class="[^"]*\bvisually-hidden\b[^"]*"[^>]*>What’s your name\?/);
		expect(page).toContain('data-testid="basics-name"');
		expect(page).toContain('value="Niko"');
		expect(page).toContain('placeholder="A first name or a nickname"');
		expect(page).toContain('maxlength="64"');
		expect(page).toContain('data-testid="units-change"');
		// Read before the sheet: the field's label, the units line and Change (named "Change units").
		expect(text(page.split('<dialog')[0]!)).toBe(
			'What’s your name? I’ll use kilograms and kilometres Change units'
		);
		// The sheet is closed: its four pairs are not on the page.
		expect(page).toContain('data-testid="units-sheet"');
		expect(page).not.toContain('Kilograms and kilometres');
		expect(page).not.toContain('type="radio"');
	});

	it('says the units saved, whichever pair', () => {
		expect(text(html({ name: 'Niko', weightUnit: 'lb', distanceUnit: 'mi' }))).toContain(
			'I’ll use pounds and miles'
		);
		expect(text(html({ name: 'Niko', weightUnit: 'kg', distanceUnit: 'mi' }))).toContain(
			'I’ll use kilograms and miles'
		);
	});

	it('shows a refused name as the field’s own red line', () => {
		const page = html(
			{ name: '', weightUnit: 'kg', distanceUnit: 'km' },
			{ name: 'Tell your coach what to call you' }
		);
		expect(page).toContain('aria-invalid="true"');
		expect(page).toMatch(/role="alert"[^>]*>Tell your coach what to call you</);
	});
});
