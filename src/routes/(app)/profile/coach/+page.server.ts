import { version } from '$app/env';
import { forgetAction, rememberAction } from '#lib/server/forms/coach-memory.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { Actions, PageServerLoad } from './$types';
import { loadKnows } from './knows.server';

/**
 * What the coach knows: the coaching memory as one list (knows.server.ts). The Profile layout's
 * load streams the list's answers beside it. The load only reads.
 */
export const load: PageServerLoad = async ({ locals, request, route, url }) =>
	loadKnows(ownerId(locals), {
		search: url.searchParams,
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});

/**
 * 'Forget this' and its Undo (v2/20c): a record the coach picked up leaves its memory, or comes
 * back. Owner-only by the guard, Origin-checked by SvelteKit, rate-limited, and read and answered
 * by forms/coach-memory.ts.
 */
export const actions: Actions = {
	forget: (event) => forgetAction(event),
	remember: (event) => rememberAction(event)
};
