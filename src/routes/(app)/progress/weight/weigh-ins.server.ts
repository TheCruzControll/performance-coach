/**
 * What Weigh-ins (/progress/weight) renders on the server (spec v2/18, 6): the owner's weigh-ins
 * of the last `months` months, grouped by month in words (screens/weigh-ins.ts). Kept apart from
 * +page.server.ts so a test runs the real load.
 *
 * It fails soft: a failed read is recorded as a server error (kind 'load', context `weighIns`)
 * and the page says its weigh-ins did not load, with Try again, inside the shell, instead of the
 * 500 page. The test cookie `pc-test-fail=progress-weigh-ins` (test routes only) forces it.
 */
import type { Cookies } from '@sveltejs/kit';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { testRoutesEnabled } from '#lib/server/env.ts';
import { ownerToday } from '#lib/server/local-date.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { listWeighIns } from '#lib/server/services/weight/index.ts';
import { resolveDeps, type TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { WeighInsData } from '../screen.ts';
import { failedWeighIns, weighInsData } from '../screens/weigh-ins.ts';

/** TEST ONLY: this cookie makes the read throw (test routes enabled, never in production). */
const FAIL_COOKIE = 'pc-test-fail';
const FAIL_VALUE = 'progress-weigh-ins';

/** Whether the test cookie asks this read to fail. */
export const failsWeighIns = (cookies: Pick<Cookies, 'get'>): boolean =>
	testRoutesEnabled() && cookies.get(FAIL_COOKIE) === FAIL_VALUE;

export interface WeighInsRequest {
	/** How many months to list (parseMonths). */
	months: number;
	/** Only for the back link. */
	period: Period;
	/** The read fails (the test cookie). */
	fail?: boolean;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface WeighInsDeps extends Pick<TrainingDeps, 'db'> {
	/** Where a failure is recorded: the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	record?: typeof recordServerError;
	/** The owner's day at `now`; ownerToday unless given. */
	today?: typeof ownerToday;
}

/** Weigh-ins for the owner at `now`. */
export async function loadWeighIns(
	ownerId: string,
	{ months, period, fail = false, origin }: WeighInsRequest,
	now: Date,
	{ db, errorsDb, record = recordServerError, today: dayOf = ownerToday }: WeighInsDeps = {}
): Promise<WeighInsData> {
	try {
		if (fail) throw new Error('Forced failure (test routes)');
		const today = await dayOf(ownerId, now, { db });
		const list = await listWeighIns(ownerId, today, { months }, { db: resolveDeps({ db }).db });
		return weighInsData(list, months, period, today);
	} catch (error) {
		await record(
			{
				error,
				kind: 'load',
				status: 500,
				...origin,
				context: { load: 'weighIns', months, period }
			},
			{ db: errorsDb }
		);
		return failedWeighIns(period);
	}
}
