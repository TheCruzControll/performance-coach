/**
 * The ticks on a weekly review's next week card, kept for this visit (module state, so a full load
 * starts afresh): a weekly review's sections are pages (`?part=`), so reading one unmounts the card,
 * and coming back must not tick again a change the owner left out. Keyed by the review's id, then
 * by each checkbox (`item=<id>`, `choice:<id>=half_step`).
 */
const kept = new Map<string, Record<string, boolean>>();

/** The key of one checkbox of the card's form. */
export const pickKey = (name: string, value: string) => `${name}=${value}`;

/** Remember every box of the review's card as it is now: key and whether it is ticked. */
export function rememberPicks(
	reviewId: string,
	boxes: Iterable<readonly [key: string, ticked: boolean]>
): void {
	kept.set(reviewId, Object.fromEntries(boxes));
}

/** The ticks the review's card had when it was left, or undefined when it was not (yet) left. */
export const recalledPicks = (reviewId: string): Readonly<Record<string, boolean>> | undefined =>
	kept.get(reviewId);

/** Forget every review's ticks (tests). */
export const forgetPicks = () => kept.clear();
