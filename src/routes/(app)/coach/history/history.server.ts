/**
 * What History (/coach/history) renders (v2/20f, section 3.3), every word composed here so a row
 * costs the page no JavaScript: the proposals waiting for the owner, their open conversations,
 * the proposals they decided and today's spend, as one list.
 * - The first page ('all') reads, one after another: the owner's zone, the waiting proposals
 *   (PROPOSAL_PAGE.default), the open conversations (THREAD_PAGE.default), the newest HISTORY_PAST
 *   decided proposals and what the daily cap counts today: five queries.
 * - `?before=<conversation id>` is the page of conversations after that one, the cursor a page
 *   gives: 'Show older' reads it without navigating (preloadData), and nothing else is read.
 *   `?past=<proposal id>` is the same for the decided proposals. A malformed cursor is the first
 *   page.
 * - `?from=<conversation id>` is the conversation History was opened from: its back link leads
 *   there. It is read without a query; anything but a uuid is the greeting, `/coach`.
 * It fails soft: a read that fails is recorded as a server error (kind 'load') and the page shows
 * its failed statement with Try again, inside the shell, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run it with an unreachable database.
 */
import { isHttpError } from '@sveltejs/kit';
import { formatCost } from '#lib/domain/coach/index.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import { listProposals, PROPOSAL_PAGE } from '#lib/server/services/coach/proposals.ts';
import { spentToday } from '#lib/server/services/coach/runs.ts';
import type { CoachDeps } from '#lib/server/services/coach/shared.ts';
import { listThreads } from '#lib/server/services/coach/threads.ts';
import { listDay, proposalStateWords } from '../[[thread]]/words';

/** Past proposals on the first page; Show older reads a page of PROPOSAL_PAGE.default (D7, Q8). */
export const HISTORY_PAST = 5;

/** One row of History: its words, and its day or where it ended. */
export interface HistoryRow {
	id: string;
	title: string;
	/** 'Today', 'Sunday', '2 Nov'; a past proposal's 'Accepted', 'Not now', 'Out of date'. */
	value: string;
}

export type HistoryData =
	| {
			failed: false;
			/** What this load read: the first page reads all; a 'Show older' preload reads one list. */
			page: 'all' | 'threads' | 'past';
			/** The proposals waiting for the owner, newest first; value is the day proposed. */
			waiting: HistoryRow[];
			/** The open conversations, newest first; value is the day of the last message. */
			threads: HistoryRow[];
			/** The `before` that gives the next conversations; null on the last. */
			next: string | null;
			/** The decided proposals, newest first; value is where each ended. */
			past: HistoryRow[];
			/** The `past` that gives the next decided proposals; null on the last. */
			pastNext: string | null;
			/** What the daily cap counts today: '$1.84'. */
			spentToday: string;
			/** Where `‹ Coach` goes: the conversation History was opened from, else the greeting. */
			back: string;
	  }
	| { failed: true; back: string };

export interface HistoryRequest {
	/** The URL's query: the ?before and ?past cursors, and ?from. */
	search: URLSearchParams;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface HistoryDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

/** The cursor in `search[name]` when it is a uuid, else none. */
function cursorOf(search: URLSearchParams, name: string): string | undefined {
	const value = search.get(name);
	return value !== null && isUuid(value) ? value : undefined;
}

/** `‹ Coach` goes back to the conversation History was opened from, else to the greeting. */
export function backOf(search: URLSearchParams): string {
	const from = search.get('from');
	return from !== null && isUuid(from) ? `/coach/${from}` : '/coach';
}

export async function loadHistory(
	ownerId: string,
	{ search, origin }: HistoryRequest,
	{ db, now = () => new Date(), errorsDb }: HistoryDeps = {}
): Promise<HistoryData> {
	const back = backOf(search);
	try {
		const before = cursorOf(search, 'before');
		const past = before ? undefined : cursorOf(search, 'past');
		const page = before ? 'threads' : past ? 'past' : 'all';
		const { timeZone } = await getAthleteProfile(ownerId, { db });
		const at = now();
		const row = (id: string, title: string, value: string): HistoryRow => ({ id, title, value });

		const waiting =
			page === 'all' ? await listProposals(ownerId, { status: 'proposed' }, { db, now }) : null;
		const threads = page === 'past' ? null : await listThreads(ownerId, { before }, { db, now });
		// Past proposals keep the service's order, newest proposed first (created, then id): spec 4.1
		// says 'unchanged', and the keyset (and the coach's get_coach_proposals) is built on it.
		const decided =
			page === 'threads'
				? null
				: await listProposals(
						ownerId,
						{ decided: true, before: past, limit: past ? PROPOSAL_PAGE.default : HISTORY_PAST },
						{ db, now }
					);
		const spent = page === 'all' ? await spentToday(ownerId, { db, now }) : 0;
		return {
			failed: false,
			page,
			waiting: (waiting?.proposals ?? []).map((each) =>
				row(each.id, each.title, listDay(each.createdAt, at, timeZone))
			),
			threads: (threads?.threads ?? []).map((each) =>
				row(each.id, each.title, listDay(each.lastMessageAt, at, timeZone))
			),
			next: threads?.nextBefore ?? null,
			past: (decided?.proposals ?? []).map((each) =>
				row(each.id, each.title, proposalStateWords(each.status))
			),
			pastNext: decided?.next ?? null,
			spentToday: formatCost(spent),
			back
		};
	} catch (err) {
		if (isHttpError(err)) throw err;
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'coach' } },
			{ db: errorsDb }
		);
		return { failed: true, back };
	}
}
