<!--
  @component
  A Progress screen (Instrument v2, spec v2/14 3, 7 and 8): the finding in one sentence, one chart
  of one series on the canvas with its two ends in words, then the state's block, the view's rows
  (at most five) and its "Look closer" rows, or on the home the list (the `list` snippet), then
  the link to "How it’s worked out", which is a page of its own (HowPage, v2/15a): the method, the
  technical figures and the chart's table twins. On a view the sentence is named for it ("Strength: …", the name visually hidden). The screen formats
  nothing: the words and numbers come from the server's object (ProgressScreen, screen.ts).
  Route-local to Progress.

  One DOM at every width (8.1): on the home the lead (the sentence, its chart, at a desk its
  subject and recent weeks), the list and How are three boxes, so a desk's grid puts the lead in
  the column beside the list, How under the list; a view is one box, the column beside the list.
  The subject's line drawn over the sentence at a desk repeats the words a screen reader already
  hears (the view's name inside the sentence, the chart's title), so it is hidden from it.

  A Look closer row (3.3) is a link to the closer's page (v2/15c, CloserPage): a ListRow with its
  title, its answer in secondary and the chevron, under its closer-{key} test id. Its body (the
  figures, lines, links and table twins, under the test id of the section it replaces) is the
  page's, so the screen is sent only the row. The chart is keyed by the view, so it carries no
  view's state (a crosshair) to the next. The screen is the summary /progress is sent
  (ScreenSummary, detail.ts): everything but How, the numbers and the closers' bodies, which the
  links open on their pages.

  Body weight (v2/18) draws its own rows: `body` stands in for a view's rows and Look closer. The
  weight screen is always footed (a phone's window holds the screen's height, so what stands at
  the foot is at its foot): its foot is the one button the page gives (a `foot` snippet drawn after
  How, v2/18d), and empty, the room Paper draws, where the page gives none. Body weight has no How
  page (detail.ts DETAILS gives it none, so /progress/weight/how is a 404): its How stays on the
  screen as a disclosure, in the summary it is sent, and is drawn only when it has something to
  say (a method item, a line, a figure or a table twin): nothing yet explains nothing. What the
  disclosure holds (InlineHow, with the chart's table twin) is code-split from this precached leaf:
  the server renders it, the browser keeps that markup as sent (HowInPlace) for as long as it is the
  screen's How. Where it has none (a client navigation) InlineHow is fetched as the view is drawn, and
  again on opening How after a failed fetch, which reloads the page the second time (inline-how.ts).
-->
<script lang="ts">
	import type { Component, Snippet } from 'svelte';
	import type { Period } from '#lib/domain/analytics/period-names.ts';
	import { CHART_BODIES, type ChartBodyLoader } from '#lib/ui/charts/bodies.ts';
	import PlainChart from '#lib/ui/charts/PlainChart.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { detailHref, detailId } from './detail.ts';
	import FigureRows from './FigureRows.svelte';
	import HowInPlace from './HowInPlace.svelte';
	import { fetchHow, settledHow, type HowBodyProps } from './inline-how.ts';
	import type { ScreenSummary } from './screen.ts';

	interface Props {
		screen: ScreenSummary;
		/** The period shown: the How link keeps it. */
		period: Period;
		/** The list beside the finding: the views and Look back (ProgressList). */
		list?: Snippet;
		/** A view's own rows, drawn in place of its rows and Look closer (Body weight). */
		body?: Snippet;
		/** What stands at the foot of a view that has one, after How: Body weight's one button. */
		foot?: Snippet;
	}

	let { screen, period, list, body, foot }: Props = $props();

	/** The view's How is a page of its own (detail.ts); Body weight's is not, and stays here. */
	const hasPage = $derived(detailId(screen.view, 'how') !== null);

	/** How, for a view with no page of its own, when it has something to say; else null. */
	const inlineHow = $derived.by(() => {
		const how = screen.how;
		if (hasPage || !how) return null;
		const worth =
			how.method.length > 0 ||
			how.lines.length > 0 ||
			how.figures.length > 0 ||
			how.twins.length > 0;
		return worth ? how : null;
	});

	/**
	 * InlineHow (inline-how.ts): on the server, imported by the page's load before it renders; in
	 * the browser, once its code has arrived. Until then HowInPlace, which keeps the server's render
	 * as sent, and keeps it for as long as the How it holds is the screen's: the browser fetches
	 * InlineHow only when it has no markup from the server (a client navigation) or the screen's How
	 * changes (a weigh-in), so an open table twin and the focus inside How are never swapped out.
	 */
	let live = $state.raw(settledHow());
	let failed = $state(false);
	/** The How whose server markup HowInPlace holds, or null when it holds none. */
	let served = $state.raw<ScreenSummary['how'] | null>(null);
	const holding = $derived(served !== null && served === inlineHow);
	const HowBody = $derived(
		(holding ? HowInPlace : (live ?? HowInPlace)) as Component<HowBodyProps>
	);

	/** Fetch InlineHow, unless it has arrived or there is nothing to replace; Try again on opening How. */
	function getHow() {
		if (live || holding) return;
		failed = false;
		fetchHow().then((component) => {
			live = component;
			failed = !component;
		});
	}

	// Fetched as soon as the view that draws it is shown, so it is there before How is opened.
	$effect(() => {
		if (inlineHow) getHow();
	});
</script>

<!-- What the screen finds: on a view its name (a desk's line over the sentence), the sentence,
     the weeks the trends read when they are not the period's, and the chart. -->
{#snippet finding()}
	{#if screen.view !== 'overview' || (screen.label && !screen.state)}
		<span class="label" aria-hidden="true">{screen.label}</span>
	{/if}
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
				<PlainChart
					title={screen.chart.title}
					summary={screen.chart.summary}
					body={CHART_BODIES[screen.chart.body] as ChartBodyLoader}
					props={{ data: screen.chart.data }}
					from={screen.chart.from}
					to={screen.chart.to}
					height="var(--progress-plot)"
					data-testid="progress-chart"
				/>
			</div>
		{/key}
	{/if}
{/snippet}

{#snippet state(block: NonNullable<ScreenSummary['state']>)}
	<section class="state" data-testid={block.testid}>
		<p class="state-lead">{block.lead}</p>
		{#if block.rows.length > 0}
			<FigureRows rows={block.rows} />
		{/if}
		{#if block.longer}
			<ListRow title={block.longer.label} href={block.longer.href} data-testid="look-back-longer" />
		{/if}
	</section>
{/snippet}

<!-- How it's worked out: one quiet link to its page, which keeps the period. Body weight's screen
     (v2/18) has no How page (DETAILS gives it none): its How is a disclosure here. -->
{#snippet how()}
	{#if hasPage}
		<div class="how" class:home={screen.view === 'overview'}>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built by detail.ts (detailHref) -->
			<a class="how-row" href={detailHref(screen.view, 'how', period)} data-testid="how-worked-out"
				>How it’s worked out</a
			>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	{:else if inlineHow}
		{#key screen.view}
			<details class="how" data-testid="how-worked-out" ontoggle={getHow}>
				<summary class="how-row">How it’s worked out</summary>
				<!-- FigureRows is the screen's: drawn here, it stays out of InlineHow's chunk. -->
				<HowBody
					how={inlineHow}
					waiting={!failed}
					onserved={(held) => (served = held ? inlineHow : null)}
				>
					{#snippet figures()}
						{#if inlineHow.figures.length > 0}
							<FigureRows rows={inlineHow.figures} data-testid="how-figures" />
						{/if}
					{/snippet}
				</HowBody>
			</details>
		{/key}
	{/if}
{/snippet}

{#if screen.view === 'overview'}
	<section class="lead" data-state={screen.state?.kind} data-testid="progress-lead">
		{@render finding()}
		<!-- The chart's last weeks, newest first: a desk's alone (8.3). -->
		{#if screen.recent.length > 0}
			<div class="recent">
				<FigureRows rows={screen.recent} quiet data-testid="progress-recent" />
			</div>
		{/if}
		{#if screen.state}{@render state(screen.state)}{/if}
	</section>
	{@render list?.()}
	{@render how()}
{:else}
	<div
		class="screen"
		class:footed={!!screen.weight}
		data-state={screen.state?.kind}
		data-testid="progress-view"
	>
		{@render finding()}
		{#if screen.state}{@render state(screen.state)}{/if}

		{#if body}
			<div class="body" class:charted={!!screen.chart && !screen.state}>
				{@render body()}
			</div>
		{:else}
			{#if screen.rows.length > 0}
				<div
					class="rows"
					class:charted={!!screen.chart && !screen.state}
					data-testid={screen.rowsTestid}
				>
					<FigureRows rows={screen.rows} wide={screen.wide} data-testid="progress-rows" />
				</div>
			{/if}

			{#if screen.more}
				<section
					class="look-closer"
					aria-labelledby="progress-look-closer-heading"
					data-testid="progress-look-closer"
				>
					<p class="look-closer-heading" id="progress-look-closer-heading">Look closer</p>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (detail.ts summaryOf) -->
					{#each screen.more.closers as closer (closer.key)}
						<ListRow
							title={closer.title}
							value={closer.answer ?? undefined}
							href={closer.href}
							data-testid="closer-{closer.key}"
						/>
					{/each}
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</section>
			{/if}
		{/if}

		{@render how()}

		<!-- The weight screen keeps its foot's room (40 above and below), button or not. -->
		{#if screen.weight}
			<div class="foot" data-testid="progress-foot">{@render foot?.()}</div>
		{/if}
	</div>
{/if}

<style>
	.lead,
	.screen {
		--progress-plot: 7.5rem;
		display: grid;
		gap: 0;
		min-width: 0;
	}

	/* The subject over the sentence, and the chart's recent weeks: a desk's alone (8.2). */
	.label,
	.recent {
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

	.label,
	.window,
	.state-lead,
	.look-closer-heading {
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

	/* A view's own rows (Body weight): 28 under the chart's ends, Paper's list, not the views' 32. */
	.body {
		padding-top: var(--space-7);
		min-width: 0;
	}

	/*
	 * A screen with a foot fills the window above the tab bar (the page sets its height), so the
	 * foot stands at the bottom of it; nothing is fixed or sticky. Nothing yet stands at the foot
	 * as Paper draws it: the sentence, its lead 12 under it, and the button 40 under that.
	 */
	.screen.footed {
		display: flex;
		flex-direction: column;
		flex: 1 0 auto;
	}

	.footed .how {
		padding-bottom: 0;
	}

	.foot {
		margin-top: auto;
		padding-top: var(--space-10);
		padding-bottom: var(--space-10);
	}

	/* Well down the phone's window (W5, spec 3.8); at a desk the sentence stays at the column's top. */
	@media (width < 64rem) {
		.footed[data-state='new'] .statement {
			margin-top: auto;
		}
	}

	.footed[data-state='new'] .state {
		padding-top: var(--space-3);
	}

	.footed[data-state='new'] .foot {
		margin-top: 0;
	}

	.look-closer {
		padding-top: var(--space-11);
	}

	.look-closer-heading {
		padding-bottom: var(--space-2);
	}

	/* A long answer ('Half marathon in 1:45:30') wraps at the row's end, as the old answer did, and
	   leaves the title room at 320 px. ListRow's own value is unchanged. */
	.look-closer :global(.value) {
		max-width: 60%;
		text-align: end;
	}

	.state-lead {
		font: var(--type-body);
	}

	.how {
		padding-top: var(--space-9);
		padding-bottom: var(--space-11);
	}

	/* A link to its page (v2/15 4.4): 44 px tall, quiet, no underline. */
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
	 * At a desk (8.2): the plot is 180 px tall at every desk width. Beside the list, the lead (the
	 * home) or the view is the column right of it, 56 px in behind a hairline, drawn here because
	 * the root's last child is the period's contents box, on which layout.css's hairline does not
	 * draw; the home's How goes under the list (D16). The column is as tall as the list beside it,
	 * and its parts keep to its top: a grid shares a taller box's height among its rows unless told
	 * otherwise, which would open 8.2's 40 px gaps to a hundred. In one column, nothing yet stands
	 * well down the column (W2, Paper 13 "Progress empty").
	 */
	@media (width >= 64rem) {
		.lead,
		.screen {
			--progress-plot: 11.25rem; /* 180, Paper: no token */
		}

		.lead {
			grid-area: lead;
		}

		.screen {
			grid-area: screen;
		}

		.how.home {
			grid-area: how;
		}

		:global([data-layout='split']) .lead,
		:global([data-layout='split']) .screen {
			align-self: stretch;
			align-content: start;
			padding-top: var(--space-12);
			padding-left: var(--space-14);
			border-left: 1px solid var(--color-hairline);
		}

		:global([data-layout='split']) .label,
		:global([data-layout='split']) .recent {
			display: block;
		}

		:global([data-layout='split']) .statement {
			max-width: 30rem; /* 480, Paper: no token */
		}

		:global([data-layout='split']) .chart {
			padding-top: var(--space-10);
		}

		:global([data-layout='split']) .chart :global(.ends) {
			margin-top: var(--space-3);
			margin-bottom: var(--space-7);
		}

		:global([data-layout='split']) .rows.charted,
		:global([data-layout='split']) .body.charted {
			padding-top: 0;
		}

		/* 40 under How's summary (Paper 13), and the button 260 wide (v2/18d). */
		:global([data-layout='split']) .foot {
			margin-top: 0;
			padding-bottom: var(--space-11);
		}

		:global([data-layout='split']) .foot > :global(.btn) {
			width: 16.25rem; /* 260, Paper: no token */
		}

		:global(.progress:not([data-layout='split'])) [data-state='new'] .statement {
			padding: 17rem 0 var(--space-3); /* 272 down, Paper: no token */
			max-width: 30rem;
		}

		:global(.progress:not([data-layout='split'])) [data-state='new'] .state {
			padding-top: 0;
		}

		:global(.progress:not([data-layout='split'])) [data-state='new'] .state-lead {
			max-width: 26.25rem; /* 420, Paper: no token */
		}
	}
</style>
