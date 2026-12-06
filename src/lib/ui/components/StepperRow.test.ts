/**
 * StepperRow as the server renders it: the label and the answer at the row's end ("Add" in
 * tertiary until there is one), no chevron, and a row that opens a dialog. The answer reads as the
 * number and its unit, or in the caller's words. An error is one red line under the row, which is
 * invalid and described by it. The sheet's stepper, Use and I don't know are mounted only while it
 * is open, so a closed row carries none of them, and no number a row does not show.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StepperRow from './StepperRow.svelte';

const BASE = { label: 'In a week', question: 'How far in a week?', start: 20, max: 500 };

const draw = (props: Partial<ComponentProps<typeof StepperRow>> & { value: number | null }) =>
	render(StepperRow, { props: { ...BASE, ...props } }).body;

/** The row alone: the closed sheet (its dialog) taken out. */
const row = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

describe('StepperRow', () => {
	it('says Add in tertiary while untold, with no chevron, and opens a dialog', () => {
		const html = row(draw({ value: null, unit: 'km', 'data-testid': 'distance' }));
		expect(text(html)).toBe('In a week Add');
		expect(html).toMatch(/<span class="value[^"]*" data-tone="muted">Add<\/span>/);
		expect(html).not.toContain('chevron-right');
		expect(html).toMatch(/<button[^>]*aria-haspopup="dialog"[^>]*data-testid="distance"/);
		expect(html).not.toContain('aria-invalid');
	});

	it('says the number and its unit once told, in secondary', () => {
		const html = row(draw({ value: 24, unit: 'km' }));
		expect(text(html)).toBe('In a week 24 km');
		expect(html).not.toContain('data-tone');
		// A number Profile saved with decimals reads as it was saved, not rounded to the step.
		expect(text(row(draw({ value: 24.5, unit: 'km', decimals: 2 })))).toBe('In a week 24.5 km');
		// Without a unit, the number alone; formatted, as the stepper shows it.
		expect(text(row(draw({ value: 3, label: 'Runs a week' })))).toBe('Runs a week 3');
		expect(
			text(
				row(
					draw({
						value: 345,
						label: 'Easy pace',
						unit: 'a km',
						format: (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
					})
				)
			)
		).toBe('Easy pace 5:45 a km');
	});

	it('says the answer in the caller’s words when given: no fights is None, not 0', () => {
		const answer = (n: number) => (n === 0 ? 'None' : String(n));
		expect(text(row(draw({ value: 0, label: 'Fights so far', answer })))).toBe(
			'Fights so far None'
		);
		expect(text(row(draw({ value: 3, label: 'Fights so far', answer })))).toBe('Fights so far 3');
	});

	it('shows an error as one red line under the row, which is invalid and described by it', () => {
		const html = row(draw({ value: 600, unit: 'km', error: 'Weekly distance between 0 and 500' }));
		const described = /aria-describedby="([^"]+)"/.exec(html)?.[1];
		expect(html).toContain('aria-invalid="true"');
		expect(html).toMatch(
			new RegExp(`<p class="error[^"]*" id="${described}">Weekly distance between 0 and 500</p>`)
		);
	});

	it('mounts nothing of its sheet while closed: no stepper, no Use, no suggestion', () => {
		const html = draw({ value: null, unit: 'km' });
		expect(html).toContain('<dialog');
		expect(html).not.toContain('spinbutton');
		expect(html).not.toContain('Use ');
		expect(html).not.toContain('I don’t know');
		expect(html).not.toContain('20 km');
	});

	describe('the sheet, open', () => {
		// A server render never mounts a closed sheet's body, so the sheet is stood in for by its
		// children: what a tap on the row would show.
		afterEach(() => {
			vi.doUnmock('./BottomSheet.svelte');
			vi.resetModules();
		});

		async function opened(props: Partial<ComponentProps<typeof StepperRow>>) {
			vi.resetModules();
			vi.doMock('./BottomSheet.svelte', () => {
				type Draw = { component: (body: (draw: Draw) => void, owner: unknown) => void };
				const Sheet = (draw: Draw, props: { children?: (draw: Draw) => void }) =>
					draw.component((inner) => props.children?.(inner), Sheet);
				return { default: Sheet };
			});
			// Both from the fresh module graph, so one copy of Svelte renders them.
			const { render: renderFresh } = await import('svelte/server');
			const { default: Row } = await import('./StepperRow.svelte');
			return renderFresh(Row, { props: { ...BASE, value: 90, ...props } }).body;
		}

		it('offers I don’t know by default', async () => {
			const html = await opened({});
			expect(html).toMatch(/<span class="label[^"]*"><!---->Use \d+<!----><\/span>/);
			expect(html).toContain('I don’t know');
		});

		it('leaves I don’t know out with canClear false: a number that always has a value', async () => {
			const html = await opened({ canClear: false });
			expect(html).toMatch(/<span class="label[^"]*"><!---->Use \d+<!----><\/span>/);
			expect(html).not.toContain('I don’t know');
		});
	});
});
