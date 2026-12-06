<!--
  @component
  A Progress screen (Instrument v2, spec v2/14 3 and 7): the finding in one sentence, one chart of
  one series on the canvas with its two ends in words, then the state's block, the view's rows (at
  most five) and its "Look closer" rows, or on the home the list (the `list` snippet), then "How
  it’s worked out": the method, the technical figures and the chart's table twins. On a view the
  sentence is named for it ("Strength: …", the name visually hidden). The screen formats nothing:
  the words and numbers come from the server's object (ProgressScreen, screen.ts). Route-local to
  Progress.

  A Look closer row (3.3) is, until v2/15 gives it a page, a disclosure laid out as a ListRow: its
  title, its answer in secondary and the chevron, which turns as it opens. Its body holds the
  section's figures as plain rows (FigureRows), its lines, the rows that go to a page (ListRow)
  and its table twins, with no chart, under the test id of the section it replaces
  (strength-groups, running-hr …); v2/15 keeps its closer-{key}. The rows are keyed by that key,
  so an open one stays with its own section when the data changes the list (another period, or
  another view drawn by this same screen). How it's worked out and the chart are keyed by the view,
  so neither carries one view's state (open, a crosshair) to the next.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CHART_BODIES, type ChartBodyLoader } from '#lib/ui/charts/bodies.ts';
	import ChartFrame from '#lib/ui/charts/ChartFrame.svelte';
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressScreen, Twin } from './screen.ts';

	interface Props {
		screen: ProgressScreen;
		/** The list beside the finding: the views and Look back (ProgressList). */
		list?: Snippet;
	}

	let { screen, list }: Props = $props();
</script>

<!-- Keyed by position: the lists are the server's and never reorder, and a repeated word in them
     must not throw at hydration (each_key_duplicate). -->
{#snippet lines(items: ProgressScreen['how']['lines'])}
	{#each items as line, i (i)}
		<p class="line" data-testid={line.testid}>{line.text}</p>
	{/each}
{/snippet}

{#snippet twins(items: Twin[])}
	{#each items as twin, i (i)}
		<div class="twin" data-testid={twin.testid}>
			{#if twin.note}<p class="line">{twin.note}</p>{/if}
			<ChartTable title={twin.title} label={twin.label} {...twin.table} />
		</div>
	{/each}
{/snippet}

<div class="screen">
	<h2 class="statement" data-testid="progress-statement">
		{#if screen.view !== 'overview'}<span class="visually-hidden">{`${screen.label}: `}</span
			>{/if}{screen.statement}
	</h2>
	{#if screen.window}<p class="window" data-testid="progress-window">{screen.window}</p>{/if}

	{#if screen.chart}
		<!-- A frame loads its body once: another body (a period whose lead is a line, not bars) is
		     another frame, and so is another view's chart, so nothing of one view's (a crosshair, a
		     tooltip) is left on the next's. -->
		{#key `${screen.view}:${screen.chart.body}`}
			<div class="chart">
				<ChartFrame
					title={screen.chart.title}
					summary={screen.chart.summary}
					context={[]}
					body={CHART_BODIES[screen.chart.body] as ChartBodyLoader}
					props={{ data: screen.chart.data }}
					plain
					from={screen.chart.from}
					to={screen.chart.to}
					height="var(--progress-plot)"
					data-testid="progress-chart"
				/>
			</div>
		{/key}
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
		<div class="rows" data-testid={screen.rowsTestid}>
			<FigureRows rows={screen.rows} wide={screen.wide} data-testid="progress-rows" />
		</div>
	{/if}

	{#if screen.more}
		<section class="more" aria-labelledby="progress-more-heading" data-testid="progress-more">
			<p class="more-heading" id="progress-more-heading">Look closer</p>
			{#each screen.more.closers as closer (closer.key)}
				<details class="closer" data-testid="closer-{closer.key}">
					<summary class="closer-row">
						<span class="title">{closer.title}</span>
						{#if closer.answer}<span class="answer">{closer.answer}</span>{/if}
						<Icon name="chevron-right" size={14} class="chevron" />
					</summary>
					<div class="closer-body" data-testid={closer.testid}>
						{#if closer.rows.length > 0}
							<FigureRows rows={closer.rows} wide={closer.wide} />
						{/if}
						{@render lines(closer.lines)}
						{#if closer.links.length > 0}
							<div>
								{#each closer.links as link, i (i)}
									<ListRow title={link.title} href={link.href} data-testid={link.testid} />
								{/each}
							</div>
						{/if}
						{@render twins(closer.twins)}
					</div>
				</details>
			{/each}
		</section>
	{/if}

	{@render list?.()}

	<!-- Keyed by view, as the Look closer rows are by their key: How left open on one view is
	     closed on the next. Another period of the same view keeps it as it was. -->
	{#key screen.view}
		<details class="how" data-testid="how-worked-out">
			<summary class="how-row">How it’s worked out</summary>
			<div class="how-body">
				<dl class="method">
					{#each screen.how.method as item, i (i)}
						<div class="item" data-testid={item.testid}>
							<dt>{item.term}</dt>
							<dd>{item.text}</dd>
						</div>
					{/each}
				</dl>
				{@render lines(screen.how.lines)}
				{#if screen.how.figures.length > 0}
					<FigureRows rows={screen.how.figures} data-testid="how-figures" />
				{/if}
				{@render twins(screen.how.twins)}
			</div>
		</details>
	{/key}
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
	.lead,
	.more-heading,
	.answer {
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
		padding-top: var(--space-11);
	}

	.more-heading {
		padding-bottom: var(--space-2);
	}

	.lead {
		font: var(--type-body);
	}

	summary {
		display: flex;
		align-items: center;
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	/* A Look closer row is a ListRow's: 60 px, a hairline between rows, and the tint reaching 8 px
	   past the text, so it never moves the layout. */
	.closer + .closer {
		border-top: 1px solid var(--color-hairline);
	}

	.closer-row {
		gap: var(--space-3-5);
		min-height: 3.75rem;
		padding: var(--space-2) 0;
		border-radius: var(--radius-sm);
	}

	.closer-row:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	.title {
		flex: 1;
		min-width: 0;
		font: var(--type-row);
	}

	/* After the shorthand above, which resets the figures' variant. */
	.answer {
		max-width: 60%;
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	/* The turn takes --duration-fast, which reduced motion sets to 0 (tokens.css). */
	.closer-row :global(.chevron) {
		color: var(--color-text-tertiary);
		transition: transform var(--duration-fast) var(--ease-standard);
	}

	[open] > .closer-row :global(.chevron) {
		transform: rotate(90deg);
	}

	.closer-body {
		display: grid;
		gap: var(--space-5);
		padding-bottom: var(--space-5);
	}

	.twin {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.how {
		padding-top: var(--space-9);
		padding-bottom: var(--space-11);
	}

	.how-row {
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	@media (hover: hover) and (pointer: fine) {
		.how-row:hover {
			color: var(--color-text-secondary);
		}

		.closer-row:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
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
