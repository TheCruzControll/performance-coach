import { error } from '@sveltejs/kit';
import { version } from '$app/env';
import { parsePeriod, type Period } from '#lib/domain/analytics/period-names.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { detailId, detailOf, viewOf, type Detail, type DetailPart } from '../../detail';
import { loadProgress, readsFor } from '../../load';
import type { ProgressView } from '../../params';

/** What a detail page is given: its view, its detail, the period, and its part or its failure. */
export type DetailData =
	| { view: ProgressView; detail: Detail; period: Period; failed: true; part: null }
	| { view: ProgressView; detail: Detail; period: Period; failed: false; part: DetailPart };

/**
 * A page behind a Progress view (spec v2/15 3, 4.3): How it's worked out and a chart as numbers
 * for every view and the home (/progress/overview/how, /progress/overview/numbers), and each Look
 * closer row's page (/progress/strength/volume). A view or a detail this route does not know, or one the view
 * never has, is a 404. The view's own read runs as /progress's does, and the page is sent the part
 * it draws and nothing else of the screen (detail.ts `detailOf`). A failed read is recorded as
 * 'progressDetail' and gives no part: the page says it did not load, with Try again. The load
 * reads the two parameters and the `period` search parameter, nothing else of the URL, so a
 * period switch is the only change that reads it again. The test cookie `progress-view` (or
 * `progress`) makes the read throw (load.ts `readsFor`).
 */
export const load: PageServerLoad = async ({
	cookies,
	locals,
	params,
	request,
	route,
	url
}): Promise<DetailData> => {
	const view = viewOf(params.view);
	const detail = view ? detailId(view, params.detail) : null;
	if (!view || !detail) error(404, 'Not found');
	const period = parsePeriod(url.searchParams.get('period'));
	const origin = {
		requestId: locals.requestId,
		method: request.method,
		path: url.pathname,
		routeId: route.id,
		appVersion: version
	};
	const data = await loadProgress(
		ownerId(locals),
		{ view, period, origin, load: 'progressDetail', detail },
		new Date(),
		readsFor(cookies, 'view')
	);
	if (data.failed) return { view, detail, period, failed: true, part: null };
	const screen = data.view === 'overview' ? data.home.screen : data.screen;
	return { view, detail, period: data.period, failed: false, part: detailOf(screen, detail) };
};
