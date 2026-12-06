/**
 * An exercise's history for the exercise-history sheet (GET /api/exercises/[id]/history): its
 * sets newest first, a page at a time, grouped here into the sessions they were done in, and its
 * records (the best e1RM, always an estimate, and the heaviest set at each rep count).
 *
 * - Offline (navigator.onLine false) nothing is asked: the sheet shows the session it already has
 *   on the device, if any, and says so.
 * - A request that fails (a 5xx, the network) or gets no answer within HISTORY_TIMEOUT_MS is
 *   'failed', which the sheet shows as its error with Retry. The timer is our own
 *   AbortController's, never AbortSignal.timeout, so tests control it.
 */
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import type { Instant, LoggedSet, PreviousPerformance } from '#lib/domain/workout/index.ts';

/**
 * How long the sheet waits for an answer before it shows its error with Retry (the M4 plan's
 * exercise-history slice: 5 s). Change it here.
 */
export const HISTORY_TIMEOUT_MS = 5_000;

/** A set as the endpoint sends it: what was logged, where and when. */
export interface HistorySet extends LoggedSet {
	id: number;
	workoutId: string;
	setIndex: number;
	isSkipped: boolean;
	performedAt: Instant;
}

/** The best e1RM, always an estimate, with the set it was estimated from (in kg). */
export interface HistoryBest {
	kind: 'estimated';
	value: number;
	set: HistorySet;
}

/** The heaviest load (in kg) lifted for a rep count. */
export interface HistoryRepMax {
	reps: number;
	weightKg: number;
	set: HistorySet;
}

/** What the sheet reads of the endpoint's answer. */
export interface ExerciseHistory {
	/** Its measure and load type say how a session's sets are counted and its load signed. */
	exercise: { id: string; name: string; measure: Measure; loadType: LoadType };
	previous: PreviousPerformance | null;
	/** Newest first. */
	sets: HistorySet[];
	/** The `before` that gives the next page; null on the last. */
	next: number | null;
	records: { bestE1rm: HistoryBest | null; repMaxes: HistoryRepMax[] };
}

/**
 * What opens the sheet: the exercise, and the session this device holds of it, if any. With no
 * `name` it is the exercise-id-only mode (a coach answer's exercise source): the title comes with
 * the history, and offline it says the history needs a connection, as nothing of it is on the
 * device.
 */
export interface HistoryRequest {
	exerciseId: string;
	/** Absent in the exercise-id-only mode. */
	name?: string;
	/** Shown offline: the kit's previous session or the attached one; none from History. */
	fallback?: PreviousPerformance | null;
	/**
	 * How the exercise counts its sets and signs its load, when the opener knows it: it words the
	 * `fallback` session as the history's own rows read (an added weight as '+10 kg').
	 */
	exercise?: Pick<ExerciseHistory['exercise'], 'measure' | 'loadType'>;
}

export type HistoryLookup =
	| { state: 'ready'; history: ExerciseHistory }
	| { state: 'offline' }
	| { state: 'not-found' }
	| { state: 'failed' };

interface LookupOptions {
	/** A page's `next`, for the page after it. */
	before?: number | null;
	fetch?: typeof globalThis.fetch;
	timeoutMs?: number;
	online?: boolean;
}

/** One page of the exercise's history, or why there is none. */
export async function fetchExerciseHistory(
	exerciseId: string,
	{
		before = null,
		fetch = globalThis.fetch,
		timeoutMs = HISTORY_TIMEOUT_MS,
		online = navigator.onLine
	}: LookupOptions = {}
): Promise<HistoryLookup> {
	if (!online) return { state: 'offline' };
	const query = before === null ? '' : `?before=${before}`;
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const response = await fetch(
			`/api/exercises/${encodeURIComponent(exerciseId)}/history${query}`,
			{ signal: controller.signal, headers: { accept: 'application/json' } }
		);
		if (response.status === 404) return { state: 'not-found' };
		if (!response.ok) return { state: 'failed' };
		return { state: 'ready', history: (await response.json()) as ExerciseHistory };
	} catch {
		return { state: 'failed' };
	} finally {
		clearTimeout(timer);
	}
}

/** One workout's sets of the exercise, in the order they were done. */
export interface HistorySession {
	workoutId: string;
	/** When its last set of the exercise was done. */
	at: Instant;
	sets: HistorySet[];
}

/**
 * The sets, newest first as pages give them, as the sessions they were done in, newest first.
 * The last session of a page may continue on the next: sets are grouped over every page loaded.
 */
export function sessionsOf(sets: readonly HistorySet[]): HistorySession[] {
	// By workout, not by run: two workouts' sets can interleave in time (two devices).
	const sessions = new Map<string, HistorySession>();
	for (const set of sets) {
		const session = sessions.get(set.workoutId);
		if (session) session.sets.unshift(set);
		else
			sessions.set(set.workoutId, { workoutId: set.workoutId, at: set.performedAt, sets: [set] });
	}
	return [...sessions.values()];
}

/**
 * The sessions whose sets have all loaded. Pages are of sets, newest first, so while there is a
 * page after (`more`) the session holding the last set loaded may continue on it, and summarising
 * it from part of its sets would give a wrong count and heaviest load: it is left out until its
 * rest arrives. A lone session stays, so a history never reads as empty.
 */
export function settledSessions(sets: readonly HistorySet[], more: boolean): HistorySession[] {
	const sessions = sessionsOf(sets);
	if (!more || sessions.length < 2) return sessions;
	const cut = sets.at(-1)!.workoutId;
	return sessions.filter((session) => session.workoutId !== cut);
}
