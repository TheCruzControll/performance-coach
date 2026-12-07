/**
 * The window after a screen is drawn under the finger (v2/11d, the double tap fix): the set's
 * screens take no touch for SETTLE_MS, so the second click of a double tap lands on nothing, not
 * on whatever the new screen drew in the same place (Start next set, an effort, the next set's
 * Done). A double tap is a pointer problem, so the window a fresh tap opens blocks the pointer
 * alone (`pointer-events: none`) and never focus or keys; only All exercises' close holds the
 * screens `inert`, for its own focus move. StrengthView draws the mode `set` is told. Pure of
 * Svelte, so its timing is unit-tested. A held key is the other half of the double tap, held back in held-key.ts.
 */

/** A double tap's interval, and a little more: no deliberate tap is that quick on a new screen. */
export const SETTLE_MS = 400;

/** How long after a pointerdown a screen swap still counts as that tap's: a write and a draw. */
export const FRESH_TAP_MS = 500;

/**
 * Whether a screen swapped in at `now` follows a tap: a pointerdown at `lastDown` within
 * FRESH_TAP_MS before it. A swap with no tap behind it (another device's change, a refusal turning
 * Done into Try again, a sync) is not one, and no one's finger is under it. Both times are
 * `performance.now()`'s.
 */
export function followsTap(lastDown: number | null, now: number): boolean {
	return lastDown !== null && now >= lastDown && now - lastDown <= FRESH_TAP_MS;
}

/**
 * What the open window blocks: 'pointer' only the pointer, 'inert' the pointer, focus and keys
 * (All exercises' close, which moves the focus itself once the window ends).
 */
export type SettleMode = 'pointer' | 'inert';

/** Calls `done` after `ms`; the returned function cancels it. */
export type Wait = (ms: number, done: () => void) => () => void;

/**
 * The page's wait: an animation on the document's timeline, which a test's fake clock leaves
 * alone (its timers and frames stand still, so a window made of them would never end). A page
 * with no animations waits by timer.
 */
export const pageWait: Wait = (ms, done) => {
	if (typeof Animation === 'function' && typeof KeyframeEffect === 'function') {
		const animation = new Animation(new KeyframeEffect(null, null, ms), document.timeline);
		animation.onfinish = done;
		animation.play();
		return () => {
			animation.onfinish = null;
			animation.cancel();
		};
	}
	const timer = setTimeout(done, ms);
	return () => clearTimeout(timer);
};

export interface Settle {
	/** Opens the window, or opens it afresh while it is open; an open 'inert' stays 'inert'. */
	start(mode?: SettleMode): void;
	/** Ends the window now, for what is torn down meanwhile: nothing stays inert. */
	stop(): void;
}

/**
 * A window that calls `set(mode)` as it opens and `set(null)` as it ends, by `wait`, `ms` long:
 * SETTLE_MS, or the run's own (v2/13d keeps its screens' 500 ms, D9).
 */
export function createSettle(
	set: (settling: SettleMode | null) => void,
	wait: Wait = pageWait,
	ms: number = SETTLE_MS
): Settle {
	let cancel: (() => void) | null = null;
	let open: SettleMode | null = null;

	function end() {
		cancel = null;
		open = null;
		set(null);
	}

	return {
		start(mode = 'pointer') {
			cancel?.();
			open = open === 'inert' ? 'inert' : mode;
			set(open);
			cancel = wait(ms, end);
		},
		stop() {
			if (!cancel) return;
			cancel();
			end();
		}
	};
}
