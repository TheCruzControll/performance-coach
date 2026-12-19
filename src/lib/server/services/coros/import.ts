/**
 * COROS runs → the training log (plan/coros-fitness-sync.md, S5; ADR 0022). The owner does not
 * log runs in the app, so each COROS run becomes a completed run workout through the services a
 * logged run uses (startWorkout, logRun, finishWorkout): History, Today's "completed" and the
 * analytics read it with no change.
 *
 * - The workout's client id is a UUIDv5 of the COROS activity id, so importing again is a
 *   replay, never a second workout.
 * - It completes that day's planned run when one is still open (domain/coros/match.ts), else it
 *   is logged off plan.
 * - Totals only: distance, time and average heart rate. Laps stay in coros_activities.
 * - The app wins afterwards. A linked activity is never imported again, so an edit stays; a
 *   workout the owner deleted is not brought back.
 * - Only runs (domain/coros/sports.ts). Everything else stays in coros_activities for the coach.
 */
import { createHash } from 'node:crypto';
import { localDay } from '../../../domain/dates';
import { isRunSessionType, pickPlannedRun, runTypeFromName } from '../../../domain/coros/match';
import {
	createCorosRepository,
	createProfileRepository,
	type CorosActivityRow,
	type Executor
} from '../../db';
import { createProgramsRepository } from '../../db/repositories/programs';
import { createTrainingLogRepository } from '../../db/repositories/training-log';
import { finishWorkout, logRun, startWorkout } from '../training/log';
import { TrainingInputError, TrainingNotFoundError } from '../training/shared';
import { resolveCorosDeps, type CorosDeps } from './connection';

/** The namespace of imported workouts' client ids. Fixed forever: changing it would re-import. */
const NAMESPACE = '6f0e7c1a-3b52-4d8e-9a41-c0705a1d5e22';
const TITLE_MAX = 60;
/** What the training log accepts for a run (domain/training/schemas.ts). */
const MAX_SECONDS = 86_400;

/** RFC 4122 version 5 (SHA-1) of `name` in NAMESPACE. */
export function corosWorkoutClientId(labelId: string): string {
	const namespace = Buffer.from(NAMESPACE.replaceAll('-', ''), 'hex');
	const hash = createHash('sha1').update(namespace).update(`coros:${labelId}`).digest();
	const bytes = hash.subarray(0, 16);
	bytes[6] = (bytes[6]! & 0x0f) | 0x50;
	bytes[8] = (bytes[8]! & 0x3f) | 0x80;
	const hex = bytes.toString('hex');
	return [
		hex.slice(0, 8),
		hex.slice(8, 12),
		hex.slice(12, 16),
		hex.slice(16, 20),
		hex.slice(20)
	].join('-');
}

export interface ImportResult {
	imported: number;
	/** Already in the log, deleted by the owner, or without a distance and time to log. */
	skipped: number;
}

/** Import every stored COROS run that is not in the training log yet, oldest first. */
export async function importCorosRuns(
	ownerId: string,
	deps: CorosDeps = {}
): Promise<ImportResult> {
	const { db, now } = resolveCorosDeps({ runtime: null, ...deps });
	const runs = await createCorosRepository(db).runsToImport(ownerId, now());
	if (runs.length === 0) return { imported: 0, skipped: 0 };
	const profile = await createProfileRepository(db).getProfile(ownerId);
	const timeZone = profile?.timeZone ?? 'UTC';
	const result: ImportResult = { imported: 0, skipped: 0 };
	for (const run of runs) {
		const done = await importRun(db, ownerId, run, timeZone, now);
		result[done ? 'imported' : 'skipped'] += 1;
	}
	return result;
}

async function importRun(
	db: Executor,
	ownerId: string,
	run: CorosActivityRow,
	timeZone: string,
	now: () => Date
): Promise<boolean> {
	const { distanceMetres, durationSeconds } = run;
	if (!distanceMetres || !durationSeconds || durationSeconds > MAX_SECONDS) return false;
	const clientId = corosWorkoutClientId(run.labelId);
	const coros = createCorosRepository(db);
	const existing = await createTrainingLogRepository(db).workout(ownerId, clientId);
	if (existing) {
		// Deleted by the owner: leave it. Otherwise an earlier import stopped before linking it.
		if (!existing.deletedAt) await coros.linkWorkout(ownerId, run.id, existing.id, now());
		return false;
	}
	const planned = await openPlannedRun(db, ownerId, localDay(run.startedAt, timeZone), run.name);
	const sessionType = planned?.sessionType ?? runTypeFromName(run.name) ?? 'easy_run';
	const title = (planned?.title ?? run.name ?? 'Run').slice(0, TITLE_MAX);
	// Preserve the reported elapsed finish (including pauses). For older records lacking
	// a finish, moving duration is the only available fallback.
	const endedAt = new Date(run.raw.endedAt ?? '');
	const finishedAt =
		Number.isFinite(endedAt.getTime()) && endedAt >= run.startedAt
			? endedAt
			: new Date(run.startedAt.getTime() + durationSeconds * 1000);
	try {
		await db.transaction(async (tx) => {
			const deps = { db: tx, now };
			const { workout } = await startWorkout(
				ownerId,
				{
					clientId,
					kind: 'run',
					discipline: planned?.discipline ?? 'running',
					sessionType,
					title,
					plannedSessionId: planned?.id ?? null,
					startedAt: run.startedAt.toISOString()
				},
				deps
			);
			await logRun(
				ownerId,
				{
					workoutClientId: clientId,
					distance: { value: Math.round(distanceMetres), unit: 'm' },
					durationSeconds,
					avgHr: run.avgHr,
					notes: 'From COROS'
				},
				deps
			);
			await finishWorkout(
				ownerId,
				clientId,
				{ status: 'completed', finishedAt: finishedAt.toISOString(), durationSeconds },
				deps
			);
			await createCorosRepository(tx).linkWorkout(ownerId, run.id, workout.id, now());
		});
		return true;
	} catch (error) {
		// A value the log refuses (a heart rate out of range, a session gone): this run is
		// skipped and tried again next sync; the others still import.
		if (error instanceof TrainingInputError || error instanceof TrainingNotFoundError) return false;
		throw error;
	}
}

/** That day's planned run that nothing has completed yet, chosen by the run's name. */
async function openPlannedRun(db: Executor, ownerId: string, day: string, name: string | null) {
	const programs = createProgramsRepository(db);
	const current = await programs.currentProgram(ownerId);
	if (!current) return null;
	const sessions = await programs.plannedSessionsInRange(current.version.id, day, day);
	const runs = sessions.filter((s) => s.status === 'planned' && isRunSessionType(s.sessionType));
	const completed = await programs.completedLineages(
		ownerId,
		runs.map((s) => s.lineageId)
	);
	return pickPlannedRun(
		runs.filter((s) => !completed.has(s.lineageId)),
		name
	);
}
