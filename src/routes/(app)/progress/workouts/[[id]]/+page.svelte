<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { afterNavigate, invalidateAll, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating } from '$app/state';
	import { waitingToSync, type WaitingSummary } from '#lib/client/workout/waiting.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { PastListRow } from './history.server';
	import { waitingRows } from './past-list.ts';
	import WorkoutDetail from './WorkoutDetail.svelte';
	import WorkoutList from './WorkoutList.svelte';
	import type { PageData, PageProps } from './$types';

	let { data }: PageProps = $props();

	const PROGRESS = resolve('/(app)/progress');
	const LIST = resolve('/(app)/progress/workouts/[[id]]', {});
	const TODAY = resolve('/(app)/today');

	const ready = $derived(data.state === 'ready' ? data : null);
	const detail = $derived(ready?.detail ?? null);

	let reloading = $state(false);
	async function reload() {
		reloading = true;
		await invalidateAll();
		reloading = false;
	}

	// ---- 'Show older' ------------------------------------------------------------------------

	type Page = { rows: PastListRow[]; next: string | null };
	/**
	 * The older pages loaded below the first, kept with the first page's workouts: opening a
	 * workout loads the first page again, unchanged, so the list keeps them; a new first page (a
	 * workout synced meanwhile) starts it again.
	 */
	let older = $state.raw<{ after: string; pages: Page[] } | null>(null);
	const first = $derived(ready ? ready.rows.map((row) => row.id).join() : '');
	const pages = $derived(ready && older?.after === first ? older.pages : []);
	const rows = $derived(ready ? [ready.rows, ...pages.map((p) => p.rows)].flat() : []);
	const cursor = $derived(ready ? (pages.at(-1) ?? ready).next : null);
	let loadingOlder = $state(false);
	let olderFailed = $state(false);
	let olderButton = $state<HTMLButtonElement | null>(null);
	let listEl = $state<HTMLElement>();
	/** preloadData keeps its last result per URL, a soft failure too: each attempt is its own. */
	let attempt = 0;

	async function showOlder() {
		if (cursor === null || loadingOlder) return;
		const after = first;
		const shown = rows.length;
		loadingOlder = true;
		olderFailed = false;
		const result = await preloadData(`${LIST}?before=${cursor}&attempt=${++attempt}`).catch(
			() => null
		);
		loadingOlder = false;
		if (first !== after) return; // the list was loaded again meanwhile
		const next = result?.type === 'loaded' ? (result.data as PageData) : null;
		if (next?.state !== 'ready') {
			olderFailed = true; // offline, a failed request or the load's own error
			return;
		}
		const kept = document.activeElement === olderButton;
		older = { after, pages: [...pages, next] };
		// Focus stays on Show older while it is busy (aria-busy, never disabled). On the last page
		// the button goes: focus moves to the first row it brought, not to the top of the document.
		if (!kept) return;
		await tick();
		if (document.activeElement !== olderButton) {
			listEl?.querySelectorAll<HTMLElement>('[data-testid="workout-row"]')[shown]?.focus();
		}
	}

	/** Try again takes the focus to Show older first: its failure line goes as the try starts. */
	function retry() {
		olderButton?.focus();
		void showOlder();
	}

	// ---- Waiting to sync ----------------------------------------------------------------------

	/** Finished on this device, not synced yet: read after hydration, never on the server. */
	let waiting = $state.raw<WaitingSummary[]>([]);
	onMount(() => {
		void waitingToSync().then((found) => (waiting = found));
	});
	const shownWaiting = $derived(waiting.filter((w) => !rows.some((r) => r.id === w.workoutId)));
	/** Dated on this device's calendar: only a workout waiting here is dated here. */
	const waitingList = $derived(waitingRows(shownWaiting, new Date()));

	/** Nothing to list: the statement at the foot, and no detail beside it (4.6, 4.7). */
	const stated = $derived(!ready || (ready.empty && shownWaiting.length === 0));
	/** The list beside the workout picked, from 1024 px (10.1). */
	const split = $derived(!!ready && !ready.empty);

	// ---- Focus -------------------------------------------------------------------------------

	// A row keeps focus and scroll, so a desktop window's list stays put. On a phone the list's
	// parts are hidden once a workout opens (the list and a workout are separate screens: its back
	// link has no box): focus moves to the workout's title, at the top.
	let listTop = $state<HTMLElement>();
	afterNavigate(({ type }) => {
		if (type !== 'link' || !detail || !listTop || listTop.getClientRects().length > 0) return;
		window.scrollTo(0, 0);
		document.getElementById('workout-title')?.focus();
	});

	const opening = $derived(
		!!navigating.to?.params?.id && navigating.to.route.id === '/(app)/progress/workouts/[[id]]'
	);
</script>

<svelte:head>
	<title>{detail ? `${detail.title} · History` : 'History'} · Performance Coach</title>
</svelte:head>

<!-- Instrument v2 (Paper, 7 · Progress history): one line a session, grouped by week. The page's
     h1 is always "History": drawn above the list, and for a screen reader alone on a phone with a
     workout open and in the states, where the statement is the display line. From 1024 px the list
     is the column at the left and the workout picked the column beside it, behind a hairline. -->
<div
	class="history"
	class:selected={!!detail}
	class:state={stated}
	data-layout={split ? 'split' : undefined}
	data-measure={split ? 'profile' : undefined}
>
	<section
		class="list"
		aria-labelledby="history-title"
		data-testid="history-list"
		bind:this={listEl}
	>
		<a class="back-link" href={PROGRESS} bind:this={listTop} data-testid="back-to-progress">
			<Icon name="chevron-left" size={16} /> Progress
		</a>
		<h1 id="history-title" class:visually-hidden={stated}>History</h1>
		{#if ready && !stated}
			<WorkoutList {rows} waiting={waitingList} selected={detail?.id ?? null} />
			{#if cursor !== null}
				<button
					type="button"
					class="older"
					bind:this={olderButton}
					aria-busy={loadingOlder ? 'true' : undefined}
					onclick={showOlder}
					data-testid="show-older">Show older</button
				>
			{/if}
			{#if olderFailed}
				<p class="older-failed" role="alert" data-testid="older-failed">
					Couldn’t load older sessions.
					<Button variant="link" onclick={retry}>Try again</Button>
				</p>
			{/if}
			<p class="visually-hidden" role="status">{loadingOlder ? 'Loading older sessions…' : ''}</p>
		{/if}
	</section>

	{#if !ready}
		<div class="statement" data-testid="history-error">
			<h2>Your history didn’t load</h2>
			<p>Your workouts are safe. Try again in a moment.</p>
			<div class="action">
				<Button
					variant="secondary"
					size="lg"
					block
					loading={reloading}
					onclick={reload}
					data-testid="history-retry">Try again</Button
				>
			</div>
		</div>
	{:else if stated}
		<div class="statement" data-testid="history-empty">
			<h2>No sessions yet</h2>
			<p>Every session you finish is kept here, newest first, with its sets, runs and notes.</p>
			<div class="action">
				<Button size="lg" block href={TODAY} data-testid="history-start"
					>Start today’s session</Button
				>
			</div>
		</div>
	{:else if split}
		<div class="pane" aria-busy={opening ? 'true' : undefined}>
			<a class="back-link to-list" href={LIST} data-testid="back-to-list">
				<Icon name="chevron-left" size={16} /> History
			</a>
			{#if detail}
				{#key detail.id}<WorkoutDetail {detail} />{/key}
			{:else}
				<p class="pick" data-testid="pick-workout">Pick a session and it shows here.</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	/* One column; from 1024 px a split screen's two (layout.css), the list beside the detail. */
	.history:not([data-layout='split']) {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
	}

	.list {
		min-width: 0;
	}

	h1 {
		margin: 0;
	}

	h1:not(.visually-hidden) {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	/* Show older: a 60 px row in words, as quiet as the rows' values. */
	.older {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		font: var(--type-row);
		color: var(--color-text-secondary);
		text-align: start;
		cursor: pointer;
	}

	.older[aria-busy='true'] {
		cursor: progress;
	}

	@media (hover: hover) and (pointer: fine) {
		.older:hover:not([aria-busy='true']) {
			color: var(--color-text);
		}
	}

	.older:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	.older-failed {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-3);
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.pane {
		min-width: 0;
		transition: opacity var(--duration-fast) var(--ease-standard);
	}

	/* Opening another workout: the one shown dims until the next renders. */
	.pane[aria-busy='true'] {
		opacity: 0.6;
	}

	.pick {
		margin: 0;
		padding-top: var(--space-12);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* Nothing to list (L3) or no list (L4): the room, then at the foot a statement and the way in,
	   Today's rule for a screen that stands its day at the foot. */
	.history.state {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	.statement {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
	}

	.statement h2 {
		margin: 0;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.statement p {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.action {
		padding-top: var(--space-9);
		padding-bottom: var(--space-10);
	}

	.to-list {
		display: none;
	}

	/* Below 1024 px the list and a workout are separate screens: with one open, only the title
	   (for a screen reader) stays of the list, and the pane brings its own way back. */
	@media (width < 64rem) {
		/* :global reaches the groups WorkoutList draws as the list's children (its own scope). */
		.selected .list > :global(:not(h1)) {
			display: none;
		}

		.selected #history-title {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}

		.history:not(.selected) .pane {
			display: none;
		}

		.selected .to-list {
			display: inline-flex;
		}
	}

	/* From 1024 px both columns start 48 px down, the list's back link flush with the detail's top. */
	@media (width >= 64rem) {
		.list,
		.pane {
			padding-top: var(--space-12);
		}

		.list .back-link {
			margin-top: 0;
		}

		.statement {
			margin-top: 0;
			padding-top: 17rem; /* 272, v2/14's nothing-yet state: no token */
		}

		.statement h2 {
			max-width: 30rem; /* 480: no token */
		}

		.statement p {
			max-width: 26.25rem; /* 420: no token */
		}

		.action :global(.btn) {
			width: 16.25rem; /* 260, Start's: no token */
		}
	}
</style>
