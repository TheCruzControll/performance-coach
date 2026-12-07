<!--
  @component
  The header's sync status, loaded on idle with the engine (sync-ui.ts), so none of it weighs on
  the first render: the status (SyncPill, as the word beside the strength clock or the pill on the
  run and class pages) follows the engine through outboxStatus, and opens the
  sync sheet (SyncIssuesSheet.svelte, fetched on the pill's first intent) whenever there is
  something to show: a word is a button whatever it says but Saved, signed out and a recovery
  session included (v2/12c), where the sheet says why in a sentence and offers the way back. A
  chunk that is gone shows 'App updated — reload to continue'. A 401 closes the sheet and its
  editor at once (the sheet is made again, keyed on the session): they show the changes' details.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { ChunkLoad } from '#lib/client/workout/active.svelte.ts';
	import { outboxStatus } from '#lib/client/workout/status.svelte.ts';
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import SyncPill from '#lib/ui/workout/SyncPill.svelte';
	import type SyncIssuesSheet from './SyncIssuesSheet.svelte';

	interface Props {
		store: WorkoutStore;
		/** The workout shown, for the sheet's words; null when none may be shown. */
		view: WorkoutView | null;
		load: ChunkLoad;
		/** `word`: the strength top line's quiet word (v2/12a); `pill`: the run and class pages'. */
		variant?: 'pill' | 'word';
	}

	let { store, view, load, variant = 'pill' }: Props = $props();
	const status = $derived(outboxStatus.current);
	const signedOut = $derived(status?.state === 'signed-out');
	const quiet = $derived(!status || status.state === 'synced');

	let Issues = $state.raw<typeof SyncIssuesSheet | null>(null);
	let open = $state(false);
	const prefetch = () =>
		void load(() => import('./SyncIssuesSheet.svelte')).then((module) => {
			if (module) Issues = module.default;
		});
	// A 401 closes the open sheet and, with it, the editor it opened: they show details.
	$effect(() => {
		if (signedOut) untrack(() => (open = false));
	});
	function show(event: MouseEvent) {
		// Safari never focuses a tapped button: the sheet returns focus to what has it.
		(event.currentTarget as HTMLElement).focus();
		prefetch();
		open = true;
	}
</script>

<SyncPill {status} {variant} onopen={quiet ? undefined : show} onintent={prefetch} />
{#if Issues}
	{#key signedOut}
		<Issues bind:open {store} {view} {status} />
	{/key}
{/if}
