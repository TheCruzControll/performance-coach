/**
 * Where a decision on a proposal may move focus: only while it is nowhere the owner has put it.
 * The card in the conversation, the desk's panel (ProposalCard.svelte) and the proposal's own page
 * (Detail.svelte) share this one rule. A module of its own, so it rides with the card's chunk and
 * not with the sheets' shared one (focus-return.ts).
 */

/** The parts of the document `focusNowhere` reads. */
export interface FocusScope {
	readonly activeElement: Pick<Element, 'closest'> | null;
	readonly body: unknown;
}

/**
 * Focus is nowhere the owner has put it: on no element, the page's body, or inside a modal sheet
 * that is closing over the page (Not now's sheet still holds it as the decision lands). `home` is
 * the sheet the caller itself sits in (a proposal in the desk's panel, v2/19g): focus the owner
 * has put there is somewhere, not nowhere.
 */
export function focusNowhere(home: Element | null = null, scope: FocusScope = document): boolean {
	const at = scope.activeElement;
	if (!at || at === scope.body) return true;
	const sheet = at.closest('dialog');
	return sheet !== null && sheet !== home;
}
