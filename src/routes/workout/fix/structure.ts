/**
 * Fix for changes to an exercise's place in the workout (the M4 plan's decision on Fix):
 * - a refused swap (exercise.substitute) reopens the alternatives with why it was refused
 *   (SubstituteFixSheet.svelte, loaded only then); the one chosen is re-queued under its id
 * - a refused dislike offers 'Just swap it today': the same change, under its id, as today's
 *   swap only (JUST_SWAP_REASON), with no preference and no program change
 * - a refused Skip exercise can only be discarded, which keeps the exercise
 * - a refused note can only be discarded, which drops the note and, with it, whatever was queued after
 *   it for the same place in the workout (order.ts's dependsOn, by the slot's key): a swap, a skip, a
 *   dislike, a pain report or another note. Logged sets are not at that place, and stay.
 */
import type { MutationOf } from '#lib/domain/workout/index.ts';
import { JUST_SWAP_REASON } from '#lib/domain/workout/substitution.ts';
import type { FamilyFixes } from './registry.ts';

/** A refused dislike as today's swap only, under its id. */
export function justSwap(m: MutationOf<'exercise.dislike'>): MutationOf<'exercise.substitute'> {
	const { position, plannedLineage, fromExerciseId, toExerciseId } = m.payload;
	const payload = { position, plannedLineage, fromExerciseId, toExerciseId };
	return { ...m, type: 'exercise.substitute', payload: { ...payload, reason: JUST_SWAP_REASON } };
}

export const fixes: FamilyFixes<
	'exercise.skip' | 'exercise.substitute' | 'exercise.dislike' | 'exercise.note'
> = {
	'exercise.note': {
		kind: 'discard-only',
		discard:
			'Discard drops the note, and any swap, skip, pain report or note made at this place after it. Logged sets stay.'
	},
	'exercise.skip': { kind: 'discard-only', discard: 'Discard keeps the exercise.' },
	'exercise.substitute': {
		kind: 'editor',
		editor: () => import('./SubstituteFixSheet.svelte'),
		discard: 'Discard keeps the planned exercise.'
	},
	'exercise.dislike': {
		kind: 'rewrite',
		label: 'Just swap it today',
		rewrite: (m) => (m.type === 'exercise.dislike' ? justSwap(m) : m),
		discard: 'Discard keeps the exercise, in the plan and in your preferences.'
	}
};
