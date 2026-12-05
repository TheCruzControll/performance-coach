/**
 * What History (/coach/history) renders: the owner's open conversations, newest first, a page at a
 * time (listThreads), each with when it was last active in the owner's zone (whenWords). `?before=
 * <id>` is the page after that conversation, the cursor a page gives: 'Show older' reads it without
 * navigating (preloadData). A malformed cursor is the first page.
 * It fails soft: a read that fails is recorded as a server error (kind 'load') and the screen shows
 * the load-failed notice with Retry, inside the shell, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run it with an unreachable database.
 */
import { isHttpError } from '@sveltejs/kit';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import type { CoachDeps } from '#lib/server/services/coach/shared.ts';
import { listThreads } from '#lib/server/services/coach/threads.ts';
import { whenWords, type ThreadRowView } from '../[[thread]]/words';

/** One page of conversations, or the failure the screen shows with Retry. */
export type HistoryData =
	| {
			failed: false;
			/** The page's conversations, newest first. */
			threads: ThreadRowView[];
			/** The `before` that gives the next page; null on the last. */
			next: string | null;
	  }
	| { failed: true };

export interface HistoryRequest {
	/** The URL's query: the ?before cursor. */
	search: URLSearchParams;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface HistoryDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

export async function loadHistory(
	ownerId: string,
	{ search, origin }: HistoryRequest,
	{ db, now = () => new Date(), errorsDb }: HistoryDeps = {}
): Promise<HistoryData> {
	try {
		const before = search.get('before');
		const page = await listThreads(
			ownerId,
			{ before: before !== null && isUuid(before) ? before : undefined },
			{ db }
		);
		const { timeZone } = await getAthleteProfile(ownerId, { db });
		const at = now();
		return {
			failed: false,
			threads: page.threads.map((each) => ({
				id: each.id,
				title: each.title,
				when: whenWords(each.lastMessageAt, at, timeZone)
			})),
			next: page.nextBefore
		};
	} catch (err) {
		if (isHttpError(err)) throw err;
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'coach' } },
			{ db: errorsDb }
		);
		return { failed: true };
	}
}
