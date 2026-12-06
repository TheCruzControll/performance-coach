/**
 * The finished workouts this device holds that have not all synced yet, as History lists them
 * above the synced ones. Read by History alone, so it sits apart from probe.ts, whose reads the
 * shell carries to every screen (and the service worker precaches): the shell pays nothing for it.
 * Like probe.ts it only reads, never creates 'pc-offline', and always closes.
 */
import type { SessionKind } from '#lib/domain/training/types.ts';
import type { Instant } from '#lib/domain/workout/index.ts';
import type { StoredWorkout } from './db.ts';
import { OUTBOX_INDEXES, STORES } from './names.ts';
import type { OutboxEntry } from './outbox-rules.ts';
import { read, result } from './probe.ts';

/** A finished workout this device holds whose changes have not all synced yet. */
export interface WaitingSummary {
	workoutId: string;
	kind: SessionKind;
	title: string;
	startedAt: Instant;
	pending: number;
	/**
	 * How long it took: the newest finish still waiting says so when it carries one, else the
	 * server's row the device holds; null when neither does.
	 */
	durationSeconds: number | null;
}

/** The newest `workout.finish` of a workout's waiting changes that carries a duration, in seconds. */
function finishedIn(entries: OutboxEntry[]): number | null {
	for (const { envelope } of entries.toSorted((a, b) => b.seq - a.seq)) {
		if (envelope.type !== 'workout.finish') continue;
		const seconds = envelope.payload.durationSeconds;
		if (typeof seconds === 'number') return seconds;
	}
	return null;
}

/**
 * The finished workouts with changes still waiting, newest first, as History lists them above
 * the synced ones; none on a device without the database.
 */
export function waitingToSync(): Promise<WaitingSummary[]> {
	return read([], async (tx) => {
		const workouts = await result<StoredWorkout[]>(tx.objectStore(STORES.workouts).getAll());
		const outbox = tx.objectStore(STORES.outbox).index(OUTBOX_INDEXES.byWorkout);
		const waiting: WaitingSummary[] = [];
		for (const { id: workoutId, kind, title, startedAt, status, canonical } of workouts) {
			if (status !== 'completed') continue;
			const entries = await result<OutboxEntry[]>(outbox.getAll(workoutId));
			if (entries.length === 0) continue;
			const durationSeconds = finishedIn(entries) ?? canonical?.workout.durationSeconds ?? null;
			waiting.push({ workoutId, kind, title, startedAt, pending: entries.length, durationSeconds });
		}
		return waiting.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
	});
}
