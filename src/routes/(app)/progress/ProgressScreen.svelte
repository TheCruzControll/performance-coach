<!--
  @component
  A Progress screen (Instrument v2, spec v2/14 3 and 7): the finding in one sentence, one chart of
  one series on the canvas with its two ends in words, then the state's block, the view's rows (at
  most five) and its "Look closer" rows (DisclosureRow), or on the home the list (the `list`
  snippet), then "How it’s worked out": the method, the technical figures and the chart's table
  twins. On a view the sentence is named for it ("Strength: …", the name visually hidden). The
  screen formats nothing: the words and numbers come from the server's object (ProgressScreen,
  screen.ts). Route-local to Progress.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CHART_BODIES } from '#lib/ui/charts/bodies.ts';
	import ChartFrame from '#lib/ui/charts/ChartFrame.svelte';
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import DisclosureRow from './DisclosureRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressScreen } from './screen.ts';

	interface Props {
		screen: ProgressScreen;
		/** The list beside the finding: the views and Look back (ProgressList). */
		list?: Snippet;
	}

	let { screen, list }: Props = $props();
</script>

<div class="screen">
	<h2 class="statement" data-testid="progress-statement">
		{#if screen.view !== 'overview'}<span class="visually-hidden">{`${screen.label}: `}</span
			>{/if}{screen.statement}
	</h2>
	{#if screen.window}<p class="window" data-testid="progress-window">{screen.window}</p>{/if}

	{#if screen.chart?.body === 'line'}
		<div class="chart">
			<ChartFrame
				title={screen.chart.title}
				summary={screen.chart.summary}
				context={[]}
				body={CHART_BODIES.line}
				props={{ data: screen.chart.data }}
				plain
				from={screen.chart.from}
				to={screen.chart.to}
				height="var(--progress-plot)"
				data-testid="progress-chart"
			/>
		</div>
	{:else if screen.chart}
		<div class="chart">
			<ChartFrame
				title={screen.chart.title}
				summary={screen.chart.summary}
				context={[]}
				body={CHART_BODIES.bar}
				props={{ data: screen.chart.data }}
				plain
				from={screen.chart.from}
				to={screen.chart.to}
				height="var(--progress-plot)"
				data-testid="progress-chart"
			/>
		</div>
	{/if}

	{#if screen.state}
		<section class="state" data-testid={screen.state.testid}>
			<p class="lead">{screen.state.lead}</p>
			{#if screen.state.rows.length > 0}
				<FigureRows rows={screen.state.rows} />
			{/if}
			{#if screen.state.longer}
				<ListRow
					title={screen.state.longer.label}
					href={screen.state.longer.href}
					data-testid="look-back-longer"
				/>
			{/if}
		</section>
	{/if}

	{#if screen.rows.length > 0}
		<div class="rows">
			<FigureRows rows={screen.rows} wide={screen.wide} data-testid="progress-rows" />
		</div>
	{/if}

	{#if screen.more}
		<section class="more" aria-labelledby="progress-more-heading" data-testid="progress-more">
			<p class="more-heading" id="progress-more-heading">{screen.more.heading}</p>
			<!-- Keyed by position: the server's lists never reorder (each_key_duplicate). -->
			{#each screen.more.links as link, i (i)}
				<ListRow
					title={link.name}
					value={link.value ?? undefined}
					href={link.href ?? undefined}
					static={link.href === null}
					data-testid={link.testid ?? `row-${link.key}`}
				/>
			{/each}
			{#each screen.more.closers as closer, i (i)}
				<DisclosureRow {closer} />
			{/each}
		</section>
	{/if}

	{#if list}{@render list()}{/if}

	<details class="how" data-testid="how-worked-out">
		<summary>How it’s worked out</summary>
		<div class="how-body">
			<!-- Keyed by position: the lists are the server's and never reorder, and a repeated word
			     in them must not throw at hydration (each_key_duplicate). -->
			<dl class="method">
				{#each screen.how.method as item, i (i)}
					<div class="item" data-testid={item.testid}>
						<dt>{item.term}</dt>
						<dd>{item.text}</dd>
					</div>
				{/each}
			</dl>
			{#each screen.how.lines as line, i (i)}
				<p class="line" data-testid={line.testid}>{line.text}</p>
			{/each}
			{#if screen.how.figures.length > 0}
				<FigureRows rows={screen.how.figures} data-testid="how-figures" />
			{/if}
			{#each screen.how.twins as twin, i (i)}
				<div class="twin" data-testid={twin.testid}>
					<ChartTable title={twin.title} label={twin.label} {...twin.table} />
				</div>
			{/each}
		</div>
	</details>
</div>

<style>
	.screen {
		--progress-plot: 7.5rem;
		display: grid;
		gap: 0;
		min-width: 0;
	}

	.statement {
		margin: 0;
		padding-top: var(--space-10);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.window,
	.line,
	.lead {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.window {
		padding-top: var(--space-3);
	}

	.chart {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.state {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-9);
	}

	.rows {
		padding-top: var(--space-8);
	}

	.more {
		display: grid;
		padding-top: var(--space-11);
	}

	.more-heading {
		margin: 0;
		padding-bottom: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.lead {
		font: var(--type-body);
	}

	.how {
		padding-top: var(--space-9);
		padding-bottom: var(--space-11);
	}

	.how summary {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		list-style: none;
		cursor: pointer;
	}

	.how summary::-webkit-details-marker {
		display: none;
	}

	@media (hover: hover) and (pointer: fine) {
		.how summary:hover {
			color: var(--color-text-secondary);
		}
	}

	.how-body {
		display: grid;
		gap: var(--space-7);
		padding-top: var(--space-5);
	}

	.method {
		display: grid;
		gap: var(--space-4);
		margin: 0;
	}

	.item {
		display: grid;
		gap: var(--space-1-5);
	}

	dt {
		font: var(--type-row);
		font-weight: 600;
		line-height: 1.4118; /* 24, no token */
		color: var(--color-text);
	}

	dd {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}
</style>
