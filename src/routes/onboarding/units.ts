/**
 * The Name step's units (the v2/05 spec §4.1; Paper, 2 · First run, "Name" and "Units sheet"): the
 * coach's weight and distance units as one of four pairs, and the line under the name that says
 * which. Pure: no I/O, no Svelte. A pair sets the same two values Profile → Name and units' two
 * choice lists set, so the step stores what Profile stores for the same choice.
 */
import type { BasicsInput } from '#lib/domain/profile/schemas.ts';

/** The units a basics save carries. */
export type Units = Pick<BasicsInput, 'weightUnit' | 'distanceUnit'>;

/** The four pairs, in the sheet's order; each `value` is its radio's, one per pair. */
export const UNIT_PAIRS = [
	{ value: 'kg-km', label: 'Kilograms and kilometres', weightUnit: 'kg', distanceUnit: 'km' },
	{ value: 'lb-mi', label: 'Pounds and miles', weightUnit: 'lb', distanceUnit: 'mi' },
	{ value: 'kg-mi', label: 'Kilograms and miles', weightUnit: 'kg', distanceUnit: 'mi' },
	{ value: 'lb-km', label: 'Pounds and kilometres', weightUnit: 'lb', distanceUnit: 'km' }
] as const satisfies readonly (Units & { value: string; label: string })[];

export type UnitPair = (typeof UNIT_PAIRS)[number]['value'];

/** The pair the units make. */
export const pairOf = (units: Units): UnitPair => `${units.weightUnit}-${units.distanceUnit}`;

/** The units a pair sets. */
export function unitsOf(pair: UnitPair): Units {
	const { weightUnit, distanceUnit } = UNIT_PAIRS.find((p) => p.value === pair)!;
	return { weightUnit, distanceUnit };
}

const WEIGHT_WORDS = { kg: 'kilograms', lb: 'pounds' } as const;
const DISTANCE_WORDS = { km: 'kilometres', mi: 'miles' } as const;

/** The line under the name: "I’ll use kilograms and kilometres". */
export const unitsLine = (units: Units): string =>
	`I’ll use ${WEIGHT_WORDS[units.weightUnit]} and ${DISTANCE_WORDS[units.distanceUnit]}`;
