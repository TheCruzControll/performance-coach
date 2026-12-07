/**
 * ReviewReady, a finished block's review as Progress's whole screen once (spec v2/17 10.1, P1), as
 * the server renders it: the statement and the lead, 'Read the review' opening the review without a
 * preload (opening it is what hides the screen), and 'Later' a form posting the block's lineage to
 * the home's own action, disabled offline.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ReviewReady from './ReviewReady.svelte';

const READY = {
	id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
	lineage: '33333333-3333-4333-8333-333333333333',
	statement: 'Base is finished. Your review is ready',
	lead: 'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for Build'
};

const html = (props: { action?: string; offline?: boolean } = {}) =>
	render(ReviewReady, { props: { ready: READY, action: '?/later', offline: false, ...props } })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+/g, ' ');

describe('ReviewReady', () => {
	it('says the block is finished and what its review holds', () => {
		const out = html();
		expect(out).toContain('data-testid="review-ready"');
		expect(out).toMatch(/<h2[^>]*>Base is finished\. Your review is ready<\/h2>/);
		expect(out).toContain(READY.lead);
	});

	it('opens the review with Read the review, preloading nothing', () => {
		const out = html();
		const link = out.match(/<a [^>]*data-testid="review-ready-read"[^>]*>/)![0];
		expect(link).toContain(`href="/progress/reviews/c-${READY.id}"`);
		expect(link).toContain('data-sveltekit-preload-data="off"');
		expect(out).toMatch(/Read the review\s*<\/span>/);
	});

	it('posts Later with the block’s lineage to the action it was given', () => {
		const out = html({ action: '?period=26w&/later' });
		expect(out).toMatch(/<form method="POST" action="\?period=26w&amp;\/later"/);
		expect(out).toContain(`name="lineage" value="${READY.lineage}"`);
		expect(out).toMatch(/<button [^>]*type="submit"[^>]*data-testid="review-ready-later"/);
		// Nothing red until a post fails.
		expect(out).not.toContain('review-ready-failure');
		expect(out).not.toContain('role="alert"');
	});

	it('disables Later offline, with no line', () => {
		const out = html({ offline: true });
		expect(out).toMatch(/<button [^>]*disabled[^>]*data-testid="review-ready-later"/);
		expect(out).not.toContain('role="alert"');
	});
});
