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

  A Look closer row (3.3) is, until v2/15 gives it a page, a disclosure laid out as a ListRow: its
  title, its answer in secondary and the chevron, which turns as it opens. Its body holds the
  section's figures as plain rows (FigureRows), its lines, the rows that go to a page (ListRow)
  and its table twins, with no chart, under the test id of the section it replaces
  (strength-groups, running-hr …); v2/15 keeps its closer-{key}. The rows are keyed by that key,
  so an open one stays with its own section when the data changes the list (another period, or
  another view drawn by this same screen). The chart is keyed by the view, so it carries no
  view's state (a crosshair) to the next. The screen is the summary /progress is sent (ScreenSummary,
  detail.ts): everything but How, which the link opens on its page.

  Body weight (v2/18) draws its own rows and its one button: `body` stands in for a view's rows
  and Look closer, and `foot` is drawn after How, at the foot of the screen (a phone's window
  holds the screen's height, so the button stands at its foot). The weight screen is always
  footed: nothing yet stands at the foot as Paper draws it, button or not. Body weight has no How
  page (detail.ts DETAILS gives it none, so /progress/weight/how is a 404): its How stays on the
  screen as a disclosure, in the summary it is sent, and is drawn only when it has something to
  say (a method item, a line, a figure or a table twin): nothing yet explains nothing.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Period } from '#lib/domain/analytics/period-names.ts';
	import { CHART_BODIES, type ChartBodyLoader } from '#lib/ui/charts/bodies.ts';
	import ChartFrame from '#lib/ui/charts/ChartFrame.svelte';
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { detailHref, detailId } from './detail.ts';
	import FigureRows from './FigureRows.svelte';
	import type { ScreenSummary, Twin } from './screen.ts';

	interface Props {
		screen: ScreenSummary;
		/** The period shown: the How link keeps it. */
		period: Period;
		/** The list beside the finding: the views and Look back (ProgressList). */
		list?: Snippet;
		/** A view's own rows, drawn in place of its rows and Look closer (Body weight). */
		body?: Snippet;
		/** What stands at the screen's foot, after How (Body weight's one button). */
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
</script>

<!-- Keyed by position: the lists are the server's and never reorder, and a repeated word in them
     must not throw at hydration (each_key_duplicate). -->
{#snippet lines(items: { text: string; testid?: string }[])}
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
			<details class="how" data-testid="how-worked-out">
				<summary class="how-row">How it’s worked out</summary>
				<div class="how-body">
					<dl class="method">
						{#each inlineHow.method as item, i (i)}
							<div class="item" data-testid={item.testid}>
								<dt>{item.term}</dt>
								<dd>{item.text}</dd>
							</div>
						{/each}
					</dl>
					{@render lines(inlineHow.lines)}
					{#if inlineHow.figures.length > 0}
						<FigureRows rows={inlineHow.figures} data-testid="how-figures" />
					{/if}
					{@render twins(inlineHow.twins)}
				</div>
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
		class:footed={!!foot || !!screen.weight}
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
		{/if}

		{@render how()}

		<!-- The weight screen keeps its foot's room (40 above and below) until its one button is there
		     (v2/18d), so nothing yet stands where Paper draws it. -->
		{#if foot || screen.weight}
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
	.line,
	.state-lead,
	.look-closer-heading,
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

	.state-lead {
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

	/* Body weight's How, a disclosure (v2/18 3.7): what it holds is HowPage's, in this screen's words. */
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

	@media (hover: hover) and (pointer: fine) {
		.how-row:hover {
			color: var(--color-text-secondary);
		}

		.closer-row:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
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

		/* 40 under How's summary (Paper 13); the button's own width comes with the button (v2/18d). */
		:global([data-layout='split']) .foot {
			margin-top: 0;
			padding-bottom: var(--space-11);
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
