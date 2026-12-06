/**
 * The review specs' support (`*.serial.e2e.ts`): a review scenario seeded through the real
 * services by the analytics test route, at dates the server works out from the owner's today.
 *
 * - Pin the browser to the zone the route records: `test.use({ timezoneId: ANALYTICS_TZ })`.
 * - Use the dates seedReview returns (`review`: the week, or the block, to review); never work
 *   one out in the spec.
 * - Compare reviews, their revisions, program versions and decisions with e2e/oracles/reviews.ts,
 *   which reads them in SQL with no app code.
 *
 * Written once and never edited: a later slice adds a scenario file on the server
 * (src/lib/server/test-support/analytics-fixtures/) and an oracle file here.
 */
import type { APIRequestContext } from '@playwright/test';
import { weekdayOf } from '../src/lib/domain/calendar';
import type { ReviewTarget } from '../src/lib/server/test-support/analytics-fixtures/reviews';
import { seedAnalytics, type SeededAnalytics } from './analytics-support';
import { resetCoach } from './coach-support';
import { resetPrograms } from './program-support';

export { ANALYTICS_TZ, auditBothThemes, query } from './analytics-support';
export type { ReviewTarget };

/** The review scenarios (src/lib/server/test-support/analytics-fixtures/reviews.ts). */
export type ReviewScenario =
	| 'week-almost-complete'
	| 'week-complete'
	| 'week-late'
	| 'next-week-deload'
	| 'block-end'
	| 'block-end-late';

export interface SeededReview extends SeededAnalytics {
	review: ReviewTarget;
}

/**
 * No program, log, proposal or review (M3's resetPrograms), no coach row or fault and the turn
 * rate limit cleared (M5's resetCoach, which also blanks the training profile).
 */
export async function resetReviews(request: APIRequestContext): Promise<void> {
	await resetPrograms();
	await resetCoach(request);
}

/** Reset, then seed `scenario` in ANALYTICS_TZ: its ids, its dates and what to review. */
export async function seedReview(
	request: APIRequestContext,
	scenario: ReviewScenario
): Promise<SeededReview> {
	await resetReviews(request);
	return (await seedAnalytics(request, scenario)) as SeededReview;
}

/**
 * Whether the owner's today is a Sunday. On a Sunday every session of this week (Monday to
 * Saturday) is logged, so the weeks the fixtures leave for the list to write differ: this week's
 * review is due early (EARLY_REVIEW) and the block's last week is this one, so one load writes this
 * week's review and the block's, and last week, the week seeded to review, stays a 'Not reviewed'
 * row until it is tapped. On any other day the load writes last week's and nothing else.
 */
export const isSunday = (seeded: Pick<SeededReview, 'today'>) => weekdayOf(seeded.today) === 'sun';

/**
 * The week a reviews load writes (or, with its write failing, leaves as the due row) on the
 * 'week-complete' and 'next-week-deload' scenarios: the week seeded to review, or, on a Sunday,
 * this week.
 */
export const dueWeek = (seeded: SeededReview) =>
	isSunday(seeded)
		? seeded.weekStart
		: seeded.review.kind === 'weekly'
			? seeded.review.weekStartsOn
			: '';
