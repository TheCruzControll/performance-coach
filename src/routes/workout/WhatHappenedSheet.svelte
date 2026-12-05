<!--
  @component
  M1, "What happened?" (v2/10c, spec 7.1), which the set screen's "Something went differently"
  opens (v2/10d). Four rows, each only where it applies:
  - I got fewer reps (a reps set with a planned target): `onfewer` opens N2 (StepperSheet's
    `fewer`) over this sheet, and closing N2 comes back here;
  - Skip this set (a planned set at hand): closes, then `onskipset` (log.ts's skipSet, as the
    logger's Skip set);
  - Skip this exercise (the exercise not ended): closes, then `onskipexercise` (actions.ts's
    skipExercise, as the exercise's options);
  - Something hurts: `onpain` opens the pain sheet over this one.
  A BottomSheet, a centred 480 px dialog from 1024 px. `open` is bindable, so the caller closes it
  once N2 or the pain sheet over it has logged. Code-split: the caller loads it from its opener.
-->
<script lang="ts">
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import MenuRow from './MenuRow.svelte';

	interface Props {
		open: boolean;
		/** A reps set with a planned target: I got fewer reps. */
		fewer: boolean;
		/** A planned set at hand (not an extra set): Skip this set. */
		skipSet: boolean;
		/** The exercise not ended (skipped or stopped): Skip this exercise. */
		skipExercise: boolean;
		onfewer: (event: MouseEvent) => void;
		onskipset: () => void;
		onskipexercise: () => void;
		onpain: (event: MouseEvent) => void;
	}

	let {
		open = $bindable(),
		fewer,
		skipSet,
		skipExercise,
		onfewer,
		onskipset,
		onskipexercise,
		onpain
	}: Props = $props();

	/** A row that opens a sheet over this one, which gives the focus back to the row. */
	const over = (opens: (event: MouseEvent) => void) => (event: MouseEvent) => {
		// Safari never focuses a tapped button.
		(event.currentTarget as HTMLElement).focus();
		opens(event);
	};

	/** A row that does what it says and closes the sheet. */
	const closes = (act: () => void) => () => {
		// A tap landing while the sheet closes does nothing: it was closed without a choice.
		if (!open) return;
		open = false;
		act();
	};
</script>

<BottomSheet bind:open title="What happened?" data-testid="what-happened">
	<div class="rows">
		{#if fewer}
			<MenuRow opens onclick={over(onfewer)} data-testid="happened-fewer">I got fewer reps</MenuRow>
		{/if}
		{#if skipSet}
			<MenuRow onclick={closes(onskipset)} data-testid="logger-secondary">Skip this set</MenuRow>
		{/if}
		{#if skipExercise}
			<MenuRow onclick={closes(onskipexercise)} data-testid="happened-skip-exercise"
				>Skip this exercise</MenuRow
			>
		{/if}
		<MenuRow opens onclick={over(onpain)} data-testid="happened-pain">Something hurts</MenuRow>
	</div>
</BottomSheet>

<style>
	/* Paper "S6": 16 px under the title (the sheet's), then the rows one under the other. */
	.rows {
		display: grid;
	}
</style>
