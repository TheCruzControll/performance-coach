/**
 * The card in the conversation (ProposalCard's `thread` layout, v2/19f, spec 7.1–7.3) as the
 * server renders it: open, its hidden title, its rows as one table, the heads-ups, a row to its
 * page, then one Accept (amber only for the newest open proposal) and Not now; Accept that did not
 * save, offline and busy; a review's next cycle; and each decided state as one sentence and the row
 * it leads to, with nothing left to decide.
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
	NOT_NOW_KEPT,
	SEE_IN_PLAN,
	SEE_WHY,
	WHY_ROW
} from './proposal-page.ts';

const ID = '5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f';
const PAGE = `/coach/proposals/${ID}?from=chat`;

const open = (over: Partial<ProposalCardView> = {}): ProposalCardView => ({
	id: ID,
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
	primary: boolean;
	onaccept: () => void;
	onreject: () => void;
	onretry: () => void;
	onproposeagain: () => void;
	accepting: boolean;
	rejecting: boolean;
	failed: boolean;
	failedAccept: boolean;
	offline: boolean;
}>;

const decide = { onaccept: () => {}, onreject: () => {} };
const html = (props: Props = {}) =>
	render(ProposalCard, { props: { card: open(), ...decide, ...props } }).body;

/** The opening tag of the element with this test id. */
const tagOf = (markup: string, testId: string) =>
	markup.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`))?.[0] ?? '';

/** The markup's words, its tags and comments left out. */
const words = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

/** The words a sighted owner sees: every visually hidden element left out. */
const drawn = (markup: string) =>
	words(markup.replace(/<(\w+) [^>]*class="visually-hidden[^"]*"[^>]*>[\s\S]*?<\/\1>/g, ''));

describe('an open proposal in the conversation', () => {
	it('is named by its title, which is not drawn: the coach’s sentence before it says it', () => {
		const markup = html();
		const article = tagOf(markup, 'proposal-card');
		expect(article).toMatch(/^<article/);
		const named = article.match(/aria-labelledby="([^"]+)"/)?.[1];
		expect(markup).toMatch(
			new RegExp(`<h3 id="${named}" class="visually-hidden[^"]*">Reverse lunges instead`)
		);
		expect(drawn(markup)).not.toContain('Reverse lunges instead of split squats');
	});

	it('says what changes as one table, and none of the old card’s sections or marks', () => {
		const markup = html();
		expect(markup).toContain('<table');
		expect(markup.match(/data-testid="diff-row"/g)).toHaveLength(2);
		// The thread's table: its header row 24 px down, its last row's hairline kept.
		expect(tagOf(markup, 'diff-rows')).toContain('data-layout="thread"');
		expect(words(markup)).not.toMatch(/Proposed change|What changes|Impact|Why You said/);
		expect(markup).not.toContain('data-testid="proposal-why"');
		expect(markup).not.toContain('<svg class="icon icon-sparkle');
	});

	it('leads to its page for Why and what stays the same, saying it came from the conversation', () => {
		const markup = html();
		const why = tagOf(markup, 'proposal-why-link');
		expect(why).toMatch(/^<a/);
		expect(why).toContain(`href="${PAGE}"`);
		expect(words(markup)).toContain(WHY_ROW);
	});

	it('says each heads-up as a plain line', () => {
		const markup = html({ card: open({ warnings: ['Heavy legs the day before sparring'] }) });
		expect(markup).toMatch(/<p class="warning[^"]*">Heavy legs the day before sparring<\/p>/);
	});

	it('names where it came from as a row', () => {
		const markup = html({
			card: open({ origin: { words: 'From your goal change', href: '/profile/goals' } })
		});
		expect(tagOf(markup, 'proposal-origin')).toMatch(/^<a[^>]*href="\/profile\/goals"/);
	});

	it('decides with one amber Accept, described by ‘Nothing changes until you accept.’, read and not drawn', () => {
		const markup = html();
		const accept = tagOf(markup, 'proposal-accept');
		expect(accept).toContain('data-variant="primary"');
		expect(accept).toContain('data-size="lg"');
		expect(markup.match(/data-variant="primary"/g)).toHaveLength(1);
		const hint = accept.match(/aria-describedby="([^"]+)"/)?.[1];
		expect(markup).toContain(`<p id="${hint}" class="visually-hidden`);
		expect(words(markup)).toContain(NOTHING_CHANGES);
		expect(drawn(markup)).not.toContain(NOTHING_CHANGES);
	});

	it('offers Not now as a text button that opens a sheet, and no Reject or Ask for changes', () => {
		const markup = html();
		const notNow = tagOf(markup, 'proposal-reject');
		expect(notNow).toMatch(/^<button[^>]*class="text-link/);
		expect(notNow).toContain('aria-haspopup="dialog"');
		expect(notNow).not.toContain('disabled');
		expect(markup).toMatch(/data-testid="proposal-reject"[^>]*>Not now</);
		expect(markup).not.toMatch(/>Reject</);
		expect(markup).not.toContain('data-testid="proposal-revise"');
	});

	it('an older open proposal’s Accept is quiet, and still accepts', () => {
		const markup = html({ primary: false });
		const accept = tagOf(markup, 'proposal-accept');
		expect(accept).toContain('data-variant="secondary"');
		expect(accept).not.toContain('disabled');
		expect(markup).not.toContain('data-variant="primary"');
	});

	it('while Accept is on its way, it is busy and Not now cannot be pressed', () => {
		const markup = html({ accepting: true });
		expect(tagOf(markup, 'proposal-accept')).toContain('aria-busy="true"');
		expect(tagOf(markup, 'proposal-reject')).toContain('disabled');
		expect(words(markup)).toContain('Accepting…');
	});

	it('says an Accept that did not save on one red line over Accept, whose button reads Try again', () => {
		const markup = html({ failed: true, onretry: () => {} });
		expect(tagOf(markup, 'proposal-failure')).toContain('role="alert"');
		expect(drawn(markup)).toContain(DID_NOT_SAVE);
		expect(markup).not.toContain('data-testid="proposal-accept"');
		const retry = tagOf(markup, 'proposal-retry');
		expect(retry).toContain('data-variant="primary"');
		expect(markup).toMatch(/data-testid="proposal-retry"[^>]*>[\s\S]*?Try again/);
		expect(markup.indexOf('data-testid="proposal-failure"')).toBeLessThan(
			markup.indexOf('data-testid="proposal-retry"')
		);
		expect(tagOf(markup, 'proposal-reject')).not.toContain('disabled');
		// The old notice and its title are gone.
		expect(words(markup)).not.toContain('Couldn’t save');
	});

	it('keeps Accept after a Not now that did not save: its Try again is a link on the red line', () => {
		const markup = html({ failed: true, failedAccept: false, onretry: () => {} });
		expect(tagOf(markup, 'proposal-retry')).toContain('class="text-link');
		expect(tagOf(markup, 'proposal-accept')).not.toContain('disabled');
	});

	it('offline, says why over Accept, and neither Accept nor Not now can be pressed', () => {
		const markup = html({ offline: true });
		const line = tagOf(markup, 'proposal-offline');
		expect(line).not.toContain('visually-hidden');
		expect(drawn(markup)).toContain('You’re offline. Decide once you’re back online.');
		const hint = line.match(/id="([^"]+)"/)?.[1];
		expect(tagOf(markup, 'proposal-accept')).toContain(`aria-describedby="${hint}"`);
		expect(tagOf(markup, 'proposal-accept')).toContain('disabled');
		expect(tagOf(markup, 'proposal-reject')).toContain('disabled');
	});
});

describe('a review’s next cycle in the conversation', () => {
	it('chooses its start in the review over Not now, saying so, with no Accept and no row to Why', () => {
		const markup = html({
			card: open({ kind: 'next_cycle', chooseStart: true, reviewHref: '/progress/reviews/c-1' })
		});
		expect(drawn(markup)).toContain(CHOOSE_HINT);
		const choose = tagOf(markup, 'proposal-choose-start');
		expect(choose).toMatch(/^<a[^>]*href="\/progress\/reviews\/c-1"/);
		expect(choose).toContain('data-variant="primary"');
		expect(words(markup)).toContain(CHOOSE_A_START);
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(markup).toContain('data-testid="proposal-reject"');
		expect(markup).not.toContain('data-testid="proposal-why-link"');
	});
});

describe('a decided proposal in the conversation', () => {
	/** The decided card's sentence, its rows' words, and that nothing is left to decide. */
	function outcome(over: Partial<ProposalCardView>, props: Props = {}) {
		const markup = html({ card: open(over), ...props });
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(markup).not.toContain('data-testid="proposal-reject"');
		expect(markup).not.toContain('data-testid="diff-rows"');
		expect(markup).not.toContain('data-testid="proposal-why-link"');
		const state = markup.match(/data-testid="proposal-state"[\s\S]*$/)?.[0] ?? '';
		const said = state.match(/<p class="said[^"]*"[^>]*>([\s\S]*?)<\/p>/);
		return {
			markup,
			sentence: words(said?.[1] ?? ''),
			sentenceTag: said?.[0].match(/^<p[^>]*>/)?.[0] ?? '',
			rows: [...markup.matchAll(/<span class="title[^"]*">([^<]+)</g)].map((m) => m[1])
		};
	}

	it('applied: Done and its version, in the text colour, focusable, then See it in your plan', () => {
		const { markup, sentence, sentenceTag, rows } = outcome({
			status: 'applied',
			appliedVersion: 4
		});
		expect(sentence).toBe('Done. Applied as version 4.');
		expect(sentenceTag).toContain('tabindex="-1"');
		expect(sentenceTag).not.toContain('data-quiet');
		expect(rows).toEqual([SEE_IN_PLAN]);
		expect(tagOf(markup, 'proposal-version')).toContain('href="/train/history/4"');
		// The status line keeps its words.
		expect(words(markup)).toContain('Reverse lunges instead of split squats: Applied as version 4');
	});

	it('applied with no version (a profile change): Done, and its page for why', () => {
		const { markup, sentence, rows } = outcome({ status: 'applied' });
		expect(sentence).toBe('Done. Applied.');
		expect(rows).toEqual([SEE_WHY]);
		expect(tagOf(markup, 'proposal-see-why')).toContain(`href="${PAGE}"`);
	});

	it('a next cycle accepted: it waits for its review, which it opens', () => {
		const { markup, sentence, rows } = outcome({
			kind: 'next_cycle',
			status: 'accepted',
			reviewHref: '/progress/reviews/c-1'
		});
		expect(sentence).toBe('Accepted. Waits for your cycle review.');
		expect(rows).toEqual(['Open the review', SEE_WHY]);
		expect(tagOf(markup, 'proposal-review')).toContain('href="/progress/reviews/c-1"');
	});

	it('declined: Not now, quietly, and its page, which keeps its Why', () => {
		const { markup, sentence, sentenceTag, rows } = outcome({ status: 'rejected' });
		expect(sentence).toBe(NOT_NOW_KEPT);
		expect(sentenceTag).toContain('data-quiet');
		expect(rows).toEqual([SEE_WHY]);
		expect(tagOf(markup, 'proposal-see-why')).toContain(`href="${PAGE}"`);
	});

	it('superseded since it was proposed: that it no longer applies, and See why, never applied', () => {
		const { markup, sentence, rows } = outcome(
			{ status: 'superseded', supersededReason: 'program_changed' },
			{ onproposeagain: () => {} }
		);
		expect(sentence).toBe('This no longer applies. The program changed since it was proposed.');
		expect(words(markup.match(/data-testid="proposal-superseded-reason"[^>]*>[^<]*/)![0])).toMatch(
			/The program changed since it was proposed\.$/
		);
		expect(rows).toEqual([SEE_WHY]);
	});

	it('a stale re-plan offers Propose again on its page, not in the conversation', () => {
		const { markup } = outcome(
			{
				kind: 'replan',
				status: 'superseded',
				supersededReason: 'profile_changed',
				proposeAgain: true
			},
			{ onproposeagain: () => {} }
		);
		expect(markup).not.toContain('data-testid="proposal-propose-again"');
		expect(tagOf(markup, 'proposal-see-why')).toContain(`href="${PAGE}"`);
	});

	it('revised: replaced by the revision that follows it', () => {
		expect(outcome({ status: 'superseded', supersededReason: 'revised' }).sentence).toBe(
			'This no longer applies. Replaced by a revised proposal.'
		);
	});

	it('superseded by a review: ends with the review as a strong link', () => {
		const { markup, sentence } = outcome({
			status: 'superseded',
			supersededReason: 'sessions_passed',
			reviewHref: '/progress/reviews/w-2026-11-02'
		});
		expect(sentence).toBe(
			'This no longer applies. Some sessions have passed. Finish in your weekly review'
		);
		const link = tagOf(markup, 'proposal-review');
		expect(link).toMatch(/^<a class="text-link[^"]*" data-strong/);
		expect(link).toContain('href="/progress/reviews/w-2026-11-02"');
	});
});
