import { browser } from '$app/env';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';
import type { ViewComponent } from './screen.ts';
import { preloadGeneralTrends, servedGeneralTrends, SERVED_IN_PLACE } from './trends';

/**
 * The one view still on its old markup, General (until v2/14f), as a string-literal relative
 * import, awaited on the server and in the browser alike (no SSR guard): the server renders the
 * view's verdicts, so a no-JS period link and first paint never wait for a chunk, and nothing
 * moves at hydration. The home, Strength and Running have no view of their own here: they are
 * drawn from their data (ProgressScreen, v2/14c and v2/14e).
 */
const GENERAL = () => import('./GeneralView.svelte');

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
	if (data.failed || data.view !== 'general') return { ...data, View: null, served: undefined };
	// General's trends start with the view's own import: any load but the hydrating one waits for
	// both, as it does for the view, so the view arrives whole (trends.ts).
	const trends = browser ? preloadGeneralTrends() : undefined;
	const View = (await GENERAL()).default;
	if (browser) {
		if (trends && !kept) await trends;
		const served = kept ? SERVED_IN_PLACE : undefined;
		return { ...data, View: View as unknown as ViewComponent, served };
	}
	const served = await servedGeneralTrends({ general: data.general });
	return { ...data, View: View as unknown as ViewComponent, served };
};
