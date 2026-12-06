/**
 * What a block review says about the next block once there is nothing left to decide (spec v2/17,
 * 8.4), composed on the server over the next-block view next-cycle-data.ts builds: no new analysis,
 * only words, as next-week-facts.ts is for a week. Pure and server-side, so the review's facts list
 * takes its strings from the data and formats nothing.
 *
 * - `value` is the 'Next block' row's value ('Planned, version 3', 'Not planned', 'Out of date'), and
 *   `rows` what follows it in the same list: the link to the plan, or a line saying why.
 * - A next block still to decide (open) has no row: the card stands in its place until v2/17g.
 */
import { reviewLinkPreload } from '#lib/ui/analytics/review-link.ts';
import { SEE_IN_PLAN } from '#lib/ui/coach/proposal-page.ts';
import type { NextCycleView } from './next-cycle-data.ts';
import { nextBlockValue } from './review-words.ts';

/**
 * What follows the 'Next block' row, one list item each: a line saying why the block was not planned,
 * or the row that opens the plan (`preload` 'off' for one into Reviews, as the facts' other links).
 */
export type NextBlockRow =
	| { line: string; testId: 'next-cycle-words' }
	| { title: string; href: string; preload?: 'off'; testId: 'next-cycle-link' };

export interface NextBlockFact {
	state: NextCycleView['state'];
	/** The 'Next block' row's value; null while a decision stands in its place. */
	value: string | null;
	rows: NextBlockRow[];
}

/**
 * The facts for a block review's next block; null for a review written before M6, or with no next
 * block to decide or show. `version` is the one its decision planned, when it did.
 */
export function nextBlockFact(
	next: NextCycleView | null,
	version: number | null
): NextBlockFact | null {
	if (!next) return null;
	const { state } = next;
	const rows: NextBlockRow[] = [];
	if (state === 'applied') {
		// The version's page when it has one, else the whole plan the next block's view links to.
		const href = version === null ? next.link?.href : `/train/history/${version}`;
		if (href)
			rows.push({
				title: SEE_IN_PLAN,
				href,
				preload: reviewLinkPreload(href),
				testId: 'next-cycle-link'
			});
	} else if (state !== 'open' && next.words)
		rows.push({ line: next.words, testId: 'next-cycle-words' });
	return { state, value: nextBlockValue(state, version), rows };
}
