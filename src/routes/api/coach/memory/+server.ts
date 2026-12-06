import { json } from '@sveltejs/kit';
import { authErrorResponse, authRequest } from '#lib/server/auth/index.ts';
import { enforceRateLimit } from '#lib/server/auth/rate-limit.ts';
import { ownerToday } from '#lib/server/local-date.ts';
import { getCoachingMemory } from '#lib/server/services/coach/memory.ts';
import { knowsView, type KnowsView } from '#lib/ui/coach/knows.ts';
import type { RequestHandler } from './$types';

/**
 * 'What the coach knows' (PRD §4, §12): the coaching memory as of the owner's today, from
 * structured records only, as one list of items (ui/coach/knows.ts knowsView). The page reads the
 * same view in its load (profile/coach/knows.server.ts); this endpoint stays for other readers.
 *
 * - 200 {asOf, items}; never cached. No items: the coach knows nothing yet.
 * - Owner-only by the guard; rate-limited ('coach.action').
 */
export const GET: RequestHandler = async (event) => {
	try {
		await enforceRateLimit('coach.action', 'global', authRequest(event));
	} catch (err) {
		return authErrorResponse(err);
	}
	// The guard answers 401 without a session and 403 for a recovery one: this is the owner's.
	const ownerId = event.locals.session!.ownerId;
	const today = await ownerToday(ownerId, new Date());
	const body: KnowsView = knowsView(await getCoachingMemory(ownerId, { today }));
	return json(body, { headers: { 'cache-control': 'no-store' } });
};
