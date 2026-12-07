/**
 * Reviews write themselves (spec v2/17b, section 3) on real Postgres: loading the reviews screen
 * writes the review that is due, once, and the same review is the one a second load, a second tab
 * or Today's `?/createCycle` finds.
 *
 * - `week-complete`: last week is due and the plan covers it. One load writes its review (one live
 *   row; the fixture's next week gets no proposal); a second load writes nothing.
 * - `next-week-deload`: the same when next week is already a planned deload: one live review and
 *   its one proposal (a move, no sets cut), neither written twice by a second load.
 * - `block-end`: the block is finished, so its review is due, and so is this week's (all done).
 *   Both are written, each once; the block's review proposes the next block (one proposal), the
 *   week's has no proposal of its own (next week starts the new block).
 * - Two tabs: both loads reach their create while another transaction holds the owner's review
 *   lock (the lock every create takes), so they race at the lock itself, not by luck. Once it is
 *   released they write one review between them, and a create racing them (the `createCycle`
 *   action Today posts) finds it. That is the whole idempotency: the services re-read the live
 *   review under the lock, and the unique index on live reviews would refuse a second.
 * - A write that fails is recorded and returned, never thrown, and leaves nothing half written.
 * - Progress's home (v2/17h): the prompt with `write: true` writes the finished block's review and
 *   reads it as `ready`, the whole screen once, with the stored snapshot's words; Today's prompt
 *   (no `write`) writes nothing and has no `ready`.
 *
 * Los Angeles; today is Wednesday 18 Nov 2026 at noon.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
	coachProposals,
	cycleReviews,
	getDb,
	weeklyReviews,
	type Executor
} from '../../../src/lib/server/db';
import { createReviewsRepository } from '../../../src/lib/server/db/repositories/reviews';
import {
	getLiveWeeklyReview,
	reviewableWeek,
	unreviewedBlock
} from '../../../src/lib/server/services/reviews';
import { atLocal } from '../../../src/lib/server/test-support/analytics-fixtures/dashboards';
import { seedAnalyticsFixture } from '../../../src/lib/server/test-support/analytics-fixtures/index';
import type { ReviewFixtureResult } from '../../../src/lib/server/test-support/analytics-fixtures/reviews';
import { createCycle } from '../../../src/routes/(app)/progress/reviews/[[key]]/load';
import {
	ensureDueReviews,
	loadReviewPrompt
} from '../../../src/routes/(app)/progress/review-prompt.server';
import { holdTransaction, lockWaiters, withCommitted } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const TZ = 'America/Los_Angeles';
const TODAY = '2026-11-18';
const LAST_WEEK = '2026-11-09';
const THIS_WEEK = '2026-11-16';
const now = () => atLocal(TODAY, '12:00', TZ);

async function seed(db: Executor, fixture: string) {
	const owner = await makeOwner(db);
	const seeded = (await seedAnalyticsFixture(
		owner,
		fixture,
		{ timeZone: TZ, now: now() },
		{ db }
	)) as unknown as ReviewFixtureResult;
	return { owner, seeded, deps: { db, now } };
}

/** What the owner has stored: reviews of both kinds (every revision) and the proposals they link. */
async function stored(db: Executor, owner: string) {
	const count = async (table: typeof weeklyReviews | typeof cycleReviews | typeof coachProposals) =>
		(
			await db
				.select({ n: sql<number>`count(*)::int` })
				.from(table)
				.where(eq(table.ownerId, owner))
		)[0]!.n;
	const live = async (table: typeof weeklyReviews | typeof cycleReviews) =>
		(
			await db
				.select({ n: sql<number>`count(*)::int` })
				.from(table)
				.where(and(eq(table.ownerId, owner), isNull(table.supersededAt)))
		)[0]!.n;
	return {
		weekly: await count(weeklyReviews),
		weeklyLive: await live(weeklyReviews),
		cycle: await count(cycleReviews),
		cycleLive: await live(cycleReviews),
		proposals: await count(coachProposals)
	};
}

describe('loading the reviews writes what is due', () => {
	it('writes last week once, with no proposal of its own; a second load writes nothing', async () => {
		await withCommitted(async (db) => {
			const { owner, deps } = await seed(db, 'week-complete');
			// Due, covered by the plan, and not yet written.
			expect(await reviewableWeek(owner, TODAY, deps)).toEqual({
				weekStartsOn: LAST_WEEK,
				reason: 'ended'
			});
			expect(await stored(db, owner)).toMatchObject({ weekly: 0, cycle: 0 });

			await expect(ensureDueReviews(owner, TODAY, deps)).resolves.toEqual({ failed: [] });
			const written = await stored(db, owner);
			expect(written).toMatchObject({ weekly: 1, weeklyLive: 1, cycle: 0, proposals: 0 });
			expect(await getLiveWeeklyReview(owner, LAST_WEEK, deps)).toMatchObject({
				weekStartsOn: LAST_WEEK
			});
			// It is no longer due, so the list reads it as a review.
			expect((await reviewableWeek(owner, TODAY, deps))?.weekStartsOn).not.toBe(LAST_WEEK);

			// A second load, and a third: nothing more is written.
			await ensureDueReviews(owner, TODAY, deps);
			await ensureDueReviews(owner, TODAY, deps);
			expect(await stored(db, owner)).toEqual(written);
		});
	});

	it('writes last week’s review and its one proposal once when next week is already a deload', async () => {
		await withCommitted(async (db) => {
			const { owner, deps } = await seed(db, 'next-week-deload');
			expect((await reviewableWeek(owner, TODAY, deps))?.weekStartsOn).toBe(LAST_WEEK);

			await ensureDueReviews(owner, TODAY, deps);
			const written = await stored(db, owner);
			expect(written).toMatchObject({ weekly: 1, weeklyLive: 1, cycle: 0, proposals: 1 });

			// A second load writes neither the review nor a second proposal.
			await ensureDueReviews(owner, TODAY, deps);
			expect(await stored(db, owner)).toEqual(written);
		});
	});

	it('writes a finished block’s review and this week’s, each once; Today’s createCycle finds the block’s', async () => {
		await withCommitted(async (db) => {
			const { owner, seeded, deps } = await seed(db, 'block-end');
			const block = await unreviewedBlock(owner, TODAY, deps);
			expect(block).toMatchObject({ reviewable: true });
			expect((await reviewableWeek(owner, TODAY, deps))?.weekStartsOn).toBe(THIS_WEEK);

			await expect(ensureDueReviews(owner, TODAY, deps)).resolves.toEqual({ failed: [] });
			expect(await stored(db, owner)).toMatchObject({
				...{ weekly: 1, weeklyLive: 1, cycle: 1, cycleLive: 1, proposals: 1 }
			});
			expect(await unreviewedBlock(owner, TODAY, deps)).toBeNull();

			// Today's block day posts ?/createCycle: it answers the review the load wrote.
			const before = await stored(db, owner);
			const target = { programId: seeded.programId!, blockLineage: block!.blockLineage };
			const opened = await createCycle(owner, target, now(), { db });
			expect(opened).toMatchObject({ ok: true, key: expect.stringMatching(/^c-/) });
			await ensureDueReviews(owner, TODAY, deps);
			expect(await stored(db, owner)).toEqual(before);
		});
	});
});

describe('Progress’s home leads with a finished block’s review (v2/17h)', () => {
	it('writes it on load and reads it as ready; without write nothing is written', async () => {
		await withCommitted(async (db) => {
			const { owner, deps } = await seed(db, 'block-end');
			const block = await unreviewedBlock(owner, TODAY, deps);

			// Today's read: the block is due, and nothing is written or ready.
			const today = await loadReviewPrompt(owner, TODAY, deps);
			expect(today).toMatchObject({ kind: 'cycle', state: 'due' });
			expect(today?.ready).toBeUndefined();
			expect(await stored(db, owner)).toMatchObject({ weekly: 0, cycle: 0 });

			// The home's: written first, then the review to read, whole.
			const home = await loadReviewPrompt(owner, TODAY, { ...deps, write: true });
			expect(await stored(db, owner)).toMatchObject({ cycleLive: 1 });
			expect(home).toMatchObject({ kind: 'cycle', state: 'reviewed' });
			expect(home?.ready).toEqual({
				id: expect.stringMatching(/^[0-9a-f-]{36}$/),
				lineage: block!.blockLineage,
				statement: `${block!.name} is finished. Your review is ready`,
				lead: expect.stringMatching(/^Four weeks.*Here’s what it built, and what I’d change for \S/)
			});
			expect(home?.href).toBe(`/progress/reviews/c-${home!.ready!.id}`);
		});
	});
});

describe('two tabs loading at once', () => {
	it('write one review between them, even when both reach the create together', async () => {
		await withCommitted(async (db) => {
			const { owner, seeded, deps } = await seed(db, 'block-end');
			const dbs = { db: getDb(), now };

			// Another transaction holds the owner's review lock: both loads read what is due, find it
			// unwritten and wait at the create.
			const holder = await holdTransaction((tx) => createReviewsRepository(tx).lock(owner));
			const tabs = [ensureDueReviews(owner, TODAY, dbs), ensureDueReviews(owner, TODAY, dbs)];
			await lockWaiters(2);
			expect(await stored(db, owner)).toMatchObject({ weekly: 0, cycle: 0 });

			// Today's `?/createCycle` joins the queue at the same lock.
			const target = {
				programId: seeded.programId!,
				blockLineage: (await unreviewedBlock(owner, TODAY, deps))!.blockLineage
			};
			const posted = createCycle(owner, target, now(), { db: getDb() });
			await lockWaiters(3);
			await holder.commit();

			const [first, second] = await Promise.all(tabs);
			expect(first).toEqual({ failed: [] });
			expect(second).toEqual({ failed: [] });
			expect(await posted).toMatchObject({ ok: true });

			// One of each, and the block's one proposal: the second tab found the first's review.
			expect(await stored(db, owner)).toEqual({
				...{ weekly: 1, weeklyLive: 1, cycle: 1, cycleLive: 1 },
				proposals: 1
			});
		});
	});
});

describe('a write that fails', () => {
	it('is recorded and returned, never thrown, and the other review is still written', async () => {
		await withCommitted(async (db) => {
			const { owner, deps } = await seed(db, 'block-end');
			const recorded: unknown[] = [];
			const boom = new Error('the cycle write failed');
			const { failed } = await ensureDueReviews(owner, TODAY, {
				...deps,
				createCycle: () => Promise.reject(boom),
				record: async (input) => {
					recorded.push(input);
					return null;
				}
			});
			expect(failed).toEqual([
				{ kind: 'cycle', key: `b-${(await unreviewedBlock(owner, TODAY, deps))!.blockLineage}` }
			]);
			expect(recorded).toMatchObject([
				{ error: boom, kind: 'load', context: { load: 'reviews-write' } }
			]);
			// The week was written on its own; the block stays due, to be written when tapped.
			expect(await stored(db, owner)).toMatchObject({ weekly: 1, cycle: 0 });
			expect(await unreviewedBlock(owner, TODAY, deps)).toMatchObject({ reviewable: true });
		});
	});
});
