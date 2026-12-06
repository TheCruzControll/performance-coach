<!--
  Progress → Reviews (Instrument v2, spec v2/17b): the reviews as one list of rows, newest first,
  and the one the key selects (load.ts), server-rendered so it reads without JavaScript (+page.ts
  awaits its view). Reviews write themselves: the load writes the one that is due, so there is
  no Create button; what is left to write is a row that writes when tapped (ReviewList).

  - A split screen from 1024 px at Profile's measure: the list column beside the review. Below it
    the list and a review are separate screens, with the way back to the list.
  - No review yet: one statement at the foot of the screen, which says when the first comes. A
    failed load is the same, with Try again (board 6 "Could not load"); a bad key is the 404 page;
    a client navigation here offline is the (app) error boundary's offline state. Both are one
    readable column.
  - The review itself (the pane): a statement, the coach's words and facts as rows, a weekly review's
    v2/17c's and a block's v2/17f's.
  - A part of a review (`?part=`, v2/17d, v2/17f): the same route, read in +page.ts, which loads the
    parts' code (Parts) for it, so moving between a review and its parts never runs the server load.
    The page's first heading takes the focus on arriving, and the window scrolls to the top. If the
    parts' code fails to load, the page says so with the way back (which takes the focus) and Try
    again.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ReviewList from './ReviewList.svelte';
	import { backOf, detailLabel } from './review-links';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const ready = $derived(data.failed ? null : data);
	const selected = $derived(ready?.selected ?? null);
	/** The list beside the review at a desk; an empty list stands alone, in one column. */
	const split = $derived(ready !== null && !ready.empty);
	let retrying = $state(false);
	/** Each screen its own title (spec v2/17 4.9): a part's is its name, then the review's. */
	const documentTitle = $derived.by(() => {
		if (selected && data.part !== null) {
			const name = selected.parts.find((p) => p.id === data.part)?.title;
			if (name) return `${name} · ${selected.title} · Performance Coach`;
		}
		return `${selected ? `${selected.title} · Reviews` : 'Reviews'} · Performance Coach`;
	});

	/**
	 * Try again keeps the focus: the button stays enabled while it works (busy, not loading), so a
	 * second failure leaves it where it was; when the load works the failed state is gone, and the
	 * title takes it; on a phone with a review open the list has no box, so the review's own title
	 * (the one that is drawn) does, as afterNavigate gives it on opening.
	 */
	async function retry() {
		if (retrying) return;
		retrying = true;
		try {
			await invalidateAll();
		} finally {
			retrying = false;
		}
		await tick();
		if (data.failed) return;
		const listHidden = selected && list && list.getClientRects().length === 0;
		document.getElementById(listHidden ? 'review-title' : 'reviews-title')?.focus();
	}

	// On arriving at a part, or back at its review from one, at every width: the page's first
	// heading takes the focus and the window scrolls to the top. Otherwise, on a phone the list is
	// hidden once a review opens (its column has no box): focus moves to the review's title, at the
	// top. On a desktop window the list keeps focus and scroll.
	let list = $state<HTMLElement>();
	afterNavigate(({ type, from }) => {
		if (type === 'enter' || !selected) return;
		const fromPart = from?.url.searchParams.has('part') && from.url.pathname === location.pathname;
		// A tap that keeps an exercise or moves the easier week stays on its page (replaceState, no
		// scroll): the row that was tapped keeps the focus, where it is.
		if (data.part !== null && fromPart && from?.url.searchParams.get('part') === data.part) return;
		if (data.part !== null || fromPart) {
			window.scrollTo(0, 0);
			// A part whose code did not load has no heading: its way back is the first target.
			(
				document.getElementById(data.part !== null ? 'part-title' : 'review-title') ??
				document.getElementById('part-failed-back')
			)?.focus();
			return;
		}
		if (!list || list.getClientRects().length > 0) return;
		window.scrollTo(0, 0);
		document.getElementById('review-title')?.focus();
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<div
	class="reviews"
	class:selected={!!selected}
	data-layout={split ? 'split' : undefined}
	data-measure={split ? 'profile' : undefined}
	data-testid="reviews"
>
	{#if !ready}
		<a class="back-link" href={resolve('/(app)/progress')} data-testid="back-to-progress">
			<Icon name="chevron-left" size={16} />Progress
		</a>
		<h1 class="visually-hidden">Reviews</h1>
		<section class="state" data-testid="reviews-failed">
			<h2 class="statement">Your reviews didn’t load</h2>
			<p class="lead">Your training is safe. Try again in a moment.</p>
			<div class="retry">
				<Button variant="secondary" size="lg" block busy={retrying} onclick={retry}
					>Try again</Button
				>
			</div>
		</section>
	{:else if ready.empty}
		<a class="back-link" href={resolve('/(app)/progress')} data-testid="back-to-progress">
			<Icon name="chevron-left" size={16} />Progress
		</a>
		<h1 id="reviews-title" class="visually-hidden" tabindex="-1">Reviews</h1>
		<section class="state">
			<p class="statement" data-testid="reviews-empty">{ready.empty.statement}</p>
			<p class="lead">{ready.empty.lead}</p>
		</section>
	{:else}
		<section
			class="list"
			aria-labelledby="reviews-title"
			bind:this={list}
			data-testid="reviews-list"
		>
			<a class="back-link" href={resolve('/(app)/progress')} data-testid="back-to-progress">
				<Icon name="chevron-left" size={16} />Progress
			</a>
			<header class="head">
				<h1 id="reviews-title" class="title" tabindex="-1">Reviews</h1>
				<p class="subline" data-testid="reviews-subline">{ready.subline}</p>
			</header>
			<ReviewList
				rows={ready.rows}
				selected={selected?.key ?? null}
				refused={form?.reason === 'not_reviewable' ? form : null}
			/>
			{#if ready.note}<p class="note" data-testid="reviews-note">{ready.note}</p>{/if}
		</section>

		<div class="pane">
			{#if selected && data.part !== null}
				{#if data.Parts}
					<data.Parts review={selected} part={data.part} choices={data.choices} />
				{:else}
					<!-- The parts' code did not load: the way back, and one red line with Try again. -->
					{@const back = backOf(selected.key, data.part, detailLabel(selected), data.choices)}
					<section class="part-failed" data-testid="review-part-error">
						<div class="top">
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by backOf (review-links.ts) -->
							<a class="back-link" id="part-failed-back" href={back.href} data-testid="part-back">
								<Icon name="chevron-left" size={16} />{back.label}
							</a>
						</div>
						<p role="alert">
							Couldn’t open this. Check your connection, then try again.
							<button type="button" class="text-link" data-strong onclick={() => location.reload()}
								>Try again</button
							>
						</p>
					</section>
				{/if}
			{:else if selected && data.View}
				{#key selected.key}<data.View
						review={selected}
						Body={data.Body}
						body={data.body}
						served={data.served}
						choices={data.choices}
					/>{/key}
			{/if}
		</div>
	{/if}
</div>

<style>
	/* The shell's column at least as tall as the window above the tab bar, so a state can stand at
	   its foot (Today's rule). */
	.reviews:not([data-layout='split']) {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	/* The back link's text, not its 44 px box, sits where Paper puts it: the box's own inset
	   below is taken back, so the title is 40 px under the text. */
	.reviews > .back-link,
	.list > .back-link {
		margin-bottom: -0.6875rem;
	}

	.back-link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.list {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.title {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.subline {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.list :global(.rows) {
		padding-top: var(--space-9);
	}

	.note {
		margin: 0;
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.pane {
		min-width: 0;
	}

	/* The shell of a part of a review, which Parts and What changes (two chunks, each linked on every
	   review page) share: said once here, so neither stylesheet repeats it. */
	.reviews :global(.part) {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.reviews :global(.part > .top) {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
	}

	.reviews :global(.part > .top > .back-link) {
		margin-top: 0;
	}

	.reviews :global(.part .back-link:focus-visible) {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.reviews :global(.part h2:focus) {
		outline: none;
	}

	.reviews :global(.part > .head) {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.reviews :global(.part > .head > .title) {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.reviews :global(.part > .head > .subline) {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A value that is a list wraps at 320 px, ending at the row's edge, and never truncates. */
	.reviews :global(.part .rows .value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
	}

	.part-failed .top {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
	}

	.part-failed .back-link {
		margin-top: 0;
	}

	.part-failed p {
		margin: 0;
		padding-top: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* A 44 px hit area through ::after, as Button variant="link". */
	.part-failed .text-link {
		position: relative;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: var(--weight-semibold);
		cursor: pointer;
	}

	.part-failed .text-link::after {
		content: '';
		position: absolute;
		inset: -0.75rem -0.5rem;
	}

	/* The two states stand at the foot of the screen, one readable column. */
	.state {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
		padding-bottom: var(--space-16);
	}

	.statement {
		margin: 0;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.lead {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.retry {
		padding-top: var(--space-4);
	}

	/* Below 1024 px the list and a review are separate screens. */
	@media (width < 64rem) {
		.selected .list,
		.reviews:not(.selected) .pane {
			display: none;
		}
	}

	@media (width >= 64rem) {
		.list .back-link {
			margin-top: calc(var(--space-12) - 0.6875rem);
		}

		/* The pane's first line at 48: the link's text, not its 44 px box, as the list's (12.2). */
		.part-failed,
		.reviews :global(.part) {
			padding-top: calc(var(--space-12) - 0.6875rem);
		}

		.subline {
			padding-bottom: var(--space-8);
		}

		.list :global(.rows) {
			padding-top: 0;
		}
	}
</style>
