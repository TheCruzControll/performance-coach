/**
 * The window after a screen is drawn under the finger (v2/11d, the double tap fix): the set's
 * screens take no touch for SETTLE_MS, so the second click of a double tap lands on nothing, not
 * on whatever the new screen drew in the same place (Start next set, an effort, the next set's
 * Done). StrengthView makes its screens `inert` while `set` says so; a keyboard user is never in
 * the window (StrengthView reads the last input). Pure of Svelte, so its timing is unit-tested.
 */

/** A double tap's interval, and a little more: no deliberate tap is that quick on a new screen. */
export const SETTLE_MS = 400;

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
	/** Opens the window, or opens it afresh while it is open. */
	start(): void;
	/** Ends the window now, for what is torn down meanwhile: nothing stays inert. */
	stop(): void;
	/** Resolves once no window is open: at once when none is. For a focus move the window holds. */
	whenSettled(): Promise<void>;
}

/** A window that calls `set(true)` as it opens and `set(false)` as it ends, by `wait`. */
export function createSettle(set: (settling: boolean) => void, wait: Wait = pageWait): Settle {
	let cancel: (() => void) | null = null;
	let waiting: Array<() => void> = [];

	function end() {
		cancel = null;
		set(false);
		const resolve = waiting;
		waiting = [];
		for (const done of resolve) done();
	}

	return {
		start() {
			cancel?.();
			set(true);
			cancel = wait(SETTLE_MS, end);
		},
		stop() {
			if (!cancel) return;
			cancel();
			end();
		},
		whenSettled() {
			return cancel ? new Promise<void>((resolve) => waiting.push(resolve)) : Promise.resolve();
		}
	};
}
