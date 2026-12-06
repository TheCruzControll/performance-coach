import { version } from '$app/env';
import { fixSetAction } from '#lib/server/forms/fix.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { Actions, PageServerLoad } from './$types';
import { loadWorkoutHistory } from './history.server';

/** The completed workouts (?before=<id> for older ones), and workout <id>'s detail (history.server.ts). */
export const load: PageServerLoad = ({ locals, params, request, route, url }) =>
	loadWorkoutHistory(ownerId(locals), {
		id: params.id,
		before: url.searchParams.get('before'),
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});

/**
 * Fix (spec v2/16 9.4): the owner corrects one set of this finished workout. Owner only, as
 * every action (the deny-by-default guard and SvelteKit's origin check apply first).
 */
export const actions = { fixSet: fixSetAction } satisfies Actions;
