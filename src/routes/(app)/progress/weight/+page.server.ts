import { version } from '$app/env';
import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
import { deleteWeightAction, editWeightAction } from '#lib/server/forms/weight.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { Actions, PageServerLoad } from './$types';
import { parseMonths } from '../screens/weigh-ins';
import { failsWeighIns, loadWeighIns } from './weigh-ins.server';

/**
 * Weigh-ins (spec v2/18, 6): the owner's weigh-ins of the last `?months=` months (three unless a
 * whole number from 1 to 120), by month, newest first. `?period=` is only for the back link.
 */
export const load: PageServerLoad = ({ cookies, locals, request, route, url }) =>
	loadWeighIns(
		ownerId(locals),
		{
			months: parseMonths(url.searchParams.get('months')),
			period: parsePeriod(url.searchParams.get('period')),
			fail: failsWeighIns(cookies),
			origin: {
				requestId: locals.requestId,
				method: request.method,
				path: url.pathname,
				routeId: route.id,
				appVersion: version
			}
		},
		new Date()
	);

/** Changing and deleting a weigh-in from its sheet, the forms Body weight's own page posts to. */
export const actions = {
	editWeight: editWeightAction,
	deleteWeight: deleteWeightAction
} satisfies Actions;
