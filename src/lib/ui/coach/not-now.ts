/**
 * What Not now's sheet (RejectSheet.svelte, v2/19f, spec 7.4) does with the owner's words. Pure,
 * so the sheet and its unit test share it.
 */

/** Keep my plan's reason: the words, trimmed, or none when there are none. */
export const reasonOf = (words: string | null): string | null => words?.trim() || null;

/**
 * Ask for a new version can be pressed: there are words to send, nothing is on its way, and the
 * coach can answer (`revisable`: no answer runs and no limit holds the composer).
 */
export const asksNewVersion = (
	words: string | null,
	{ revisable, pending }: { revisable: boolean; pending: boolean }
): boolean => revisable && !pending && reasonOf(words) !== null;
