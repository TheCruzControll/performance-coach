/**
 * What a proposal's page (/coach/proposals/<id>) renders, in words composed on the server so they
 * cost the screen no JavaScript: that proposal as its card shows it, with when it was proposed
 * and decided, the owner's reason for a rejection, and the conversation it came from; a review's
 * proposal names its review instead, on its card (with a link).
 * - The list beside it at a desk is History's (v2/20g, history.server.ts), and /coach/proposals
 *   with no id goes to History (v2/20f).
 * - A malformed or unknown id, or someone else's proposal, is the 404 page in the shell. The route
 *   has no param matcher, which would cost every route JavaScript (docs/performance.md).
 * - It fails soft: a read that fails is recorded as a server error (kind 'load') and the screen
 *   shows its failed statement with Try again, inside the shell, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run it with an unreachable database.
 */
import { error, isHttpError, redirect } from '@sveltejs/kit';
import { cardOf, type ProposalCardView } from '#lib/domain/coach/cards.ts';
import { localDay } from '#lib/domain/dates.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import { getProposalView, type ProposalView } from '#lib/server/services/coach/proposals.ts';
import { CoachNotFoundError, type CoachDeps } from '#lib/server/services/coach/shared.ts';
import { shortDate } from '#lib/ui/program/words.ts';

/**
 * The list of proposals is History's (v2/20f): /coach/proposals, with or without `?show=`, goes
 * there. Only a proposal's own page is this route's.
 */
export function leaveForHistory(id: string | undefined): asserts id is string {
	if (id === undefined) redirect(307, '/coach/history');
}

/**
 * The query History's list is read with beside a proposal: the conversation that opened the
 * proposal (`?from=chat` on its page) is the list's way back (`‹ Coach`), else the greeting.
 */
export function historySearch(from: string | null, inbox: InboxData): URLSearchParams {
	const threadId = from === 'chat' && inbox.state === 'ready' ? inbox.detail.threadId : null;
	return new URLSearchParams(threadId ? { from: threadId } : {});
}

/** What each kind of proposal is called on its page. */
const KIND_WORDS: Record<string, string> = {
	program_adjustment: 'Program change',
	workout_update: 'Workout change',
	session_substitution: 'Exercise swap',
	new_program: 'New program',
	next_cycle: 'Next cycle',
	goal_update: 'Goal change',
	preference_update: 'Exercise preference',
	replan: 'Re-plan'
};
const kindWords = (kind: string) => KIND_WORDS[kind] ?? 'Change';

/** The proposal a page opened, beside History's list on a desktop window. */
export interface InboxDetail {
	card: ProposalCardView;
	kind: string;
	/** 'Proposed Mon 9 Nov' and, once decided, 'Decided Tue 10 Nov'. */
	dates: string[];
	/** The owner's reason for a rejection; their own words, shown as text. */
	note: string | null;
	/** The conversation it came from; null for a review's, whose card names the review. */
	threadId: string | null;
}

export type InboxData = { state: 'ready'; detail: InboxDetail } | { state: 'failed' };

export interface InboxRequest {
	/** The route's [[id]], as given. */
	id: string;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface InboxDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

const dayWords = (at: Date, timeZone: string) => shortDate(localDay(at, timeZone));

function detailOf(view: ProposalView, timeZone: string): InboxDetail {
	const dates = [`Proposed ${dayWords(view.createdAt, timeZone)}`];
	if (view.closedAt) dates.push(`Decided ${dayWords(view.closedAt, timeZone)}`);
	return {
		card: cardOf(view),
		kind: kindWords(view.kind),
		dates,
		note: view.decisionNote,
		threadId: view.threadId
	};
}

export async function loadInbox(
	ownerId: string,
	{ id, origin }: InboxRequest,
	{ errorsDb, ...deps }: InboxDeps = {}
): Promise<InboxData> {
	if (!isUuid(id)) error(404, 'Not found');
	try {
		const view = await getProposalView(ownerId, id, deps);
		const { timeZone } = await getAthleteProfile(ownerId, { db: deps.db });
		return { state: 'ready', detail: detailOf(view, timeZone) };
	} catch (err) {
		if (isHttpError(err)) throw err;
		if (err instanceof CoachNotFoundError) error(404, 'Not found');
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'proposals' } },
			{ db: errorsDb }
		);
		return { state: 'failed' };
	}
}
