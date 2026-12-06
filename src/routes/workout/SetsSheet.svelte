<!--
  @component
  M2, Sets so far (v2/10c, spec 7.2), which the set screen's dashes open (v2/10d): the exercise's
  set rows (SetRow, in setRows' words: 'Done', 'Now', '2 missed', 'Not saved on this device'),
  titled by the exercise.
  - A logged or skipped row is a button: `onedit` opens its editor (SetEditor, fetched on
    `onintent`) over this sheet, and closing it comes back to the row.
  - A row of an exercise loaded with a bar or plates keeps its plate button: `onplates` opens the
    plate calculator at that set's weight, focus coming back to the button.
  - Add a set, once every planned set is done or skipped and the exercise has not ended: closes,
    then `onadd` shows the extra set.
  Its rows are SetRow's, in Paper's row (v2/10d): 60 px, a hairline under each but the last. A
  BottomSheet, a centred 480 px dialog from 1024 px; `open` is bindable. Code-split: the caller
  loads it.
-->
<script lang="ts">
	import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import SetRow from '#lib/ui/workout/SetRow.svelte';
	import MenuRow from './MenuRow.svelte';
	import type { PlatesRequest, SetsRow } from './sheet-rows.ts';

	interface Props {
		open: boolean;
		/** The exercise's name. */
		title: string;
		rows: SetsRow[];
		/** Every planned set done or skipped, the exercise not ended: Add a set. */
		adds: boolean;
		onedit: (set: CanonicalSet, event: MouseEvent) => void;
		/** A row's first hover or touch: fetch the editor. */
		onintent?: () => void;
		onplates: (request: PlatesRequest, event: MouseEvent) => void;
		/** A plate button's first touch: fetch the calculator. */
		onplatesintent?: () => void;
		onadd: () => void;
	}

	let {
		open = $bindable(),
		title,
		rows,
		adds,
		onedit,
		onintent,
		onplates,
		onplatesintent,
		onadd
	}: Props = $props();

	/**
	 * A row's button opens a sheet over this one: focused first (Safari never focuses a tapped
	 * button), so closing that sheet comes back to it.
	 */
	function over<T>(open: (value: T, event: MouseEvent) => void, value: T) {
		return (event: MouseEvent) => {
			(event.currentTarget as HTMLElement).focus();
			open(value, event);
		};
	}

	function add() {
		// A tap landing while the sheet closes does nothing: it was closed without adding.
		if (!open) return;
		open = false;
		onadd();
	}
</script>

<BottomSheet bind:open {title} data-testid="sets-sheet">
	<ol class="rows">
		{#each rows as row, i (i)}
			<SetRow
				{row}
				onedit={row.set ? over(onedit, row.set) : undefined}
				{onintent}
				onplates={row.plates ? over(onplates, row.plates) : undefined}
				{onplatesintent}
			/>
		{/each}
	</ol>
	{#if adds}
		<MenuRow onclick={add} data-testid="add-set">Add a set</MenuRow>
	{/if}
</BottomSheet>

<style>
	.rows {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
