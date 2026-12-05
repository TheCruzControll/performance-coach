import { browser } from '$app/env';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';
import type { ViewComponent } from './screen.ts';
import {
	preloadGeneralTrends,
	preloadRunningTrends,
	preloadStrengthTrends,
	servedGeneralTrends,
	servedRunningTrends,
	servedStrengthTrends,
	SERVED_IN_PLACE
} from './trends';

/**
 * Each view as a string-literal relative import, awaited on the server and in the browser alike
 * (no SSR guard): the server renders the view's verdicts, so a no-JS period link and first paint
 * never wait for a chunk, and nothing moves at hydration. The home (overview) has no view of its
 * own here: it is drawn from its data (ProgressScreen, ProgressList).
 */
const VIEWS = {
	strength: () => import('./StrengthView.svelte'),
	running: () => import('./RunningView.svelte'),
	general: () => import('./GeneralView.svelte')
} as const;

/** The views whose trends a client load waits for, as for the view's own code (trends.ts). */
const AWAITED_TRENDS = {
	strength: preloadStrengthTrends,
	running: preloadRunningTrends,
	general: preloadGeneralTrends
} as const;

/**
 * Whether the next load hydrates the server's HTML: only the first one in a document opened on
 * Progress, which keeps the server's markup of the view's trends as sent until their code
 * arrives, so hydration never waits for it (trends.ts). Any later load (a period link, a preload
 * on hover, Retry) waits for the view's own trends' code before it shows the view.
 */
let hydrating = browser && location.pathname === resolve('/(app)/progress');

export const load: PageLoad = async ({ data }) => {
	const kept = hydrating;
	hydrating = false;
	if (data.failed || data.view === 'overview') return { ...data, View: null, served: undefined };
	// Strength's, Running's and General's trends start with the view's own import: any load but the
	// hydrating one waits for both, as it does for the view, so the view arrives whole (trends.ts).
	const trends = browser ? AWAITED_TRENDS[data.view]() : undefined;
	const View = (await VIEWS[data.view]()).default;
	if (browser) {
		if (trends && !kept) await trends;
		const served = kept ? SERVED_IN_PLACE : undefined;
		return { ...data, View: View as unknown as ViewComponent, served };
	}
	const served =
		data.view === 'strength'
			? await servedStrengthTrends({ strength: data.strength })
			: data.view === 'running'
				? await servedRunningTrends({ running: data.running })
				: await servedGeneralTrends({ general: data.general });
	return { ...data, View: View as unknown as ViewComponent, served };
};
