import { version } from '$app/env';
import { coachStatus } from '#lib/server/agent/coach.ts';
import { ownerId } from '#lib/server/forms/read.ts';
import { loadHistory } from '../../history/history.server';
import type { Actions, PageServerLoad } from './$types';
import { proposeAgainAction } from './propose-again.server';
import { leaveForHistory, loadInbox } from './inbox.server';

/**
 * A proposal's page: the proposal <id>'s detail and, beside it at a desk, History's list
 * (history.server.ts, its first page, read after the proposal: a phone does not show it, and the
 * load cannot tell); whether the coach can answer, for 'Ask for changes' (coachStatus, read
 * without loading a provider). The list is History's (v2/20f): without an id the route goes
 * there, and `?show=` (the old filter) is ignored.
 */
export const load: PageServerLoad = async ({ locals, params, request, route, url }) => {
	leaveForHistory(params.id);
	const owner = ownerId(locals);
	const origin = {
		requestId: locals.requestId,
		method: request.method,
		path: url.pathname,
		routeId: route.id,
		appVersion: version
	};
	// One after another (docs/architecture.md); a proposal that is not the owner's is 404 before
	// the list is read.
	const inbox = await loadInbox(owner, { id: params.id, origin });
	const history = await loadHistory(owner, { search: new URLSearchParams(), origin });
	return { canAsk: coachStatus().status === 'ready', history, ...inbox };
};

/**
 * 'Propose again' on a stale re-plan (m7/50): the owner's check and the id are in the action's
 * helper (propose-again.server.ts), which answers the card's outcome.
 */
export const actions: Actions = {
	proposeAgain: (event) => proposeAgainAction(event)
};
