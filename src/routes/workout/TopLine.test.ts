/**
 * The workout's top line as the server renders it (v2/13b, spec 3.4): the back link takes the
 * ×'s place with the words it is given, '‹ Workout' when it is given none.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TopLine from './TopLine.svelte';

const draw = (props: Record<string, unknown>) =>
	render(TopLine, { props: { title: 'Intervals', ...props } as never })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

/** The back link's drawn words, its icon aside. */
const link = (html: string) =>
	/<button[^>]*data-testid="keep-going"[^>]*>(?:<svg[\s\S]*?<\/svg>)?\s*([^<]*)<\/button>/.exec(
		html
	)?.[1];

describe('TopLine’s back link', () => {
	it('says Workout when it is given no words (Done’s way back)', () => {
		expect(link(draw({ back: () => {} }))).toBe('Workout');
	});

	it('says the words it is given (Segments’ way back to the interval it came from)', () => {
		expect(link(draw({ back: () => {}, backLabel: 'Interval 3' }))).toBe('Interval 3');
	});

	it('takes the ×’s place, and is none without a back', () => {
		const html = draw({ back: () => {}, backLabel: 'Interval 3' });
		expect(html).not.toContain('class="close"');
		expect(draw({})).not.toContain('keep-going');
		expect(draw({})).toContain('class="close"');
	});

	it('keeps the workout’s title as the visually hidden heading', () => {
		expect(draw({ back: () => {} })).toMatch(/<h1 class="visually-hidden">Intervals<\/h1>/);
	});
});

describe('TopLine’s dot', () => {
	it('is the word and the clock’s separator: a hidden ·, its two spaces kept', () => {
		expect(draw({})).toContain('<span class="dot" aria-hidden="true"> · </span>');
	});
});
