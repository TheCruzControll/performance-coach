<!--
  @component
  The home's list (Instrument v2, spec v2/14 4.3, 4.4, 8): the views, one figure row each, then
  "Look back" with Workout history and Reviews. The rows are left out in a state that has its own
  (the first week, an empty period), and Look back stays (D18). On the home it sits under the
  sentence and its chart at every width, and at a desk in the list's column. Beside a view
  (`current`, the view shown) it is the desk's alone: its row of that view is the page, and below
  1024 px it is not drawn, so a phone reads the view and nothing of the list. Route-local to
  Progress.
-->
<script lang="ts">
	import { reviewLinkPreload } from '#lib/ui/analytics/review-link.ts';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressView } from './params.ts';
	import type { ProgressList } from './screen.ts';

	interface Props {
		list: ProgressList;
		/** Whether the views are listed: not in a state that stands in for them. */
		views: boolean;
		/** The view shown beside the list (a desk only); none on the home. */
		current?: ProgressView;
	}

	let { list, views, current }: Props = $props();
</script>

<div class="body" class:beside={current !== undefined} data-testid="progress-list">
	{#if views && list.rows.length > 0}
		<div class="views">
			<FigureRows rows={list.rows} {current} data-testid="progress-views" />
		</div>
	{/if}

	<section
		class="look-back"
		aria-labelledby="progress-look-back-heading"
		data-testid="progress-look-back"
	>
		<p class="look-back-heading" id="progress-look-back-heading">Look back</p>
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
			data-sveltekit-preload-data={reviewLinkPreload(list.reviews.href)}
			icon="sparkle"
			data-testid="reviews-row"
		/>
	</section>
</div>

<style>
	.body {
		min-width: 0;
	}

	/* Beside a view: in the HTML at every width, drawn only from 1024 px (8.1). */
	.body.beside {
		display: none;
	}

	.views {
		padding-top: var(--space-8);
	}

	.look-back {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-11);
	}

	.look-back-heading {
		margin: 0;
		padding-bottom: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* At a desk, in the list's column under the title and the subline (8.2). */
	@media (width >= 64rem) {
		.body {
			grid-area: body;
		}

		.body.beside {
			display: block;
		}

		:global([data-layout='split']) .views {
			padding-top: 0;
		}

		.look-back {
			padding-top: var(--space-10);
		}
	}
</style>
