import type { WorkoutStore } from '#lib/client/workout/store.ts';

/**
 * What the sync sheet (SyncIssuesSheet.svelte) calls on the store, so /design can give it an
 * in-memory fixture. A plain module: a type exported from a component's script does not reach
 * `tsc`, which the fixture and its test are checked with.
 */
export type SyncSheetStore = Pick<
	WorkoutStore,
	'outbox' | 'heldEnds' | 'onChange' | 'fix' | 'discard' | 'tryAgain' | 'dispatch'
>;
