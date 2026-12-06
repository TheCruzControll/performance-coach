<!--
  @component
  A chart as numbers, as a page of its own (Instrument v2, spec v2/15 6; Paper 6 · Progress Row 3
  "As numbers"): its title ("Week by week", "Month by month"), the chart in words, then one row
  per slot of the lead chart, newest first, the week in progress first in 600; under them "Every
  chart’s numbers": each chart's table twin, closed, with the test id and the region name the
  oracles read. A screen with no chart has the twins alone, and with no twin either one line. The
  words and numbers are the server's (ScreenNumbers, screen.ts): this formats nothing; the frame
  around it (the top line, the period sheet, the failed state) is the route's. Route-local to
  Progress.
-->
<script lang="ts">
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ScreenNumbers, Twin } from './screen.ts';

	interface Props {
		numbers: ScreenNumbers | null;
		twins: Twin[];
	}

	let { numbers, twins }: Props = $props();
</script>

<!-- The twins are keyed by position: a screen can hold two of one test id (a lift's twin), and a
     repeated key must not throw at hydration (each_key_duplicate). -->
<div class="numbers" data-testid="numbers-page">
	{#if numbers}
		<div class="title">
			<h1 data-testid="numbers-title">{numbers.title}</h1>
			<p class="lead">{numbers.lead}</p>
		</div>
		<div class="rows" data-testid="numbers-rows">
			<FigureRows rows={numbers.rows} compact />
		</div>
	{:else}
		<h1 class="visually-hidden" data-testid="numbers-title">As numbers</h1>
	{/if}

	{#if twins.length > 0}
		<section class="twins" aria-labelledby="numbers-twins-label" data-testid="numbers-twins">
			<p class="label" id="numbers-twins-label">Every chart’s numbers</p>
			<div class="list">
				{#each twins as twin, i (i)}
					<div class="twin" data-testid={twin.testid}>
						{#if twin.note}<p class="note">{twin.note}</p>{/if}
						<ChartTable title={twin.title} label={twin.label} {...twin.table} />
					</div>
				{/each}
			</div>
		</section>
	{:else if !numbers}
		<p class="nothing">Nothing to count yet in these weeks.</p>
	{/if}
</div>

<style>
	.numbers {
		display: grid;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	.title {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	h1 {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.lead {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		padding-top: var(--space-6);
		min-width: 0;
	}

	.twins {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.list {
		display: grid;
		gap: var(--space-5);
		min-width: 0;
	}

	.label,
	.note,
	.nothing {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.label {
		padding-bottom: var(--space-1-5);
	}

	.nothing {
		padding-top: var(--space-10);
	}

	.twin {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}
</style>
