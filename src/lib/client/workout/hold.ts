/**
 * The hold of a timed set (v2/10f, spec 8.2): page state, never the store's. Start keeps the
 * moment it began in sessionStorage, so a reload of the tab resumes the count (Q12: a closed tab
 * ends it); nothing is sent and no device action is written, so the offline sync never sees it
 * (section 14). Another workout, exercise or set ignores it, and the strength view drops it once
 * its set is logged, skipped or left, in the page or by leaving the page in the app. Stop logs the
 * whole seconds held, at most a day; a Stop within half a second of Start is the second tap of a
 * double tap, not a Stop. Every read and write is in try/catch: storage that is missing, blocked
 * or full keeps the hold for the page alone. Tiny and separate, as kit-mark.ts, so the strength
 * view reads it in its first render.
 */

/**
 * Still v1: a hold kept before the exercise was part of it reads as none (readHold), so a reload
 * mid-hold across that change shows Start again.
 */
export const HOLD_KEY = 'pc:workout-hold:v1';

/**
 * A hold: the set it is of, by its workout, its exercise's place, the exercise there and the set's
 * index, and its start.
 */
export interface Hold {
	workoutId: string;
	position: number;
	/** The exercise held: another one at the same place (a swap, a fresh kit) is not this hold's. */
	exerciseId: string;
	setIndex: number;
	/** Epoch ms of Start's tap. */
	startedAt: number;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The tab's sessionStorage, or null where there is none or touching it throws. */
function tabStorage(): Storage | null {
	try {
		return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
	} catch {
		return null;
	}
}

/** The hold this tab keeps, or null: none, unreadable, or not a hold. */
export function readHold(storage: Storage | null = tabStorage()): Hold | null {
	try {
		const raw = storage?.getItem(HOLD_KEY);
		if (!raw) return null;
		const held = JSON.parse(raw) as Partial<Hold> | null;
		if (
			typeof held?.workoutId !== 'string' ||
			!Number.isInteger(held.position) ||
			typeof held.exerciseId !== 'string' ||
			!Number.isInteger(held.setIndex) ||
			!Number.isFinite(held.startedAt)
		)
			return null;
		const { workoutId, position, exerciseId, setIndex, startedAt } = held as Hold;
		return { workoutId, position, exerciseId, setIndex, startedAt };
	} catch {
		return null;
	}
}

/** Keeps `hold` for this tab; storage that refuses leaves it to the page. */
export function writeHold(hold: Hold, storage: Storage | null = tabStorage()): void {
	try {
		storage?.setItem(HOLD_KEY, JSON.stringify(hold));
	} catch {
		// Refused: the hold lasts as long as the page.
	}
}

/** Drops the hold this tab keeps. */
export function clearHold(storage: Storage | null = tabStorage()): void {
	try {
		storage?.removeItem(HOLD_KEY);
	} catch {
		// Refused: nothing kept to drop.
	}
}

/** Whether `hold` is of the set at `place`, of the exercise there, in the workout `workoutId`. */
export const holdIsOf = (
	hold: Hold,
	workoutId: string,
	place: { position: number; exerciseId: string; setIndex: number }
): boolean =>
	hold.workoutId === workoutId &&
	hold.position === place.position &&
	hold.exerciseId === place.exerciseId &&
	hold.setIndex === place.setIndex;

/**
 * The most seconds a set logs: M3's LOG_LIMITS.seconds[1] (a day), which a unit test holds this
 * to (the schemas stay lazy). The server refuses more, for good.
 */
export const HOLD_MAX_SECONDS = 86_400;

/**
 * What Stop logs (8.2): the whole seconds held from `startedAt` to `at` (epoch ms), at least 1 and
 * at most a day (HOLD_MAX_SECONDS), so a hold the tab kept overnight is still a set sync takes.
 */
export const heldSeconds = (startedAt: number, at: number): number =>
	Math.min(HOLD_MAX_SECONDS, Math.max(1, Math.floor((at - startedAt) / 1000)));

/**
 * How soon after Start a Stop is no Stop (ms). Stop takes Start's place as Start is tapped, so the
 * second tap of a double tap, or of a double click, lands on it: a double click comes within the
 * system's double-click time (500 ms by default on Windows), a double tap on a phone sooner. A
 * Stop the owner means comes after the hold has shown, and anything under a second logs 1 s
 * anyway, so half a second's wait loses nothing.
 */
export const HOLD_STOP_AFTER_MS = 500;

/**
 * Whether a Stop at `at` (epoch ms) comes too soon after the hold's start to be one: within
 * HOLD_STOP_AFTER_MS of it. A clock set back behind the start never makes Stop wait.
 */
export const stopTooSoon = (startedAt: number, at: number): boolean =>
	at >= startedAt && at - startedAt < HOLD_STOP_AFTER_MS;

/** The hold reaching its target: one pulse, where the device can vibrate (8.2). */
export const HOLD_VIBRATION = 200;
