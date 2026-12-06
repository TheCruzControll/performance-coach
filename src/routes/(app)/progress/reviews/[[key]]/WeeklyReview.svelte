<!--
  @component
  One weekly review, read in a minute on an iPhone (Instrument v2, spec v2/17c; Paper "Weekly
  review"): what the week came to as one statement, the coach's words under it, and facts as rows,
  every figure from its stored snapshot (load.ts, review-words.ts).

  - the top line: the way back to the reviews and the week's title (the heading a phone focuses)
  - the statement (weeklyStatement), then the reading (Reading, ReadingLive): the coach's words, or
    the sentence that says they are being written, or why there are none
  - out of date (training logged since): one line, with Refresh at the foot, or, when the foot holds
    something else, 'Refresh it' at the line's end. Refresh writes the next revision and keeps this
    one; it is busy while it posts (a second tap posts nothing), says why on a failure and resends
    as Try again, and is disabled offline. Without JavaScript the form posts and the page reloads.
  - the facts as rows: Sessions and Records, then what next week came to when there is nothing
    left to decide (the 'Next week' row, and the rows after it: a line, a link, a change that
    could not be proposed, or 'Ask for a new one' on a stale deload, which posts Propose again),
    the week in detail (a row to its page, and from there each section is a page: Parts), then
    'Talk it over with the coach' when the foot holds something else
  - the foot holds one thing, the first that applies (6.2): a decision to make (ReviewBody's
    NextWeek, below the rows, which draws its own foot: the amber 'Change next week' or 'Accept
    the deload'), Refresh, Try again, or the link to talk it over with the coach. Try again holds the
    foot while it asks again, so a second tap has nothing else to land on.
  - below the rows: the decision to make (ReviewBody, with NextWeek) in a chunk of its own: on the
    page the server rendered, its markup is kept as sent and hydrated in place once its code
    arrives (review-body.ts), so nothing is replaced. If the code fails to load, the rows read as
    sent, with one red line and Try again, which reloads: Chromium keeps a failed module fetch for
    the document's lifetime.

  A review written before M6 says its summary alone, and that the numbers were not kept.
-->
<script lang="ts">
	import { applyAction, enhance, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick, type Component } from 'svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import ServedInPlace from '../../../today/panels/ServedInPlace.svelte';
	import ServedMarkup from '../../../today/panels/ServedMarkup.svelte';
	import type { WeeklyReviewData } from './load';
	import Reading from './Reading.svelte';
	import type { BodyProps } from './review-body';
	import { DETAIL, partHref } from './review-links';
	import { takeOver } from './take-over';
	import type { ReadingState } from './write-up';

	interface Props {
		review: WeeklyReviewData;
		/** The body's code, when the load waited for it (+page.ts, review-body.ts). */
		Body?: Component<BodyProps<WeeklyReviewData>>;
		/** The body's code while the page the server rendered hydrates. */
		body?: Promise<Component<BodyProps<WeeklyReviewData>>>;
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
	/** The body (ReviewBody) has something to show: a decision to make, or a coach row to ask. */
	const hasBody = () => !!(review.nextFact?.keep || review.nextFact?.ask);

	// navigator.onLine read here, as ReviewList does, to keep client/connectivity off this route.
	let online = $state(true);
	onMount(() => (online = navigator.onLine));

	// The body the server sent, hydrated in place once its code arrives; next week's card in it
	// follows `online` as it changes.
	$effect(() =>
		takeOver(
			article,
			body,
			{
				get review() {
					return review;
				},
				get online() {
					return online;
				}
			},
			() => {
				// Nothing to load when the review has no decision to make: the body renders nothing.
				if (!hasBody()) return;
				// The rows as sent read, but nothing in them posts: its code is what decides.
				article?.querySelector(':scope > [data-served]')?.setAttribute('inert', '');
				failed = true;
			}
		)
	);
	const adherence = $derived(review.adherence);
	const narration = $derived(review.narration);
	let refreshing = $state<'pending' | 'failed'>();
	/** Between the line's sentences and its control: a space the template would trim as a literal. */
	const SPACE = ' ';
	/** What the Sessions row adds for a screen reader: its percentage, or that nothing was due. */
	const pctWords = $derived(
		adherence ? (adherence.pct === null ? 'nothing due' : `${Math.round(adherence.pct)} %`) : null
	);

	/** What the live reading is doing, once its code has arrived: Try again waits for it. */
	let reading = $state<ReadingState>();
	const retry = $derived(reading?.retry ?? null);
	const retryWords = $derived(reading?.view.state === 'notice' ? reading.view.action : null);

	/** A decision is open: the body's NextWeek draws it, and its own foot. */
	const deciding = $derived(review.nextFact?.keep != null);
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
	const refreshable = $derived(review.stale?.refreshable === true);
	/**
	 * The foot holds one thing, the first that applies (6.2): a decision, Refresh when nothing is
	 * open, Try again for the reading, else the link to talk it over. A legacy review has none.
	 */
	const foot = $derived(
		review.legacy
			? null
			: deciding
				? 'decision'
				: refreshable
					? 'refresh'
					: asked !== null || (retry && retryWords)
						? 'retry'
						: narration
							? 'discuss'
							: null
	);

	/** How the out-of-date line ends: offline, or a Refresh that failed. */
	const ending = $derived(
		!online && refreshable
			? 'You’re offline.'
			: refreshing === 'failed'
				? 'Couldn’t refresh it.'
				: null
	);

	const refresh: SubmitFunction = ({ cancel }) => {
		if (refreshing === 'pending' || !online) return cancel();
		refreshing = 'pending';
		return async ({ result }) => {
			// Decided meanwhile (409): reloading shows it as decided, with no Refresh.
			if (result.type === 'redirect' || result.type === 'failure') {
				await (result.type === 'redirect' ? applyAction(result) : invalidateAll());
				refreshing = undefined;
				// The control that was pressed is gone with the line it ended: the title takes the focus.
				await tick();
				document.getElementById('review-title')?.focus();
			} else {
				refreshing = 'failed';
				await tick();
				document.querySelector<HTMLElement>('[data-testid="review-refresh"]')?.focus();
			}
		};
	};
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

{#snippet staleLine(link: boolean)}
	<p class="stale" data-testid="review-stale">
		{[review.stale?.words, review.stale?.detail].filter(Boolean).join(' ')}{#if ending}{SPACE}<span
				class="ending"
				role={refreshing === 'failed' ? 'alert' : undefined}>{ending}</span
			>{/if}{#if link}{SPACE}<span class="inline"
				><button
					type="submit"
					class="text-link"
					data-strong
					aria-busy={refreshing === 'pending' || undefined}
					disabled={!online}
					data-testid="review-refresh"
					>{refreshing === 'pending'
						? 'Refreshing…'
						: refreshing === 'failed'
							? 'Try again'
							: 'Refresh it'}</button
				></span
			>{/if}
	</p>
{/snippet}

<article
	class="review"
	aria-labelledby="review-title"
	aria-describedby={review.legacy ? undefined : 'review-summary'}
	data-testid="weekly-review"
	data-kind="weekly"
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
				{#if refreshable && foot !== 'refresh'}
					<form method="POST" action="?/refresh" use:enhance={refresh}>
						<input type="hidden" name="reviewId" value={review.id} />
						{@render staleLine(true)}
					</form>
				{:else}
					{@render staleLine(false)}
				{/if}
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
			{#if review.records !== null}
				<li data-testid="review-records">
					<ListRow static title="Records" value={review.records} />
				</li>
			{/if}
			{#if review.nextFact}
				<!-- What next week came to, as rows of this list (spec 6.1: one row to a li, nothing between). -->
				{#if review.nextFact.value !== null}
					<li data-testid="review-next-week" data-state={review.nextFact.state}>
						<ListRow static title="Next week" value={review.nextFact.value} />
					</li>
				{/if}
				{#each review.nextFact.rows as row, i (i)}
					{#if 'line' in row}
						<li class="said"><p data-testid={row.testId}>{row.line}</p></li>
					{:else}
						<li>
							<ListRow
								static={!row.href}
								muted={!row.href}
								title={row.title}
								subtitle={row.subtitle}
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
						title="The week in detail"
						href={partHref(review.key, DETAIL)}
						data-testid="review-detail-row"
					/>
				</li>
			{/if}
			{#if narration && foot !== 'discuss'}
				<li>
					<ListRow
						title="Talk it over with the coach"
						href={narration.discuss}
						data-testid="review-discuss"
					/>
				</li>
			{/if}
		</ul>

		<!-- The decision's code failed to load: one red line over the rows as sent, and a way out. -->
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
			<div class="rest"><Body {review} {online} /></div>
		{:else if served}
			<Held markup={served} />
		{/if}
	{/if}

	{#if foot === 'refresh'}
		<form class="foot" method="POST" action="?/refresh" use:enhance={refresh} data-foot="button">
			<input type="hidden" name="reviewId" value={review.id} />
			<Button
				type="submit"
				variant="secondary"
				size="lg"
				block
				loading={refreshing === 'pending'}
				disabled={!online}
				data-testid="review-refresh">{refreshing === 'failed' ? 'Try again' : 'Refresh'}</Button
			>
		</form>
	{:else if foot === 'retry'}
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

	.note {
		margin: 0;
		padding-top: var(--space-6);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.stale-line {
		padding-top: var(--space-4);
	}

	.stale {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.ending[role='alert'] {
		color: var(--color-danger);
	}

	/* Refresh it, at the line's end: the words' own size, a 44 px hit area through ::after. */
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

	.inline .text-link:disabled {
		color: var(--color-text-tertiary);
		cursor: not-allowed;
	}

	.inline .text-link[aria-busy='true'] {
		cursor: progress;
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

	/* A value that is a list of lifts wraps at 320 px, ending at the row's edge, and never truncates
	   (ListRow's own value does not shrink). */
	.rows :global(.value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
		overflow-wrap: anywhere;
	}

	/* A line the facts say, under the row it belongs to (6.5): a hairline under it like a row's. */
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

	/* The decision's code could not load: one red line over the rows as sent. */
	.failed {
		margin: 0;
		padding-top: var(--space-6);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* The foot: one thing, at the bottom of the screen. The decision's own (NextWeek, served inside
	   this article) is the same one, so its rules are not scoped to this component. */
	.review :global(.foot) {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		margin-top: auto;
		padding-top: var(--space-9);
	}

	.review :global(.foot[data-foot='button']) {
		padding-bottom: var(--space-10);
	}

	.review :global(.foot[data-foot='link']) {
		align-items: center;
		padding-bottom: var(--space-11);
	}

	/* At a desk the review stands in the pane beside the list (Paper 13 "Reviews weekly"): its title
	   is the pane's first line, at the start, and the way back is the list's own. */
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

		.review :global(.foot) {
			margin-top: 0;
			padding-top: var(--space-7);
			align-items: start;
		}

		.review :global(.foot[data-foot='button']) {
			width: 16.25rem; /* 260, Paper: no token */
			padding-bottom: 0;
		}

		.review :global(.foot[data-foot='link']) {
			padding-bottom: 0;
		}
	}
</style>
