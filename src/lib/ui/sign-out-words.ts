/**
 * The words of the sheet that asks before signing out deletes the workout changes this device has
 * not sent (`SignOutPendingSheet`; Paper, 9 · Profile, "Security 2 › Sign out with unsent
 * changes"). One sheet, the same words on Security and on the recovery screen: counts in digits,
 * as Paper draws them, and "this device" for Paper's "this phone", as both screens open at a desk
 * too. No imports, so the sheet's chunk carries nothing else.
 */

export interface SignOutPendingWords {
	/** The sheet's question. */
	title: string;
	/** Why it asks, under the question. */
	description: string;
	/** The red row: sign out and delete them. */
	remove: string;
}

/** The sheet's words for `count` workout changes not sent yet. */
export function signOutPendingWords(count: number): SignOutPendingWords {
	if (count === 1) {
		return {
			title: 'Sign out and lose 1 change?',
			description:
				'1 workout change on this device hasn’t reached the server. Signing out deletes it.',
			remove: 'Sign out and delete it'
		};
	}
	return {
		title: `Sign out and lose ${count} changes?`,
		description: `${count} workout changes on this device haven’t reached the server. Signing out deletes them.`,
		remove: 'Sign out and delete them'
	};
}
