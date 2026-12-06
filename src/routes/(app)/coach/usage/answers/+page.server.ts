import { version } from '$app/env';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { loadAnswers } from '../usage.server';

/** Every answer: the runs a page at a time, then what they add up to (usage.server.ts). */
export const load: PageServerLoad = async ({ locals, request, route, url }) =>
	loadAnswers(ownerId(locals), {
		search: url.searchParams,
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});
