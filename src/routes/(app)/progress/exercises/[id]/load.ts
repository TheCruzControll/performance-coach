/**
 * What the exercise detail (/progress/exercises/[id]) renders on the server (+page.server.ts),
 * kept apart so a test runs the real load. The exercise service (getExerciseAnalytics) gives the
 * lift's canonical numbers with their words in the profile's units; lift.ts words them into a
 * LiftScreen (the sentence, the chart, the rows and the sub-screens), and the page draws what it is
 * given.
 *
 * - An unknown, malformed or another owner's id is the 404 page in the shell (TrainingNotFoundError).
 * - Any other failure is recorded as a server error (kind 'load') and the screen shows its
 *   load-failed state with Try again, inside the shell, instead of the 500 page.
 * - The lift's sub-screens (Records, Sessions, How it's worked out, Week by week) are in the one
 *   read: `?show=` opens them from it, so this load is not asked again for one.
 */
import { error } from '@sveltejs/kit';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { ownerToday } from '#lib/server/local-date.ts';
import { getExerciseAnalytics } from '#lib/server/services/analytics/exercise.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import {
	resolveDeps,
	TrainingNotFoundError,
	type TrainingDeps
} from '#lib/server/services/training/shared.ts';
import type { LiftScreen } from './lift-screen.ts';
import { liftScreen } from './lift.ts';

export type ExerciseDetailData =
	{ failed: true; period: Period } | { failed: false; period: Period; lift: LiftScreen };

export interface ExerciseDetailRequest {
	exerciseId: string;
	period: Period;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface ExerciseDetailDeps extends Pick<TrainingDeps, 'db'> {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	/** The exercise read; getExerciseAnalytics unless given. */
	analytics?: typeof getExerciseAnalytics;
	record?: typeof recordServerError;
	today?: typeof ownerToday;
}

/** The exercise detail on the owner's day at `now`: 404 for an unknown id, failing soft otherwise. */
export async function loadExerciseDetail(
	ownerId: string,
	{ exerciseId, period, origin }: ExerciseDetailRequest,
	now: Date,
	{
		db,
		errorsDb,
		analytics = getExerciseAnalytics,
		record = recordServerError,
		today: dayOf = ownerToday
	}: ExerciseDetailDeps = {}
): Promise<ExerciseDetailData> {
	try {
		const today = await dayOf(ownerId, now, { db });
		const a = await analytics(resolveDeps({ db }).db, ownerId, exerciseId, { period, today });
		return { failed: false, period, lift: liftScreen(a, today) };
	} catch (err) {
		if (err instanceof TrainingNotFoundError) error(404, 'Not found');
		await record(
			{
				...{ error: err, kind: 'load', status: 500, ...origin },
				context: { load: 'progress-exercise', period }
			},
			{ db: errorsDb }
		);
		return { failed: true, period };
	}
}
