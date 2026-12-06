/**
 * A detail page's own words (spec v2/15 4.3): its name, its document title and its way back. Only
 * the detail route's page imports it, apart from detail.ts (which `/progress` and the precached
 * Progress leaf share), so these words are in the route's own code, not the leaf's. Client-safe and
 * pure.
 */
import { parsePeriod, type Period } from '#lib/domain/analytics/period-names.ts';
import { detailHref, type Detail } from './detail.ts';
import {
	DEFAULT_VIEW,
	PERIOD_WORDS,
	VIEW_LABEL,
	parseView,
	progressQuery,
	progressTitle,
	type ProgressView
} from './params.ts';
import type { FigureRow, ScreenNumbers } from './screen.ts';

/**
 * A page's own name: the words of its title and of its h1. The numbers page is named by its
 * chart's rows ('Week by week', 'Month by month'), and 'As numbers' with no chart. A Look closer
 * page is named by its row's title ('Muscle groups'), whatever the period reads: its title and its
 * h1 are the same in every state, an empty or a failed page included; All lifts' page is 'Lifts'.
 */
export const detailName = (detail: Detail, numbers?: ScreenNumbers['title']): string => {
	switch (detail) {
		case 'how':
			return 'How it’s worked out';
		case 'numbers':
			return numbers ?? 'As numbers';
		case 'muscle-groups':
			return 'Muscle groups';
		case 'volume':
			return 'Weekly volume';
		case 'effort':
			return 'Effort';
		case 'records':
			return 'New records';
		case 'lifts':
			return 'Lifts';
		case 'efforts':
			return 'Best efforts and races';
		case 'heart-rate':
			return 'Heart rate';
		case 'paces':
			return 'Pace by run type';
		case 'notes':
			return 'Your notes';
	}
};

/**
 * The title before ' · Performance Coach': 'How it’s worked out · Strength · Progress', and on the
 * home's page 'How it’s worked out · Progress'. Every page its own title, which SvelteKit announces.
 * A numbers page whose read failed has no rows to name it, and 'As numbers' would say the screen has
 * no chart: it takes its view's own title ('Strength · Progress', 'Progress' on the home).
 */
export const detailTitle = (
	view: ProgressView,
	detail: Detail,
	numbers?: ScreenNumbers['title'],
	failed = false
): string =>
	failed && detail === 'numbers'
		? progressTitle(view)
		: [
				detailName(detail, numbers),
				...(view === DEFAULT_VIEW ? [] : [VIEW_LABEL[view]]),
				'Progress'
			].join(' · ');

/**
 * The way back from a detail page: How and a Look closer's go to their view (over the period), the
 * home's How to Progress; the numbers go to their How. The address is a path and query; the page
 * draws it.
 */
export function detailBack(
	view: ProgressView,
	detail: Detail,
	period: Period
): { href: string; label: string } {
	if (detail === 'numbers')
		return { href: detailHref(view, 'how', period), label: detailName('how') };
	return {
		href: `/progress${progressQuery({ view, period })}`,
		label: view === DEFAULT_VIEW ? 'Progress' : VIEW_LABEL[view]
	};
}

/**
 * What a Look closer page says when the view has no such closer in this period: the view's own
 * state words when it has a state (its first week, an empty period), else that there is nothing to
 * show here for the period ('Nothing to show here for the last 12 weeks', 'for everything'), and
 * that it shows once there is something to read. A state whose lead points at rows (the first
 * week's 'Here is the week so far') brings its rows, which the page draws under it.
 */
export function closerEmpty(
	period: Period,
	state: { statement: string; lead: string; rows: FigureRow[] } | null
): { statement: string; lead: string; rows: FigureRow[] } {
	if (state) return state;
	const over = period === 'all' ? 'everything' : `the ${PERIOD_WORDS[period].line.toLowerCase()}`;
	return {
		statement: `Nothing to show here for ${over}`,
		lead: 'It shows here once there is something to read.',
		rows: []
	};
}

/**
 * Whether the page was reached from its own way back (v2/15 4.3): the entry before this one in the
 * history is the address `back` goes to, so the way back can be the browser's Back, which puts the
 * view where the owner left it (a Look closer row in view), as the installed app's own link must
 * (it has no Back button). The same path, the same view, the same period and nothing else in the
 * query: anything else is a different entry, and the link navigates to its address as a link does.
 */
export function cameFromBack(from: URL, back: string): boolean {
	const to = new URL(back, from);
	if (to.pathname !== from.pathname) return false;
	const view = (url: URL) => parseView(url.searchParams.get('view'));
	const period = (url: URL) => parsePeriod(url.searchParams.get('period'));
	const others = (url: URL) =>
		[...url.searchParams.keys()].filter((k) => k !== 'view' && k !== 'period');
	return (
		view(from) === view(to) &&
		period(from) === period(to) &&
		others(from).length === 0 &&
		others(to).length === 0
	);
}
