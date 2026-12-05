/**
 * Onboarding's strength question (BaselinesEditor's `setup`; the v2/05 spec §4.4): which main lift
 * leaves the draft when its sheet closes. Its own module, imported only by the editor, which loads
 * on demand: strength.ts is in Profile's first load (answers.ts), and this is not Profile's.
 */
import { liftValue, type LiftDraft } from './strength';

/**
 * Whether a main lift whose sheet has closed leaves the draft: only one this step added for its row
 * (`added`, the keys of the lifts it added) and left without an answer, so its row says "Add" again
 * and nothing half-filled is posted. A lift that was saved stays, its numbers cleared or not: a save
 * then refuses it on its row, as Profile's does, rather than setting the stored lift aside.
 */
export function leavesOnClose(lift: LiftDraft, added: readonly string[]): boolean {
	return added.includes(lift.key) && liftValue(lift) === undefined;
}
