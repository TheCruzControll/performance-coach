<!--
  @component
  One lift, as a sentence (Instrument v2, spec v2/15 9.1; Paper 6 · Progress Row 1 "One lift" and
  Row 3 "Lift too new"): the lift's name (the page's h1, visually hidden; a desk draws it as a line
  over the sentence), the sentence, what it says under it (a new lift's wait, an empty period's
  way back), the chart for a lift with a trend to draw, the lift's rows, "All records" for a lift
  that has one (a lift with none and some sessions has the row to its sessions in its place, as
  Records is the way to them), and "How it’s worked out". It is in one of five states
  (lift-screen.ts): `ready`
  draws the chart, `new` the wait line, `thin` the verdict's sentence alone, `empty` the way back
  to a longer period, `no_estimate` says why the lift has no estimate. The words and numbers are
  the server's (LiftScreen): this formats nothing. The frame around it (the top line, the period
  sheet, the failed state) is the route's.
-->
<script lang="ts">
	import { CHART_BODIES, type ChartBodyLoader } from '#lib/ui/charts/bodies.ts';
	import ChartFrame from '#lib/ui/charts/ChartFrame.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from '../../FigureRows.svelte';
	import type { LiftScreen } from './lift-screen.ts';

	interface Props {
		lift: LiftScreen;
		/** The records page's address; null when the lift has no record to open. */
		recordsHref: string | null;
		/**
		 * The sessions page's address, for a lift with no record to open (Records is how a lift
		 * with one reaches its sessions); null otherwise.
		 */
		sessionsHref: string | null;
		/** The way to a longer period (an empty period's); null for the other states. */
		longerHref: string | null;
		howHref: string;
	}

	let { lift, recordsHref, sessionsHref, longerHref, howHref }: Props = $props();
</script>

<div class="lift" data-state={lift.state} data-testid="lift-main">
	<h1 class="visually-hidden" tabindex="-1">{lift.name}</h1>
	<span class="label" aria-hidden="true">{lift.name}</span>
	<h2 class="statement" data-testid="progress-statement">{lift.statement}</h2>

	{#if lift.lead}
		<div class="state" data-testid="lift-state">
			<p class="lead" data-testid="lift-lead">{lift.lead}</p>
			{#if lift.longer && longerHref}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- built by lift-page.ts (liftHref) -->
				<ListRow title={lift.longer.label} href={longerHref} data-testid="look-back-longer" />
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
		</div>
	{/if}

	{#if lift.chart}
		<div class="chart">
			<ChartFrame
				title={lift.chart.title}
				summary={lift.chart.summary}
				context={[]}
				body={CHART_BODIES[lift.chart.body] as ChartBodyLoader}
				props={{ data: lift.chart.data }}
				plain
				from={lift.chart.from}
				to={lift.chart.to}
				height="var(--lift-plot)"
				data-testid="progress-chart"
			/>
		</div>
	{/if}

	{#if lift.rows.length > 0}
		<div class="rows" class:charted={!!lift.chart} data-testid="lift-rows">
			<FigureRows rows={lift.rows} />
		</div>
	{/if}

	{#if recordsHref || sessionsHref}
		<div class="records">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built by lift-page.ts (liftHref) -->
			{#if recordsHref}
				<ListRow title="All records" href={recordsHref} data-testid="all-records" />
			{:else if sessionsHref}
				<ListRow title="Sessions with this lift" href={sessionsHref} data-testid="lift-sessions" />
			{/if}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	{/if}

	<div class="how">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built by lift-page.ts (liftHref) -->
		<a class="how-row" href={howHref} data-testid="how-worked-out">How it’s worked out</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
</div>

<style>
	.lift {
		--lift-plot: 7.5rem;
		display: grid;
		gap: 0;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	/* The lift's name over the sentence: a desk's alone (13). */
	.label {
		display: none;
	}

	.statement {
		margin: 0;
		padding-top: var(--space-10);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	/* What the sentence leaves to say: 12 under it, 12 between its lines (Paper "Lift too new"). */
	.state {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-3);
	}

	.lead {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.chart {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.rows {
		padding-top: var(--space-8);
		min-width: 0;
	}

	/* One list with the rows above it: a hairline between the last row and this one. */
	.rows + .records > :global(.row) {
		border-top: 1px solid var(--color-hairline);
	}

	.how {
		padding-top: var(--space-9);
	}

	/* A link to its page, as every view's: 44 px tall, quiet, no underline. */
	.how-row {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-decoration: none;
	}

	.how-row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	@media (hover: hover) and (pointer: fine) {
		.how-row:hover {
			color: var(--color-text-secondary);
		}
	}

	/*
	 * At a desk (13): one readable column. The lift's name is a line of its own, 40 under the top
	 * line; the sentence 40 under it (and no wider than 480); the plot is 180 tall, 40 under the
	 * sentence, its ends 28 above the rows, which then start at once.
	 */
	@media (width >= 64rem) {
		.lift {
			--lift-plot: 11.25rem; /* 180, Paper: no token */
		}

		.label {
			display: block;
			padding-top: var(--space-10);
			font: var(--type-secondary);
			color: var(--color-text-secondary);
		}

		.statement {
			max-width: 30rem; /* 480, Paper: no token */
		}

		.chart {
			padding-top: var(--space-10);
		}

		.chart :global(.ends) {
			margin-top: var(--space-3);
			margin-bottom: var(--space-7);
		}

		.rows.charted {
			padding-top: 0;
		}
	}
</style>
