/**
 * Form actions for a weekly review's next-week card (M6 review-adjustments-ui), and a cycle
 * review's next-block card (next-cycle-ui, decideCycle below): the owner check,
 * the owner's choices as the card posts them, then decideNextWeek's outcome or failure as what
 * the card shows. A stale or late deload's 'Propose again' is proposeDeloadAgainAction, below. The
 * service stays the authority and checks every choice again.
 *
 * The form: `reviewId`; each change taken as an `item` (its id) with its choice as
 * `choice:<id>`, 'proposed' or 'half_step' (proposed when absent), or, without JavaScript, the
 * radios' `choice:<id>` alone with 'leave' too (choicesOf); Keep's optional `note`; and
 * `accept` on a deload's card (taken whole, no items; the service refuses it on a change list).
 * - applied → { outcome: 'applied', words, href }: the toast, and Train at the week that holds
 *   next week; Keep on a review applied meanwhile → { outcome: 'applied' }: the card, reloaded
 * - rejected, too_late, superseded → { outcome }: the card, reloaded, shows it
 * - Generate with nothing ticked, ReviewInputError or CoachInputError →
 *   `fail(400, { reason: 'invalid', message })`
 * - a missing review or proposal → `fail(404, { reason: 'not_found' })`
 * - a newer revision of the review → `fail(409, { reason: 'refreshed' })`; a proposal already
 *   decided → `fail(409, { reason: 'decided' })`; any ConflictError →
 *   `fail(409, { reason: 'conflict', conflict })` with its own reason
 * - `proposeAgain` (proposeDeloadAgainAction: a stale or late deload's 'Propose again', with the
 *   owner's check first) → { status }, a ProposeAgainOutcome: 'proposed' with the fresh proposal's
 *   `id`, which the card opens; refused (with `why`), unchanged, not_stale or not_reproposable;
 *   a failure is recorded and answered as { status: 'failed' }. A signed-out or recovery session
 *   is 401; a key that is not a weekly review, or another owner's review, is 404.
 * Anything else is rethrown, for handleError to record as the server's error.
 */
import { error, fail, isHttpError } from '@sveltejs/kit';
import { addDays, daysBetween, type IsoDate } from '../../domain/calendar';
import type { ProposeAgainOutcome } from '../../domain/coach/propose-again';
import { CoachInputError, CoachNotFoundError } from '../services/coach/shared';
import { NextCycleConflictError } from '../services/coach/apply/next-cycle';
import { ProposalClosedError } from '../services/coach/proposals';
import { recordServerError, type ServerErrorInput } from '../services/errors';
import {
	proposeAgain,
	type ProposedAgain,
	type ProposeDeps
} from '../services/periodisation/propose';
import { getCurrentProgram } from '../services/programs/index';
import {
	decideNextCycle,
	decideNextWeek,
	getWeeklyReviewView,
	ReviewInputError,
	ReviewNotFoundError,
	ReviewSupersededError,
	type DecideNextCycle,
	type NextCycleOverrides,
	type NextWeekItem,
	type ReviewDeps,
	type WeeklyReviewView
} from '../services/reviews/index';
import type { NextBlockStart } from '../../domain/programming/next-block/dates';
import type { DeloadPlacement } from '../../domain/programming/review/directives';
import { ConflictError } from '../services/training/shared';
import { ownerId } from './read';

/** The toast once next week is generated: 'Next week updated · version 4 · 2 changes were…'. */
export function appliedWords(versionNumber: number | null, passed: number): string {
	const updated =
		versionNumber === null ? 'Next week updated' : `Next week updated · version ${versionNumber}`;
	if (passed === 0) return updated;
	return `${updated} · ${passed} ${passed === 1 ? 'change was' : 'changes were'} for sessions already past`;
}

/** Generate with every change left out: keeping next week as planned is its own action. */
export const NOTHING_TICKED = 'Tick at least one change, or keep next week as planned.';

/** The name prefix of a change's choice field. */
const CHOICE = 'choice:';

/**
 * The posted choices, each change once, at the choice posted beside it (7.6 of the v2/17 spec):
 * - with JavaScript each change taken is an `item` (its id), with `choice:<id>` 'half_step' when
 *   it is taken at its half step (otherwise proposed); a change left out posts neither
 * - without it, the sheet's three radios post `choice:<id>` alone, 'proposed', 'half_step' or
 *   'leave'; an id with no `item` is taken when its choice is proposed or half_step
 * - 'leave' leaves the change out whether or not an `item` was posted for it
 * An id the review does not offer is not dropped here: the service refuses it (next-week.ts
 * choose), so a stale or unknown id is never applied.
 */
export function choicesOf(form: FormData): {
	reviewId: string;
	items: NextWeekItem[];
	note: string | null;
} {
	const posted = form.getAll('item').map(String);
	const chosen = [...form.keys()]
		.filter((name) => name.startsWith(CHOICE))
		.map((name) => name.slice(CHOICE.length));
	const items = [...new Set([...posted, ...chosen])].flatMap((id): NextWeekItem[] => {
		const choice = form.get(`${CHOICE}${id}`);
		if (choice === 'leave') return [];
		if (!posted.includes(id) && choice !== 'proposed' && choice !== 'half_step') return [];
		return [{ id, choice: choice === 'half_step' ? 'half_step' : 'proposed' }];
	});
	const note = String(form.get('note') ?? '').trim();
	return { reviewId: String(form.get('reviewId') ?? ''), items, note: note || null };
}

/** A refused decision as what the card shows; anything else is rethrown. */
function refused(err: unknown) {
	if (err instanceof ReviewInputError || err instanceof CoachInputError)
		return fail(400, { reason: 'invalid' as const, message: err.message });
	if (err instanceof ReviewNotFoundError || err instanceof CoachNotFoundError)
		return fail(404, { reason: 'not_found' as const });
	if (err instanceof ReviewSupersededError) return fail(409, { reason: 'refreshed' as const });
	if (err instanceof ProposalClosedError) return fail(409, { reason: 'decided' as const });
	if (err instanceof ConflictError)
		return fail(409, { reason: 'conflict' as const, conflict: String(err.reason) });
	throw err;
}

/** What the action runs on: the app's database and clock unless given (a test's transaction). */
export type DecideReviewDeps = ReviewDeps;

/**
 * Decide on the review of the week from `weekStartsOn`: 'decide' applies the ticked changes,
 * 'keep' takes none, with the note. Once applied, Train opens at the week that holds next week.
 */
export async function decideReview(
	ownerId: string,
	{ form, mode, weekStartsOn }: { form: FormData; mode: 'decide' | 'keep'; weekStartsOn: IsoDate },
	deps: DecideReviewDeps = {}
) {
	const { reviewId, items, note } = choicesOf(form);
	// A deload (a replan head) is taken whole: its card's Accept posts `accept`, with no change ticked.
	const accept = mode === 'decide' && form.has('accept');
	if (mode === 'decide' && !accept && items.length === 0)
		return fail(400, { reason: 'invalid' as const, message: NOTHING_TICKED });
	try {
		const input =
			mode === 'keep' ? { items: [], note } : { items, ...(accept && { accept: true }) };
		const result = await decideNextWeek(ownerId, reviewId, input, deps);
		// Keep on a review applied meanwhile (another tab, M5's inbox): the card reloads to say so.
		if (result.outcome !== 'applied' || mode === 'keep') return { outcome: result.outcome };
		const next = addDays(weekStartsOn, 7);
		const program = await getCurrentProgram(ownerId, next, { db: deps.db });
		// Train's ?week counts weeks from the program's start, gaps between blocks included.
		const n = program && daysBetween(program.startsOn, next) / 7 + 1;
		return {
			outcome: result.outcome,
			words: appliedWords(result.versionNumber, result.passed),
			href: n ? `/train?week=${n}` : '/train'
		};
	} catch (err) {
		return refused(err);
	}
}

// ---- The next block (a cycle review) -----------------------------------------------------------

/** Where the owner lands once the next block is planned: the whole plan (/train/plan). */
export const PLAN_OVERVIEW_HREF = '/train/plan';

/** The toast once the next block is planned: 'Next block planned · version 3'. */
export const plannedWords = (versionNumber: number | null) =>
	versionNumber === null ? 'Next block planned' : `Next block planned · version ${versionNumber}`;

/** The preview the owner saw no longer matches: the page reloads with the fresh one. */
export const PREVIEW_REFRESHED =
	'Your profile or training changed since this preview, so it has been refreshed. Check it, then start again.';

/**
 * The posted start, its preview's fingerprint and the overrides: each rotated exercise kept as a
 * `keep` (its id), and `deload` as 'first', 'last' or 'none' ('planned', or absent, leaves it).
 * The form carries one `fingerprint:<start>` per start on offer; the chosen start's is the one.
 */
export function cycleChoicesOf(form: FormData): { reviewId: string; input: DecideNextCycle } {
	const start = String(form.get('start') ?? '') as NextBlockStart;
	const fingerprint = form.get(`fingerprint:${start}`);
	const keep = [...new Set(form.getAll('keep').map(String))];
	const deload = String(form.get('deload') ?? 'planned');
	const overrides: NextCycleOverrides = {
		...(keep.length && { keep }),
		...(deload !== 'planned' && { deload: deload as DeloadPlacement })
	};
	return {
		reviewId: String(form.get('reviewId') ?? ''),
		input: {
			start,
			fingerprint: fingerprint === null ? undefined : String(fingerprint),
			...(Object.keys(overrides).length && { overrides })
		}
	};
}

/**
 * Plan the next block from the cycle review's card (cycleChoicesOf), as its preview showed it:
 * - applied (now, or before: a second tap) → { outcome: 'applied', words, href }: the toast and
 *   the whole plan
 * - rejected or superseded meanwhile → { outcome }: the card, reloaded, shows it
 * - a preview gone stale → `fail(409, { reason: 'profile', message })`, and the reload shows the
 *   fresh one; the other failures as decideReview's
 */
export async function decideCycle(
	ownerId: string,
	{ form }: { form: FormData },
	deps: DecideReviewDeps = {}
) {
	const { reviewId, input } = cycleChoicesOf(form);
	try {
		const result = await decideNextCycle(ownerId, reviewId, input, deps);
		if (result.outcome !== 'applied') return { outcome: result.outcome };
		return {
			outcome: result.outcome,
			words: plannedWords(result.versionNumber),
			href: PLAN_OVERVIEW_HREF
		};
	} catch (err) {
		if (err instanceof NextCycleConflictError && err.reason === 'profile')
			return fail(409, { reason: 'profile' as const, message: PREVIEW_REFRESHED });
		return refused(err);
	}
}

// ---- A stale or late deload's 'Propose again' --------------------------------------------------

/** Where a failure is recorded (app_errors): the request's id, method, path, route and app version. */
export type ReviewOrigin = Pick<
	ServerErrorInput,
	'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'
>;

/** What the service answered, as the card reads it (domain/coach/propose-again.ts). */
function againOutcome(made: ProposedAgain): ProposeAgainOutcome {
	switch (made.status) {
		case 'proposed':
			return { status: 'proposed', id: made.proposal.id };
		case 'refused':
			return { status: 'refused', why: made.why };
		case 'unchanged':
			return { status: 'unchanged' };
		case 'not_stale':
			return { status: 'not_stale' };
		case 'not_reproposable':
			return { status: 'not_reproposable' };
	}
}

/**
 * The review page's ?/proposeAgain for a deload that went stale or late: the owner's check first (a
 * signed-out or recovery session is 401, before anything runs), then the review's own proposal asked
 * for again through m7/50's proposeAgain. A key that is not a weekly review, or a review that is not
 * the owner's or not there, is the 404 page. A review with no proposal has nothing to ask for, and a
 * failure is recorded (part propose-again) and answered as failed, so the card offers Try again.
 */
export async function proposeDeloadAgainAction(
	{
		locals,
		weekStartsOn,
		origin
	}: { locals: App.Locals; weekStartsOn: IsoDate | null; origin: ReviewOrigin },
	deps: ProposeDeps = {}
): Promise<ProposeAgainOutcome> {
	const owner = ownerId(locals);
	if (weekStartsOn === null) error(404, 'Not found');
	let view: WeeklyReviewView;
	try {
		view = await getWeeklyReviewView(owner, weekStartsOn, { db: deps.db });
	} catch (err) {
		if (err instanceof ReviewNotFoundError) error(404, 'Not found');
		throw err;
	}
	if (!view.proposal) return { status: 'not_stale' };
	try {
		return againOutcome(await proposeAgain(owner, view.proposal.id, deps));
	} catch (err) {
		if (isHttpError(err)) throw err;
		if (err instanceof CoachNotFoundError) error(404, 'Not found');
		await recordServerError(
			{ error: err, kind: 'app', status: 500, ...origin, context: { part: 'propose-again' } },
			{ db: deps.errorsDb ?? deps.db }
		);
		return { status: 'failed' };
	}
}
