import { version } from '$app/env';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { loadKnows } from './knows.server';

/**
 * What the coach knows: the coaching memory as one list (knows.server.ts). The Profile layout's
 * load streams the list's answers beside it. Read only.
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
