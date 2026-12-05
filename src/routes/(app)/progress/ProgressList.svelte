<!--
  @component
  The home's list (Instrument v2, spec v2/14 4.3, 4.4): the views, one figure row each, then
  "Look back" with Workout history and Reviews. The rows are left out in a state that has its own
  (the first week, an empty period), and Look back stays (D18). Route-local to Progress.
-->
<script lang="ts">
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressList } from './screen.ts';

	interface Props {
		list: ProgressList;
		/** Whether the views are listed: not in a state that stands in for them. */
		views: boolean;
	}

	let { list, views }: Props = $props();
</script>

{#if views && list.rows.length > 0}
	<div class="rows">
		<FigureRows rows={list.rows} data-testid="progress-rows" />
	</div>
{/if}

<section class="more" aria-labelledby="progress-look-back" data-testid="progress-more">
	<p class="heading" id="progress-look-back">Look back</p>
	<ListRow
		title="Workout history"
		href="/progress/workouts"
		icon="clock"
		data-testid="workout-history-row"
	/>
	<ListRow
		title="Reviews"
		value={list.reviews.value ?? undefined}
		href={list.reviews.href}
		icon="sparkle"
		data-testid="reviews-row"
	/>
</section>

<style>
	.rows {
		padding-top: var(--space-8);
	}

	.more {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-11);
	}

	.heading {
		margin: 0;
		padding-bottom: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}
</style>
