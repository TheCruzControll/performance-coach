/**
 * COROS persistence (schema/coros.ts). Plain data access, every method scoped to one owner.
 * Sealing tokens, talking to COROS and deciding what to store belong to the services
 * (src/lib/server/services/coros).
 */
import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or } from 'drizzle-orm';
import {
	corosActivities,
	corosConnections,
	corosFitnessSnapshots,
	corosOauthPending,
	workouts
} from '../schema';
import type { CorosSyncStatus } from '../schema';
import type { Executor } from '../types';

export type CorosConnectionRow = typeof corosConnections.$inferSelect;
export type CorosSnapshotRow = typeof corosFitnessSnapshots.$inferSelect;
export type CorosActivityRow = typeof corosActivities.$inferSelect;
export interface CorosActivityListRow {
	activity: CorosActivityRow;
	workoutClientId: string | null;
}
export type CorosPendingRow = typeof corosOauthPending.$inferSelect;
export type NewCorosPending = Omit<CorosPendingRow, 'ownerId' | 'createdAt'>;

/** How long a sign-in may take between Connect and the callback. */
export const PENDING_TTL_MS = 10 * 60 * 1000;

/** What a sign-in stores: the endpoint, our client and the sealed token pair. */
export interface CorosConnectionValues {
	mcpUrl: string;
	clientId: string;
	accessTokenSealed: string;
	accessExpiresAt: Date;
	refreshTokenSealed: string;
}

export interface CorosTokenValues {
	accessTokenSealed: string;
	accessExpiresAt: Date;
	refreshTokenSealed: string;
}

export type NewCorosSnapshot = Omit<
	typeof corosFitnessSnapshots.$inferInsert,
	'id' | 'ownerId' | 'createdAt' | 'updatedAt'
>;
export type NewCorosActivity = Omit<
	typeof corosActivities.$inferInsert,
	'id' | 'ownerId' | 'workoutId' | 'createdAt' | 'updatedAt'
>;

/** How long a sync's lease holds before another sync may take over a crashed one. */
export const SYNC_LEASE_MS = 10 * 60 * 1000;

export function createCorosRepository(db: Executor) {
	return {
		/** Start a sign-in, replacing one already in flight. */
		async savePending(ownerId: string, values: NewCorosPending, now: Date) {
			const row = { ...values, createdAt: now };
			await db
				.insert(corosOauthPending)
				.values({ ...row, ownerId })
				.onConflictDoUpdate({ target: corosOauthPending.ownerId, set: row });
		},

		/**
		 * Take the owner's sign-in in flight, once: the row is deleted as it is read, so a replayed
		 * callback finds nothing. Null when there is none, or it is older than PENDING_TTL_MS.
		 */
		async takePending(ownerId: string, now: Date): Promise<CorosPendingRow | null> {
			const [row] = await db
				.delete(corosOauthPending)
				.where(eq(corosOauthPending.ownerId, ownerId))
				.returning();
			if (!row || now.getTime() - row.createdAt.getTime() > PENDING_TTL_MS) return null;
			return row;
		},

		async connection(ownerId: string): Promise<CorosConnectionRow | null> {
			const [row] = await db
				.select()
				.from(corosConnections)
				.where(eq(corosConnections.ownerId, ownerId));
			return row ?? null;
		},

		/**
		 * Store a fresh sign-in, replacing any earlier connection. The sync history starts over
		 * only in its status: already stored snapshots and activities stay.
		 */
		async connect(ownerId: string, values: CorosConnectionValues, now: Date) {
			const fresh = {
				...values,
				connectedAt: now,
				lastSyncStatus: null,
				lastSyncError: null,
				updatedAt: now
			};
			const [row] = await db
				.insert(corosConnections)
				.values({ ...fresh, ownerId, createdAt: now })
				.onConflictDoUpdate({ target: corosConnections.ownerId, set: fresh })
				.returning();
			return row!;
		},

		/** Owners with COROS connected, for the cron. */
		async connectedOwners(): Promise<string[]> {
			const rows = await db.select({ ownerId: corosConnections.ownerId }).from(corosConnections);
			return rows.map((r) => r.ownerId);
		},

		async disconnect(ownerId: string): Promise<boolean> {
			const gone = await db
				.delete(corosConnections)
				.where(eq(corosConnections.ownerId, ownerId))
				.returning({ ownerId: corosConnections.ownerId });
			return gone.length > 0;
		},

		/** Replace the token pair after a refresh. COROS rotates the refresh token every time. */
		async saveTokens(ownerId: string, tokens: CorosTokenValues, now: Date) {
			await db
				.update(corosConnections)
				.set({ ...tokens, updatedAt: now })
				.where(eq(corosConnections.ownerId, ownerId));
		},

		/**
		 * Take the sync lease: true when this caller may sync. Free, or held longer than
		 * SYNC_LEASE_MS (a crashed sync), counts as available. One statement, so two callers
		 * never both win.
		 */
		async claimSync(ownerId: string, now: Date): Promise<boolean> {
			const stale = new Date(now.getTime() - SYNC_LEASE_MS);
			const claimed = await db
				.update(corosConnections)
				.set({ syncStartedAt: now })
				.where(
					and(
						eq(corosConnections.ownerId, ownerId),
						or(isNull(corosConnections.syncStartedAt), lt(corosConnections.syncStartedAt, stale))
					)
				)
				.returning({ ownerId: corosConnections.ownerId });
			return claimed.length > 0;
		},

		/** Release the lease and record how the sync went. */
		async finishSync(
			ownerId: string,
			outcome: {
				status: CorosSyncStatus;
				error: string | null;
				activitiesSyncedTo?: string;
			},
			now: Date
		) {
			await db
				.update(corosConnections)
				.set({
					syncStartedAt: null,
					lastSyncAt: now,
					lastSyncStatus: outcome.status,
					lastSyncError: outcome.error,
					...(outcome.activitiesSyncedTo === undefined
						? {}
						: { activitiesSyncedTo: outcome.activitiesSyncedTo }),
					updatedAt: now
				})
				.where(eq(corosConnections.ownerId, ownerId));
		},

		/** Store the day's snapshot, replacing a same-day one. */
		async upsertSnapshot(ownerId: string, values: NewCorosSnapshot, now: Date) {
			const [row] = await db
				.insert(corosFitnessSnapshots)
				.values({ ...values, ownerId, createdAt: now, updatedAt: now })
				.onConflictDoUpdate({
					target: [corosFitnessSnapshots.ownerId, corosFitnessSnapshots.takenOn],
					set: { ...values, updatedAt: now }
				})
				.returning();
			return row!;
		},

		/** Snapshots from `from` on, oldest first. */
		async snapshotsSince(ownerId: string, from: string): Promise<CorosSnapshotRow[]> {
			return db
				.select()
				.from(corosFitnessSnapshots)
				.where(
					and(eq(corosFitnessSnapshots.ownerId, ownerId), gte(corosFitnessSnapshots.takenOn, from))
				)
				.orderBy(asc(corosFitnessSnapshots.takenOn));
		},

		async latestSnapshot(ownerId: string): Promise<CorosSnapshotRow | null> {
			const [row] = await db
				.select()
				.from(corosFitnessSnapshots)
				.where(eq(corosFitnessSnapshots.ownerId, ownerId))
				.orderBy(desc(corosFitnessSnapshots.takenOn))
				.limit(1);
			return row ?? null;
		},

		/** Label ids already stored, so a sync fetches detail only for new activities. */
		async knownLabels(ownerId: string, labelIds: string[]): Promise<Set<string>> {
			if (labelIds.length === 0) return new Set();
			const rows = await db
				.select({ labelId: corosActivities.labelId })
				.from(corosActivities)
				.where(
					and(eq(corosActivities.ownerId, ownerId), inArray(corosActivities.labelId, labelIds))
				);
			return new Set(rows.map((r) => r.labelId));
		},

		/** Store an activity as COROS reported it. A re-fetch updates it, keeping its workout. */
		async upsertActivity(ownerId: string, values: NewCorosActivity, now: Date) {
			const [row] = await db
				.insert(corosActivities)
				.values({ ...values, ownerId, createdAt: now, updatedAt: now })
				.onConflictDoUpdate({
					target: [corosActivities.ownerId, corosActivities.labelId],
					set: { ...values, updatedAt: now }
				})
				.returning();
			return row!;
		},

		/**
		 * Activities started in [from, to), newest first, each with the client id of the training-log
		 * workout it became (the id History's pages take), or null when it was not imported.
		 */
		async activitiesBetween(
			ownerId: string,
			from: Date,
			to: Date
		): Promise<CorosActivityListRow[]> {
			return db
				.select({ activity: corosActivities, workoutClientId: workouts.clientId })
				.from(corosActivities)
				.leftJoin(
					workouts,
					and(
						eq(workouts.id, corosActivities.workoutId),
						eq(workouts.ownerId, ownerId),
						isNull(workouts.deletedAt)
					)
				)
				.where(
					and(
						eq(corosActivities.ownerId, ownerId),
						gte(corosActivities.startedAt, from),
						lt(corosActivities.startedAt, to)
					)
				)
				.orderBy(desc(corosActivities.startedAt));
		},

		/** Runs not yet in the training log, oldest first, so a backfill imports in order. */
		async runsToImport(ownerId: string, upTo: Date): Promise<CorosActivityRow[]> {
			return db
				.select()
				.from(corosActivities)
				.where(
					and(
						eq(corosActivities.ownerId, ownerId),
						eq(corosActivities.sport, 'run'),
						isNull(corosActivities.workoutId),
						lte(corosActivities.startedAt, upTo)
					)
				)
				.orderBy(asc(corosActivities.startedAt));
		},

		async linkWorkout(ownerId: string, activityId: string, workoutId: string, now: Date) {
			await db
				.update(corosActivities)
				.set({ workoutId, updatedAt: now })
				.where(and(eq(corosActivities.ownerId, ownerId), eq(corosActivities.id, activityId)));
		}
	};
}

export type CorosRepository = ReturnType<typeof createCorosRepository>;
