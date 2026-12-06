/**
 * One of the lift's sub-screens (Records, Sessions, How it's worked out, Week by week), code-split
 * so the lift ships and hydrates without them (the route's initial JS has a budget). Its code is
 * asked for when its `?show=` is on the page, and every one is fetched at once after the page has
 * mounted (`fetch` from onMount): a sub-screen opens with no request, so it must open offline too,
 * and its chunk is not in the service worker's precache. A fetch that fails is said (`failed`) and
 * forgotten, so Try again imports again in place, which WebKit fetches anew. Chromium keeps a
 * failed module fetch for the document's lifetime, so a Try again that fails again while online
 * reloads the page, which asks again; offline it stays failed.
 */
import type { Component } from 'svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any screen's props
export class LazyScreen<Props extends Record<string, any>> {
	/** The screen once its code has arrived; null until then. */
	component = $state.raw<Component<Props> | null>(null);
	/** Its code could not be fetched: the page says so and offers Try again. */
	failed = $state(false);

	#load: () => Promise<{ default: Component<Props> }>;
	#fetching: Promise<unknown> | null = null;
	/** A Try again after a reported failure: failing again while online reloads the page. */
	#retrying = false;

	constructor(load: () => Promise<{ default: Component<Props> }>) {
		this.#load = load;
	}

	/**
	 * Fetch its code, once. Kept apart from the import() expression: Vite moves
	 * `import(…).then(…)` whole into its preloader, whose own failures would skip these handlers.
	 */
	fetch = () => {
		if (this.component || this.#fetching) return;
		const fetching = (this.#fetching = this.#load());
		fetching.then(
			(module) => {
				this.#fetching = null;
				this.#retrying = false;
				this.failed = false;
				this.component = module.default;
			},
			() => {
				this.#fetching = null;
				if (this.#retrying && navigator.onLine) return location.reload();
				this.failed = true;
			}
		);
	};

	/** Try again, after a failure: fetch it anew. */
	retry = () => {
		this.#retrying ||= this.failed;
		this.failed = false;
		this.fetch();
	};
}
