/**
 * The workout's top line as the server renders it (v2/13b, spec 3.4): the back link takes the
 * ×'s place with the words, test id and tap it is given (v2/11d: no default words any more).
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TopLine from './TopLine.svelte';

const draw = (props: Record<string, unknown>) =>
	render(TopLine, { props: { title: 'Intervals', ...props } as never })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

/** The back link's drawn words, its icon aside. */
const link = (html: string, testid = 'keep-going') =>
	new RegExp(
		`<button[^>]*data-testid="${testid}"[^>]*>(?:<svg[\\s\\S]*?<\\/svg>)?\\s*([^<]*)<\\/button>`
	).exec(html)?.[1];

const back = (label: string, testid = 'keep-going') => ({ label, testid, onclick: () => {} });

describe('TopLine’s back link', () => {
	it('says the words it is given (Done’s way back, Segments’ way back to its interval)', () => {
		expect(link(draw({ back: back('Workout') }))).toBe('Workout');
		expect(link(draw({ back: back('Interval 3') }))).toBe('Interval 3');
	});

	it('carries the test id it is given (All exercises’ is its own)', () => {
		const html = draw({ back: back('Back squat', 'exercises-back') });
		expect(link(html, 'exercises-back')).toBe('Back squat');
		expect(html).not.toContain('keep-going');
	});

	it('takes the ×’s place, and is none without a back', () => {
		const html = draw({ back: back('Interval 3') });
		expect(html).not.toContain('class="close"');
		expect(draw({})).not.toContain('keep-going');
		expect(draw({})).toContain('class="close"');
	});

	it('leaves out its heading when a screen in its place has the page’s h1 (All exercises)', () => {
		expect(draw({ back: back('Back squat'), heading: false })).not.toContain('<h1');
		expect(draw({ back: back('Back squat') })).toContain('<h1');
	});

	it('keeps the workout’s title as the visually hidden heading', () => {
		expect(draw({ back: back('Workout') })).toMatch(/<h1 class="visually-hidden">Intervals<\/h1>/);
	});
});

describe('TopLine’s close mark (v2/11e: Add an exercise, Add my own)', () => {
	const close = (label = 'Close', testid = 'screen-close') => ({
		label,
		testid,
		mark: 'close' as const,
		onclick: () => {}
	});

	it('is a × named by its label, in the ×’s own box, with no back link', () => {
		const html = draw({ back: close() });
		expect(html).toMatch(
			/<div class="close" data-mark="close"><button[^>]*aria-label="Close"[^>]*data-testid="screen-close"/
		);
		expect(html).not.toContain('back-link');
		expect(html).not.toContain('chevron');
	});

	it('is the back link by default, and when asked for', () => {
		expect(draw({ back: back('Back squat') })).toContain('back-link');
		expect(draw({ back: { ...back('Back squat'), mark: 'back' } })).toContain('back-link');
	});
});

describe('TopLine’s dot', () => {
	it('is the word and the clock’s separator: a hidden ·, its two spaces kept', () => {
		expect(draw({})).toContain('<span class="dot" aria-hidden="true"> · </span>');
	});
});
