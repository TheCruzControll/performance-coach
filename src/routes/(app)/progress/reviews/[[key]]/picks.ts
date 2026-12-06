/**
 * The picks on a weekly review's next week decision, kept for this visit (module state, so a full
 * load starts afresh): a weekly review's sections are pages (`?part=`), so reading one unmounts the
 * decision, and coming back must not take again a change the owner left out. Keyed by the review's
 * id, then by two facts of each change (`item=<id>`: it is taken; `choice:<id>=half_step`: at its
 * half step), which is what the form posted before the picks were rows and sheets
 * (next-week-words.ts choicesFrom and picksOf turn them into and out of a choice).
 */
const kept = new Map<string, Record<string, boolean>>();

/** The key of one of a change's two facts. */
export const pickKey = (name: string, value: string) => `${name}=${value}`;

/** Remember every fact of the review's decision as it is now: key and whether it holds. */
export function rememberPicks(
	reviewId: string,
	boxes: Iterable<readonly [key: string, ticked: boolean]>
): void {
	kept.set(reviewId, Object.fromEntries(boxes));
}

/** The facts the review's decision had when it was left, or undefined when it was not (yet) left. */
export const recalledPicks = (reviewId: string): Readonly<Record<string, boolean>> | undefined =>
	kept.get(reviewId);

/** Forget every review's picks (tests). */
export const forgetPicks = () => kept.clear();
