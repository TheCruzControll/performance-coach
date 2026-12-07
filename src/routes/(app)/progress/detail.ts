/**
 * The pages behind Progress's views (spec v2/15 3, 15.2): /progress/{view}/{detail}, one route
 * (`[view]/[detail]`) for every view's How it's worked out and its chart as numbers (and, in the
 * sub-rows after v2/15b, its Look closer pages). Client-safe and pure: the route's load answers 404
 * for what is not here, and `/progress` sends the summary of a screen, not what has a page of its
 * own. The page's own words (its name, title and way back) are detail-page.ts: this module is in
 * the precached Progress leaf's chunk, so it holds only what the leaf needs.
 *
 * v2/15a: `how`; v2/15b: `numbers`; v2/15c: every Look closer's page (a closer's key is its
 * detail, but All lifts' `all-lifts`, which is `lifts`). Each later sub-row words its own.
 */
import { DEFAULT_PERIOD, type Period } from '#lib/domain/analytics/period-names.ts';
import { PROGRESS_VIEWS, type ProgressView } from './params.ts';
import type {
	Closer,
	FigureRow,
	HomeData,
	HomeSummary,
	LiftsPage,
	ProgressScreen,
	ScreenNumbers,
	ScreenSummary,
	Twin
} from './screen.ts';

/**
 * The details each view has. Every view has How but Body weight, whose How is drawn on its screen
 * (v2/18 3.7); the three views with Look closer rows have a page for each.
 */
export const DETAILS = {
	overview: ['how', 'numbers'],
	strength: ['how', 'numbers', 'muscle-groups', 'volume', 'effort', 'records', 'lifts'],
	running: ['how', 'numbers', 'efforts', 'heart-rate', 'paces'],
	'muay-thai': ['how', 'numbers'],
	load: ['how', 'numbers'],
	consistency: ['how', 'numbers'],
	recovery: ['how', 'numbers', 'notes'],
	// Body weight (v2/18) keeps its How on the screen (ProgressScreen): no page, so a 404 here.
	weight: []
} as const satisfies Record<ProgressView, readonly string[]>;

export type Detail = (typeof DETAILS)[ProgressView][number];

/** A Look closer row's page: every detail but How and the numbers. */
export type CloserDetail = Exclude<Detail, 'how' | 'numbers'>;

/** The detail a Look closer row's key opens: its own, but All lifts' `all-lifts` is `lifts`. */
export const closerDetail = (key: string): string => (key === 'all-lifts' ? 'lifts' : key);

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

/**
 * What a detail page draws of its screen: How's part (the method, the figures and the lines), the
 * numbers', All lifts' or a Look closer's. A closer is null when the view has none for this period
 * (the view is in a state, or the detail is absent): the page then says so, in the view's state
 * words when it has them (`state`). All lifts' page says it by itself (`LiftsPage`).
 */
export type DetailPart =
	| { detail: 'how'; how: Omit<ProgressScreen['how'], 'twins'> }
	| { detail: 'numbers'; numbers: ScreenNumbers | null; twins: Twin[] }
	| { detail: 'lifts'; lifts: LiftsPage | null }
	| {
			detail: Exclude<CloserDetail, 'lifts'>;
			closer: Closer | null;
			state: { statement: string; lead: string; rows: FigureRow[] } | null;
	  };

/**
 * The part of `screen` that `detail`'s page draws, and nothing else of it: How's twins are the
 * numbers page's, so How is sent without them; a closer's page is sent that closer alone.
 */
export function detailOf(screen: ProgressScreen, detail: Detail): DetailPart {
	switch (detail) {
		case 'how': {
			const { twins: _twins, ...how } = screen.how;
			return { detail, how };
		}
		case 'numbers':
			return { detail, numbers: screen.numbers, twins: screen.how.twins };
		// All lifts' page is its own (v2/15e): the lifts, or what to say with none.
		case 'lifts':
			return { detail, lifts: screen.lifts ?? null };
		default: {
			const closer = screen.more?.closers.find((c) => closerDetail(c.key) === detail) ?? null;
			const { state } = screen;
			return {
				detail,
				closer,
				state: state ? { statement: state.statement, lead: state.lead, rows: state.rows } : null
			};
		}
	}
}

/**
 * What /progress sends of a screen (D2): everything but what has a page of its own, so its page
 * data and the precached leaf stay small. `how` (with the chart tables), the numbers and each
 * closer's body are those; a closer is sent as its row, a link to its page over `period`. A view
 * with no How page (Body weight) keeps its `how`, which its screen draws as a disclosure.
 */
export function summaryOf(screen: ProgressScreen, period: Period): ScreenSummary {
	const { numbers: _numbers, lifts: _lifts, more, ...rest } = screen;
	const summary = {
		...rest,
		more: more && {
			closers: more.closers.map(({ key, title, answer }) => ({
				key,
				title,
				answer,
				// A closer with no page would be a link to a 404: the detail test proves every one has.
				href: `/progress/${screen.view}/${closerDetail(key)}${periodQuery(period)}`
			}))
		}
	};
	if (detailId(screen.view, 'how') === null) return summary;
	const { how: _how, ...withoutHow } = summary;
	return withoutHow;
}

/** The home's list and the summary of its screen. */
export const summaryOfHome = (home: HomeData): HomeSummary => ({
	list: home.list,
	screen: summaryOf(home.screen, home.list.period),
	ready: home.ready
});
