/**
 * The cookie behind "a finished block's review is the whole screen once" (v2/17h, ReviewReady): it
 * holds the lineage id of the block whose review the owner has dealt with on this device, either
 * by opening it (the reviews load sets it when it shows the newest block's review: an older one
 * is not what the home offers, and the cookie holds one lineage) or with Later (the
 * home's `later` action). The home's load drops `ready` when it holds that block's lineage.
 * Per device, not stored: a blocked cookie shows the screen on each visit until the review is opened.
 * It is written through `setDeviceCookie` (auth/http.ts), the one place a cookie is written.
 */
export const REVIEW_SEEN_COOKIE = 'pc-review-seen';

/** Sixty days: long past the week the home offers a block's review for (SEE_REVIEW_DAYS). */
const DAYS = 60;

/** What `setDeviceCookie` is given to record that this device has dealt with the block `lineage`. */
export const reviewSeen = (lineage: string, now = new Date()) => ({
	name: REVIEW_SEEN_COOKIE,
	value: lineage,
	expires: new Date(now.getTime() + DAYS * 24 * 60 * 60 * 1000)
});
