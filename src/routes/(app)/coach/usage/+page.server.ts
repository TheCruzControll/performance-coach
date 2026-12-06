import { version } from '$app/env';
import { ownerId } from '#lib/server/forms/read.ts';
import type { PageServerLoad } from './$types';
import { loadUsage } from './usage.server';

/** Usage: today against the daily limit, then all time (usage.server.ts). */
export const load: PageServerLoad = async ({ locals, request, route, url }) =>
	loadUsage(ownerId(locals), {
		origin: {
			requestId: locals.requestId,
			method: request.method,
			path: url.pathname,
			routeId: route.id,
			appVersion: version
		}
	});
