/**
 * ANALYTICS_VERSION on a stored weekly review (services/reviews/weekly.ts): a review computed
 * under version 1's definitions, before a weight goal lost its rate in its final week (#669) and
 * once its target is reached (#674), reads as out of date at today's version, and its refresh is
 * stored at today's version and reads as current.
 *
 * The review is written at version 1 by the services themselves, with ANALYTICS_VERSION held at 1
 * while it is created, so its row and its inputs digest are the ones version 1 stored.
 * Today is Tuesday 17 Nov 2026 in Los Angeles: the reviewed week is 9–15 Nov.
 */
import { describe, expect, it, vi } from 'vitest';
import type * as Version from '../../../src/lib/domain/analytics/version';
import type { Executor } from '../../../src/lib/server/db';
import {
	createWeeklyReview,
	getWeeklyReviewView,
	refreshWeeklyReview
} from '../../../src/lib/server/services/reviews';
import { atLocal } from '../../../src/lib/server/test-support/analytics-fixtures/dashboards';
import { seedAnalyticsFixture } from '../../../src/lib/server/test-support/analytics-fixtures/index';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

/** ANALYTICS_VERSION as the services read it: today's, unless a test holds an older one. */
const version = vi.hoisted(() => ({ held: null as number | null, today: 0 }));
vi.mock('../../../src/lib/domain/analytics/version', async (importOriginal) => {
	const actual = await importOriginal<typeof Version>();
	version.today = actual.ANALYTICS_VERSION;
	return {
		get ANALYTICS_VERSION() {
			return version.held ?? actual.ANALYTICS_VERSION;
		}
	};
});

const TZ = 'America/Los_Angeles';
const TODAY = '2026-11-17';
const REVIEWED = '2026-11-09';
const NOW = atLocal(TODAY, '12:00', TZ);
const now = () => NOW;

/** M6's checkWeek path, as weekly.test.ts's refresh tests take it. */
const M6_PATH = { reader: async () => null };

async function seed(db: Executor) {
	const owner = await makeOwner(db);
	await seedAnalyticsFixture(owner, 'week-complete', { timeZone: TZ, now: NOW }, { db });
	return { owner, deps: { db, now, context: M6_PATH } };
}

describe('a weekly review and ANALYTICS_VERSION', () => {
	it('reads one stored at version 1 as out of date, and its refresh as current', async () => {
		await withRollback(async (db) => {
			const { owner, deps } = await seed(db);
			version.held = 1;
			const old = await createWeeklyReview(
				owner,
				{ weekStartsOn: REVIEWED, today: TODAY },
				deps
			).finally(() => (version.held = null));
			expect(old.review.analyticsVersion).toBe(1);

			const before = await getWeeklyReviewView(owner, REVIEWED, deps);
			expect(before).toMatchObject({ analyticsOutdated: true, stale: true });
			expect(before.laterChanges).toBeGreaterThanOrEqual(1);
			expect(before.decision.state).toBe('undecided');

			const fresh = await refreshWeeklyReview(owner, old.review.id, { today: TODAY }, deps);
			expect(fresh).toMatchObject({ revision: 2, analyticsVersion: version.today });
			const after = await getWeeklyReviewView(owner, REVIEWED, deps);
			expect(after).toMatchObject({
				review: { id: fresh.id },
				analyticsOutdated: false,
				stale: false,
				laterChanges: 0
			});
		});
	});

	it('reads one stored at today’s version as current', async () => {
		await withRollback(async (db) => {
			const { owner, deps } = await seed(db);
			const { review } = await createWeeklyReview(
				owner,
				{ weekStartsOn: REVIEWED, today: TODAY },
				deps
			);
			expect(review.analyticsVersion).toBe(version.today);
			expect(await getWeeklyReviewView(owner, REVIEWED, deps)).toMatchObject({
				analyticsOutdated: false,
				stale: false,
				laterChanges: 0
			});
		});
	});
});
