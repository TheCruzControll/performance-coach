<!--
  @component
  A plain chart (Instrument v2, Paper's Progress chart): one series on the canvas, with no box, no
  grid and no context line, its two ends in words under the plot. Its title and summary stay for
  the figure's name and description, visually hidden. The server renders the frame and reserves the
  plot box at its full height; after hydration the body, a CHART_BODIES loader, draws into it and
  fades in (not under reduced motion), so nothing moves. A body that fails to load is a Notice with
  Try again, which imports it again in place (WebKit fetches anew); if that fails too while online
  the page reloads, because Chromium keeps a failed module fetch for the document's lifetime.
  Without JavaScript the plot says so. Its table twin is elsewhere: a page of its own (the numbers),
  or under How it's worked out (Body weight).

  Progress's chart: ChartFrame's `plain` mode with no table, as markup and words (plain-chart.test.ts
  holds the two the same). ChartFrame keeps that mode for /design's specimens, with their twins;
  Progress draws this instead, so its precached leaf carries neither the boxed frame nor the table,
  and this stays in the leaf's own chunk (docs/performance.md, "Room on Progress's home").
-->
<!-- eslint-disable-next-line @typescript-eslint/no-explicit-any -- any body's props -->
<script lang="ts" generics="P extends Record<string, any>">
	import { onMount, type Component } from 'svelte';
	import Button from '../components/Button.svelte';
	import Notice from '../components/Notice.svelte';
	import type { ChartBodyLoader } from './bodies.ts';

	interface Props {
		title: string;
		/** The server's one sentence: what the chart shows. */
		summary: string;
		body: ChartBodyLoader<P>;
		props: P;
		/** The plot box's height: the room the server reserves. */
		height?: string;
		/** The chart's start, in words: '132.5 kg in September'. */
		from?: string;
		/** The chart's end, in words: '145.0 kg now'. */
		to?: string;
		'data-testid'?: string;
	}

	let {
		title,
		summary,
		body,
		props,
		height = '13rem',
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

	onMount(load);
</script>

<figure class="frame plain" data-testid={testId}>
	<figcaption class="caption visually-hidden">
		<h3 class="title">{title}</h3>
		<p class="summary">{summary}</p>
	</figcaption>
	<div
		bind:this={plot}
		class="plot"
		style:block-size={height}
		aria-busy={!Body && !failed}
		data-testid="chart-plot"
	>
		{#if Body}
			<div class="body"><Body {...props} /></div>
		{:else if failed}
			<div class="state" data-testid="chart-failed">
				<Notice tone="danger"
					>Couldn’t load this chart. The numbers are under How it’s worked out.</Notice
				>
				<Button variant="link" busy={retrying} onclick={retry}>Try again</Button>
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
</figure>

<style>
	/* On the canvas: no box, no gridlines, no axis room (ChartFrame's `.frame` with `.plain`). */
	.frame {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		margin: 0;
		padding: 0;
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

	.summary {
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
	}

	/* The room the body draws in; its foot is the one baseline, 1 px in the track colour, drawn in
	   every state. The bodies read the axis band and the value gutter, which a plain chart has none of. */
	.plot {
		--chart-axis-band: 0px;
		--chart-value-gutter: 0;
		position: relative;
		min-width: 0;
		border-bottom: 1px solid var(--color-track);
	}

	.grid {
		position: absolute;
		inset: 0 0 var(--chart-axis-band) var(--chart-value-gutter);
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
		font: var(--type-secondary);
		color: var(--color-text-secondary);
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
