import { redirect } from '@sveltejs/kit';
import { version } from '$app/env';
import { resolve } from '$app/paths';
import { setDeviceCookie } from '#lib/server/auth/http.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import {
	clearGoalAction,
	deleteWeightAction,
	editMilestonesAction,
	editWeightAction,
	logWeightAction,
	setGoalAction,
	setPhaseAction
} from '#lib/server/forms/weight.ts';
import type { Actions, PageServerLoad } from './$types';
import { summaryOf } from './detail';
import { importHow } from './inline-how';
import { loadProgress, readsFor } from './load';
import { DEFAULT_VIEW, progressParams, progressQuery } from './params';
import { reviewSeen } from './review-seen';

/**
 * The view and period from the URL (params.ts), and on a view its screen, read for the owner's
 * today (worked out inside loadProgress, so it fails soft too), and that day (`viewDay`), which
 * tells the page when the list beside it was read on another (home-read.ts). The home has no read
 * of its own here: it is the layout's (+layout.server.ts), which keeps it beside every view at a
 * desk, so a view switch reruns this load alone. A failed view is `failed`, with no screen; the
 * test cookie makes the read throw (load.ts). It sends the screen's summary (detail.ts): How, the
 * numbers and each Look closer row have their own pages (/progress/{view}/how, /numbers, /volume
 * …), so the method, the figures, the numbers' rows, the closers' rows and the chart tables are
 * not in this page's data: a closer is its row, a link. A view with no How page (Body weight) draws
 * its How on the screen from code the browser fetches after hydration: the server imports it here,
 * beside the read, so the page it renders holds How as before (inline-how.ts).
 */
export const load: PageServerLoad = async ({ cookies, locals, request, route, url }) => {
	const params = progressParams(url.searchParams);
	if (params.view === DEFAULT_VIEW) {
		return { ...params, failed: false as const, screen: null, viewDay: null };
	}
	const origin = {
		requestId: locals.requestId,
		method: request.method,
		path: url.pathname,
		routeId: route.id,
		appVersion: version
	};
	const [data] = await Promise.all([
		loadProgress(ownerId(locals), { ...params, origin }, new Date(), readsFor(cookies, 'view')),
		importHow()
	]);
	if (data.failed || data.view === 'overview') {
		return { ...params, failed: true as const, screen: null, viewDay: null };
	}
	return {
		view: data.view,
		period: data.period,
		failed: false as const,
		screen: summaryOf(data.screen, data.period),
		viewDay: data.today
	};
};

/**
 * 'Later' on a finished block's review (v2/17h, ReviewReady): this device has dealt with it, so the
 * home stops offering it as the whole screen (the cookie holds the block's lineage id, review-seen.ts)
 * and is shown as it was, over the same period. An id that is not a uuid sets nothing.
 */
const later = async ({ cookies, request, url }: Parameters<Actions[string]>[0]) => {
	const lineage = String((await request.formData()).get('lineage') ?? '');
	if (isUuid(lineage)) setDeviceCookie(cookies, url, reviewSeen(lineage));
	const { period } = progressParams(url.searchParams);
	redirect(303, `${resolve('/(app)/progress')}${progressQuery({ view: DEFAULT_VIEW, period })}`);
};

/**
 * The Weight view's form actions (forms/weight.ts): log, edit and delete a weigh-in, set the goal,
 * edit its milestones, clear it, and set the nutrition phase; and `later` (above).
 */
export const actions = {
	later,
	logWeight: logWeightAction,
	editWeight: editWeightAction,
	deleteWeight: deleteWeightAction,
	setGoal: setGoalAction,
	editMilestones: editMilestonesAction,
	clearGoal: clearGoalAction,
	setPhase: setPhaseAction
} satisfies Actions;
