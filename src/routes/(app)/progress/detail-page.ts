/**
 * A detail page's own words (spec v2/15 4.3): its name, its document title and its way back. Only
 * the detail route's page imports it, apart from detail.ts (which `/progress` and the precached
 * Progress leaf share), so these words are in the route's own code, not the leaf's. Client-safe and
 * pure.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { detailHref, type Detail } from './detail.ts';
import {
	DEFAULT_VIEW,
	VIEW_LABEL,
	progressQuery,
	progressTitle,
	type ProgressView
} from './params.ts';
import type { ScreenNumbers } from './screen.ts';

/**
 * A page's own name: the words of its title and of the link that opens it. The numbers page is
 * named by its chart's rows ('Week by week', 'Month by month'), and 'As numbers' with no chart.
 */
export const detailName = (detail: Detail, numbers?: ScreenNumbers['title']): string => {
	switch (detail) {
		case 'how':
			return 'How it’s worked out';
		case 'numbers':
			return numbers ?? 'As numbers';
	}
};

/**
 * The title before ' · Performance Coach': 'How it’s worked out · Strength · Progress', and on the
 * home's page 'How it’s worked out · Progress'. Every page its own title, which SvelteKit announces.
 * A numbers page whose read failed has no rows to name it, and 'As numbers' would say the screen has
 * no chart: it takes its view's own title ('Strength · Progress', 'Progress' on the home).
 */
export const detailTitle = (
	view: ProgressView,
	detail: Detail,
	numbers?: ScreenNumbers['title'],
	failed = false
): string =>
	failed && detail === 'numbers'
		? progressTitle(view)
		: [
				detailName(detail, numbers),
				...(view === DEFAULT_VIEW ? [] : [VIEW_LABEL[view]]),
				'Progress'
			].join(' · ');

/**
 * The way back from a detail page: How goes to its view (over the period), the home's to Progress;
 * the numbers go to their How. The address is a path and query; the page draws it.
 */
export function detailBack(
	view: ProgressView,
	detail: Detail,
	period: Period
): { href: string; label: string } {
	if (detail === 'numbers')
		return { href: detailHref(view, 'how', period), label: detailName('how') };
	return {
		href: `/progress${progressQuery({ view, period })}`,
		label: view === DEFAULT_VIEW ? 'Progress' : VIEW_LABEL[view]
	};
}
