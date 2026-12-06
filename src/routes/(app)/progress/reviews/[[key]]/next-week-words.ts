/**
 * What a change says of the choice made on it (spec v2/17, 7.1 and 7.2): the row's value and the
 * sheet's three options. Pure and client-safe (the server's words are next-week-facts.ts), over
 * the change's own before, after and half-step words, which carry their units.
 *
 * A change that adds a session (no `before`) is 'Add it' or 'Leave it out'; one that removes a
 * session (no `after`) is 'Remove it' or 'Keep it'; neither has a half step.
 */
import type { NextWeekItemView } from './load.ts';
import { pickKey } from './picks.ts';

/** Taken as proposed, taken at its half step, or left out. */
export type Choice = 'proposed' | 'half_step' | 'leave';

type Words = Pick<NextWeekItemView, 'before' | 'after' | 'half'>;

/** The words of a taken change: 'Go to 87.5 kg', 'Add it' or 'Remove it'. */
const take = ({ after, before }: Words) =>
	before === null ? 'Add it' : after === null ? 'Remove it' : `Go to ${after}`;

/** What the change's row says once `choice` is made: '85 kg to 87.5 kg', 'Half step, 86.25 kg'. */
export function choiceValue(item: Words, choice: Choice): string {
	if (choice === 'leave') return 'Left as it is';
	if (choice === 'half_step' && item.half) return `Half step, ${item.half}`;
	if (item.before === null || item.after === null) return take(item);
	return `${item.before} to ${item.after}`;
}

/** The sheet's options in order: take it, take half (only with a half step), leave it. */
export function choiceOptions(item: Words): { value: Choice; label: string }[] {
	const whole = item.before !== null && item.after !== null;
	return [
		{ value: 'proposed', label: take(item) },
		...(whole && item.half
			? [{ value: 'half_step' as const, label: `Half step, ${item.half}` }]
			: []),
		{
			value: 'leave',
			label:
				item.before === null
					? 'Leave it out'
					: item.after === null
						? 'Keep it'
						: `Leave it at ${item.before}`
		}
	];
}

/** The changes the owner can still decide: those whose session has not passed. */
export const decidable = (items: readonly NextWeekItemView[]) => items.filter((i) => !i.passed);

/**
 * The choice each change ahead starts with: taken as proposed, as the server sends it, or as the
 * owner left it when `kept` remembers it (picks.ts: reading one of the review's parts unmounts the
 * decision, and it comes back as it was). A half step is only kept for a change that has one.
 */
export function choicesFrom(
	items: readonly NextWeekItemView[],
	kept: Readonly<Record<string, boolean>> | undefined
): Record<string, Choice> {
	return Object.fromEntries(
		decidable(items).map((item): [string, Choice] => [
			item.id,
			kept?.[pickKey('item', item.id)] === false
				? 'leave'
				: kept?.[pickKey(`choice:${item.id}`, 'half_step')] && item.half
					? 'half_step'
					: 'proposed'
		])
	);
}

/** The choices as picks.ts remembers them: each change taken or not, and at its half step or not. */
export function picksOf(
	items: readonly NextWeekItemView[],
	choices: Readonly<Record<string, Choice>>
): [key: string, ticked: boolean][] {
	return decidable(items).flatMap((item): [string, boolean][] => [
		[pickKey('item', item.id), choices[item.id] !== 'leave'],
		[pickKey(`choice:${item.id}`, 'half_step'), choices[item.id] === 'half_step']
	]);
}
