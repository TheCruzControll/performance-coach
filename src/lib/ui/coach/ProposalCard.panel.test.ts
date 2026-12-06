/**
 * A proposal at a desk (v2/19g, spec 9.2) as the server renders it:
 * - the conversation's card given `onopen` is also one row, a button that opens a dialog, its
 *   title then 'Proposal' or where it stands; the card stays in the page beside it (CSS draws one
 *   of the two), and its status line sits beside both, so it is heard at every width; a decision
 *   that did not go through makes the row say 'Didn’t save', with one alert of its own beside it
 *   (drawn only where the row is), whose words name the proposal;
 * - the panel's body (`layout="panel"`): named by the panel, with no heading of its own; 'Nothing
 *   changes until you accept.' drawn first, as Accept's description until the line over Accept
 *   says something of its own; the rows, the heads-ups, Why; Accept, amber only for the newest
 *   open proposal (`primary`), and Not now; opened on a decision that did not go through, its red
 *   line is Try again's description, not an alert again; decided, the conversation's sentence and
 *   its row.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
import ProposalCard from './ProposalCard.svelte';
import {
	DID_NOT_SAVE,
	NOTHING_CHANGES,
	ROW_DID_NOT_SAVE,
	SEE_IN_PLAN,
	WHY_ROW
} from './proposal-page.ts';

const ID = '5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f';
const TITLE = 'Reverse lunges instead of split squats';

const open = (over: Partial<ProposalCardView> = {}): ProposalCardView => ({
	id: ID,
	kind: 'program_adjustment',
	status: 'proposed',
	title: TITLE,
	rationale: 'You said you dislike split squats.',
	rows: [
		{ label: 'Exercise', before: 'Bulgarian split squat', after: 'Reverse lunge', date: null }
	],
	impactLines: [],
	warnings: [],
	appliedVersion: null,
	supersededReason: null,
	...over
});

type Props = Partial<{
	card: ProposalCardView;
	layout: 'thread' | 'panel';
	onopen: () => void;
	panelShows: 'this' | 'another';
	primary: boolean;
	accepting: boolean;
	failed: boolean;
	failedAccept: boolean;
	offline: boolean;
	onretry: () => void;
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

/** The words of the row that stands for the card at a desk. */
const rowWords = (markup: string) =>
	words(markup.match(/<button[^>]*data-testid="proposal-row"[\s\S]*?<\/button>/)?.[0] ?? '');

describe('the conversation’s card at a desk', () => {
	it('is also one row that opens a dialog: its title, then Proposal', () => {
		const markup = html({ onopen: () => {} });
		const row = tagOf(markup, 'proposal-row');
		expect(row).toMatch(/^<button[^>]*type="button"/);
		expect(row).toContain('aria-haspopup="dialog"');
		expect(rowWords(markup)).toBe(`${TITLE} Proposal`);
		// A space between the title and the word, so the button's name has one too.
		expect(markup).toMatch(/<\/span> <span class="row-word/);
	});

	it('keeps the card in the page beside it, and its status line beside both', () => {
		const markup = html({ onopen: () => {}, card: open({ status: 'applied', appliedVersion: 4 }) });
		expect(tagOf(markup, 'proposal-card')).toMatch(/^<article/);
		const article = markup.match(/<article[\s\S]*?<\/article>/)?.[0] ?? '';
		expect(article).not.toContain('role="status"');
		const after = markup.slice(markup.indexOf('</article>'));
		const status = after.match(/<p[^>]*role="status"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? '';
		expect(words(status)).toBe(`${TITLE}: Applied as version 4`);
	});

	it('says where a decided proposal stands on its row', () => {
		const row = (over: Partial<ProposalCardView>) =>
			rowWords(html({ onopen: () => {}, card: open(over) }));
		expect(row({ status: 'applied', appliedVersion: 4 })).toBe(`${TITLE} Accepted`);
		expect(row({ status: 'rejected' })).toBe(`${TITLE} Not now`);
		expect(row({ status: 'superseded', supersededReason: 'revised' })).toBe(`${TITLE} Superseded`);
	});

	it('draws no row where nothing opens it (the card alone, as on /design)', () => {
		expect(html()).not.toContain('data-testid="proposal-row"');
	});

	it('a decision that did not go through: the row says Didn’t save, and one alert beside it names it', () => {
		const markup = html({ onopen: () => {}, failed: true, onretry: () => {} });
		expect(rowWords(markup)).toBe(`${TITLE} ${ROW_DID_NOT_SAVE}`);
		expect(markup).toMatch(/<span class="row-word[^"]*" data-failed="true">/);
		const alert = markup.match(
			/<p class="visually-hidden row-alert[^"]*" role="alert" data-testid="proposal-row-failure">([\s\S]*?)<\/p>/
		);
		expect(words(alert?.[1] ?? '')).toBe(`${TITLE}: ${DID_NOT_SAVE}`);
		// Outside the card, which has its own red line: CSS draws the one or the other.
		expect(markup.indexOf('data-testid="proposal-row-failure"')).toBeLessThan(
			markup.indexOf('<article')
		);
		expect(markup.match(/data-testid="proposal-row-failure"/g)).toHaveLength(1);
		expect(markup.match(/data-testid="proposal-failure"/g)).toHaveLength(1);
	});

	it('says nothing of a failure while nothing failed, or while the decision is sent again', () => {
		for (const props of [{}, { failed: true, accepting: true }] satisfies Props[]) {
			const markup = html({ onopen: () => {}, ...props });
			expect(rowWords(markup)).toBe(`${TITLE} Proposal`);
			expect(markup).not.toContain('data-testid="proposal-row-failure"');
			expect(markup).not.toContain('data-failed');
		}
	});
});

describe('the panel’s body', () => {
	it('has no heading of its own, nor a row: the panel’s title names it', () => {
		const markup = html({ layout: 'panel' });
		expect(tagOf(markup, 'proposal-card')).toMatch(/^<div class="proposal in-panel/);
		expect(markup).not.toMatch(/<h\d/);
		expect(markup).not.toContain('data-testid="proposal-row"');
	});

	it('draws ‘Nothing changes until you accept.’ first, as Accept’s description', () => {
		const markup = html({ layout: 'panel' });
		const lead = markup.match(/<p id="([^"]+)" class="lead[^"]*">([^<]*)<\/p>/);
		expect(lead?.[2]).toBe(NOTHING_CHANGES);
		expect(tagOf(markup, 'proposal-accept')).toContain(`aria-describedby="${lead?.[1]}"`);
		// Said once: not again as a hidden line over Accept.
		expect(words(markup).split(NOTHING_CHANGES)).toHaveLength(2);
		expect(markup.indexOf('class="lead')).toBeLessThan(markup.indexOf('data-testid="diff-rows"'));
	});

	it('shows what the conversation’s card shows, with one amber Accept and Not now', () => {
		const markup = html({
			layout: 'panel',
			card: open({ warnings: ['Heavy legs before sparring'] })
		});
		expect(markup.match(/data-testid="diff-row"/g)).toHaveLength(1);
		expect(tagOf(markup, 'diff-rows')).toContain('data-layout="thread"');
		expect(markup).toMatch(/<p class="warning[^"]*">Heavy legs before sparring<\/p>/);
		expect(words(markup)).toContain(WHY_ROW);
		expect(tagOf(markup, 'proposal-accept')).toContain('data-variant="primary"');
		expect(tagOf(markup, 'proposal-reject')).toContain('aria-haspopup="dialog"');
	});

	it('its Accept is quiet for an older open proposal, by the card’s rule', () => {
		const markup = html({ layout: 'panel', primary: false });
		expect(tagOf(markup, 'proposal-accept')).toContain('data-variant="secondary"');
	});

	it('opened on an Accept that did not save: the red line describes the button, which reads Try again', () => {
		const markup = html({ layout: 'panel', failed: true, onretry: () => {} });
		const failure = tagOf(markup, 'proposal-failure');
		// Its row said it as it happened, and focus starts on Try again, which this line describes:
		// it is not said again as an alert (one that fails with the panel open is, in the browser).
		expect(failure).not.toContain('role="alert"');
		expect(words(markup)).toContain(DID_NOT_SAVE);
		const hint = failure.match(/id="([^"]+)"/)?.[1];
		expect(tagOf(markup, 'proposal-retry')).toContain(`aria-describedby="${hint}"`);
		// The lead stays drawn, without the id the red line has now.
		expect(markup).toMatch(/<p class="lead[^"]*">/);
		expect(markup.match(new RegExp(`id="${hint}"`, 'g'))).toHaveLength(1);
	});

	it('offline: says why over Accept, which it describes', () => {
		const markup = html({ layout: 'panel', offline: true });
		const line = tagOf(markup, 'proposal-offline');
		const hint = line.match(/id="([^"]+)"/)?.[1];
		expect(tagOf(markup, 'proposal-accept')).toContain(`aria-describedby="${hint}"`);
		expect(tagOf(markup, 'proposal-accept')).toContain('disabled');
	});

	it('decided: the conversation’s sentence, focusable, and its row; nothing left to decide', () => {
		const markup = html({ layout: 'panel', card: open({ status: 'applied', appliedVersion: 4 }) });
		const said = markup.match(/(<p class="said[^"]*"[^>]*>)([\s\S]*?)<\/p>/);
		expect(said?.[1]).toContain('tabindex="-1"');
		expect(words(said?.[2] ?? '')).toBe('Done. Applied as version 4.');
		expect(words(markup)).toContain(SEE_IN_PLAN);
		expect(markup).not.toContain('class="lead');
		expect(markup).not.toContain('data-testid="proposal-accept"');
		expect(markup).not.toContain('data-testid="diff-rows"');
	});
});
