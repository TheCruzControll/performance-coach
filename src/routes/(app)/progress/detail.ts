/**
 * The pages behind Progress's views (spec v2/15 3, 15.2): /progress/{view}/{detail}, one route
 * (`[view]/[detail]`) for every view's How it's worked out (and, in the sub-rows after v2/15a, its
 * numbers and its Look closer pages). Client-safe and pure: the route's load answers 404 for what
 * is not here, the page words its title and its way back, and `/progress` sends the summary of a
 * screen, not what has a page of its own.
 *
 * v2/15a: `how` only. Each later sub-row adds its details to DETAILS and its part to `DetailPart`.
 */
import { DEFAULT_PERIOD, type Period } from '#lib/domain/analytics/period-names.ts';
import {
	DEFAULT_VIEW,
	PROGRESS_VIEWS,
	VIEW_LABEL,
	progressQuery,
	type ProgressView
} from './params.ts';
import type { HomeData, HomeSummary, ProgressScreen, ScreenSummary } from './screen.ts';

/**
 * The details each view has. Every view has How but Body weight, whose How is drawn on its screen
 * (v2/18 3.7); the rest are the later sub-rows'.
 */
export const DETAILS = {
	overview: ['how'],
	strength: ['how'],
	running: ['how'],
	'muay-thai': ['how'],
	load: ['how'],
	consistency: ['how'],
	recovery: ['how'],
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

/** A page's own name: the words of its title and of the link that opens it. */
export const detailName = (detail: Detail): string => {
	switch (detail) {
		case 'how':
			return 'How it’s worked out';
	}
};

/**
 * The title before ' · Performance Coach': 'How it’s worked out · Strength · Progress', and on the
 * home's page 'How it’s worked out · Progress'. Every page its own title, which SvelteKit announces.
 */
export const detailTitle = (view: ProgressView, detail: Detail): string =>
	[detailName(detail), ...(view === DEFAULT_VIEW ? [] : [VIEW_LABEL[view]]), 'Progress'].join(
		' · '
	);

/**
 * The way back from a detail page: How goes to its view (over the period), the home's to Progress.
 * The address is a path and query; the page draws it.
 */
export function detailBack(
	view: ProgressView,
	_detail: Detail,
	period: Period
): { href: string; label: string } {
	return {
		href: `/progress${progressQuery({ view, period })}`,
		label: view === DEFAULT_VIEW ? 'Progress' : VIEW_LABEL[view]
	};
}

/** What a detail page draws of its screen: How's part (the method, the figures, the lines, the twins). */
export type DetailPart = { detail: 'how'; how: ProgressScreen['how'] };

/** The part of `screen` that `detail`'s page draws, and nothing else of it. */
export function detailOf(screen: ProgressScreen, detail: Detail): DetailPart {
	switch (detail) {
		case 'how':
			return { detail, how: screen.how };
	}
}

/**
 * What /progress sends of a screen (D2): everything but what has a page of its own, so its page
 * data and the precached leaf stay small. `how` is the first; the numbers and each closer's body
 * follow in v2/15b and v2/15c. A view with no How page (Body weight) keeps its `how`, which its
 * screen draws as a disclosure.
 */
export function summaryOf(screen: ProgressScreen): ScreenSummary {
	if (detailId(screen.view, 'how') === null) return screen;
	const { how: _how, ...summary } = screen;
	return summary;
}

/** The home's list and the summary of its screen. */
export const summaryOfHome = (home: HomeData): HomeSummary => ({
	list: home.list,
	screen: summaryOf(home.screen)
});
