/**
 * EffortRow as the server renders it: a set's five radios, 6 to 10, as before; and the run's and
 * the class's ten (v2/13a), 1 to 10 in one fieldset, with the legend, Easy and All out, an error
 * line that is an alert, and Leave it out, which is there while one is picked and keeps its room
 * (hidden) while none is.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import EffortRow from './EffortRow.svelte';

const draw = (props: Partial<ComponentProps<typeof EffortRow>> = {}) =>
	render(EffortRow, { props: { value: null, onpick: () => {}, ...props } })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

/** The radios' values, in document order. */
const radios = (html: string) =>
	[...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map((m) => m[0]);
const valueOf = (input: string) => /value="(\d+)"/.exec(input)?.[1];
const numerals = (html: string) =>
	[...html.matchAll(/<span class="numeral">(\d+)<\/span>/g)].map((m) => m[1]);

describe('EffortRow, the five-circle scale', () => {
	it('is 6 to 10 under the set’s legend, with its two ends on one line, and no link or error', () => {
		const html = draw({ value: 8 });
		expect(radios(html).map(valueOf)).toEqual(['6', '7', '8', '9', '10']);
		expect(html).toContain('<legend class="legend">How hard was that set?</legend>');
		expect(html).toMatch(
			/<div class="ends" aria-hidden="true"><span>Easy<\/span>\s*<span>All out<\/span><\/div>/
		);
		expect(html).not.toContain('effort-clear');
		expect(html).not.toContain('role="alert"');
		expect(html).not.toContain('class="scale ten"');
	});
});

describe('EffortRow scale="ten"', () => {
	it('is ten radios named 1 to 10 in one fieldset, under the legend it is given', () => {
		const html = draw({ scale: 'ten', legend: 'How hard was the run?' });
		const inputs = radios(html);
		expect(inputs.map(valueOf)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		expect(numerals(html)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
		expect(html.match(/<fieldset/g)).toHaveLength(1);
		expect(html).toContain('<legend class="legend">How hard was the run?</legend>');
		expect(html).toContain('class="scale ten"');
		// One group: every radio has the same name.
		expect(new Set(inputs.map((i) => /name="([^"]+)"/.exec(i)?.[1])).size).toBe(1);
	});

	it('puts Easy under the first row and All out under the second, hidden from a screen reader', () => {
		const html = draw({ scale: 'ten' });
		const easy = html.indexOf('<span class="end" aria-hidden="true">Easy</span>');
		const allOut = html.indexOf('<span class="end last" aria-hidden="true">All out</span>');
		expect(easy).toBeGreaterThan(html.indexOf('<span class="numeral">5</span>'));
		expect(easy).toBeLessThan(html.indexOf('<span class="numeral">6</span>'));
		expect(allOut).toBeGreaterThan(html.indexOf('<span class="numeral">10</span>'));
		expect(html).not.toContain('class="ends"');
	});

	it('checks the one picked, and none for a value off the scale', () => {
		const picked = radios(draw({ scale: 'ten', value: 3 }));
		expect(picked.filter((i) => i.includes('checked')).map(valueOf)).toEqual(['3']);
		expect(radios(draw({ scale: 'ten', value: 3.5 })).some((i) => i.includes('checked'))).toBe(
			false
		);
		expect(radios(draw({ scale: 'ten', value: null })).some((i) => i.includes('checked'))).toBe(
			false
		);
	});

	it('offers Leave it out only when asked, shown while one is picked and hidden, not removed, while none is', () => {
		expect(draw({ scale: 'ten', value: 8 })).not.toContain('effort-clear');
		const picked = draw({ scale: 'ten', value: 8, clearable: true });
		expect(picked).toMatch(
			/<button[^>]*class="clear"[^>]*data-testid="effort-clear"[^>]*>\s*Leave it out\s*<\/button>/
		);
		expect(picked).not.toContain('class="clear quiet"');
		const none = draw({ scale: 'ten', value: null, clearable: true });
		expect(none).toMatch(/<button[^>]*class="clear quiet"[^>]*data-testid="effort-clear"/);
	});

	it('shows a refused effort as one red alert the group is described by', () => {
		const html = draw({ scale: 'ten', error: 'Effort is between 1 and 10' });
		const id = /aria-describedby="([^"]+)"/.exec(html)?.[1];
		expect(id).toBeDefined();
		expect(html).toMatch(
			new RegExp(`<p class="error" id="${id}" role="alert">Effort is between 1 and 10</p>`)
		);
		expect(draw({ scale: 'ten' })).not.toContain('aria-describedby');
	});
});
