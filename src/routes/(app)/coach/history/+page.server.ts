import { version } from '$app/env';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { loadHistory } from './history.server';

/** History: the owner's conversations, a page at a time (history.server.ts). */
export const load: PageServerLoad = async ({ locals, request, route, url }) =>
	loadHistory(ownerId(locals), {
		search: url.searchParams,
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});
