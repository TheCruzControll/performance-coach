import { version } from '$app/env';
import { coachStatus } from '#lib/server/agent/coach.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import type { Actions, PageServerLoad } from './$types';
import { proposeAgainAction } from './propose-again.server';
import { leaveForHistory, loadInbox } from './inbox.server';

/**
 * A proposal's page: the proposal <id>'s detail and, beside it at a desk, the list a page at a
 * time (inbox.server.ts); whether the coach can answer, for 'Ask for changes' (coachStatus, read
 * without loading a provider). The list is History's (v2/20f): without an id the route goes
 * there, and `?show=` (the old filter) is ignored.
 */
export const load: PageServerLoad = async ({ locals, params, request, route, url }) => {
	leaveForHistory(params.id);
	return {
		canAsk: coachStatus().status === 'ready',
		...(await loadInbox(ownerId(locals), {
			id: params.id,
			search: withoutFilter(url.searchParams),
			origin: {
				requestId: locals.requestId,
				method: request.method,
				path: url.pathname,
				routeId: route.id,
				appVersion: version
			}
		}))
	};
};

/** The query without the old filter, which History has taken the place of. */
function withoutFilter(search: URLSearchParams) {
	const rest = new URLSearchParams(search);
	rest.delete('show');
	return rest;
}

/**
 * 'Propose again' on a stale re-plan (m7/50): the owner's check and the id are in the action's
 * helper (propose-again.server.ts), which answers the card's outcome.
 */
export const actions: Actions = {
	proposeAgain: (event) => proposeAgainAction(event)
};
