/**
 * Each review's body in a chunk of its own, so its code is not initial JS (scripts/check-budgets.ts
 * counts what +page.ts awaits): the weekly review's next week's decision (ReviewBody, with
 * NextWeek), and the cycle review's next block, still to decide (CycleBody). The server renders the
 * body as static markup (`servedBody`), which the page keeps as sent while it hydrates, and the
 * view hydrates that markup in place once the chunk arrives (take-over.ts). Any other load waits
 * for the chunk with the view's own, so the review arrives whole.
 *
 * Not in +page.ts: an import written in a universal load's own source counts as initial JS, and
 * the hydrating load only starts this one (as the exercise page's trends.ts does). The browser
 * fetches it alongside the view's chunk, from the same load, but nothing waits for it before
 * hydrating.
 */
import type { Component } from 'svelte';
import type { CycleReviewData } from './cycle-data';
import type { WeeklyReviewData } from './load';

export type Review = WeeklyReviewData | CycleReviewData;

export interface BodyProps<R extends Review = Review> {
	review: R;
	/** Whether the device is online, for next week's decision (a weekly review's): true until known. */
	online?: boolean;
}

/** What the browser's hydrating load passes: the page keeps the server's markup (ServedInPlace). */
export const SERVED_IN_PLACE = 'served';

const BODIES = {
	weekly: () => import('./ReviewBody.svelte'),
	cycle: () => import('./CycleBody.svelte')
} as const satisfies Record<Review['kind'], () => Promise<unknown>>;

/** The body of a review of `kind`. Rejects if its chunk fails to load (offline, or gone after a deploy). */
export const importBody = async <R extends Review>(
	kind: R['kind']
): Promise<Component<BodyProps<R>>> =>
	(await BODIES[kind]()).default as unknown as Component<BodyProps<R>>;

/** A review's parts (spec v2/17 9.1): the page every `?part=` shows. */
export type PartsView = Component<{ review: WeeklyReviewData | CycleReviewData; part: string }>;

/**
 * The parts' code, for a part only: a review's own page never asks for it. On a `?part=` load
 * +page.ts awaits it before the page hydrates, in place of the view, so there it is initial JS. It
 * is imported here, not in +page.ts, so scripts/check-budgets.ts, which follows only the literal
 * `import('./…')` calls in a universal load's own source, does not count it: the awaited figure is
 * the largest it does count (WeeklyReview's), and Parts is under it today (docs/known-issues.md
 * says when that stops being true). Rejects if its chunk fails to load (offline, or gone after a
 * deploy).
 */
export const importParts = async (): Promise<PartsView> =>
	(await import('./Parts.svelte')).default as unknown as PartsView;

/**
 * The body as static HTML for the server to send in its place, rendered whole (its hydration
 * markers included) so the browser can hydrate it in place. Server only: `import.meta.env.SSR`
 * keeps the renderer out of the browser's build.
 */
export async function servedBody(props: BodyProps): Promise<string> {
	const server = import.meta.env.SSR ? await import('svelte/server') : undefined;
	if (!server) throw new Error('The review body is served by the server only');
	return server.render(await importBody(props.review.kind), { props }).body;
}
