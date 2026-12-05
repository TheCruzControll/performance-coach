/**
 * The words of a proposal's own page (/coach/proposals/<id>, Instrument v2, v2/19e): the line
 * under its title, the rows a decided proposal leads to, the foot an open one decides in, and each
 * row's weekday when its changes fall on more than one day. Pure, so the page's code
 * (ProposalCard's `page` layout and the route's Detail.svelte) and its unit test share them.
 */
import { parseIsoDate, weekdayOf } from '#lib/domain/calendar.ts';
import {
	NEXT_CYCLE_WAITS,
	OPEN_REVIEW,
	type CardLink,
	type CardState,
	type ProposalCardRow
} from '#lib/domain/coach/cards.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';

/** Propose again on a stale re-plan, as the page's row says it (Paper, "Superseded"). */
export const ASK_AGAIN = 'Ask for a new one';
/** The row's value while Propose again runs, and the card's status line. */
export const PREPARING_AGAIN = 'Preparing it again…';
/** Accept's description, visible over it on the page. */
export const NOTHING_CHANGES = 'Nothing changes until you accept.';
/** An Accept that did not go through, over the button that sends it again (Paper, "Did not save"). */
export const DID_NOT_SAVE =
	'That didn’t save, so nothing has changed. Trying again never applies it twice.';
/** A review's own next cycle: its start is chosen in the review (Paper, "From a review"). */
export const CHOOSE_A_START = 'Choose a start';
export const CHOOSE_HINT = 'You pick its start in the review. Nothing changes before that.';
export const SEE_IN_PLAN = 'See it in your plan';
export const OPEN_THE_REVIEW = 'Open the review';

/** The <details> a decided proposal keeps its changes in, by where it stands. */
export function changesWords(state: CardState['kind']): string {
	if (state === 'applied') return 'What it changed';
	if (state === 'waiting') return 'What it changes';
	return 'What it would have changed';
}

/**
 * Each row's weekday ('Wed'), by its place, when the rows fall on two or more days; else none, as
 * the day adds nothing when every change is on the same one. A row with no date (or one that is
 * not a calendar date) has none.
 */
export function rowDays(
	rows: readonly Pick<ProposalCardRow, 'date'>[]
): (string | null)[] | undefined {
	const dates = rows.map(({ date }) => (date && parseIsoDate(date) ? date : null));
	if (new Set(dates.filter((date) => date !== null)).size < 2) return undefined;
	return dates.map((date) => (date ? WEEKDAY_INFO[weekdayOf(date)].short : null));
}

/** The line under the page's title, and the review it ends with when it has one. */
export interface PageLine {
	words: string;
	link?: CardLink;
}

/**
 * What the line under the title says (spec 8.2): an open proposal's kind and the day it was
 * proposed, else where its decision left it. `proposedOn` and `decidedOn` are the load's days in
 * words ('Mon 9 Nov'); a decision made on the page has no day until the page's data is read
 * again, so its line has none until then.
 */
export function pageLine(
	state: CardState,
	kind: string,
	proposedOn: string | null,
	decidedOn: string | null
): PageLine {
	const on = decidedOn ? ` on ${decidedOn}` : '';
	switch (state.kind) {
		case 'proposed':
		case 'choose':
			return { words: proposedOn ? `${kind} · proposed ${proposedOn}` : kind };
		case 'applied':
			return {
				words:
					state.version === null
						? `Accepted${on}.`
						: `Accepted${on}. Your plan is now version ${state.version}.`
			};
		case 'waiting':
			return {
				words:
					state.words === NEXT_CYCLE_WAITS
						? `Accepted${on}. It waits for your cycle review.`
						: `Accepted${on}.`
			};
		case 'rejected':
			return {
				words: `Not now${decidedOn ? `, on ${decidedOn}` : ''}. Your plan stayed as it was.`
			};
		case 'superseded':
			return {
				// A reason that ends on 'since' (the card's own line goes on) is finished here.
				words: `This no longer applies. ${state.words.replace(/ since$/, ' since it was proposed')}.`,
				// After a full stop, 'open' starts a sentence: it says where it leads.
				...(state.link && {
					link: {
						words: state.link.words === OPEN_REVIEW ? OPEN_THE_REVIEW : state.link.words,
						href: state.link.href
					}
				})
			};
	}
}
