/**
 * When Progress reads its home again (v2/14g, from its review). The home, its list of views and
 * its lead, is the route layout's read (+layout.server.ts), which SvelteKit runs again only for
 * another period or on coming back from another page, so a view picked from the list reads the
 * view alone. A navigation inside Progress, its period kept, asks for the home again
 * (`invalidate(HOME_READ)`) when:
 * - it lands on the home from a view, as v2/14f's page read the home each time it showed it, so a
 *   workout finished since shows there;
 * - the home's read failed, so the next screen tries it again: the home stops saying it did not
 *   load, and the list comes back beside the next view;
 * - the view it lands on was read for another day than the home, so the list beside the view
 *   counts the same weeks as the view does.
 * Pure and client-safe: the page asks it before and after each navigation.
 */
import type { IsoDate } from '#lib/domain/calendar.ts';
import { DEFAULT_VIEW, progressParams } from './params.ts';

/** What the layout's read depends on (`depends`), so the page can ask for it alone. */
export const HOME_READ = 'progress:home';

/** Progress itself: the home and every view (?view) are this one route. */
export const PROGRESS_ROUTE = '/(app)/progress';

/** One end of a navigation, as SvelteKit's `from` and `to` give it. */
export interface NavigationEnd {
	route: { id: string | null };
	url: URL;
}

export interface HomeNavigation {
	from: NavigationEnd | null;
	to: NavigationEnd | null;
	/** The owner's day the home was read for (the layout's), null when its read failed. */
	homeDay: IsoDate | null;
	/** The day the view landed on was read for (the page's); null on the home, or not known yet. */
	viewDay: IsoDate | null;
}

/** Whether this navigation asks for the home again (above). */
export function readHomeAgain({ from, to, homeDay, viewDay }: HomeNavigation): boolean {
	if (from?.route.id !== PROGRESS_ROUTE || to?.route.id !== PROGRESS_ROUTE) return false;
	// Another period runs the layout with the page: its home is new already.
	if (from.url.searchParams.get('period') !== to.url.searchParams.get('period')) return false;
	const shown = progressParams(to.url.searchParams).view;
	if (shown === DEFAULT_VIEW && progressParams(from.url.searchParams).view !== DEFAULT_VIEW) {
		return true;
	}
	if (homeDay === null) return true;
	return viewDay !== null && viewDay !== homeDay;
}
