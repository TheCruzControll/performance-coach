/**
 * Loading /progress/reviews writes: the first load that finds a review due stores it (spec v2/17,
 * 3.1). The app preloads on hover (app.html), and a preload runs the load, so a pointer passing over
 * a link into Reviews, or a touch that starts a scroll on one, would write a review nobody opened.
 * Every such link says `data-sveltekit-preload-data="off"` (through this), so a write happens only
 * on a real navigation.
 */
export const REVIEWS_PATH = '/progress/reviews';

/** A path or URL into Reviews (the list, or one review, with or without a query). */
const intoReviews = (href: string) => {
	const path = href.split(/[?#]/)[0]!;
	return path === REVIEWS_PATH || path.startsWith(`${REVIEWS_PATH}/`);
};

/** 'off' for a link into Reviews, nothing for any other (SvelteKit's own default applies). */
export const reviewLinkPreload = (href: string | null | undefined): 'off' | undefined =>
	href && intoReviews(href) ? 'off' : undefined;
