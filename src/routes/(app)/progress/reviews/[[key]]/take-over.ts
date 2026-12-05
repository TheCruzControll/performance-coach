/**
 * The views' side of review-body.ts: the body the server sent, hydrated in place once its code
 * arrives. A module of its own, imported by the views alone, so that review-body.ts stays in the
 * page's chunk rather than splitting into one the page and the views would share.
 */
import { hydrate, unmount, type Component } from 'svelte';
import type { BodyProps, Review } from './review-body';

/**
 * The body the server sent (the view's `[data-served]` child), hydrated in place with `props`
 * once its code arrives: the same nodes, so nothing moves, and what the owner did meanwhile (a
 * section opened, a change unticked) stays as they left it. `failed` runs if the code fails to
 * load. For a view's effect: returns its cleanup, which unmounts the body.
 */
export function takeOver<R extends Review>(
	view: HTMLElement | undefined,
	body: Promise<Component<BodyProps<R>>> | undefined,
	props: BodyProps<R>,
	failed: () => void
): (() => void) | undefined {
	const target = view?.querySelector(':scope > [data-served]');
	if (!body || !target) return;
	let live: Record<string, unknown> | undefined;
	let gone = false;
	body.then((Live) => {
		if (!gone) live = hydrate(Live, { target, props });
	}, failed);
	return () => {
		gone = true;
		if (live) unmount(live);
	};
}
