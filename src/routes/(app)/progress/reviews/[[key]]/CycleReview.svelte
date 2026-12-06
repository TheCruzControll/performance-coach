<!--
  @component
  One block review, read in a minute on an iPhone (Instrument v2, spec v2/17f; Paper "Block review"):
  what the block came to as one statement, the coach's words under it, and facts as rows, every
  figure from its stored snapshot (cycle-data.ts, review-words.ts).

  - the top line: the way back to the reviews and the block's title (the heading a phone focuses)
  - the statement (blockStatement: 'Base is done. Build is ready to start'), then the reading
    (Reading, ReadingLive): the coach's words, or the sentence that says they are being written, or
    why there are none
  - out of date (training logged in the block since): one line. There is no Refresh: the block shows
    as it was then.
  - the facts as rows: Sessions, the lift that moved most, then what the next block came to once
    decided ('Next block', and the row after it: the link to the plan, or a line saying why not),
    then the block in detail (a row to its page; from there each section is a page: Parts)
  - the foot holds one thing: Try again for the reading when asking again can help, else the link to
    talk it over with the coach
  - below the rows, while the next block is still to decide: its card (CycleBody, NextCycleCard, until
    v2/17g replaces it with one Start and its sheet) in a chunk of its own: on the page the server
    rendered, its markup is kept as sent and hydrated in place once its code arrives (review-body.ts),
    so nothing is replaced. If the code fails to load, the card reads as sent, inert, with one red
    line and Try again, which reloads: Chromium keeps a failed module fetch for the document's
    lifetime.

  A review written before M6 says its summary alone, and that the numbers were not kept.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Component } from 'svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import ServedInPlace from '../../../today/panels/ServedInPlace.svelte';
	import ServedMarkup from '../../../today/panels/ServedMarkup.svelte';
	import type { CycleReviewData } from './cycle-data';
	import Reading from './Reading.svelte';
	import type { BodyProps } from './review-body';
	import { DETAIL, partHref } from './review-links';
	import { takeOver } from './take-over';
	import type { ReadingState } from './write-up';

	interface Props {
		review: CycleReviewData;
		/** The body's code (the next block's card), when the load waited for it (+page.ts, review-body.ts). */
		Body?: Component<BodyProps<CycleReviewData>>;
		/** The body's code while the page the server rendered hydrates. */
		body?: Promise<Component<BodyProps<CycleReviewData>>>;
		/** The body as the server rendered it, kept as sent until its code arrives. */
		served?: string;
	}

	let { review, Body, body, served }: Props = $props();

	/** The markup on the server; in the browser, the same element kept as sent (no props). */
	const Held: Component<{ markup: string }> = import.meta.env.SSR
		? ServedMarkup
		: (ServedInPlace as Component<{ markup: string }>);
	let article = $state<HTMLElement>();
	let failed = $state(false);
	/** The body (CycleBody) has something to show: the next block, still to decide. */
	const hasBody = () => review.next?.state === 'open';
	/** Between the line's sentence and its control: a space the template would trim as a literal. */
	const SPACE = ' ';

	// The body the server sent, hydrated in place once its code arrives.
	$effect(() =>
		takeOver(
			article,
			body,
			{
				get review() {
					return review;
				}
			},
			() => {
				// Nothing to load when the review has no next block to decide: the body renders nothing.
				if (!hasBody()) return;
				// The card as sent reads, but nothing in it posts: its code is what decides.
				article?.querySelector(':scope > [data-served]')?.setAttribute('inert', '');
				failed = true;
			}
		)
	);
	const adherence = $derived(review.adherence);
	const narration = $derived(review.narration);
	/** What the Sessions row adds for a screen reader: its percentage, or that nothing was due. */
	const pctWords = $derived(
		adherence ? (adherence.pct === null ? 'nothing due' : `${Math.round(adherence.pct)} %`) : null
	);

	/** What the live reading is doing, once its code has arrived: Try again waits for it. */
	let reading = $state<ReadingState>();
	const retry = $derived(reading?.retry ?? null);
	const retryWords = $derived(reading?.view.state === 'notice' ? reading.view.action : null);
	/**
	 * Try again was pressed on the foot (its words), and the reading is writing again: the foot stays
	 * where it is, busy, so a second tap has nothing else to land on, until the reading ends.
	 */
	let asked = $state<string | null>(null);
	let writing = false;
	$effect(() => {
		if (asked === null) writing = false;
		else if (reading?.view.state === 'writing') writing = true;
		else if (writing) asked = null;
	});
	/** The foot holds one thing, the first that applies (6.2): Try again for the reading, else Talk it over. */
	const foot = $derived(
		review.legacy
			? null
			: asked !== null || (retry && retryWords)
				? 'retry'
				: narration
					? 'discuss'
					: null
	);
</script>

<article
	class="review"
	aria-labelledby="review-title"
	aria-describedby={review.legacy ? undefined : 'review-summary'}
	data-testid="cycle-review"
	data-kind="cycle"
	bind:this={article}
>
	<div class="top">
		<a
			class="back-link"
			href={resolve('/(app)/progress/reviews/[[key]]', {})}
			data-sveltekit-preload-data="off"
			data-testid="back-to-reviews"
		>
			<Icon name="chevron-left" size={16} />Reviews
		</a>
		<h2 id="review-title" tabindex="-1">{review.title}</h2>
	</div>

	<p class="statement" data-testid="review-statement">{review.statement}</p>

	{#if review.legacy}
		<p class="note">Written before reviews kept their numbers, so only this summary is here.</p>
	{:else}
		<p id="review-summary" class="visually-hidden" data-testid="review-summary">{review.summary}</p>

		{#if narration}
			<div class="reading">
				<Reading
					{narration}
					onstate={(state) => (reading = state)}
					inlineRetry={foot !== 'retry'}
				/>
			</div>
		{/if}

		{#if review.stale}
			<div class="stale-line">
				<p class="stale" data-testid="review-stale">{review.stale}</p>
			</div>
		{/if}

		<ul class="rows" data-testid="review-facts">
			{#if review.sessions}
				<li data-testid="review-adherence" data-value={adherence?.pct}>
					<ListRow static title="Sessions" value={review.sessions}>
						{#snippet trailing()}{#if pctWords}<span class="visually-hidden">, {pctWords}</span
								>{/if}{/snippet}
					</ListRow>
				</li>
			{/if}
			{#if review.leadLift}
				<li data-testid="review-lead-lift">
					<ListRow static title={review.leadLift.name} value={review.leadLift.value} />
				</li>
			{/if}
			{#if review.nextFact && review.nextFact.value !== null}
				<!-- What the next block came to, as rows of this list (spec 6.1: one row to a li, nothing between). -->
				<li data-testid="next-cycle" data-state={review.nextFact.state}>
					<ListRow static title="Next block" value={review.nextFact.value} />
				</li>
				{#each review.nextFact.rows as row, i (i)}
					{#if 'line' in row}
						<li class="said"><p data-testid={row.testId}>{row.line}</p></li>
					{:else}
						<li>
							<ListRow
								title={row.title}
								href={row.href}
								data-sveltekit-preload-data={row.preload}
								data-testid={row.testId}
							/>
						</li>
					{/if}
				{/each}
			{/if}
			{#if review.detail.length}
				<li>
					<ListRow
						title="The block in detail"
						href={partHref(review.key, DETAIL)}
						data-testid="review-detail-row"
					/>
				</li>
			{/if}
		</ul>

		<!-- The card's code failed to load: one red line over the card as sent, and a way out. -->
		{#if failed && !Body && hasBody()}
			<p class="failed" role="alert" data-testid="review-body-error">
				Couldn’t load the rest of this review. Check your connection, then try again.{SPACE}<span
					class="inline"
					><button type="button" class="text-link" data-strong onclick={() => location.reload()}
						>Try again</button
					></span
				>
			</p>
		{/if}
		{#if Body}
			<div class="rest"><Body {review} /></div>
		{:else if served}
			<Held markup={served} />
		{/if}
	{/if}

	{#if foot === 'retry'}
		<div class="foot" data-foot="button">
			<Button
				variant="secondary"
				size="lg"
				block
				busy={asked !== null}
				onclick={() => {
					if (asked !== null || !retry) return;
					asked = retryWords;
					retry();
				}}
				data-testid="write-up-retry">{asked ?? retryWords}</Button
			>
		</div>
	{:else if foot === 'discuss' && narration}
		<div class="foot" data-foot="link">
			<Button variant="link" href={narration.discuss} data-testid="review-discuss"
				>Talk it over with the coach</Button
			>
		</div>
	{/if}
</article>

<style>
	/* The shell's column at least as tall as the window above the tab bar, so the foot can stand at
	   the bottom of it on a phone (Today's rule). */
	.review {
		container-type: inline-size;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: var(--touch-target);
	}

	.top .back-link {
		margin-top: 0;
	}

	.back-link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	h2 {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: end;
	}

	h2:focus {
		outline: none;
	}

	.statement {
		margin: 0;
		padding-top: var(--space-10);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.reading {
		padding-top: var(--space-6);
	}

	.rest {
		display: contents;
	}

	.note,
	.stale {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.note {
		padding-top: var(--space-6);
	}

	.stale-line {
		padding-top: var(--space-4);
	}

	/* The button at a line's end: the words' own size, a 44 px hit area through ::after. */
	.inline {
		position: relative;
		display: inline-block;
	}

	.inline .text-link {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: var(--weight-semibold);
		cursor: pointer;
	}

	.inline .text-link::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}

	.rows {
		margin: 0;
		padding: var(--space-7) 0 0;
		list-style: none;
	}

	/* A value that is a lift or a list wraps at 320 px, ending at the row's edge, and never truncates
	   (ListRow's own value does not shrink). */
	.rows :global(.value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
		overflow-wrap: anywhere;
	}

	/* A line the facts say, under the row it belongs to (8.4): a hairline under it like a row's. */
	.said {
		padding-block: var(--space-3);
		border-bottom: 1px solid var(--color-hairline);
	}

	.said:last-child {
		border-bottom: 0;
	}

	.said p {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}

	/* The card's code could not load: one red line over the card as sent. */
	.failed {
		margin: 0;
		padding-top: var(--space-6);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* The foot: one thing, at the bottom of the screen. */
	.foot {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		margin-top: auto;
		padding-top: var(--space-9);
	}

	.foot[data-foot='button'] {
		padding-bottom: var(--space-10);
	}

	.foot[data-foot='link'] {
		align-items: center;
		padding-bottom: var(--space-11);
	}

	/* At a desk the review stands in the pane beside the list (Paper 13 "Reviews block"): its title is
	   the pane's first line, at the start, and the way back is the list's own. */
	@media (width >= 64rem) {
		.review {
			min-height: 0;
			padding-top: var(--space-12);
		}

		.top {
			min-height: 0;
		}

		.top .back-link {
			display: none;
		}

		h2 {
			text-align: start;
		}

		.statement {
			max-width: 30rem; /* 480, Paper: no token */
			padding: var(--space-10) 0 var(--space-6);
		}

		.reading {
			max-width: 30rem; /* 480, Paper: no token */
			padding-top: 0;
			padding-bottom: var(--space-8);
		}

		.note {
			padding-top: 0;
		}

		.rows {
			padding-top: 0;
		}

		.foot {
			margin-top: 0;
			padding-top: var(--space-7);
			align-items: start;
		}

		.foot[data-foot='button'] {
			width: 16.25rem; /* 260, Paper: no token */
			padding-bottom: 0;
		}

		.foot[data-foot='link'] {
			padding-bottom: 0;
		}
	}
</style>
