/**
 * COROS (plan/coros-fitness-sync.md): the owner's connection to COROS's MCP, a daily snapshot of
 * COROS's fitness figures, and every COROS activity as COROS reported it. Only the COROS services
 * write these tables (src/lib/server/services/coros).
 *
 * - `coros_connections`: one row per owner. Tokens are sealed (server/coros/tokens.ts), never in
 *   clear. `sync_started_at` is a lease: a sync claims it, so the cron and Sync now never run at
 *   once, and a crashed sync's lease runs out. Left out of backups (db/backup/tables.ts): the
 *   refresh token rotates on every use, so a restored one is already stale.
 * - `coros_oauth_pending`: a sign-in in flight, one per owner, for up to 10 minutes: the OAuth
 *   state and PKCE verifier, kept here because only the auth files may write cookies. The
 *   callback takes it once. Left out of backups, like the other single-use auth rows.
 * - `coros_fitness_snapshots`: one row per owner per day, replaced by a same-day sync. `raw`
 *   keeps each tool's text, so a parser fix can re-read old days.
 * - `coros_activities`: one row per COROS activity. `workout_id` is set when a run was imported
 *   into the training log; it is how a workout is known to come from COROS.
 */
import { sql } from 'drizzle-orm';
import {
	check,
	date,
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid
} from 'drizzle-orm/pg-core';
import { COROS_SPORTS, type CorosSport } from '../../../domain/coros/sports';
import type { RacePredictions, TrainingLoad } from '../../../domain/coros/types';
import { createdAt, inList, ownerRef, updatedAt } from './columns';
import { owners } from './auth';
import { workouts } from './training-log';

export const COROS_SYNC_STATUSES = ['ok', 'partial', 'failed', 'reauth_needed'] as const;
export type CorosSyncStatus = (typeof COROS_SYNC_STATUSES)[number];

/** Exact decimals, as COROS reports them (a VO2max of 51.3, a load ratio of 1.12). */
const amount = (name: string) => numeric(name, { mode: 'number' });

export const corosConnections = pgTable(
	'coros_connections',
	{
		ownerId: uuid('owner_id')
			.primaryKey()
			.references(() => owners.id, { onDelete: 'cascade' }),
		/** The MCP endpoint the tokens belong to; OAuth endpoints are read from its origin. */
		mcpUrl: text('mcp_url').notNull(),
		/** Our OAuth client at COROS, from dynamic registration. Public: PKCE, no secret. */
		clientId: text('client_id').notNull(),
		accessTokenSealed: text('access_token_sealed').notNull(),
		accessExpiresAt: timestamp('access_expires_at', { withTimezone: true }).notNull(),
		refreshTokenSealed: text('refresh_token_sealed').notNull(),
		connectedAt: timestamp('connected_at', { withTimezone: true }).notNull(),
		syncStartedAt: timestamp('sync_started_at', { withTimezone: true }),
		lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
		lastSyncStatus: text('last_sync_status').$type<CorosSyncStatus>(),
		/** A short code (`invalid_grant`, `tool_failed:querySleepHrv`), never a token or a value. */
		lastSyncError: text('last_sync_error'),
		/** Activities are fetched from here on the next sync (the first goes back 90 days). */
		activitiesSyncedTo: date('activities_synced_to', { mode: 'string' }),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		check(
			'coros_connections_status_ck',
			sql`${t.lastSyncStatus} is null or ${inList('last_sync_status', COROS_SYNC_STATUSES)}`
		),
		check(
			'coros_connections_error_ck',
			sql`${t.lastSyncError} is null or ${t.lastSyncError} ~ '^[a-z_]{1,64}(:[A-Za-z]{1,64})?$'`
		)
	]
);

export const corosOauthPending = pgTable('coros_oauth_pending', {
	ownerId: uuid('owner_id')
		.primaryKey()
		.references(() => owners.id, { onDelete: 'cascade' }),
	/** Random, 128 bits, base64url: the callback must bring it back. */
	state: text('state').notNull(),
	codeVerifier: text('code_verifier').notNull(),
	clientId: text('client_id').notNull(),
	redirectUri: text('redirect_uri').notNull(),
	mcpUrl: text('mcp_url').notNull(),
	createdAt: createdAt()
});

export const corosFitnessSnapshots = pgTable(
	'coros_fitness_snapshots',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: ownerRef(),
		/** The owner's calendar day the snapshot was taken on. */
		takenOn: date('taken_on', { mode: 'string' }).notNull(),
		takenAt: timestamp('taken_at', { withTimezone: true }).notNull(),
		vo2max: amount('vo2max'),
		runningLevel: amount('running_level'),
		thresholdPaceSecondsPerKm: integer('threshold_pace_s_per_km'),
		thresholdHr: integer('threshold_hr'),
		racePredictions: jsonb('race_predictions').$type<RacePredictions>().notNull().default({}),
		recoveryPct: integer('recovery_pct'),
		recoveryLevel: text('recovery_level'),
		hoursToFullRecovery: amount('hours_to_full_recovery'),
		trainingLoad: jsonb('training_load').$type<TrainingLoad>(),
		restingHr: integer('resting_hr'),
		hrvMs: integer('hrv_ms'),
		hrvBaselineMs: integer('hrv_baseline_ms'),
		sleepScore: integer('sleep_score'),
		sleepSeconds: integer('sleep_s'),
		/** The wake-up day the sleep, HRV and resting HR belong to. */
		sleepOn: date('sleep_on', { mode: 'string' }),
		/** Each answering tool's text, by snapshot source (domain/coros/types SNAPSHOT_TOOLS). */
		raw: jsonb('raw').$type<Record<string, string>>().notNull(),
		parseWarnings: text('parse_warnings')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('coros_fitness_snapshots_owner_day_uq').on(t.ownerId, t.takenOn),
		check('coros_fitness_snapshots_recovery_ck', sql`${t.recoveryPct} between 0 and 100`),
		check('coros_fitness_snapshots_resting_hr_ck', sql`${t.restingHr} between 20 and 250`)
	]
);

export const corosActivities = pgTable(
	'coros_activities',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: ownerRef(),
		/** COROS's activity id. */
		labelId: text('label_id').notNull(),
		/** COROS's sport code (100 outdoor run, 402 strength, ...). */
		sportType: integer('sport_type').notNull(),
		sport: text('sport').$type<CorosSport>().notNull(),
		/** COROS's name for it; Runna's workouts arrive named ("Tempo Run"). Untrusted text. */
		name: text('name'),
		startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
		distanceMetres: amount('distance_m'),
		durationSeconds: integer('duration_s'),
		avgPaceSecondsPerKm: integer('avg_pace_s_per_km'),
		avgHr: integer('avg_hr'),
		maxHr: integer('max_hr'),
		calories: integer('calories'),
		trainingLoad: integer('training_load'),
		laps: jsonb('laps').$type<unknown>(),
		/** COROS workout feedback and notes. Untrusted text. */
		notes: text('notes'),
		raw: jsonb('raw').$type<Record<string, string>>().notNull(),
		/** The training-log workout a run became; null for anything not imported. */
		workoutId: uuid('workout_id').references(() => workouts.id),
		importedAt: timestamp('imported_at', { withTimezone: true }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('coros_activities_owner_label_uq').on(t.ownerId, t.labelId),
		uniqueIndex('coros_activities_workout_uq').on(t.workoutId),
		index('coros_activities_owner_started_idx').on(t.ownerId, t.startedAt.desc()),
		check('coros_activities_sport_ck', inList('sport', COROS_SPORTS)),
		check('coros_activities_distance_ck', sql`${t.distanceMetres} >= 0`),
		check('coros_activities_duration_ck', sql`${t.durationSeconds} >= 0`)
	]
);
