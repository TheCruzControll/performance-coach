/**
 * The words of a proposal's own page (proposal-page.ts, v2/19e): the line under its title in every
 * state of spec 8.2, the summary of a decided proposal's changes, and each row's weekday when the
 * rows fall on more than one day. And the conversation's card (v2/19f): the one sentence a decided
 * card says (spec 7.3), and its link to the page. At a desk (v2/19g), the word its row says.
 */
import { describe, expect, it } from 'vitest';
import { cardState, NEXT_CYCLE_WAITS, type ProposalCardView } from '#lib/domain/coach/cards.ts';
import {
	changesWords,
	NOT_NOW_KEPT,
	OPEN_THE_REVIEW,
	pageLine,
	proposalPage,
	ROW_DID_NOT_SAVE,
	rowDays,
	rowWord,
	threadLine
} from './proposal-page.ts';

const card = (over: Partial<ProposalCardView> = {}): ProposalCardView => ({
	id: 'p1',
	kind: 'program_adjustment',
	status: 'proposed',
	title: 'Reverse lunges instead of split squats',
	rationale: 'You said you dislike split squats.',
	rows: [],
	impactLines: [],
	warnings: [],
	appliedVersion: null,
	supersededReason: null,
	...over
});

const lineOf = (over: Partial<ProposalCardView>, decidedOn: string | null = 'Tue 10 Nov') =>
	pageLine(cardState(card(over)), 'Program change', 'Mon 9 Nov', decidedOn);

describe('the line under the title', () => {
	it('open, or a next cycle to start: its kind and the day it was proposed', () => {
		expect(lineOf({}).words).toBe('Program change · proposed Mon 9 Nov');
		const choose = { chooseStart: true as const, reviewHref: '/progress/reviews/c-1' };
		expect(lineOf(choose).words).toBe('Program change · proposed Mon 9 Nov');
		expect(pageLine(cardState(card()), 'Re-plan', null, null).words).toBe('Re-plan');
	});

	it('applied: the day and the version, or the day alone for a change with no version', () => {
		expect(lineOf({ status: 'applied', appliedVersion: 4 }).words).toBe(
			'Accepted on Tue 10 Nov. Your plan is now version 4.'
		);
		expect(lineOf({ status: 'applied' }).words).toBe('Accepted on Tue 10 Nov.');
	});

	it('accepted: a next cycle waits for its review', () => {
		const waiting = { kind: 'next_cycle', status: 'accepted' as const };
		expect(cardState(card(waiting))).toMatchObject({ words: NEXT_CYCLE_WAITS });
		expect(lineOf(waiting).words).toBe('Accepted on Tue 10 Nov. It waits for your cycle review.');
		expect(lineOf({ status: 'accepted' }).words).toBe('Accepted on Tue 10 Nov.');
	});

	it('declined, in the words of Not now', () => {
		expect(lineOf({ status: 'rejected' }).words).toBe(
			'Not now, on Tue 10 Nov. Your plan stayed as it was.'
		);
	});

	it('decided on the page, before its day is read again: no day', () => {
		expect(lineOf({ status: 'applied', appliedVersion: 2 }, null).words).toBe(
			'Accepted. Your plan is now version 2.'
		);
		expect(lineOf({ status: 'rejected' }, null).words).toBe('Not now. Your plan stayed as it was.');
	});

	it('superseded: that it no longer applies and why, ending with the review that took it over', () => {
		expect(lineOf({ status: 'superseded', supersededReason: 'program_changed' })).toEqual({
			words: 'This no longer applies. The program changed since it was proposed.'
		});
		// The card's own label stops at 'since', to go on; the page finishes the sentence.
		expect(lineOf({ status: 'superseded', supersededReason: 'profile_changed' })).toEqual({
			words: 'This no longer applies. Your profile changed since it was proposed.'
		});
		const refreshed = lineOf({
			status: 'superseded',
			supersededReason: 'review_refreshed',
			reviewHref: '/progress/reviews/w-2026-11-02'
		});
		expect(refreshed).toEqual({
			words: 'This no longer applies. Replaced by a refreshed review.',
			link: { words: OPEN_THE_REVIEW, href: '/progress/reviews/w-2026-11-02' }
		});
		const passed = lineOf({
			status: 'superseded',
			supersededReason: 'sessions_passed',
			reviewHref: '/progress/reviews/w-2026-11-02'
		});
		expect(passed.link?.words).toBe('Finish in your weekly review');
	});
});

describe('the summary of a decided proposal’s changes', () => {
	it('says what it changed, changes, or would have changed', () => {
		expect(changesWords('applied')).toBe('What it changed');
		expect(changesWords('waiting')).toBe('What it changes');
		expect(changesWords('rejected')).toBe('What it would have changed');
		expect(changesWords('superseded')).toBe('What it would have changed');
	});
});

describe('each row’s weekday', () => {
	const row = (date: string | null) => ({ date });

	it('under each label when the rows fall on two or more days', () => {
		// 2026-11-11 is a Wednesday, 2026-11-13 a Friday.
		expect(rowDays([row('2026-11-11'), row('2026-11-13'), row(null)])).toEqual([
			'Wed',
			'Fri',
			null
		]);
	});

	it('none when every row is on one day, or none has a day', () => {
		expect(rowDays([row('2026-11-11'), row('2026-11-11')])).toBeUndefined();
		expect(rowDays([row(null), row(null)])).toBeUndefined();
		expect(rowDays([])).toBeUndefined();
	});

	it('none for a date that is not a calendar day, which never throws', () => {
		expect(rowDays([row('2026-02-30'), row('soon'), row('2026-11-11')])).toBeUndefined();
	});
});

describe('the one sentence a decided card in the conversation says', () => {
	const said = (over: Partial<ProposalCardView>) => threadLine(cardState(card(over)));

	it('applied: Done, and the version, or Done alone for a change with no version', () => {
		expect(said({ status: 'applied', appliedVersion: 4 })).toEqual({
			words: 'Done. Applied as version 4.',
			quiet: false
		});
		expect(said({ status: 'applied' }).words).toBe('Done. Applied.');
	});

	it('accepted: a next cycle waits for its review', () => {
		expect(said({ kind: 'next_cycle', status: 'accepted' }).words).toBe(
			'Accepted. Waits for your cycle review.'
		);
		expect(said({ status: 'accepted' }).words).toBe('Accepted.');
	});

	it('declined, quietly, in the words of Not now', () => {
		expect(said({ status: 'rejected' })).toEqual({ words: NOT_NOW_KEPT, quiet: true });
		expect(NOT_NOW_KEPT).toBe('Not now. Your plan stays as it is.');
	});

	it('superseded, quietly, as the page says it, with the review that took it over', () => {
		expect(said({ status: 'superseded', supersededReason: 'program_changed' })).toEqual({
			words: 'This no longer applies. The program changed since it was proposed.',
			quiet: true
		});
		expect(said({ status: 'superseded', supersededReason: 'revised' }).words).toBe(
			'This no longer applies. Replaced by a revised proposal.'
		);
		const passed = said({
			status: 'superseded',
			supersededReason: 'sessions_passed',
			reviewHref: '/progress/reviews/w-2026-11-02'
		});
		expect(passed.link).toEqual({
			words: 'Finish in your weekly review',
			href: '/progress/reviews/w-2026-11-02'
		});
	});

	it('says nothing for a card still open', () => {
		expect(said({}).words).toBe('');
	});
});

describe('the card’s page, from the conversation', () => {
	it('names the conversation as where it was opened from, so its back link leads there', () => {
		expect(proposalPage('5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f')).toBe(
			'/coach/proposals/5d1c3a8e-2b4f-4c6d-8e9f-0a1b2c3d4e5f?from=chat'
		);
	});
});

describe('the word a proposal’s row says at a desk (v2/19g)', () => {
	const word = (over: Partial<ProposalCardView>) => rowWord(cardState(card(over)).kind);

	it('says Proposal while it can be decided, a review’s next cycle included', () => {
		expect(word({})).toBe('Proposal');
		expect(word({ chooseStart: true, reviewHref: '/progress/reviews/c-1' })).toBe('Proposal');
	});

	it('says Accepted once applied or waiting for its review', () => {
		expect(word({ status: 'applied', appliedVersion: 4 })).toBe('Accepted');
		expect(word({ status: 'applied' })).toBe('Accepted');
		expect(word({ kind: 'next_cycle', status: 'accepted' })).toBe('Accepted');
	});

	it('says Not now for a rejection, and Superseded for one that no longer applies', () => {
		expect(word({ status: 'rejected' })).toBe('Not now');
		expect(word({ status: 'superseded', supersededReason: 'revised' })).toBe('Superseded');
		expect(word({ status: 'superseded', supersededReason: 'program_changed' })).toBe('Superseded');
	});

	it('says Didn’t save while the last decision on an open one did not go through', () => {
		const failed = (over: Partial<ProposalCardView>) => rowWord(cardState(card(over)).kind, true);
		expect(failed({})).toBe(ROW_DID_NOT_SAVE);
		expect(ROW_DID_NOT_SAVE).toBe('Didn’t save');
		expect(failed({ chooseStart: true, reviewHref: '/progress/reviews/c-1' })).toBe(
			ROW_DID_NOT_SAVE
		);
		// Decided since (the same decision, sent again, went through): where it stands.
		expect(failed({ status: 'applied', appliedVersion: 4 })).toBe('Accepted');
		expect(failed({ status: 'rejected' })).toBe('Not now');
	});
});
