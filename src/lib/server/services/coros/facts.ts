/**
 * What the coach reads of COROS (plan/coros-fitness-sync.md, S6): the newest snapshot, whether it
 * is stale, and an 8-week trend of the figures that move slowly. Every value is COROS's own
 * estimate, stored as the sync read it; nothing here computes a new number.
 */
import { addDays, type IsoDate } from '../../../domain/calendar';
import { createCorosRepository, type CorosActivityListRow, type CorosSnapshotRow } from '../../db';
import { resolveCorosDeps, type CorosDeps } from './connection';

/** How far back the trend reaches. */
export const TREND_DAYS = 56;
/** A snapshot older than this many days is stale: say so before using it. */
export const STALE_AFTER_DAYS = 2;

export type CorosFacts =
	| { status: 'not_connected' }
	| { status: 'insufficient_data'; connected: true }
	| {
			status: 'ok';
			latest: CorosSnapshotRow;
			stale: boolean;
			/** Oldest first, the latest included. */
			trend: Pick<CorosSnapshotRow, 'takenOn' | 'vo2max' | 'restingHr' | 'hrvMs'>[];
			lastSyncAt: Date | null;
	  };

export async function getCorosFacts(
	ownerId: string,
	today: IsoDate,
	deps: CorosDeps = {}
): Promise<CorosFacts> {
	const { db } = resolveCorosDeps({ runtime: null, ...deps });
	const repo = createCorosRepository(db);
	// One query at a time: `db` may be a transaction's single connection.
	const connection = await repo.connection(ownerId);
	const latest = await repo.latestSnapshot(ownerId);
	if (!latest)
		return connection
			? { status: 'insufficient_data', connected: true }
			: { status: 'not_connected' };
	const since = await repo.snapshotsSince(ownerId, addDays(today, -TREND_DAYS));
	return {
		status: 'ok',
		latest,
		stale: latest.takenOn < addDays(today, -STALE_AFTER_DAYS),
		trend: since.map(({ takenOn, vo2max, restingHr, hrvMs }) => ({
			takenOn,
			vo2max,
			restingHr,
			hrvMs
		})),
		lastSyncAt: connection?.lastSyncAt ?? null
	};
}

/** The most days back the coach may list activities for. */
export const ACTIVITY_DAYS_MAX = 90;

/** The owner's COROS activities started in the `days` before `now`, newest first. */
export async function listCorosActivities(
	ownerId: string,
	days: number,
	deps: CorosDeps = {}
): Promise<CorosActivityListRow[]> {
	const { db, now } = resolveCorosDeps({ runtime: null, ...deps });
	const to = now();
	const from = new Date(to.getTime() - Math.min(days, ACTIVITY_DAYS_MAX) * 86_400_000);
	return createCorosRepository(db).activitiesBetween(ownerId, from, to);
}
