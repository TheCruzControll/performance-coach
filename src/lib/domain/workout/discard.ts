/**
 * What the sync sheet offers for a parked change, from the outbox and the store's heldEnds
 * (routes/workout/fix/workout.ts builds it; the sheet's words, ui/workout/sync-sheet-words.ts, read it):
 * - held: the end of a workout the server holds. No Discard, only these words, and Try again:
 *   `resend` when it was refused, so Try again re-queues it through Fix (sentAgain), since the
 *   outbox's own Try again only re-queues a stuck change.
 * - abandon: a stuck start, whose Discard ends the workout as abandoned; `n` is the number of
 *   changes logged in the workout, which go with it (not the one change the owner is asked about).
 * - discard: `n` changes go, this one and those that depend on it, less any end held for the server.
 */
export type DiscardOffer =
	| { kind: 'held'; words: string; resend: boolean }
	| { kind: 'abandon'; n: number; words: string }
	| { kind: 'discard'; n: number };
