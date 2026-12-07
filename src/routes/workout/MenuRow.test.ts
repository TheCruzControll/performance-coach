/**
 * MenuRow as the server renders it: a row that sets none of `dim`, `column` and `data-state`
 * (v2/13c, Segments) is the row every other sheet and list has drawn since v2/10c, and the three
 * add one class or attribute each where they are set. Colours and the 110 px column are CSS; the
 * e2e and the contrast audits see them.
 */
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import MenuRow from './MenuRow.svelte';

const children = createRawSnippet(() => ({ render: () => '<span>Warm-up</span>' }));

const draw = (props: Record<string, unknown> = {}) =>
	render(MenuRow, { props: { children, onclick: () => {}, ...props } })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ class="svelte-[a-z0-9]+"/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '')
		.replace(/\s+/g, ' ');

describe('MenuRow', () => {
	it('draws a plain row, with its words and nothing else', () => {
		expect(draw()).toBe(
			'<button type="button" class="row"><span class="words"><span>Warm-up</span></span> </button>'
		);
	});

	it('keeps quiet as the secondary row after a list, and its trailing words as they were', () => {
		expect(draw({ quiet: true, trailing: '1 of 2 sets' })).toBe(
			'<button type="button" class="row quiet"><span class="words"><span>Warm-up</span></span> <span class="trailing">1 of 2 sets</span> </button>'
		);
	});

	it('dim adds one class to the row, and nothing else', () => {
		const html = draw({ dim: true, trailing: '10 min' });
		expect(html).toContain('<button type="button" class="row dim">');
		expect(html).toContain('<span class="trailing">10 min</span>');
		expect(html).not.toContain('quiet');
	});

	it('column adds one class to the trailing words, and none without them', () => {
		expect(draw({ column: true, trailing: '1:33' })).toContain(
			'<span class="trailing column">1:33</span>'
		);
		expect(draw({ column: true })).not.toContain('trailing');
	});

	it('data-state is left on the row for what reads it', () => {
		expect(draw({ 'data-state': 'done', 'data-testid': 'run-segment' })).toContain(
			'<button type="button" class="row" data-testid="run-segment" data-state="done">'
		);
		expect(draw()).not.toContain('data-state');
	});

	it('line draws a second line under the words, both in the row’s name (v2/11e, Add an exercise)', () => {
		const html = draw({ line: 'Needs a barbell', 'data-testid': 'picker-option' });
		expect(html).toContain('class="row lined"');
		expect(html).toContain(
			'<span class="words"><span><span>Warm-up</span></span><span class="line">Needs a barbell</span></span>'
		);
		expect(draw()).not.toContain('lined');
		expect(draw()).not.toContain('class="line"');
	});

	it('marks the current row as the step, and each of the three with it', () => {
		const html = draw({ current: true, column: true, trailing: 'Now', 'data-state': 'current' });
		expect(html).toContain('aria-current="step"');
		expect(html).toContain('data-state="current"');
		expect(html).toContain('<span class="trailing column">Now</span>');
	});
});
