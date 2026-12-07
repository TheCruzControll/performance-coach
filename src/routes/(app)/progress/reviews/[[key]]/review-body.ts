/**
 * Each review's body in a chunk of its own, so its code is not initial JS (scripts/check-budgets.ts
 * counts what +page.ts awaits): the weekly review's next week's decision (ReviewBody, with
 * NextWeek). The server renders the body as static markup (`servedBody`), which the page keeps as
 * sent while it hydrates, and the view hydrates that markup in place once the chunk arrives
 * (take-over.ts). Any other load waits for the chunk with the view's own, so the review arrives
 * whole. A block review has no body: its next block's card is loaded by the view itself, after
 * hydration (CycleReview), so its code and styles are neither initial JS nor render-blocking CSS.
 *
 * Not in +page.ts: an import written in a universal load's own source counts as initial JS, and
 * the hydrating load only starts this one (as the exercise page's trends.ts does). The browser
 * fetches it alongside the view's chunk, from the same load, but nothing waits for it before
 * hydrating.
 */
import type { Component } from 'svelte';
import type { CycleReviewData } from './cycle-data';
import type { WeeklyReviewData } from './load';
import type { Choices } from './review-links';

export type Review = WeeklyReviewData;

export interface BodyProps<R extends Review = Review> {
	review: R;
	/** Whether the device is online, for next week's decision (a weekly review's): true until known. */
	online?: boolean;
}

/** What the browser's hydrating load passes: the page keeps the server's markup (ServedInPlace). */
export const SERVED_IN_PLACE = 'served';

const BODIES = {
	weekly: () => import('./ReviewBody.svelte')
} as const satisfies Record<Review['kind'], () => Promise<unknown>>;

/** The body of a review of `kind`. Rejects if its chunk fails to load (offline, or gone after a deploy). */
export const importBody = async <R extends Review>(
	kind: R['kind']
): Promise<Component<BodyProps<R>>> =>
	(await BODIES[kind]()).default as unknown as Component<BodyProps<R>>;

/** A review's parts (spec v2/17 9.1): the page every `?part=` shows. */
export type PartsView = Component<{
	review: WeeklyReviewData | CycleReviewData;
	part: string;
	choices?: Choices;
}>;

/**
 * The parts' code, for a part only: a review's own page never asks for it. On a `?part=` load
 * +page.ts awaits it before the page hydrates, in place of the view, so there it is initial JS. It
 * is imported here, beside the body's, which the hydrating load starts and does not await;
 * scripts/check-budgets.ts follows this helper by name (`AWAITED_THROUGH`) and counts the largest of
 * its imports as the route's awaited JS, as it counts the view's. What changes next block
 * (`?part=next`) is the biggest page and a chunk of its own, so the others do not carry it. Rejects
 * if its chunk fails to load (offline, or gone after a deploy).
 */
export const importParts = async (part?: string): Promise<PartsView> =>
	(part === 'next'
		? (await import('./WhatChanges.svelte')).default
		: (await import('./Parts.svelte')).default) as unknown as PartsView;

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
