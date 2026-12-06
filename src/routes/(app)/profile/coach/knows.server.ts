/**
 * What the coach knows, as the page renders it (v2/20b, section 4.7): the coaching memory as of
 * the owner's today, composed into one list of things in their own words with where each came
 * from (ui/coach/knows.ts), so a row costs the page no JavaScript. The load only reads: the memory
 * is a view of structured records, and opening the page changes nothing.
 *
 * `?from=history` says the page was opened from History: its back link goes there, else to
 * Profile. The load fails soft (the repo's pattern): a read that fails is recorded as a server
 * error (kind 'load') and the page shows its failed statement with Try again, inside the shell,
 * instead of the 500 page. Kept out of +page.server.ts so integration tests can run it with an
 * unreachable database.
 */
import { isHttpError } from '@sveltejs/kit';
import { ownerToday } from '#lib/server/local-date.ts';
import { getCoachingMemory } from '#lib/server/services/coach/memory.ts';
import type { CoachDeps } from '#lib/server/services/coach/shared.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { knowsView, type KnowsItem } from '#lib/ui/coach/knows.ts';

export interface KnowsRequestOrigin {
	/** The page's query: `?from=history` is the only thing it reads. */
	search: URLSearchParams;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface KnowsDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

/** Where the back link goes, and what it says: History, or Profile. */
export type KnowsBack = 'history' | 'profile';

export type KnowsData =
	| {
			failed: false;
			/** The things the coach knows, in order; none is the page's empty statement. */
			items: KnowsItem[];
			back: KnowsBack;
	  }
	| { failed: true; back: KnowsBack };

export async function loadKnows(
	ownerId: string,
	{ search, origin }: KnowsRequestOrigin,
	{ db, now = () => new Date(), errorsDb }: KnowsDeps = {}
): Promise<KnowsData> {
	const back: KnowsBack = search.get('from') === 'history' ? 'history' : 'profile';
	try {
		const today = await ownerToday(ownerId, now(), { db });
		const { items } = knowsView(await getCoachingMemory(ownerId, { today }, { db }));
		return { failed: false, items, back };
	} catch (err) {
		if (isHttpError(err)) throw err;
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'coach-knows' } },
			{ db: errorsDb }
		);
		return { failed: true, back };
	}
}
