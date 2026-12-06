/**
 * The reviews list's counts and names (v2/17a, spec 4.6) on real Postgres: `listReviews` reads a
 * weekly review's and a block review's sessions completed and planned, and a block's name, from the
 * stored snapshot in the same statement, and a block review's program and block lineage; a review written before M6 reads none of them (null), and
 * a row whose snapshot holds something else under those keys still lists instead of failing.
 */
import { describe, expect, it } from 'vitest';
import {
	cycleReviews,
	programBlocks,
	programs,
	programVersions,
	weeklyReviews,
	type Executor
} from '../../../src/lib/server/db';
import type { CycleReviewSnapshot } from '../../../src/lib/domain/programming/review/cycle-snapshot';
import type { WeeklyReviewSnapshot } from '../../../src/lib/domain/programming/review/snapshot';
import {
	listReviews,
	storeCycleReview,
	storeWeeklyReview
} from '../../../src/lib/server/services/reviews/store';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const DIGEST = '0123456789abcdef';
const at = new Date('2026-11-16T09:00:00Z');
const now = () => at;

function addDays(date: string, days: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

const brief = (kind: 'weekly' | 'cycle', from: string, to: string) => ({
	kind,
	from,
	to,
	summary: 'A review',
	findings: []
});

const weeklySnapshot = (weekStartsOn: string, planned: number, completed: number) =>
	({
		version: 1,
		weekStartsOn,
		computedOn: '2026-11-16',
		timeZone: 'America/Los_Angeles',
		analyticsVersion: 1,
		inputsDigest: DIGEST,
		adherence: { planned, completed, skipped: 0, missed: planned - completed, pct: 100 },
		fatigue: { level: 'none', reasons: [] },
		next: { weekStartsOn: addDays(weekStartsOn, 7), state: 'planned', kind: null },
		noProposal: null,
		brief: brief('weekly', weekStartsOn, addDays(weekStartsOn, 6))
	}) as unknown as WeeklyReviewSnapshot;

const cycleSnapshot = (from: string, name: string, planned: number, completed: number) => {
	const to = addDays(from, 27);
	return {
		version: 1,
		block: { lineage: 'block', name, phase: 'baseline', from, to, weeks: 4 },
		computedOn: '2026-11-16',
		timeZone: 'America/Los_Angeles',
		analyticsVersion: 1,
		inputsDigest: DIGEST,
		adherence: {
			planned,
			completed,
			skipped: 0,
			missed: planned - completed,
			pct: 90,
			verdictsWithheld: false,
			weeks: [],
			oftenMissed: []
		},
		goals: [],
		effectiveness: [],
		volume: [],
		fatigue: { level: 'none', reasons: [], deloadPlanned: false },
		deloadNeed: { verdict: 'not_needed', reasons: [] },
		previous: null,
		next: null,
		brief: brief('cycle', from, to)
	} as unknown as CycleReviewSnapshot;
};

async function setup(db: Executor) {
	const ownerId = await makeOwner(db);
	const [program] = await db.insert(programs).values({ ownerId, title: 'Fight camp' }).returning();
	const programId = program!.id;
	const [version] = await db
		.insert(programVersions)
		.values({
			programId,
			number: 1,
			parentVersionId: null,
			createdBy: 'rules',
			summary: 'Version 1',
			startsOn: '2026-10-05',
			firstPlannedDay: '2026-10-05'
		})
		.returning();
	const versionId = version!.id;
	const block = async (position: number, startsOn: string, endsOn: string, name: string) => {
		const [row] = await db
			.insert(programBlocks)
			.values({ programId, position, phase: 'baseline', name, startsOn, endsOn })
			.returning();
		return row!.lineageId;
	};
	return { ownerId, programId, versionId, block };
}

describe('the list’s counts and names', () => {
	it('reads a week’s and a block’s sessions and a block’s name through listReviews', async () => {
		await withRollback(async (db) => {
			const s = await setup(db);
			const week = '2026-11-09';
			await storeWeeklyReview(
				s.ownerId,
				{
					weekStartsOn: week,
					snapshot: weeklySnapshot(week, 6, 5) as never,
					summary: 'Five of six',
					snapshotVersion: 1,
					analyticsVersion: 1,
					inputsDigest: DIGEST,
					programId: s.programId,
					versionId: s.versionId
				},
				{ db, now }
			);
			// A week with nothing planned: the zero is a count, not a missing one.
			const quiet = '2026-11-02';
			await storeWeeklyReview(
				s.ownerId,
				{
					weekStartsOn: quiet,
					snapshot: weeklySnapshot(quiet, 0, 0) as never,
					summary: 'A week off',
					snapshotVersion: 1,
					analyticsVersion: 1,
					inputsDigest: DIGEST,
					programId: s.programId,
					versionId: s.versionId
				},
				{ db, now }
			);
			const from = '2026-10-05';
			const lineage = await s.block(1, from, addDays(from, 27), 'Base');
			await storeCycleReview(
				s.ownerId,
				{
					programId: s.programId,
					blockLineageId: lineage,
					snapshot: cycleSnapshot(from, 'Base', 24, 23) as never,
					summary: 'Base: 23 of 24',
					snapshotVersion: 1,
					analyticsVersion: 1,
					inputsDigest: DIGEST,
					versionId: s.versionId,
					blockStartsOn: from,
					blockEndsOn: addDays(from, 27)
				},
				{ db, now }
			);

			const { items } = await listReviews(s.ownerId, { limit: 10 }, { db });
			expect(items.map((i) => [i.kind, i.startsOn, i.counts, i.name])).toEqual([
				['weekly', week, { completed: 5, planned: 6 }, null],
				['weekly', quiet, { completed: 0, planned: 0 }, null],
				['cycle', from, { completed: 23, planned: 24 }, 'Base']
			]);
			// A block's review says whose block it is (what `toRead` matches against the current
			// program); a week's names neither.
			expect(items.map((i) => [i.kind, i.programId, i.blockLineage])).toEqual([
				['weekly', null, null],
				['weekly', null, null],
				['cycle', s.programId, lineage]
			]);
		});
	});

	it('reads null counts for a review written before M6, and survives a snapshot of another shape', async () => {
		await withRollback(async (db) => {
			const s = await setup(db);
			const lineage = await s.block(1, '2026-10-05', '2026-11-01', 'Base');
			await db.insert(cycleReviews).values({
				ownerId: s.ownerId,
				programId: s.programId,
				blockLineageId: lineage,
				snapshot: { anything: true },
				summary: 'An old block'
			});
			// Version 0 rows kept whatever their writer stored: a count that is not a number, a
			// fraction, a name that is not text.
			await db.insert(weeklyReviews).values([
				{
					ownerId: s.ownerId,
					weekStartsOn: '2026-10-26',
					snapshot: { adherence: { completed: 'many', planned: 3.5 } },
					summary: 'An old week'
				},
				{
					ownerId: s.ownerId,
					weekStartsOn: '2026-10-19',
					snapshot: { adherence: 'none' },
					summary: 'An older week'
				}
			]);

			const { items } = await listReviews(s.ownerId, { limit: 10 }, { db });
			expect(items.map((i) => [i.kind, i.summary, i.legacy, i.counts, i.name])).toEqual([
				['weekly', 'An old week', true, null, null],
				['weekly', 'An older week', true, null, null],
				['cycle', 'An old block', true, null, null]
			]);
		});
	});
});
