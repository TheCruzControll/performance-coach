/**
 * The hold of a timed set (v2/10f, spec 8.2): page state, never the store's. Start keeps the
 * moment it began in sessionStorage, so a reload of the tab resumes the count (Q12: a closed tab
 * ends it); nothing is sent and no device action is written, so the offline sync never sees it
 * (section 14). Another workout or set ignores it, and the strength view drops it once its set is
 * logged, skipped or left. Stop logs the whole seconds held. Every read and write is in try/catch:
 * storage that is missing, blocked or full keeps the hold for the page alone. Tiny and separate, as
 * kit-mark.ts, so the strength view reads it in its first render.
 */

export const HOLD_KEY = 'pc:workout-hold:v1';

/** A hold: the set it is of, by its workout, its exercise's place and its index, and its start. */
export interface Hold {
	workoutId: string;
	position: number;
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
			!Number.isInteger(held.setIndex) ||
			!Number.isFinite(held.startedAt)
		)
			return null;
		const { workoutId, position, setIndex, startedAt } = held as Hold;
		return { workoutId, position, setIndex, startedAt };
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

/** Whether `hold` is of the set at `place` in the workout `workoutId`. */
export const holdIsOf = (
	hold: Hold,
	workoutId: string,
	place: { position: number; setIndex: number }
): boolean =>
	hold.workoutId === workoutId &&
	hold.position === place.position &&
	hold.setIndex === place.setIndex;

/** What Stop logs (8.2): the whole seconds held from `startedAt` to `at` (epoch ms), at least 1. */
export const heldSeconds = (startedAt: number, at: number): number =>
	Math.max(1, Math.floor((at - startedAt) / 1000));

/** The hold reaching its target: one pulse, where the device can vibrate (8.2). */
export const HOLD_VIBRATION = 200;
