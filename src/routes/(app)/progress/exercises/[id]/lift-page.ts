/**
 * One lift's page: which screen `?show=` names, where each link goes and what each is titled (spec
 * v2/15 9.1, 10). The lift's main screen and its four sub-screens (Records, Sessions, How it's
 * worked out, Week by week) are one route and one read, so a sub-screen is the same page at another
 * `?show=`, opened with no request. Client-safe and pure: the page imports it, and nothing else of
 * the route's server code.
 *
 * Every address a link here makes names the lift's period when it is not the default and the
 * `from=lifts` it was opened from (All lifts), in that order, with `show` last
 * (`?from=lifts&period=4w&show=how`), so a lift opened from the list goes back to the list from
 * every screen of it.
 */
import { DEFAULT_PERIOD, type Period } from '#lib/domain/analytics/period-names.ts';
import { periodQuery } from '../../detail.ts';
import { progressQuery } from '../../params.ts';
import type { LiftNumbers, LiftScreen } from './lift-screen.ts';

/** What `?show=` can name: the lift's sub-screens. Anything else is the main screen. */
export const LIFT_SHOWS = ['records', 'sessions', 'how', 'numbers'] as const;
export type LiftShow = (typeof LIFT_SHOWS)[number];

/** The sub-screen a `?show=` value names; null (the main screen) for anything else. */
export const parseShow = (value: string | null): LiftShow | null =>
	LIFT_SHOWS.find((show) => show === value) ?? null;

/** Where a lift was opened from: All lifts (`?from=lifts`) or Strength (nothing). */
export type LiftFrom = 'lifts' | null;

/** `?from=lifts` names the list; anything else is Strength. */
export const parseFrom = (value: string | null): LiftFrom => (value === 'lifts' ? 'lifts' : null);

/** The lift a page shows: which, over what period, and from where it was opened. */
export interface LiftAt {
	id: string;
	period: Period;
	from: LiftFrom;
}

/** The lift's address, or one of its sub-screens': /progress/exercises/{id}?from=lifts&period=4w&show=how. */
export function liftHref({ id, period, from }: LiftAt, show: LiftShow | null = null): string {
	const search = new URLSearchParams();
	if (from) search.set('from', from);
	if (period !== DEFAULT_PERIOD) search.set('period', period);
	if (show) search.set('show', show);
	const query = search.toString();
	return `/progress/exercises/${encodeURIComponent(id)}${query ? `?${query}` : ''}`;
}

/**
 * What the period line's noscript links and the period sheet keep before `period=`: the lift's
 * `from` and the sub-screen shown, so a period picked on How stays on How ('from=lifts&show=how&').
 */
export function liftKeep(from: LiftFrom, show: LiftShow | null): string {
	const search = new URLSearchParams();
	if (from) search.set('from', from);
	if (show) search.set('show', show);
	const query = search.toString();
	return query ? `${query}&` : '';
}

/**
 * The way back from a screen of the lift (every link names where it goes, in the words of the
 * screen it leaves): the main screen goes to Strength, or to All lifts when opened from it; Week by
 * week to How, How and Records to the lift, Sessions to Records. A lift with no record has a Records
 * page that says so alone, and reaches Sessions from its main screen: Sessions goes back there.
 */
export function liftBack(
	at: LiftAt,
	show: LiftShow | null,
	name: string,
	hasRecords: boolean
): { href: string; label: string } {
	switch (show) {
		case 'numbers':
			return { href: liftHref(at, 'how'), label: 'How it’s worked out' };
		case 'how':
		case 'records':
			return { href: liftHref(at), label: name };
		case 'sessions':
			return hasRecords
				? { href: liftHref(at, 'records'), label: 'Records' }
				: { href: liftHref(at), label: name };
		case null:
			return at.from === 'lifts'
				? { href: `/progress/strength/lifts${periodQuery(at.period)}`, label: 'Lifts' }
				: {
						href: `/progress${progressQuery({ view: 'strength', period: at.period })}`,
						label: 'Strength'
					};
	}
}

/**
 * Whether a screen follows the period (and so draws the period line): the main screen, How and Week
 * by week do; Records and Sessions are every workout's, all time (Q5).
 */
export const followsPeriod = (show: LiftShow | null): boolean =>
	show === null || show === 'how' || show === 'numbers';

/**
 * The title before ' · Performance Coach', in the shape of the other pages under a tab: 'Back squat
 * · Progress', 'Records · Back squat · Progress'. A lift that did not load has no name to say:
 * 'Exercise · Progress', as its page's h1 (every screen its own title, the same words as its h1).
 */
export function liftTitle(
	lift: (Pick<LiftScreen, 'name'> & { numbers: Pick<LiftNumbers, 'title'> }) | null,
	show: LiftShow | null
): string {
	if (!lift) return 'Exercise · Progress';
	switch (show) {
		case 'records':
			return `Records · ${lift.name} · Progress`;
		case 'sessions':
			return `Sessions · ${lift.name} · Progress`;
		case 'how':
			return `How it’s worked out · ${lift.name} · Progress`;
		case 'numbers':
			return `${lift.numbers.title} · ${lift.name} · Progress`;
		case null:
			return `${lift.name} · Progress`;
	}
}
