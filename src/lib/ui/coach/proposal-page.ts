/**
 * The words of a proposal's own page (/coach/proposals/<id>, Instrument v2, v2/19e): the line
 * under its title, the rows a decided proposal leads to, the foot an open one decides in, and each
 * row's weekday when its changes fall on more than one day. And the card in the conversation's
 * (v2/19f): its row to the page, and the one sentence a decided card says; at a desk (v2/19g) the
 * word after its title on the row that opens it. Pure, so the card's code (ProposalCard, every
 * layout), the route's Detail.svelte and their unit tests share them.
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
/** The card's row in the conversation to its page, where Why and the impact are (spec 7.1). */
export const WHY_ROW = 'Why, and what stays the same';
/** A decided card's row to its page, where its Why is kept (spec 7.3). */
export const SEE_WHY = 'See why';
/** A rejection, in the conversation (Q10). */
export const NOT_NOW_KEPT = 'Not now. Your plan stays as it is.';

/** A decision that did not go through, on the row that stands for the card at a desk. */
export const ROW_DID_NOT_SAVE = 'Didn’t save';

/**
 * What a proposal's row in the conversation says after its title at a desk (v2/19g, spec 9.2):
 * 'Proposal' while it can be decided, or 'Didn’t save' when the last decision on it did not go
 * through (`failed`: the card that says so is not drawn there), else where it stands, in a word.
 */
export function rowWord(state: CardState['kind'], failed = false): string {
	if (state === 'proposed' || state === 'choose') return failed ? ROW_DID_NOT_SAVE : 'Proposal';
	if (state === 'applied' || state === 'waiting') return 'Accepted';
	if (state === 'rejected') return 'Not now';
	return 'Superseded';
}

/** The card's page, opened from the conversation: its back link leads there (D21). */
export const proposalPage = (id: string) => `/coach/proposals/${encodeURIComponent(id)}?from=chat`;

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
			return superseded(state);
	}
}

/** That a superseded proposal no longer applies and why, ending with the review that took it over. */
function superseded(state: Extract<CardState, { kind: 'superseded' }>): PageLine {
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

/** The one sentence a decided card in the conversation says, and whether it is said quietly. */
export interface ThreadLine extends PageLine {
	/** In secondary: what did not happen (a rejection, a proposal that no longer applies). */
	quiet: boolean;
}

/**
 * What a decided card in the conversation says (spec 7.3), in place of its rows and Accept:
 * 'Done. Applied as version 4.', 'Accepted. Waits for your cycle review.', 'Not now. Your plan
 * stays as it is.' or the page's 'This no longer applies. …'. An open card says nothing here.
 */
export function threadLine(state: CardState): ThreadLine {
	switch (state.kind) {
		case 'proposed':
		case 'choose':
			return { words: '', quiet: false };
		case 'applied':
			return { words: `Done. ${state.words}.`, quiet: false };
		case 'waiting':
			return {
				words: state.words === NEXT_CYCLE_WAITS ? `Accepted. ${NEXT_CYCLE_WAITS}.` : 'Accepted.',
				quiet: false
			};
		case 'rejected':
			return { words: NOT_NOW_KEPT, quiet: true };
		case 'superseded':
			return { ...superseded(state), quiet: true };
	}
}
