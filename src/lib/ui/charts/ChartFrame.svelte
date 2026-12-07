<!--
  @component
  Every chart's frame (docs/adr/0016-hand-built-charts.md). The server renders the title, a
  context caption (period · comparison · estimated or measured · trend window), the one-sentence
  summary and the table twin, and reserves the plot box at its full height, x-axis band included,
  with a hairline grid. After hydration the body, a CHART_BODIES loader, draws into that box and
  fades in (not under reduced motion), so nothing moves. A body that fails to load is a Notice with
  Retry, which imports it again in place (WebKit fetches anew); if that fails too while online the
  page reloads, because Chromium keeps a failed module fetch for the document's lifetime. Without
  JavaScript the plot says so beside the table. `availability` takes the plot's place when there is
  nothing to draw yet ('Available after 6 weeks'), and then no body loads.

  `plain` (Progress, Instrument v2) draws the chart on the canvas with no box, no grid and no
  context line: its title and summary stay for the figure's name and description, visually hidden,
  and `from` and `to` put its two ends in words under the plot. A plain frame renders the table
  twin only when it is given one; the Progress screen keeps its twin under "How it's worked out".
-->
<!-- eslint-disable-next-line @typescript-eslint/no-explicit-any -- any body's props -->
<script lang="ts" generics="P extends Record<string, any>">
	import { onMount, type Component, type Snippet } from 'svelte';
	import Button from '../components/Button.svelte';
	import Notice from '../components/Notice.svelte';
	import type { ChartBodyLoader } from './bodies.ts';
	import ChartTable from './ChartTable.svelte';
	import type { ChartTableData } from './table.ts';

	interface Props {
		title: string;
		/** Period · comparison · estimated or measured · trend window, joined with ' · '. */
		context: readonly string[];
		/** The server's one sentence: what the chart shows. */
		summary: string;
		/** The table twin. Optional: a plain frame's screen keeps its twin elsewhere. */
		table?: ChartTableData;
		body: ChartBodyLoader<P>;
		props: P;
		/** The plot box's height, its x-axis band included: the room the server reserves. */
		height?: string;
		availability?: Snippet;
		/** Drawn on the canvas, with its ends in words (Instrument v2, v2/14a). */
		plain?: boolean;
		/** A plain chart's start, in words: '132.5 kg in September'. */
		from?: string;
		/** A plain chart's end, in words: '145.0 kg now'. */
		to?: string;
		'data-testid'?: string;
	}

	let {
		title,
		context,
		summary,
		table,
		body,
		props,
		height = '13rem',
		availability,
		plain = false,
		from,
		to,
		'data-testid': testId
	}: Props = $props();

	let Body = $state.raw<Component<P>>();
	let failed = $state(false);
	let failures = 0;
	/** Try again is on its way: its button stays, busy, so the focus stays on it. */
	let retrying = $state(false);
	let plot: HTMLElement;

	async function load() {
		try {
			Body = (await body()).default;
		} catch {
			if (failures++ && navigator.onLine) return location.reload();
			failed = true;
		}
	}

	/** Try again: the button pressed goes once the body draws, so the focus moves to the plot first. */
	async function retry() {
		if (retrying) return;
		retrying = true;
		await load();
		retrying = false;
		if (Body) {
			plot.tabIndex = -1;
			plot.focus();
		}
	}

	onMount(() => {
		if (!availability) load();
	});
</script>

<figure class="frame" class:plain data-testid={testId}>
	<figcaption class="caption" class:visually-hidden={plain}>
		<h3 class="title">{title}</h3>
		{#if context.length && !plain}<p class="context">{context.join(' · ')}</p>{/if}
		<p class="summary">{summary}</p>
	</figcaption>
	<div
		bind:this={plot}
		class="plot"
		style:block-size={height}
		aria-busy={!availability && !Body && !failed}
		data-testid="chart-plot"
	>
		{#if availability}
			<div class="state">{@render availability()}</div>
		{:else if Body}
			<div class="body"><Body {...props} /></div>
		{:else if failed}
			<div class="state" data-testid="chart-failed">
				{#if plain}
					<Notice tone="danger">
						Couldn’t load this chart. {table
							? 'The numbers are in the table below.'
							: 'The numbers are under How it’s worked out.'}
					</Notice>
					<Button variant="link" busy={retrying} onclick={retry}>Try again</Button>
				{:else}
					<Notice tone="danger" title="Couldn’t load this chart">
						The numbers are in the table below.
					</Notice>
					<Button variant="secondary" icon="refresh" busy={retrying} onclick={retry}
						>Try again</Button
					>
				{/if}
			</div>
		{:else}
			<div class="grid" aria-hidden="true"></div>
			<span class="visually-hidden">Loading chart…</span>
			<noscript><p class="note" data-testid="chart-no-js">Chart needs JavaScript</p></noscript>
		{/if}
	</div>
	{#if from || to}
		<p class="ends" data-testid="chart-ends">
			<span class="from">{from}</span>
			<span class="to">{to}</span>
		</p>
	{/if}
	{#if table}<ChartTable {title} {...table} />{/if}
</figure>

<style>
	.frame {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		margin: 0;
		padding: var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--chart-surface);
	}

	.caption {
		display: grid;
		gap: var(--space-1);
	}

	.title {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-tight);
	}

	.context {
		color: var(--color-text-tertiary);
		font-size: var(--text-xs);
	}

	.summary {
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
	}

	/* The room every body draws in: the axis band and the value gutter are the bodies' to use. */
	.plot {
		--chart-axis-band: 1.75rem;
		--chart-value-gutter: 2.25rem;
		position: relative;
		min-width: 0;
	}

	.grid {
		position: absolute;
		inset: 0 0 var(--chart-axis-band) var(--chart-value-gutter);
		border-bottom: 1px solid var(--chart-baseline);
		background-image: linear-gradient(to bottom, var(--chart-grid) 1px, transparent 1px);
		background-size: 100% 25%;
	}

	.body {
		position: absolute;
		inset: 0;
		animation: chart-in var(--duration-base) var(--ease-standard);
	}

	@keyframes chart-in {
		from {
			opacity: 0;
		}
	}

	.state {
		position: absolute;
		inset: 0;
		display: grid;
		align-content: center;
		justify-items: start;
		gap: var(--space-3);
	}

	.note {
		position: absolute;
		inset: 0 0 var(--chart-axis-band) var(--chart-value-gutter);
		display: grid;
		place-items: center;
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
	}

	/*
	 * Plain (Instrument v2, Paper's Progress chart): on the canvas, no box, no gridlines, no axis
	 * room. The plot's foot is the one baseline, 1 px in the track colour, drawn in every state.
	 */
	.frame.plain {
		padding: 0;
		border: 0;
		border-radius: 0;
		background: none;
	}

	.frame.plain .plot {
		--chart-axis-band: 0px;
		--chart-value-gutter: 0;
		border-bottom: 1px solid var(--color-track);
	}

	.frame.plain .grid {
		border: 0;
		background-image: none;
	}

	.frame.plain .note {
		font: var(--type-secondary);
	}

	.ends {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
		margin-top: var(--space-2-5);
		font: var(--type-caption);
	}

	.from {
		color: var(--color-text-tertiary);
	}

	.to {
		color: var(--color-text);
		text-align: end;
	}

	@media (prefers-reduced-motion: reduce) {
		.body {
			animation: none;
		}
	}
</style>
