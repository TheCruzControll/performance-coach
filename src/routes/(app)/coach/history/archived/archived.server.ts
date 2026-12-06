/**
 * What the Archived page (/coach/history/archived) renders (v2/20e, section 4.5): the owner's
 * archived conversations, newest archived first, a page at a time (listThreads), each with the day
 * it was archived in the owner's zone (listDay: 'Today', 'Sunday', '12 Oct'). `?before=<id>` is the
 * page after that conversation, the cursor a page gives: 'Show older' reads it without navigating
 * (preloadData). A malformed cursor is the first page.
 * It fails soft: a read that fails is recorded as a server error (kind 'load') and the page shows
 * its failed statement with Try again, inside the shell, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run it with an unreachable database.
 */
import { isHttpError } from '@sveltejs/kit';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import type { CoachDeps } from '#lib/server/services/coach/shared.ts';
import { listThreads } from '#lib/server/services/coach/threads.ts';
import { ARCHIVED_PAGE } from '../../[[thread]]/manage';
import { listDay } from '../../[[thread]]/words';

/** One archived conversation: its name, and the day it was archived. */
export interface ArchivedRowView {
	id: string;
	title: string;
	/** 'Today', 'Yesterday', 'Sunday', '12 Oct', '21 Oct 2025'. */
	value: string;
}

/** One page of archived conversations, or the failure the page shows with Try again. */
export type ArchivedData =
	| {
			failed: false;
			/** The page's conversations, newest archived first. */
			threads: ArchivedRowView[];
			/** The `before` that gives the next page; null on the last. */
			next: string | null;
	  }
	| { failed: true };

export interface ArchivedRequest {
	/** The URL's query: the ?before cursor. */
	search: URLSearchParams;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface ArchivedDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

export async function loadArchived(
	ownerId: string,
	{ search, origin }: ArchivedRequest,
	{ db, now = () => new Date(), errorsDb }: ArchivedDeps = {}
): Promise<ArchivedData> {
	try {
		const before = search.get('before');
		const page = await listThreads(
			ownerId,
			{
				archived: true,
				before: before !== null && isUuid(before) ? before : undefined,
				limit: ARCHIVED_PAGE
			},
			{ db }
		);
		const { timeZone } = await getAthleteProfile(ownerId, { db });
		const at = now();
		return {
			failed: false,
			threads: page.threads.map((each) => ({
				id: each.id,
				title: each.title,
				value: listDay(each.archivedAt!, at, timeZone)
			})),
			next: page.nextBefore
		};
	} catch (err) {
		if (isHttpError(err)) throw err;
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'coach-archived' } },
			{ db: errorsDb }
		);
		return { failed: true };
	}
}
