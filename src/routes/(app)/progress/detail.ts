/**
 * The pages behind Progress's views (spec v2/15 3, 15.2): /progress/{view}/{detail}, one route
 * (`[view]/[detail]`) for every view's How it's worked out and its chart as numbers (and, in the
 * sub-rows after v2/15b, its Look closer pages). Client-safe and pure: the route's load answers 404
 * for what is not here, and `/progress` sends the summary of a screen, not what has a page of its
 * own. The page's own words (its name, title and way back) are detail-page.ts: this module is in
 * the precached Progress leaf's chunk, so it holds only what the leaf needs.
 *
 * v2/15a: `how`; v2/15b: `numbers`. Each later sub-row adds its details to DETAILS and its part to
 * `DetailPart`.
 */
import { DEFAULT_PERIOD, type Period } from '#lib/domain/analytics/period-names.ts';
import { PROGRESS_VIEWS, type ProgressView } from './params.ts';
import type {
	HomeData,
	HomeSummary,
	ProgressScreen,
	ScreenNumbers,
	ScreenSummary,
	Twin
} from './screen.ts';

/**
 * The details each view has. Every view has How but Body weight, whose How is drawn on its screen
 * (v2/18 3.7); the rest are the later sub-rows'.
 */
export const DETAILS = {
	overview: ['how', 'numbers'],
	strength: ['how', 'numbers'],
	running: ['how', 'numbers'],
	'muay-thai': ['how', 'numbers'],
	load: ['how', 'numbers'],
	consistency: ['how', 'numbers'],
	recovery: ['how', 'numbers'],
	// Body weight (v2/18) keeps its How on the screen (ProgressScreen): no page, so a 404 here.
	weight: []
} as const satisfies Record<ProgressView, readonly string[]>;

export type Detail = (typeof DETAILS)[ProgressView][number];

/**
 * The view an id names, exactly: no alias, no default. Anything else (another case, an inherited
 * key such as 'toString') is not a view, and its page is a 404.
 */
export const viewOf = (id: string): ProgressView | null =>
	PROGRESS_VIEWS.find((view) => view === id) ?? null;

/** The detail `id` names on `view`, or null: not a detail, or one the view never has. */
export function detailId(view: ProgressView, id: string): Detail | null {
	const details: readonly string[] = DETAILS[view];
	return details.includes(id) ? (id as Detail) : null;
}

/** `?period=4w`, and nothing for the default 12 weeks: a page's own query. */
export const periodQuery = (period: Period): string =>
	period === DEFAULT_PERIOD ? '' : `?period=${period}`;

/** A detail page's address over `period`: /progress/strength/how?period=4w. */
export const detailHref = (view: ProgressView, detail: Detail, period: Period): string =>
	`/progress/${view}/${detail}${periodQuery(period)}`;

/** What a detail page draws of its screen: How's part (the method, the figures and the lines) or the numbers'. */
export type DetailPart =
	| { detail: 'how'; how: Omit<ProgressScreen['how'], 'twins'> }
	| { detail: 'numbers'; numbers: ScreenNumbers | null; twins: Twin[] };

/**
 * The part of `screen` that `detail`'s page draws, and nothing else of it: How's twins are the
 * numbers page's, so How is sent without them.
 */
export function detailOf(screen: ProgressScreen, detail: Detail): DetailPart {
	switch (detail) {
		case 'how': {
			const { twins: _twins, ...how } = screen.how;
			return { detail, how };
		}
		case 'numbers':
			return { detail, numbers: screen.numbers, twins: screen.how.twins };
	}
}

/**
 * What /progress sends of a screen (D2): everything but what has a page of its own, so its page
 * data and the precached leaf stay small. `how` (with the chart tables) and the numbers are the
 * first; each closer's body follows in v2/15c. A view with no How page (Body weight) keeps its
 * `how`, which its screen draws as a disclosure.
 */
export function summaryOf(screen: ProgressScreen): ScreenSummary {
	const { numbers: _numbers, ...rest } = screen;
	if (detailId(screen.view, 'how') === null) return rest;
	const { how: _how, ...summary } = rest;
	return summary;
}

/** The home's list and the summary of its screen. */
export const summaryOfHome = (home: HomeData): HomeSummary => ({
	list: home.list,
	screen: summaryOf(home.screen)
});
