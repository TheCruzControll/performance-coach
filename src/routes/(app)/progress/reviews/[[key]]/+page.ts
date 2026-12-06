import { error } from '@sveltejs/kit';
import { browser } from '$app/env';
import { resolve } from '$app/paths';
import type { Component } from 'svelte';
import type { PageLoad } from './$types';
import type { CycleReviewData } from './cycle-data';
import type { WeeklyReviewData } from './load';
import {
	importBody,
	importParts,
	servedBody,
	SERVED_IN_PLACE,
	type BodyProps,
	type PartsView
} from './review-body';

/**
 * Each review kind's view as a string-literal relative import, awaited on the server and in the
 * browser alike (no SSR guard): the server renders the review's figures and verdicts, so it reads
 * without JavaScript and nothing moves at hydration.
 */
const VIEWS = {
	weekly: () => import('./WeeklyReview.svelte'),
	cycle: () => import('./CycleReview.svelte')
} as const satisfies Record<(WeeklyReviewData | CycleReviewData)['kind'], () => Promise<unknown>>;

/** Each kind's view takes that kind's review, which is the one selected, and its own props. */
type View = Component<{
	review: WeeklyReviewData | CycleReviewData;
	Body?: Component<BodyProps>;
	body?: Promise<Component<BodyProps>>;
	served?: string;
}>;

/**
 * Whether the next load hydrates the server's HTML: only the first one in a document opened on
 * Reviews, which keeps the server's markup of the review's body as sent until its code arrives,
 * so hydration never waits for it (review-body.ts). Any later load waits for that code with the
 * view's own.
 */
let hydrating =
	browser && location.pathname.startsWith(resolve('/(app)/progress/reviews/[[key]]', {}));

/** What the page shows when it is not a part. */
const WHOLE = { part: null, Parts: null } as const;

export const load: PageLoad = async ({ data, url }) => {
	const kept = hydrating;
	hydrating = false;
	const part = url.searchParams.get('part');
	if (data.failed) {
		return { ...data, ...WHOLE, View: null, Body: undefined, body: undefined, served: undefined };
	}
	if (!data.selected) {
		// A part on the list is a part of nothing.
		if (part !== null) error(404, 'Not found');
		return { ...data, ...WHOLE, View: null, Body: undefined, body: undefined, served: undefined };
	}
	const { selected } = data;
	if (part !== null) {
		// Only the parts the review has (a block's `next` comes with v2/17g); the server load does not
		// run again to move between a review and its parts, as it reads nothing of the query.
		if (!selected.parts.some((p) => p.id === part)) error(404, 'Not found');
		// The part's code, awaited as the view is, only for a part; a failure is the page's to say
		// (it stays on the review's way back, with Try again), never the (app) error boundary's.
		const Parts = await importParts().catch((failed: unknown): PartsView | null => {
			if (!browser) throw failed;
			return null;
		});
		return {
			...data,
			part,
			Parts,
			View: null,
			Body: undefined,
			body: undefined,
			served: undefined
		};
	}
	const view = async () => (await VIEWS[selected.kind]()).default as unknown as View;
	// A block review has no body to wait for or to keep: its next block's card loads in its view,
	// after hydration (CycleReview).
	if (selected.kind === 'cycle')
		return {
			...data,
			...WHOLE,
			View: await view(),
			Body: undefined,
			body: undefined,
			served: undefined
		};
	if (!browser) {
		const View = await view();
		const served = await servedBody({ review: selected });
		return { ...data, ...WHOLE, View, Body: undefined, body: undefined, served };
	}
	// Started with the view's own import. A failed import is the view's to show (Retry).
	const body = importBody(selected.kind);
	body.catch(() => {});
	const View = await view();
	if (kept) return { ...data, ...WHOLE, View, Body: undefined, body, served: SERVED_IN_PLACE };
	return { ...data, ...WHOLE, View, Body: await body, body: undefined, served: undefined };
};
