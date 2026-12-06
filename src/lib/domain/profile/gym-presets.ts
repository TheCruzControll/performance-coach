/**
 * What each gym type is taken to have before the owner ticks anything (GYM_TYPE_INFO's hints).
 * The generator's equipment is this ∪ what is ticked ∪ the home kit, so a preset only ever adds:
 * each lists only what nearly every gym of its type has, and anything else is one the owner ticks.
 *
 * Its own module, out of domain/programming (server-only) and out of the catalogue (in many
 * routes' first load), so the generator's defaults (rules/defaults.ts) and onboarding's Kit
 * question, which opens with a gym type's usual kit ticked, read one list: it reaches a browser
 * only in the chunk of the step that ticks it.
 */
import type { Equipment, GymType } from './catalog.ts';

export const GYM_PRESETS: Readonly<Record<GymType, readonly Equipment[]>> = {
	// Racks, machines, cables and dumbbells, with the cardio machines nearly every gym has.
	commercial: [
		'barbell',
		'squat_rack',
		'bench',
		'dumbbells',
		'kettlebells',
		'cables',
		'machines',
		'pull_up_bar',
		'treadmill',
		'rower',
		'bike'
	],
	// Platforms, calibrated plates and specialty bars, with the racks and benches around them.
	strength: [
		'barbell',
		'squat_rack',
		'bench',
		'platform',
		'dumbbells',
		'pull_up_bar',
		'specialty_bars'
	],
	// The owner's own rack and bar, with a bench.
	home: ['barbell', 'squat_rack', 'bench'],
	// Dumbbells, bands and a bench: a hotel gym or a travel kit.
	minimal: ['bench', 'dumbbells', 'bands'],
	// Bodyweight, outdoors or a Muay Thai gym: nothing is assumed.
	none: []
};
