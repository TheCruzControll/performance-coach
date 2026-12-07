import { version } from '$app/env';
import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { LayoutServerLoad } from './$types';
import { summaryOfHome } from './detail';
import { HOME_READ, PROGRESS_ROUTE } from './home-read';
import { loadProgress, readsFor } from './load';
import { REVIEW_SEEN_COOKIE } from './review-seen';

/**
 * The home (spec v2/14 8.1): its list of views, Look back and its screen, read here so that at a
 * desk the list stays beside every view, and a view switch, which changes only ?view, does not
 * read it again: this load reads `route.id` and the `period` parameter, nothing else of the URL
 * (SvelteKit reruns a load for what it read). The page asks for it again by HOME_READ when it
 * lands on the home from a view, after a failed read, or on another day (home-read.ts). The pages
 * under Progress (an exercise, the workout history, the reviews, a view's How it's worked out)
 * read nothing here. The home is sent as its summary (detail.ts): its How has its own page. A failed read
 * is recorded as 'progressHome' and gives no home: the home says it did not load, and a view shows
 * without the list. `homeDay` is the owner's day the home was read for. A finished block's review
 * (`ready`, v2/17h) is dropped here when this device's cookie says it has been dealt with
 * (review-seen.ts): the cookie is read without any dependency, and what sets it (the reviews load,
 * the home's `later`) moves to another route or invalidates everything, which reruns this load.
 */
export const load: LayoutServerLoad = async ({
	cookies,
	depends,
	locals,
	request,
	route,
	url,
	untrack
}) => {
	if (route.id !== PROGRESS_ROUTE) return {};
	depends(HOME_READ);
	const origin = {
		requestId: locals.requestId,
		method: request.method,
		// Read without tracking: the path is the same for the home and every view.
		path: untrack(() => url.pathname),
		routeId: route.id,
		appVersion: version
	};
	const period = parsePeriod(url.searchParams.get('period'));
	const data = await loadProgress(
		ownerId(locals),
		{ view: 'overview', period, origin, load: 'progressHome' },
		new Date(),
		readsFor(cookies, 'home')
	);
	if (data.failed || data.view !== 'overview') return { home: null, homeDay: null };
	const home = summaryOfHome(data.home);
	if (home.ready && home.ready.lineage === cookies.get(REVIEW_SEEN_COOKIE)) home.ready = null;
	return { home, homeDay: data.today };
};
