<!--
  @component
  All exercises (v2/10c, spec 7.3), the interim sheet the clock sheet's All exercises row opens
  (v2/11a; the × menu's before), until a later v2/11 row makes it a screen: the session's
  exercises (ExerciseList's items) as rows, each with its superset label ('A1 Pull-up') and its sets done ('1 of 2 sets'),
  the current one marked aria-current="step" in 600. A tap closes it and `ongo` makes that exercise
  current (a goTo, kept with the workout), which keeps what Previous, Next, the swipe and the side
  list did. Its test id stays the side list's, `workout-side`. A BottomSheet, a centred 480 px
  dialog from 1024 px; `open` is bindable. Code-split: the caller loads it.
-->
<script lang="ts">
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import MenuRow from './MenuRow.svelte';
	import type { ExerciseItem } from './sheet-rows.ts';

	interface Props {
		open: boolean;
		items: readonly ExerciseItem[];
		/** The current exercise's position. */
		current?: number;
		/** Makes the exercise at `position` current. */
		ongo: (position: number) => void;
	}

	let { open = $bindable(), items, current, ongo }: Props = $props();

	function go(position: number) {
		// A tap landing while the sheet closes does nothing: it was closed without a choice.
		if (!open) return;
		open = false;
		ongo(position);
	}
</script>

<BottomSheet bind:open title="All exercises" data-testid="workout-side">
	<ol class="rows">
		{#each items as item (item.position)}
			<li>
				<MenuRow
					current={item.position === current}
					trailing="{item.done} of {item.total} sets"
					onclick={() => go(item.position)}>{item.label ? `${item.label} ` : ''}{item.name}</MenuRow
				>
			</li>
		{/each}
	</ol>
</BottomSheet>

<style>
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
