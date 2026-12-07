/**
 * A key held down presses once (v2/13d, fix round 1). Only FocusGuards imports this: it holds
 * back the repeats of Enter and Space on the controls that move the screen, so a held key never
 * presses what the screen it drew puts under the focus. Pure of Svelte, so it is unit-tested.
 */

/**
 * The controls that move the screen: Done on a run segment, Start on a recovery or a rest, Finish
 * on Done's screen, a strength set's Done, the last set's Finish, a class's Finish, the top line's
 * '‹ Workout' (back from Done's screen or from a class's How was it?), and the effort radios.
 * Holding Enter on one presses the next screen's control, where the focus has moved: a held Enter
 * on a class's Finish and on its '‹ Workout' would otherwise bounce between the two steps. Every other button is left alone: a
 * stepper's - and + repeat while their key is held, as a number field expects.
 */
export const HELD_KEY_CONTROLS = [
	'[data-testid="log-segment"]',
	'[data-testid="start-next"]',
	'[data-testid="finish-done"]',
	'[data-testid="complete-set"]',
	'[data-testid="up-next-finish"]',
	'[data-testid="class-finish"]',
	'[data-testid="keep-going"]',
	'[data-testid="effort"] input[type="radio"]'
].join(', ');

/**
 * Whether `event` is a held key's repeat on one of those controls: Enter held on Done presses
 * the next screen's Done or Start afresh and logs the next segment at kept 0. Holding a key is
 * never a deliberate press: FocusGuards calls preventDefault on it, which stops the click. A
 * fresh Enter or Space (`repeat` false) is a deliberate press and never waits, as a keyboard never
 * does (D9).
 */
export function isHeldPress(event: { repeat: boolean; key: string; target: unknown }): boolean {
	if (!event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return false;
	const target = event.target as { closest?: (selector: string) => unknown } | null;
	return typeof target?.closest === 'function' && target.closest(HELD_KEY_CONTROLS) !== null;
}
