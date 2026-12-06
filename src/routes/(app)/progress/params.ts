/**
 * What /progress shows, read from its search parameters: the view (?view) and the period
 * (?period, periods.ts). Client-safe and pure: it imports only period-names.ts, so +page.ts and
 * the page can read the same values the server loaded.
 *
 * Anything unknown (missing, misspelt, another case, an inherited key such as 'toString') is
 * refused and gives the default: the overview over DEFAULT_PERIOD (12 weeks). An old id still
 * opens the view that took its place (VIEW_ALIAS): a coach answer stored before v2/14f links
 * General as ?view=general.
 */
import { DEFAULT_PERIOD, parsePeriod, type Period } from '#lib/domain/analytics/period-names.ts';

/**
 * A period's words in Progress: `sheet` is the period sheet's word, `line` the period line's
 * (the top line of every screen). PERIOD_LABEL (period-names.ts) keeps the coach's and the
 * reviews' wording.
 */
export const PERIOD_WORDS: Readonly<Record<Period, { sheet: string; line: string }>> = {
	'4w': { sheet: '4 weeks', line: 'Last 4 weeks' },
	'12w': { sheet: '12 weeks', line: 'Last 12 weeks' },
	'26w': { sheet: '6 months', line: 'Last 6 months' },
	'52w': { sheet: 'A year', line: 'Last 12 months' },
	all: { sheet: 'Everything', line: 'Everything' }
};

/**
 * A period's link in the sheet, by its parts: the sheet's word is drawn, and the words around it
 * are for assistive technology only, so the link's name is the period line ('Last 4 weeks') and
 * holds the drawn word (WCAG 2.5.3). 'A year' is not inside 'Last 12 months', so that one name is
 * the drawn word then the line: 'A year, the last 12 months'.
 */
export function periodName(period: Period): { before: string; drawn: string; after: string } {
	const { sheet, line } = PERIOD_WORDS[period];
	const at = line.indexOf(sheet);
	if (at < 0) return { before: '', drawn: sheet, after: `, the ${line.toLowerCase()}` };
	return { before: line.slice(0, at), drawn: sheet, after: line.slice(at + sheet.length) };
}

/** The period line offline (spec 3.1, 10.4): 'Offline. Showing the last 12 weeks as loaded'. */
export function offlineLine(period: Period): string {
	const shown = period === 'all' ? 'everything' : `the ${PERIOD_WORDS[period].line.toLowerCase()}`;
	return `Offline. Showing ${shown} as loaded`;
}

export const PROGRESS_VIEWS = [
	'overview',
	'strength',
	'running',
	'muay-thai',
	'load',
	'consistency',
	'recovery',
	'weight'
] as const;
export type ProgressView = (typeof PROGRESS_VIEWS)[number];

/** The view /progress opens on, and the one an unknown ?view falls back to. */
export const DEFAULT_VIEW: ProgressView = 'overview';

export const VIEW_LABEL: Readonly<Record<ProgressView, string>> = {
	overview: 'Overview',
	strength: 'Strength',
	running: 'Running',
	'muay-thai': 'Muay Thai',
	load: 'Training load',
	consistency: 'Consistency',
	recovery: 'Recovery',
	weight: 'Body weight'
};

/**
 * The page's title before ' · Performance Coach': 'Progress' on the home, 'Strength · Progress' on
 * a view (v2/14g), in the shape of the other pages under a tab ('Back squat · Progress'), so a
 * view picked from the list says which in the title SvelteKit announces.
 */
export const progressTitle = (view: ProgressView): string =>
	view === DEFAULT_VIEW ? 'Progress' : `${VIEW_LABEL[view]} · Progress`;

/**
 * Old ids and the view each now opens (v2/14f): General became four views, and a coach link
 * stored before it (`?view=general`) opens Consistency; the coach now links each figure's own view
 * (`dashboardPath`). progressQuery never writes one.
 */
const VIEW_ALIAS: Readonly<Record<string, ProgressView>> = { general: 'consistency' };

export interface ProgressParams {
	view: ProgressView;
	period: Period;
}

/** The view a ?view value names, or the one an old id now opens; anything else is DEFAULT_VIEW. */
export function parseView(value: string | null | undefined): ProgressView {
	const view = PROGRESS_VIEWS.find((id) => id === value);
	if (view) return view;
	return value && Object.hasOwn(VIEW_ALIAS, value) ? VIEW_ALIAS[value]! : DEFAULT_VIEW;
}

/** The view and period `search` asks for, the first of a repeated parameter winning. */
export function progressParams(search: URLSearchParams): ProgressParams {
	return { view: parseView(search.get('view')), period: parsePeriod(search.get('period')) };
}

/** The query string of `params`, defaults left out: '' for the overview over 12 weeks. */
export function progressQuery({ view, period }: ProgressParams): string {
	const search = new URLSearchParams();
	if (view !== DEFAULT_VIEW) search.set('view', view);
	if (period !== DEFAULT_PERIOD) search.set('period', period);
	const query = search.toString();
	return query ? `?${query}` : '';
}
