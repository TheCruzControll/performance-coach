/**
 * A proposal's own page (ProposalCard's `page` layout, v2/19e) as the server renders it: an open
 * proposal's table, Why, impact and foot (one Accept, Not now opening a sheet, the lines over
 * Accept), a review's next cycle choosing its start, and a decided proposal's rows, its changes in
 * a native <details>. The conversation's card (`thread`) keeps its own markup until v2/19f.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
import ProposalCard from './ProposalCard.svelte';
import {
	CHOOSE_A_START,
	CHOOSE_HINT,
	DID_NOT_SAVE,
	NOTHING_CHANGES,
	OPEN_THE_REVIEW,
	SEE_IN_PLAN
} from './proposal-page.ts';

const open = (over: Partial<ProposalCardView> = {}): ProposalCardView => ({
	id: '5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f',
	kind: 'program_adjustment',
	status: 'proposed',
	title: 'Reverse lunges instead of split squats',
	rationale: 'You said you dislike split squats.',
	rows: [
		{ label: 'Exercise', before: 'Bulgarian split squat', after: 'Reverse lunge', date: null },
		{ label: 'Sets', before: '3 × 8 a side', after: '3 × 8 a side', date: null }
	],
	impactLines: ['Week of Mon 9 Nov: Quads −3 hard sets'],
	warnings: [],
	appliedVersion: null,
	supersededReason: null,
	...over
});

type Props = Partial<{
	card: ProposalCardView;
	layout: 'thread' | 'page';
	onaccept: () => void;
	onreject: () => void;
	onrevise: () => void;
	onretry: () => void;
	accepting: boolean;
	rejecting: boolean;
	failed: boolean;
	failedAccept: boolean;
	offline: boolean;
}>;

const decide = { onaccept: () => {}, onreject: () => {} };
const html = (props: Props = {}) =>
	render(ProposalCard, { props: { card: open(), layout: 'page', ...decide, ...props } }).body;

/** The opening tag of the element with this test id. */
const tagOf = (markup: string, testId: string) =>
	markup.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`))?.[0] ?? '';

/** The markup's words, its tags and comments left out. */
const words = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ');

describe('an open proposal', () => {
	it('shows what changes as one table, then Why and what it does to your weeks', () => {
		const markup = html();
		expect(markup).toContain('<table');
		expect(markup.match(/data-testid="diff-row"/g)).toHaveLength(2);
		expect(words(markup)).toMatch(/Why You said you dislike split squats\./);
		expect(words(markup)).toMatch(/What it does to your weeks Week of Mon 9 Nov: Quads −3/);
		// The page's heading is its own: the card adds none, and no box, eyebrow or badge.
		expect(markup).not.toMatch(/<h[1-6]/);
		expect(markup).not.toContain('Proposed change');
		expect(markup).not.toContain('<article');
	});

	it('says the heads-ups under their own label, as plain lines', () => {
		const markup = html({ card: open({ warnings: ['Heavy legs the day before sparring'] }) });
		expect(words(markup)).toContain('Heads-up Heavy legs the day before sparring');
	});

	it('decides with one amber Accept, described by ‘Nothing changes until you accept.’, and Not now', () => {
		const markup = html();
		const accept = tagOf(markup, 'proposal-accept');
		expect(accept).toContain('data-variant="primary"');
		expect(accept).toContain('data-size="lg"');
		expect(markup.match(/data-variant="primary"/g)).toHaveLength(1);
		const hint = accept.match(/aria-describedby="([^"]+)"/)?.[1];
		expect(markup).toContain(`id="${hint}" class="hint`);
		expect(words(markup)).toContain(NOTHING_CHANGES);
		const notNow = tagOf(markup, 'proposal-reject');
		expect(notNow).toContain('aria-haspopup="dialog"');
		expect(notNow).not.toContain('disabled');
		expect(markup).toMatch(/data-testid="proposal-reject"[^>]*>Not now</);
		// Reject and Ask for changes are no longer buttons beside Accept.
		expect(markup).not.toMatch(/>Reject</);
	});

	it('offers Ask for changes as a row while the screen can send it', () => {
		expect(tagOf(html({ onrevise: () => {} }), 'proposal-revise')).toMatch(/^<button/);
		expect(html()).not.toContain('data-testid="proposal-revise"');
	});

	it('while Accept is on its way, it is busy and Not now cannot be pressed', () => {
		const markup = html({ accepting: true });
		expect(tagOf(markup, 'proposal-accept')).toContain('aria-busy="true"');
		expect(tagOf(markup, 'proposal-reject')).toContain('disabled');
	});

	it('says an Accept that did not go through on one red line, and its button reads Try again', () => {
		const markup = html({ failed: true, onretry: () => {} });
		expect(markup).toContain('data-testid="proposal-failure"');
		expect(words(markup)).toContain(DID_NOT_SAVE);
		expect(markup).toMatch(/data-testid="proposal-retry"[^>]*>[\s\S]*?Try again/);
		expect(tagOf(markup, 'proposal-retry')).toContain('data-variant="primary"');
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(tagOf(markup, 'proposal-reject')).not.toContain('disabled');
	});

	it('keeps Accept after a Not now that did not go through: its Try again is a link on the red line', () => {
		const markup = html({ failed: true, failedAccept: false, onretry: () => {} });
		expect(tagOf(markup, 'proposal-failure')).toContain('role="alert"');
		expect(words(markup)).toContain(DID_NOT_SAVE);
		expect(tagOf(markup, 'proposal-retry')).toContain('class="text-link');
		expect(tagOf(markup, 'proposal-accept')).toContain('data-variant="primary"');
		expect(tagOf(markup, 'proposal-accept')).not.toContain('disabled');
	});

	it('describes Accept by a line that is there, after a Not now or an Accept that did not save', () => {
		for (const failedAccept of [false, true]) {
			for (const offline of [false, true]) {
				const markup = html({ failed: true, failedAccept, offline, onretry: () => {} });
				const described = [...markup.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);
				expect(described.length, `failedAccept ${failedAccept}`).toBeGreaterThan(0);
				for (const target of described) {
					expect(markup.match(new RegExp(`\\sid="${target}"`, 'g')), target).toHaveLength(1);
				}
			}
		}
	});

	it('describes Accept by exactly one line on the page and in the conversation, busy or not', () => {
		const states: Record<string, Props> = {
			idle: {},
			accepting: { accepting: true },
			offline: { offline: true },
			'a Not now that did not save': { failed: true, failedAccept: false, onretry: () => {} },
			'accepting again after a failure': {
				failed: true,
				failedAccept: true,
				accepting: true,
				onretry: () => {}
			}
		};
		for (const layout of ['page', 'thread'] as const) {
			for (const [state, props] of Object.entries(states)) {
				const markup = html({ layout, ...props });
				const target = tagOf(markup, 'proposal-accept').match(/aria-describedby="([^"]+)"/)?.[1];
				expect(target, `${layout}, ${state}`).toBeDefined();
				expect(
					markup.match(new RegExp(`\\sid="${target}"`, 'g')),
					`${layout}, ${state}`
				).toHaveLength(1);
			}
		}
	});

	it('offline, says why over Accept, and neither Accept nor Not now can be pressed', () => {
		const markup = html({ offline: true });
		expect(markup).toContain('data-testid="proposal-offline"');
		expect(words(markup)).toContain('You’re offline. Decide once you’re back online.');
		expect(tagOf(markup, 'proposal-accept')).toContain('disabled');
		expect(tagOf(markup, 'proposal-reject')).toContain('disabled');
	});

	it('names where it came from as a row', () => {
		const markup = html({
			card: open({ origin: { words: 'From your goal change', href: '/profile/goals' } })
		});
		const origin = tagOf(markup, 'proposal-origin');
		expect(origin).toMatch(/^<a/);
		expect(origin).toContain('href="/profile/goals"');
	});
});

describe('a review’s next cycle', () => {
	it('chooses its start in the review, over Not now, with no Accept', () => {
		const markup = html({
			card: open({ kind: 'next_cycle', chooseStart: true, reviewHref: '/progress/reviews/c-1' })
		});
		const choose = tagOf(markup, 'proposal-choose-start');
		expect(choose).toMatch(/^<a/);
		expect(choose).toContain('href="/progress/reviews/c-1"');
		expect(choose).toContain('data-variant="primary"');
		expect(words(markup)).toContain(CHOOSE_A_START);
		expect(words(markup)).toContain(CHOOSE_HINT);
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(markup).toContain('data-testid="proposal-reject"');
		// The table, and nothing of what an open coach proposal says under it.
		expect(markup).toContain('data-testid="diff-rows"');
		expect(markup).not.toContain('data-testid="proposal-why"');
	});
});

describe('a decided proposal', () => {
	/** The rows' and the summary's words, in order. */
	const rows = (markup: string) =>
		[
			...markup.matchAll(
				/<span class="title[^"]*">([^<]+)<|<span class="summary-words[^"]*">([^<]+)</g
			)
		].map((m) => m[1] ?? m[2]);

	it('applied: See it in your plan, then what it changed, closed, with its table inside', () => {
		const markup = html({ card: open({ status: 'applied', appliedVersion: 4 }) });
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(markup).not.toContain('data-testid="proposal-reject"');
		expect(rows(markup)).toEqual([SEE_IN_PLAN, 'What it changed']);
		expect(tagOf(markup, 'proposal-version')).toContain('href="/train/history/4"');
		const details = markup.match(/<details[^>]*>[\s\S]*<\/details>/)?.[0] ?? '';
		expect(details).not.toMatch(/<details[^>]* open/);
		expect(details).toContain('data-testid="diff-rows"');
		expect(details).toContain('data-testid="proposal-impact"');
		expect(details).toContain('data-testid="proposal-why"');
	});

	it('declined: what it would have changed', () => {
		expect(rows(html({ card: open({ status: 'rejected' }) }))).toEqual([
			'What it would have changed'
		]);
	});

	it('a next cycle waiting for its review: Open the review, then what it changes', () => {
		const markup = html({
			card: open({ kind: 'next_cycle', status: 'accepted', reviewHref: '/progress/reviews/c-1' })
		});
		expect(rows(markup)).toEqual([OPEN_THE_REVIEW, 'What it changes']);
		expect(tagOf(markup, 'proposal-review')).toContain('href="/progress/reviews/c-1"');
	});

	it('superseded, not a stale re-plan: only what it would have changed (no Ask for a new one)', () => {
		const markup = html({
			card: open({ status: 'superseded', supersededReason: 'program_changed' })
		});
		expect(rows(markup)).toEqual(['What it would have changed']);
		expect(markup).not.toContain('data-testid="proposal-again"');
	});
});

describe('the conversation’s card', () => {
	it('keeps its own markup when no layout is given', () => {
		const markup = render(ProposalCard, { props: { card: open(), ...decide } }).body;
		expect(markup).toContain('<article');
		expect(markup).toContain('Proposed change');
		expect(markup).toMatch(/data-testid="proposal-reject"[^>]*>[\s\S]*?Reject/);
		expect(markup).not.toContain('class="page');
	});
});
