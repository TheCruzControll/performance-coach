import { version } from '$app/env';
import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { LayoutServerLoad } from './$types';
import { loadProgress, readsFor } from './load';

/** Progress itself: the home and every view (?view) are this one page. */
const PROGRESS = '/(app)/progress';

/**
 * The home (spec v2/14 8.1): its list of views, Look back and its screen, read here so that at a
 * desk the list stays beside every view, and a view switch, which changes only ?view, does not
 * read it again: this load reads `route.id` and the `period` parameter, nothing else of the URL
 * (SvelteKit reruns a load for what it read). The pages under Progress (an exercise, the workout
 * history, the reviews) read nothing here. A failed read is recorded as 'progressHome' and gives no
 * home: the home says it did not load, and a view shows without the list.
 */
export const load: LayoutServerLoad = async ({ cookies, locals, request, route, url, untrack }) => {
	if (route.id !== PROGRESS) return {};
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
		readsFor(cookies)
	);
	return { home: !data.failed && data.view === 'overview' ? data.home : null };
};
