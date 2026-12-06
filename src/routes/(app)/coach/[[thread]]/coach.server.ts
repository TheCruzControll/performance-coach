/**
 * What the Coach screen (/coach/[[thread]]) renders, in words composed on the server (words.ts):
 * - /coach: the question an entry point prefilled (?ask=…&from=…). No conversation is read: the
 *   greeting and its three questions are the page's own, and past conversations are History's
 *   (history.server.ts, /coach/history).
 * - /coach/<id>: that conversation's newest shown messages (getThreadView), each proposal its
 *   runs made as a card after the run's answer (listThreadProposals), as it stands now, and
 *   whether it is archived (read-only until unarchived).
 * - A malformed or unknown id, or someone else's conversation, is the 404 page in the shell. The
 *   route has no param matcher, which would cost every route JavaScript (docs/performance.md).
 * - An entry about a review (a review's 'Discuss with your coach': from weekly_review or
 *   cycle_review, ref review:<key>) is kept only when the review is the owner's; otherwise the
 *   question stays and the entry is dropped.
 * - It fails soft: a read that fails is recorded as a server error (kind 'load'). On /coach the
 *   entry is dropped and the screen still shows; on a conversation the screen shows its failure
 *   inside the shell, with Retry, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run it with an unreachable database.
 */
import { error, isHttpError } from '@sveltejs/kit';
import { cardOf } from '#lib/domain/coach/cards.ts';
import { weighInLabel } from '#lib/domain/coach/recorded.ts';
import { localDay } from '#lib/domain/dates.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import { hasReview } from '#lib/server/services/reviews/store.ts';
import { listThreadProposals } from '#lib/server/services/coach/proposals.ts';
import { CoachNotFoundError, type CoachDeps } from '#lib/server/services/coach/shared.ts';
import { getThreadView } from '#lib/server/services/coach/threads.ts';
import { listThreadWeightLogs } from '#lib/server/services/weight/index.ts';
import {
	archivedOnWords,
	prefillOf,
	shownMessages,
	type Prefill,
	type RunWeighIn,
	type ShownMessage
} from './words';

/** One conversation, opened. */
export interface ThreadView {
	id: string;
	title: string;
	/** Archived: read-only, until Bring it back returns it to History. */
	archived: boolean;
	/** 'Archived today.', 'Archived on 12 Oct.': the foot's first words; null when it is open. */
	archivedOn: string | null;
	/** The owner gave it its name (renamed it): the top line shows it over a proposal's title. */
	named: boolean;
	messages: ShownMessage[];
}

export type CoachScreenData = { prefill: Prefill | null } & (
	| {
			failed: false;
			/** The conversation /coach/<id> opened; null on /coach. */
			thread: ThreadView | null;
	  }
	| { failed: true }
);

export interface CoachScreenRequest {
	/** The route's optional [[thread]], as given. */
	thread: string | undefined;
	/** The URL's query: the prefill. */
	search: URLSearchParams;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface CoachScreenDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

export async function loadCoachScreen(
	ownerId: string,
	{ thread, search, origin }: CoachScreenRequest,
	{ db, now = () => new Date(), errorsDb }: CoachScreenDeps = {}
): Promise<CoachScreenData> {
	if (thread !== undefined && !isUuid(thread)) error(404, 'Not found');
	const asked = thread === undefined ? prefillOf(search) : null;
	// A review's entry is left out until its ref is found to be one of the owner's reviews.
	const review =
		asked?.ref?.type === 'review' ||
		asked?.from === 'weekly_review' ||
		asked?.from === 'cycle_review';
	let prefill = review ? { ...asked!, from: null, label: null, ref: null } : asked;
	try {
		const ref = review && asked!.ref?.type === 'review' ? asked!.ref.id : null;
		if (ref !== null && (await hasReview(ownerId, ref, { db }))) prefill = asked;
		if (thread === undefined) return { prefill, failed: false, thread: null };
		const view = await getThreadView(ownerId, thread, {}, { db });
		const runIds = view.messages.flatMap((row) => (row.runId ? [row.runId] : []));
		const proposals = await listThreadProposals(ownerId, view.thread.id, runIds, { db });
		const cards = proposals.map(({ runId, proposal }) => ({ runId, card: cardOf(proposal) }));
		// The owner's zone is read once, and only when a word needs it: a weigh-in's day, or the
		// day it was archived.
		let zone: Promise<string> | undefined;
		const timeZoneOf = () =>
			(zone ??= getAthleteProfile(ownerId, { db }).then((profile) => profile.timeZone));
		// The Undo card of each weigh-in a run logged, in the owner's day (weighInLabel's words).
		const logged = await listThreadWeightLogs(ownerId, runIds, { db });
		const weighIns: RunWeighIn[] = [];
		if (logged.length > 0) {
			const today = localDay(now(), await timeZoneOf());
			weighIns.push(
				...logged.map(({ id, runId, ...entry }) => ({
					runId,
					entryId: id,
					label: weighInLabel(entry, today)
				}))
			);
		}
		const { archivedAt } = view.thread;
		const archivedOn = archivedAt ? archivedOnWords(archivedAt, now(), await timeZoneOf()) : null;
		return {
			prefill,
			failed: false,
			thread: {
				id: view.thread.id,
				title: view.thread.title,
				archived: view.thread.archived,
				archivedOn,
				named: view.thread.titleSource === 'owner',
				messages: shownMessages(view.messages, cards, weighIns)
			}
		};
	} catch (err) {
		if (isHttpError(err)) throw err;
		if (err instanceof CoachNotFoundError) error(404, 'Not found');
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'coach' } },
			{ db: errorsDb }
		);
		// /coach has nothing to show but its greeting, so a review entry that could not be checked
		// stays dropped (`prefill` as set above) and the screen still shows.
		if (thread === undefined) return { prefill, failed: false, thread: null };
		return { prefill, failed: true };
	}
}
