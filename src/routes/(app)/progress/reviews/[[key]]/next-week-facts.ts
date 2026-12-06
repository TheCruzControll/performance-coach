/**
 * What a weekly review says about next week besides the decision itself (spec v2/17, 6.5, 7.3 and
 * 7.5), composed on the server over the next-week view load.ts builds: no new analysis, only words.
 * Pure and server-side (progress-words.ts is the server's), so the review's facts list and the
 * decision's sheets take their strings from the data and format nothing.
 *
 * - `value` is the 'Next week' row's value when nothing is left to decide, and `rows` what follows
 *   it in the same list: a line, a link, or a change that could not be proposed. A decision to make (open, partly_past, deload) has no
 *   row: its section stands in its place (NextWeek), so `value` is null.
 * - `ask` is the coach's own row of a stale or late deload (7.5), which NextWeek draws under the
 *   facts and posts Propose again from.
 * - `keep` is the Keep sheet's title and lead, and `left` the line under the changes when some of
 *   them have passed.
 */
import { reviewLinkPreload } from '#lib/ui/analytics/review-link.ts';
import { ASK_AGAIN, PREPARING_AGAIN, SEE_IN_PLAN } from '#lib/ui/coach/proposal-page.ts';
import { countWords } from '../../progress-words.ts';
import type { NextWeekItemView, NextWeekView } from './load.ts';

/**
 * What follows the 'Next week' row, one list item each: a line the owner said or the rules say, a
 * row that opens a page (`href`, and `preload` 'off' for one into Reviews: loading it writes), or a
 * static row for a change that could not be proposed (a `subtitle` and no `href`).
 */
export type NextWeekRow =
	| { line: string; testId: 'review-next-words' }
	| {
			title: string;
			subtitle?: string;
			href?: string;
			preload?: 'off';
			testId: 'review-next-link' | 'review-next-not-proposed';
	  };

export interface NextWeekFact {
	state: NextWeekView['state'];
	/** The 'Next week' row's value; null while a decision stands in its place. */
	value: string | null;
	rows: NextWeekRow[];
	/** The coach's own row of a stale or late deload, which asks for it again; null on any other. */
	ask: { title: string; busy: string } | null;
	/** The Keep sheet's title and lead for the decision to make; null when there is none. */
	keep: { title: string; lead: string } | null;
	/** '2 of 3 changes are still ahead', under the changes of a week some of which have passed. */
	left: string | null;
}

const VALUES: Partial<Record<NextWeekView['state'], string>> = {
	no_ops: 'Stays as planned',
	rejected: 'Kept as planned',
	waiting: 'Being applied',
	superseded: 'Your plan changed since',
	all_past: 'Too late to change',
	late: 'Too late to change',
	boundary: 'A new block starts',
	no_program: 'No program yet',
	late_deload: 'Too late to deload',
	superseded_deload: 'Out of date'
};

const SUPERSEDED_LINE = 'Its changes were for your plan as it was, so none were applied.';

/** The Keep sheet's title and lead for a deload: nothing is made easier. */
export const KEEP_DELOAD = { title: 'Keep the plan?', lead: 'Next week is not made easier.' };

/** The changes still ahead: a passed one is not decided, so Keep does not name it. */
const ahead = (items: readonly NextWeekItemView[]) => items.filter((item) => !item.passed);

/**
 * Keep's lead (7.3): what stays as it is. One change names it, two name both, three or more count.
 * A change with no `before` (a session added) is 'not added'.
 */
export function keepLead(items: readonly NextWeekItemView[]): string {
	const stays = (item: NextWeekItemView) =>
		item.before === null ? `${item.label} is not added` : `${item.label} stays at ${item.before}`;
	const [a, b] = ahead(items);
	const n = ahead(items).length;
	if (n === 1) return `The change is not made. ${stays(a!)}`;
	if (n === 2) return `Neither change is made. ${stays(a!)} and ${stays(b!)}`;
	return `None of the ${countWords(n)} changes is made`;
}

/** '2 of 3 changes are still ahead' (digits, as the row values are). */
export function leftWords(items: readonly NextWeekItemView[]): string {
	const left = ahead(items).length;
	return `${left} of ${items.length} ${items.length === 1 ? 'change is' : 'changes are'} still ahead`;
}

/** The facts for a review's next week; null for a review written before M6, which has none. */
export function nextWeekFact(next: NextWeekView | null): NextWeekFact | null {
	if (!next) return null;
	const { state } = next;
	const deciding = state === 'open' || state === 'partly_past' || state === 'deload';
	const rows: NextWeekRow[] = [];
	const line = (text: string) => rows.push({ line: text, testId: 'review-next-words' });
	const link = (title: string, href: string) =>
		rows.push({ title, href, preload: reviewLinkPreload(href), testId: 'review-next-link' });
	let value: string | null = deciding ? null : (VALUES[state] ?? null);
	switch (state) {
		case 'applied':
			value = next.version == null ? 'Changed' : `Changed, version ${next.version}`;
			if (next.link) link(SEE_IN_PLAN, next.link.href);
			break;
		case 'rejected':
			if (next.note) line(`You said: “${next.note}”`);
			break;
		case 'superseded':
			line(SUPERSEDED_LINE);
			break;
		case 'all_past':
		case 'late':
			if (next.words) line(next.words);
			break;
		case 'boundary':
		case 'no_program':
			if (next.link)
				link(state === 'boundary' ? 'Open your cycle review' : 'Build my program', next.link.href);
			break;
	}
	for (const n of next.notProposed)
		rows.push({ title: n.label, subtitle: n.words, testId: 'review-next-not-proposed' });
	return {
		state,
		value,
		rows,
		ask:
			state === 'late_deload' || state === 'superseded_deload'
				? { title: ASK_AGAIN, busy: PREPARING_AGAIN }
				: null,
		keep:
			state === 'deload'
				? KEEP_DELOAD
				: state === 'open' || state === 'partly_past'
					? { title: 'Keep next week as planned?', lead: keepLead(next.items) }
					: null,
		left: state === 'partly_past' ? leftWords(next.items) : null
	};
}
