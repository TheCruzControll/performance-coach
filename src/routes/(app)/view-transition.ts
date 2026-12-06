/**
 * Why the browser skipped a tab's cross-fade (+layout.svelte). Each of these rejects the view
 * transition's `ready`, while the navigation's update still runs: the screen changes, only
 * without the animation, so none is a failure to report.
 */
const SKIPPED = new Set([
	// A newer cross-fade started before this one was ready (Back then Forward, a second tap).
	'AbortError',
	// The screen's update outlasted the browser's limit, as on a loaded device.
	'TimeoutError',
	// The window changed size mid-way, the page was hidden, or a snapshot could not be taken (two
	// elements sharing a `view-transition-name` land here too).
	'InvalidStateError'
]);

/** True when a view transition rejected because the browser skipped its animation. */
export function skippedTransition(error: unknown): boolean {
	return error instanceof DOMException && SKIPPED.has(error.name);
}
