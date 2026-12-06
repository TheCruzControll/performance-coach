/**
 * The reading's live part (ReadingLive.svelte) as the server renders it: the notice's words and
 * its control (the first paint of what the browser then moves on), and the room held for it.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Narration } from './load.ts';
import { noticeOf } from './write-up.ts';
import ReadingLive from './ReadingLive.svelte';

const narration = (view: Narration['view']): Narration => ({
	target: { kind: 'weekly', id: 'review-1' },
	view,
	lines: [],
	writing: 'I’m going through all six sessions. It takes about a minute, and you can leave.',
	discuss: '/coach?ask=Hi&from=weekly_review&ref=review%3Aw-2026-10-26'
});

const html = (view: Narration['view'], inlineRetry = true) =>
	render(ReadingLive, { props: { narration: narration(view), inlineRetry } }).body;
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
const notice = (body: string) => /<p[^>]*data-testid="write-up-notice"[\s\S]*?<\/p>/.exec(body)![0];

describe('the live reading', () => {
	it('a failure ends in Try again, a space after its last sentence', () => {
		const words = noticeOf('failed', 'week');
		expect(text(notice(html(words)))).toBe(
			'I couldn’t write this one. Your week is safe and the numbers are here. Only my words are missing. Try again'
		);
		// One real space in the markup before the control, not whitespace the text helper adds.
		expect(notice(html(words))).toMatch(/missing\.(<!--[^>]*-->)? <span class="again[^"]*"/);
	});

	it('the block review’s failure reads the same, with its own unit', () => {
		expect(text(notice(html(noticeOf('failed', 'block'))))).toBe(
			'I couldn’t write this one. Your block is safe and the numbers are here. Only my words are missing. Try again'
		);
	});

	it('Try again is the review’s foot when it says so: none inside the notice', () => {
		const body = html(noticeOf('failed', 'week'), false);
		expect(body).not.toContain('write-up-retry');
		expect(text(notice(body))).not.toContain('Try again');
	});

	it('no words and nothing to ask again: the notice alone', () => {
		const body = html(noticeOf('budget'));
		expect(body).not.toContain('write-up-retry');
		expect(text(notice(body))).toBe(
			'Today’s coach budget is used up. The numbers are here, and my words come tomorrow.'
		);
	});

	it('holds six lines of room until written, a notice before that included', () => {
		const held = (view: Narration['view']) =>
			/<section[^>]*class="([^"]*)"/.exec(html(view))![1]!.split(/\s+/).includes('held');
		expect(held({ state: 'writing', ask: true })).toBe(true);
		expect(held(noticeOf('failed'))).toBe(true);
		expect(held({ state: 'written', text: 'Note: Hello.', blocks: [] })).toBe(false);
	});
});
