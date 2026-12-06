<!--
  Usage (v2/20, section 4.8): what the daily cap counts today, as one figure against the daily
  limit, then four rows: all time, answers, the usual wait, and the way to every answer and its
  details. Every word is composed in the load (usage.server.ts). Estimates only, at today's model
  prices; an unpriced model is said once, in a caption. A load that failed is the shared failed
  statement with Try again.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import UsageFailed from './UsageFailed.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const HISTORY = resolve('/(app)/coach/history');
	/** The heading: where focus goes once Try again has loaded the page. */
	let heading = $state<HTMLElement>();
</script>

<svelte:head>
	<title>Usage · Coach · Performance Coach</title>
</svelte:head>

{#if data.failed}
	<UsageFailed back="history" screenTestId="usage-screen" onrecovered={() => heading?.focus()} />
{:else}
	<div class="usage" data-layout="readable" data-testid="usage-screen">
		<a class="back-link" href={HISTORY} data-testid="back-to-history">
			<Icon name="chevron-left" size={16} /> History
		</a>
		<h1 class="title" tabindex="-1" bind:this={heading}>Usage</h1>
		<div class="today">
			<p class="figure" data-testid="usage-today">{data.today}</p>
			<p class="limit" data-testid="usage-limit">today, of a {data.limit} daily limit</p>
		</div>
		{#if data.empty}
			<p class="none" data-testid="usage-empty">
				No coach runs yet. Ask the coach something, and what each answer used and cost shows here.
			</p>
		{:else}
			<ol class="rows" data-testid="usage-totals">
				<li>
					<ListRow static title="All time" value={data.allTime} data-testid="usage-total-cost" />
				</li>
				<li>
					<ListRow static title="Answers" value={data.answers} data-testid="usage-answers" />
				</li>
				<li>
					<ListRow static title="Usual wait" value={data.wait} data-testid="usage-wait" />
				</li>
				<li>
					<ListRow
						title="Every answer and the details"
						href={resolve('/(app)/coach/usage/answers')}
						data-testid="usage-details-link"
					/>
				</li>
			</ol>
			<p class="caption">Estimates from stored answers, at today’s model prices.</p>
			{#if data.unpriced}
				<p class="caption unpriced" data-testid="usage-unpriced">{data.unpriced}</p>
			{/if}
		{/if}
	</div>
{/if}

<style>
	.usage {
		display: grid;
		align-content: start;
	}

	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	/* A heading takes focus only from the page (after Try again), and is not a control. */
	.title:focus {
		outline: none;
	}

	.today {
		display: grid;
		gap: var(--space-1);
		padding-top: var(--space-9);
	}

	/* Mona 56/60, tracked −0.035em: no single token (--type-display is Hubot). The `font`
	   shorthand resets tabular figures, so they come after it. */
	.figure {
		font: var(--weight-semibold) var(--text-5xl) / 1.0714 var(--font-numeric);
		letter-spacing: var(--tracking-display-lg);
		font-variant-numeric: tabular-nums;
		color: var(--color-text);
	}

	.limit {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		margin: 0;
		padding: var(--space-7) 0 0;
		list-style: none;
	}

	.caption {
		padding-top: var(--space-5);
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}

	.unpriced {
		padding-top: var(--space-2);
	}

	.none {
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}
</style>
