<!--
  @component
  One cycle review, scannable on an iPhone, every figure from the server (cycle-data.ts):

  - the hero (its markup is here until v2/17f replaces it): the block, its dates, the one-sentence
    summary, the adherence meter and the block's planned, completed, skipped and missed sessions in
    a line, each with its value in data-value
  - goal progress, strength and endurance progression (lazy LineCharts labelled estimated),
    accumulated fatigue, volume and intensity, exercise effectiveness leading to Keep or Rotate,
    and adherence with the deload need (CycleBody's ReviewSections: each collapses to its verdict
    line on a phone; from 1024 px every section shows in full; without JavaScript each chart is
    its table), in a chunk of their own: on the page the server rendered, their markup is kept as
    sent and hydrated in place once their code arrives (review-body.ts), so nothing is replaced
    and a section opened meanwhile stays open. If the code fails to load, they read as sent, with
    a notice and Retry, which reloads: Chromium keeps a failed module fetch for the document's
    lifetime.
  - out of date (training logged in the block since): 'Computed before N later changes'
  - the next block: what it will be, why it changes and when it starts, then Start (NextCycleCard,
    loaded after hydration as a chart's frame is, so its code and styles, with ChoiceGroup's and
    WeekStrip's, are neither initial JS nor render-blocking CSS; until then, and without
    JavaScript, its title and words)
  - earlier cycles, each linking to its review (the page's ReviewList), and the version this one
    planned, in History
  - the coach's words, or the sentence that says they are being written, or why there are none
    (Reading), and 'Talk it over with the coach' (until v2/17f gives the block review its foot)

  A review written before M6 shows its summary alone.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Component, Snippet } from 'svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import ServedInPlace from '../../../today/panels/ServedInPlace.svelte';
	import ServedMarkup from '../../../today/panels/ServedMarkup.svelte';
	import type { CycleReviewData } from './cycle-data';
	import type { ReviewRow } from './load';
	import Reading from './Reading.svelte';
	import type { BodyProps } from './review-body';
	import { takeOver } from './take-over';

	interface Props {
		review: CycleReviewData;
		/**
		 * The page's list, for the earlier cycles: passed in, so the list's code stays in the
		 * page's chunk rather than splitting into one this view shares (about 0.9 KB gzip).
		 */
		earlierCycles?: Snippet<[ReviewRow[]]>;
		/** The sections' code, when the load waited for it (+page.ts, review-body.ts). */
		Body?: Component<BodyProps<CycleReviewData>>;
		/** The sections' code while the page the server rendered hydrates. */
		body?: Promise<Component<BodyProps<CycleReviewData>>>;
		/** The sections as the server rendered them, kept as sent until their code arrives. */
		served?: string;
	}

	let { review, earlierCycles, Body, body, served }: Props = $props();
	const adherence = $derived(review.adherence);
	// The m6-plan budget lever: the card's styles move into the lazily loaded part that uses them.
	const never = () => new Promise<never>(() => {});
	const card = import.meta.env.SSR ? never() : import('./NextCycleCard.svelte');

	/** The markup on the server; in the browser, the same element kept as sent (no props). */
	const Held: Component<{ markup: string }> = import.meta.env.SSR
		? ServedMarkup
		: (ServedInPlace as Component<{ markup: string }>);
	let article = $state<HTMLElement>();
	let failed = $state(false);

	// The sections the server sent, hydrated in place once their code arrives.
	$effect(() =>
		takeOver(
			article,
			body,
			{
				get review() {
					return review;
				}
			},
			() => (failed = true)
		)
	);
</script>

<article
	class="pc-cycle-review"
	aria-labelledby="review-title"
	data-testid="cycle-review"
	bind:this={article}
>
	<header class="hero">
		<p class="eyebrow">Cycle review · {review.dates}</p>
		<h2 id="review-title" tabindex="-1">{review.title}</h2>
		<p class="summary" data-testid="review-summary">{review.summary}</p>
		{#if adherence}
			<div class="meter-row">
				<div
					class="meter"
					role="meter"
					aria-label="Adherence"
					aria-valuemin={0}
					aria-valuemax={100}
					aria-valuenow={adherence.pct ?? 0}
					aria-valuetext={adherence.text ?? 'Nothing due'}
					data-level={adherence.level}
					style:--fill="{adherence.pct ?? 0}%"
				>
					<span class="fill"></span>
				</div>
				<p class="pct numeric" data-value={adherence.pct} data-testid="review-adherence">
					{adherence.text ?? '—'}
				</p>
			</div>
			<p data-testid="review-adherence-words">{adherence.words}</p>
			<p>
				{#each adherence.counts as count, i (count.label)}{i ? ' · ' : ''}<span
						class="numeric"
						data-value={count.value}
						data-testid="review-count-{count.label.toLowerCase()}"
						>{count.words} {count.label.toLowerCase()}</span
					>{/each}
			</p>
		{/if}
	</header>

	{#if review.stale}
		<div data-testid="review-stale">
			<Notice tone="warning" icon="clock" title={review.stale.words}>{review.stale.detail}</Notice>
		</div>
	{/if}

	{#if Body}
		<Body {review} />
	{:else if served}
		<Held markup={served} />
	{/if}
	{#if failed && !Body}
		<div class="failed" data-testid="review-body-error">
			<Notice tone="danger" title="Couldn’t load the rest of this review">
				Your training is safe. Check your connection, then try again.
			</Notice>
			<Button variant="secondary" icon="refresh" onclick={() => location.reload()}>Try again</Button
			>
		</div>
	{/if}

	{#if review.next}
		{#await card}
			<section class="next" aria-busy="true" data-testid="next-cycle-slot">
				<h3>{review.next.title}</h3>
				{#if review.next.words}<p>{review.next.words}</p>{/if}
			</section>
		{:then { default: NextCycleCard }}
			<NextCycleCard next={review.next} reviewId={review.id} />
		{:catch}
			<section class="next">
				<p>Couldn’t load your next block.</p>
				<Button variant="secondary" icon="refresh" onclick={() => location.reload()}
					>Try again</Button
				>
			</section>
		{/await}
	{/if}

	{#if review.history || review.earlier.length}
		<section class="earlier" aria-label="Earlier cycles" data-testid="earlier-cycles">
			{#if review.history}
				<p>
					<Button
						variant="secondary"
						size="sm"
						href={resolve('/(app)/train/history/[[version]]', {
							version: String(review.history.version)
						})}
						data-testid="review-history">{review.history.label}</Button
					>
				</p>
			{/if}
			{@render earlierCycles?.(review.earlier)}
		</section>
	{/if}

	{#if review.narration}
		<Reading narration={review.narration} />
		<div>
			<Button
				variant="secondary"
				size="sm"
				icon="coach"
				href={review.narration.discuss}
				data-testid="review-discuss">Talk it over with the coach</Button
			>
		</div>
	{/if}
</article>

<style>
	.pc-cycle-review,
	.earlier,
	.next {
		display: grid;
		gap: var(--space-6);
		min-width: 0;
	}

	.earlier,
	.failed {
		gap: var(--space-3);
	}

	.failed {
		display: grid;
		justify-items: start;
	}

	/* The block's hero, as the weekly review had it before v2/17c: until v2/17f. */
	.hero {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-5);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-xl);
		background: var(--color-surface-1);
	}

	.eyebrow {
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
		color: var(--color-text-tertiary);
	}

	h2 {
		font-size: var(--text-2xl);
		font-weight: var(--weight-bold);
		letter-spacing: var(--tracking-tight);
		line-height: var(--leading-tight);
	}

	h2:focus {
		outline: none;
	}

	.summary {
		max-width: 60ch;
		line-height: var(--leading-normal);
		color: var(--color-text-secondary);
	}

	.meter-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-3);
		margin-top: var(--space-2);
	}

	.meter {
		height: 0.5rem;
		overflow: hidden;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
	}

	.fill {
		display: block;
		width: var(--fill);
		height: 100%;
		border-radius: inherit;
		background: var(--color-text-secondary);
	}

	.meter[data-level='good'] .fill {
		background: var(--color-positive);
	}

	.meter[data-level='watch'] .fill,
	.meter[data-level='low'] .fill {
		background: var(--color-warning);
	}

	.pct {
		font-size: var(--text-2xl);
		font-weight: var(--weight-bold);
	}
</style>
