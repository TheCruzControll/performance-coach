import { version } from '$app/env';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { loadArchived } from './archived.server';

/** Archived: the owner's archived conversations, a page at a time (archived.server.ts). */
export const load: PageServerLoad = async ({ locals, request, route, url }) =>
	loadArchived(ownerId(locals), {
		search: url.searchParams,
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});
