/**
 * Onboarding's Kit question (the v2/05 spec §4.6, Q10; Paper, 2 · First run, "Kit": "the usual ones
 * ticked, the rest a tap away"): it opens with the gym type's usual kit ticked while nothing is
 * ticked yet, so its lede, "I've ticked what most gyms have.", is true. The usual kit is the one the
 * generator assumes for that gym type anyway (GYM_PRESETS). With no gym type, or "No gym", nothing
 * is ticked, and the lede asks for a tick instead (questions.ts, ticksUsualKit). Onboarding's own:
 * only its equipment step imports this, and that step loads on demand.
 */
import { EQUIPMENT, type Equipment, type GymType } from '#lib/domain/profile/catalog.ts';
import { GYM_PRESETS } from '#lib/domain/profile/gym-presets.ts';

/** A gym type's usual kit, in the tick list's order (the catalogue's, as ChoiceGroup keeps it). */
export const usualKit = (gym: GymType): Equipment[] =>
	EQUIPMENT.filter((item) => GYM_PRESETS[gym].includes(item));

const same = (a: readonly Equipment[], b: readonly Equipment[]) =>
	a.length === b.length && a.every((item) => b.includes(item));

/**
 * What the kit list becomes as Kit opens, or null to leave it as it stands. With a gym type picked:
 * its usual kit when nothing is ticked and this step has ticked nothing yet (`ticked`, the gym type
 * whose kit it ticked), or when what is ticked is still exactly the usual kit it ticked for another
 * gym type, since picked again on Where. A list the owner has ticked or unticked is theirs.
 */
export function kitOnOpen(
	list: readonly Equipment[],
	gym: GymType | null,
	ticked: GymType | null
): Equipment[] | null {
	if (!gym) return null;
	const untouched =
		ticked === null ? list.length === 0 : ticked !== gym && same(list, usualKit(ticked));
	return untouched ? usualKit(gym) : null;
}

/** At most this many characters of a note on its row, so the row's words keep their line. */
const NOTE_WORDS = 16;

/**
 * A note as its row's answer: nothing while there is none (the row says "Add"), else its start, cut
 * at a word with "…" when it is longer than the row has room for.
 */
export function noteWords(notes: string | null | undefined): string | undefined {
	const text = notes?.trim().replace(/\s+/g, ' ');
	if (!text) return undefined;
	if (text.length <= NOTE_WORDS) return text;
	const cut = text.slice(0, NOTE_WORDS);
	const space = cut.lastIndexOf(' ');
	return `${(space > 0 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}
