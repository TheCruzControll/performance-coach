/**
 * The review prompt Progress's Overview puts at the top when a week or a block completes (m6
 * review-entry-points): one tap from creating its review, or from reading it once it exists.
 * Today reads it too: a block's is its day, with the create form, and a week's its one line. Words are composed here, with the data they describe, so the prompt ships
 * none of the vocabulary. Kept out of the loads so a test runs it with the services faked.
 *
 * One prompt at most, read one query at a time, in this order:
 * 1. a block to review (cycle-review-service's unreviewedBlock, reviewable today): 'Block
 *    complete', whose review covers its last week too
 * 2. a started block's review, newest block first, until SEE_REVIEW_DAYS after the block ends:
 *    the ended block's too once the next one has started, so its last week is not asked again
 * 3. a week to review (weekly-review-service's reviewableWeek): 'Your week in review is ready'
 * 4. this week's review (written early), else last week's: 'See your review'
 *
 * Only with a program, and only for a week its plan covers: the week before week 1, a bridge week
 * between blocks (or one after everything planned) has nothing to review, though the reviews
 * list still offers it.
 *
 * The same rules say what `ensureDueReviews` writes (v2/17b): reviews write themselves, so the
 * Reviews load calls it before it reads, and Progress's home does with `write: true` (v2/17h). A
 * block's review, once written, is also the home's full screen once (`ready`, review-words.ts
 * readyWords): the home's load drops it when the cookie says it has been dealt with.
 */
import { resolve } from '$app/paths';
import { addDays, mondayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { BRIDGE_PHASE } from '#lib/domain/programming/next-block/dates.ts';
import { getCurrentProgram } from '#lib/server/services/programs/index.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import {
	createCycleReview,
	createWeeklyReview,
	CycleReviewNotReviewableError,
	getLiveCycleReview,
	getLiveWeeklyReview,
	reviewableWeek,
	unreviewedBlock,
	WeeklyReviewNotReviewableError
} from '#lib/server/services/reviews/index.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { ReviewPromptView } from '#lib/ui/analytics/review-prompt.ts';
import { shortDate } from '#lib/ui/program/words.ts';
import { readyWords } from './reviews/[[key]]/review-words.ts';

/**
 * How long 'See your review' stays once the review exists, in days after the reviewed week or
 * block ends: through the week after it. The m6-plan leaves it open; change it here.
 */
export const SEE_REVIEW_DAYS = 7;

/**
 * The reviews list's words for a refusal (NOT_REVIEWABLE_WORDS and CYCLE_NOT_REVIEWABLE_WORDS in
 * ReviewList.svelte), which the prompt repeats: change them together. Copied, not imported, so
 * the reviews route's initial JS does not grow.
 */
const NOT_READY = {
	weekly: 'Your review is ready after Sunday, or once every session is done or skipped',
	cycle: 'Your cycle review is ready once the block ends, or once its last week is done'
} as const;

/** The reads the prompt's rules make, each replaceable by a test. */
export interface ReviewReads extends Pick<TrainingDeps, 'db'> {
	program?: typeof getCurrentProgram;
	block?: typeof unreviewedBlock;
	cycleReview?: typeof getLiveCycleReview;
	week?: typeof reviewableWeek;
	weekReview?: typeof getLiveWeeklyReview;
}

export interface ReviewPromptDeps extends ReviewReads {
	/** Write the due reviews first (ensureDueReviews): Progress's home, which reviews write themselves on. */
	write?: boolean;
	/** What a failed write is recorded under (`ensureDueReviews`): the request, and the database it goes to. */
	origin?: WriteOrigin;
	errorsDb?: TrainingDeps['db'];
	ensure?: typeof ensureDueReviews;
}

const reviewsHref = (key?: string) => resolve('/(app)/progress/reviews/[[key]]', { key });
const span = (from: IsoDate, to: IsoDate) => `${shortDate(from)} – ${shortDate(to)}`;

/** What the prompt's rules read of the current program. */
export type PromptProgram = Pick<
	NonNullable<Awaited<ReturnType<typeof getCurrentProgram>>>,
	'id' | 'blocks' | 'firstPlannedDay' | 'lastPlannedDay'
>;

/**
 * The program's planned blocks, less a late start's bridge (BRIDGE_PHASE, the only block of that
 * phase): its weeks are unplanned.
 */
export const plannedBlocks = (program: Pick<PromptProgram, 'blocks'>) =>
	program.blocks.filter((b) => b.plannedWeeks > 0 && b.phase !== BRIDGE_PHASE);

/**
 * The planned blocks whose review the prompt offers on `today` (a started block, until
 * SEE_REVIEW_DAYS after it ends), the newest block first.
 */
export const recentBlocks = (program: Pick<PromptProgram, 'blocks'>, today: IsoDate) =>
	plannedBlocks(program)
		.filter((b) => b.startsOn <= today && today <= addDays(b.endsOn, SEE_REVIEW_DAYS))
		.reverse();

/**
 * Whether the week from `monday` is one the plan covers: a week of a planned block, from the
 * program's first planned day. Never the week before week 1, a bridge week or one after everything
 * planned.
 */
export const coveredWeek = (program: PromptProgram) => {
	const planned = plannedBlocks(program);
	return (monday: IsoDate) =>
		addDays(monday, 6) >= program.firstPlannedDay &&
		monday <= program.lastPlannedDay &&
		planned.some((b) => b.startsOn <= addDays(monday, 6) && monday <= b.endsOn);
};

/** Where a failed write is recorded from: the request that asked for it (ReviewsRequest.origin). */
export type WriteOrigin = Pick<
	ServerErrorInput,
	'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'
>;

/** What ensureDueReviews may be given beyond the prompt's reads. */
export interface EnsureDeps extends ReviewReads {
	/** The request a failed write is recorded under (app_errors). */
	origin?: WriteOrigin;
	/** Where it is recorded: the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	record?: typeof recordServerError;
	createWeekly?: typeof createWeeklyReview;
	createCycle?: typeof createCycleReview;
	now?: () => Date;
}

/** A review the load could not write: its kind and the list's key for it ('w-<monday>', 'b-<lineage>'). */
export interface FailedWrite {
	kind: 'weekly' | 'cycle';
	key: string;
}

/**
 * Reviews write themselves (spec v2/17, 3.1): the first load that finds a review due writes it, so
 * the owner never presses Create. It applies the prompt's rules, not the list's: with a current
 * program, (1) the block `unreviewedBlock` offers when it is reviewable, then (2) the week
 * `reviewableWeek` offers, only when the plan covers it (`coveredWeek`: never the week before week 1,
 * a bridge week or one after everything planned).
 *
 * Both services are idempotent under the owner's review lock (an advisory lock held for the create's
 * transaction, which re-reads the live review under it), so a second tab, a second load or Today's
 * `?/createCycle` racing this one writes nothing twice: the late one finds the review and returns it.
 *
 * Each create is tried on its own. A throw is recorded (kind 'load', context load 'reviews-write' and
 * the key) and returned in `failed`; it never fails the load. A review that stopped being reviewable
 * between the read and the create (a session logged in the meantime) is not a failure: nothing is
 * written and nothing recorded.
 */
export async function ensureDueReviews(
	ownerId: string,
	today: IsoDate,
	{
		db,
		program: currentProgram = getCurrentProgram,
		block: blockToReview = unreviewedBlock,
		week: weekToReview = reviewableWeek,
		origin,
		errorsDb,
		record = recordServerError,
		createWeekly = createWeeklyReview,
		createCycle = createCycleReview,
		now
	}: EnsureDeps = {}
): Promise<{ failed: FailedWrite[] }> {
	const failed: FailedWrite[] = [];
	const program = await currentProgram(ownerId, today, { db });
	if (!program) return { failed };

	const attempt = async (
		failure: FailedWrite,
		notReviewable: new (...args: never[]) => Error,
		write: () => Promise<unknown>
	) => {
		try {
			await write();
		} catch (err) {
			if (err instanceof notReviewable) return;
			failed.push(failure);
			await record(
				{
					...{ error: err, kind: 'load', status: 500, ...origin },
					context: { load: 'reviews-write', key: failure.key }
				},
				{ db: errorsDb }
			);
		}
	};

	const due = await blockToReview(ownerId, today, { db });
	if (due?.reviewable) {
		const { programId, blockLineage } = due;
		await attempt({ kind: 'cycle', key: `b-${blockLineage}` }, CycleReviewNotReviewableError, () =>
			createCycle(ownerId, { programId, blockLineage, today }, { db, ...(now && { now }) })
		);
	}

	const week = await weekToReview(ownerId, today, { db });
	if (week && coveredWeek(program)(week.weekStartsOn)) {
		const weekStartsOn = week.weekStartsOn;
		await attempt(
			{ kind: 'weekly', key: `w-${weekStartsOn}` },
			WeeklyReviewNotReviewableError,
			() =>
				createWeekly(
					ownerId,
					{ weekStartsOn, today },
					{ db, ...(now && { now }), ...(origin && { context: { origin, errorsDb } }) }
				)
		);
	}
	return { failed };
}

/** The prompt on the owner's `today`, or null when no review is due or newly written. */
export async function loadReviewPrompt(
	ownerId: string,
	today: IsoDate,
	{
		db,
		program: currentProgram = getCurrentProgram,
		block: blockToReview = unreviewedBlock,
		cycleReview = getLiveCycleReview,
		week: weekToReview = reviewableWeek,
		weekReview = getLiveWeeklyReview,
		write = false,
		origin,
		errorsDb,
		ensure = ensureDueReviews
	}: ReviewPromptDeps = {}
): Promise<ReviewPromptView | null> {
	// Reviews write themselves: Progress's home asks for the due ones to be written before it reads
	// (a failure is recorded and leaves the prompt's own 'due' state, which Create opens as before).
	if (write)
		await ensure(ownerId, today, {
			db,
			program: currentProgram,
			block: blockToReview,
			week: weekToReview,
			...(origin && { origin }),
			...(errorsDb && { errorsDb })
		});
	const program = await currentProgram(ownerId, today, { db });
	if (!program) return null;

	const due = await blockToReview(ownerId, today, { db });
	if (due?.reviewable) {
		const { programId, blockLineage, name, startsOn, endsOn } = due;
		return {
			kind: 'cycle',
			state: 'due',
			title: 'Block complete — review it and plan the next',
			summary: `${name} · ${span(startsOn, endsOn)}: what it built, and how your next block starts.`,
			href: null,
			create: { action: `${reviewsHref()}?/createCycle`, fields: { programId, blockLineage } },
			notReady: NOT_READY.cycle
		};
	}

	for (const block of recentBlocks(program, today)) {
		const review = await cycleReview(ownerId, program.id, block.lineage, { db });
		if (review) {
			const words = readyWords(review.read.legacy ? null : review.read.snapshot);
			return {
				...seen('cycle', 'Your block in review', `c-${review.id}`, review.summary),
				ready: { id: review.id, lineage: block.lineage, ...words }
			};
		}
	}

	const covered = coveredWeek(program);
	const week = await weekToReview(ownerId, today, { db });
	if (week && covered(week.weekStartsOn)) {
		const monday = week.weekStartsOn;
		return {
			kind: 'weekly',
			state: 'due',
			title: 'Your week in review is ready',
			summary: `${span(monday, addDays(monday, 6))}: how it went, and what changes next week.`,
			href: null,
			create: { action: `${reviewsHref()}?/create`, fields: { weekStartsOn: monday } },
			notReady: NOT_READY.weekly
		};
	}

	const thisWeek = mondayOf(today);
	for (const monday of [thisWeek, addDays(thisWeek, -7)]) {
		if (!covered(monday)) continue;
		const review = await weekReview(ownerId, monday, { db });
		if (review) return seen('weekly', 'Your week in review', `w-${monday}`, review.summary);
	}
	return null;
}

function seen(
	kind: ReviewPromptView['kind'],
	title: string,
	key: string,
	summary: string
): ReviewPromptView {
	const href = reviewsHref(key);
	return { kind, state: 'reviewed', title, summary, href, create: null, notReady: NOT_READY[kind] };
}
