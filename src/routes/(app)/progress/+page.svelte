<!--
  Progress (Instrument v2, spec v2/14c to v2/14g). The home is one sentence, one chart and the
  list of views (ProgressScreen, ProgressList), each built on the server (screens/home.ts) and read
  by the route's layout (+layout.server.ts). Every view is a screen in the same shape
  (ProgressScreen, from screens/*.ts): Strength, Running, Muay Thai, Training load, Consistency and
  Recovery, one component, so a view or period switch keeps it and swaps its data. The top line
  (PeriodLine) is the period as one quiet line, which opens the period sheet (PeriodSheet, fetched
  on intent, as Train's More); on a view the way back to the home is at its start. While another
  period loads, the screen holds its frame, dimmed and busy. A failed load is the "Your progress
  didn’t load" state with Try again, never the error page. Offline the line says what is still
  shown, and a period or view switch is cancelled with the numbers left as they are.

  At a desk (8): one DOM at every width, laid out from 1024 px in CSS alone. With history the list
  (the title, the subline, the views and Look back) is the column at the left, at Profile's
  measure, and the home's lead or the view picked is the column beside it, behind a hairline; the
  layout's read keeps the list while a view is picked, which reruns the page's load alone. Below
  1024 px a view's list and the subline are not drawn and the title is for a screen reader alone.
  The home in a state (nothing yet, the first week, an empty period), a failed home and a view
  without its list are one readable column.

  The home is read again after a navigation inside Progress when home-read.ts says so: back on the
  home from a view, after its read failed, or when the view is read on another day than the list.
  The old home shows meanwhile; a failed one waits for the new read instead of saying it failed.
  Each view has its own title ('Strength · Progress'), which SvelteKit announces on a switch.

  Body weight (v2/18c) is a view like the others, with its own rows (the `body` snippet: the two
  newest weigh-ins as FigureRows' button rows, v2/18e, then ListRows under their own hairline:
  Earlier entries, leading to Weigh-ins, /progress/weight, and Set a goal or What next, v2/18f,
  each row's props built on the server) and no period on a phone (PeriodLine `periodAt="desk"`:
  the period is the list's line at a desk, and changes on the home). Its screen fills the window
  above the tab bar, so what stands at its foot (the one button, from v2/18d; nothing yet, v2/18c)
  is at the foot of a phone. The button opens the log sheet (WeightSheet, v2/18d), a weigh-in the
  same sheet to change or delete it (v2/18e), and Goal, Set a goal and What next the same sheet at
  the goal (v2/18f), fetched on intent as the period sheet is and never in the page's own
  JavaScript: the buttons and the hook that fetches it are all this page adds to the 62 KB it may
  ship (which is why the entries are FigureRows' rows, not WeightRows', which Weigh-ins draws, and
  why Goal is one button that CSS places at the end of the phone's top line and of the desk
  column's name line, not one in each). A sheet whose code cannot load says so above the button.
-->
<script lang="ts">
	import { onMount, type ComponentProps } from 'svelte';
	import {
		afterNavigate,
		beforeNavigate,
		invalidate,
		invalidateAll,
		refreshAll,
		replaceState
	} from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { isStale } from '../today/freshness';
	import { LazySheet } from '../train/lazy-sheet.svelte.ts';
	import type { PageProps } from './$types';
	import FigureRows from './FigureRows.svelte';
	import { HOME_READ, readHomeAgain } from './home-read';
	import type PeriodSheetType from './PeriodSheet.svelte';
	import { DEFAULT_VIEW, progressQuery, progressTitle } from './params';
	import PeriodLine from './PeriodLine.svelte';
	import ProgressList from './ProgressList.svelte';
	import ProgressScreen from './ProgressScreen.svelte';
	import ReviewReady from './ReviewReady.svelte';
	import type { WeightMode } from './screen.ts';
	import type WeightSheetType from './WeightSheet.svelte';

	let { data }: PageProps = $props();

	let offline = $state(false);
	let retrying = $state(false);
	/** The top line: it opens the sheet, and takes the focus back from it when its button is gone. */
	let line = $state.raw<ReturnType<typeof PeriodLine>>();

	/** The home: the layout's read (+layout.server.ts), null when it failed. */
	const home = $derived(data.home ?? null);
	/**
	 * The home is being read again after a navigation (home-read.ts). Set before the navigation
	 * lands, so a home that failed waits for the new read instead of saying it did not load.
	 */
	let readingHome = $state(false);
	/** The home's own read has not come back yet: its column is empty, and busy. */
	const waiting = $derived(data.view === DEFAULT_VIEW && home === null && readingHome);
	/** The page did not load: on the home the layout's read, on a view the page's. */
	const failed = $derived(data.view === DEFAULT_VIEW ? home === null && !waiting : data.failed);
	/**
	 * A finished block's review, the whole screen once (v2/17h, ReviewReady): on the home, never
	 * beside a view. The layout's read has dropped it once this device has dealt with it.
	 */
	const ready = $derived(data.view === DEFAULT_VIEW ? (home?.ready ?? null) : null);
	/**
	 * The list beside the screen at a desk: the home has history to list (8.1). The home in a state
	 * stands in for the views, and a view whose list did not load stands alone, each one column, as
	 * does the review to read.
	 */
	const split = $derived(home !== null && home.screen.state === null && ready === null);
	/** The stage the page's data is in: the home's, or the view's (its markup says it too). */
	const stage = $derived(
		failed ? undefined : data.view === DEFAULT_VIEW ? home?.screen.stage : data.screen?.stage
	);

	/** Another period on its way to this screen: the frame holds, dimmed, inert and busy. */
	const busy = $derived(
		navigating.to?.url.pathname === page.url.pathname &&
			parsePeriod(navigating.to.url.searchParams.get('period')) !== data.period
	);

	/**
	 * The period sheet, code-split with the BottomSheet it opens in and fetched on intent
	 * (lazy-sheet.svelte.ts). Left out of the server build, which never renders it: SvelteKit links
	 * into a page the CSS of every dynamic import its server build can reach (check-budgets.ts).
	 */
	const sheet = new LazySheet<ComponentProps<typeof PeriodSheetType>>(
		() =>
			import.meta.env.SSR
				? Promise.reject(new Error('client only'))
				: import('./PeriodSheet.svelte'),
		'period'
	);

	/**
	 * The weight sheet, the same way (WeightSheet, v2/18d and 18e): to log, or to change a weigh-in.
	 * Its code is fetched on intent, not shipped here.
	 */
	const logSheet = new LazySheet<ComponentProps<typeof WeightSheetType>>(
		() =>
			import.meta.env.SSR
				? Promise.reject(new Error('client only'))
				: import('./WeightSheet.svelte'),
		'weight'
	);

	/** A finger or a pointer went down on what opens it: its code can start on its way. */
	const prefetchWeight = logSheet.prefetch;

	let mode = $state.raw<WeightMode>({ kind: 'log' });

	/** What a sheet whose code did not load was to open, by its mode. */
	const OPENS = { log: 'the log', edit: 'that weigh-in', goal: 'your goal' };

	/**
	 * The weight sheet, for what was pressed: Log, an entry (the rows are the first of `recent`, in
	 * order), Goal, or Set a goal and What next (`hold`: at today's trend, v2/18f).
	 */
	function openWeight(next: WeightMode) {
		mode = next;
		logSheet.show();
	}

	/** The way back from a view to the home over the period; the home has none (PeriodLine). */
	const back = $derived(
		data.view === DEFAULT_VIEW
			? null
			: {
					href: `${resolve('/(app)/progress')}${progressQuery({ view: DEFAULT_VIEW, period: data.period })}`,
					label: 'Progress'
				}
	);
	/** What the period links keep before their period: the view, on a view. */
	const keep = $derived(data.view === DEFAULT_VIEW ? '' : `view=${data.view}&`);

	/** Later's action: this period's home, so it comes back to it (the `later` action, +page.server.ts). */
	const later = $derived.by(() => {
		const query = progressQuery({ view: DEFAULT_VIEW, period: data.period });
		return `${query ? `${query}&` : '?'}/later`;
	});

	/** This screen's own address: the view and period shown, nothing else. */
	const here = $derived(
		`${resolve('/(app)/progress')}${progressQuery({ view: data.view, period: data.period })}`
	);

	onMount(() => {
		if (!navigator.onLine) offline = true;
		// The sheet asked for on arrival: a Try again whose code failed again reloads Progress with
		// ?tool=period (lazy-sheet.svelte.ts), and the sheet opens once its code has arrived.
		if (page.url.searchParams.get('tool') === 'period' && !offline) line?.open();
		if (page.url.searchParams.get('tool') === 'weight' && data.screen?.weight) logSheet.show();
		return () => {
			sheet.leave();
			logSheet.leave();
		};
	});

	/**
	 * The sheet has closed and given the focus back. When the button it opened from is gone (the
	 * line went to words offline while it was open, or came back as a new button with the
	 * connection), the line's current control takes the focus.
	 */
	function sheetClosed() {
		line?.focusLine();
	}

	/**
	 * The sheet closed, or a period picked in it: an arrival's ?tool=period goes from this entry, so
	 * Back lands on the screen, not on a request for the sheet. A pick calls this from the link's
	 * own click handler, before SvelteKit's starts the navigation; the entry is rewritten once the
	 * route is matched, before the navigation has the period's data and pushes its own entry.
	 */
	function closeSheet() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- `here` is resolved above
		if (page.url.searchParams.has('tool')) replaceState(here, {});
	}

	// A view or period switch made offline would fail to load: keep the frame and the numbers.
	// Otherwise, a navigation that will read the home again says so before it lands (the day of the
	// view it lands on is not known yet, and a home that failed only shows on the home).
	beforeNavigate(({ from, to, cancel, complete }) => {
		if (to?.url.pathname === page.url.pathname && !navigator.onLine) {
			cancel();
			offline = true;
			return;
		}
		readingHome = readHomeAgain({ from, to, homeDay: data.homeDay ?? null, viewDay: null });
		// Cancelled or overtaken: nothing is read.
		complete.catch(() => (readingHome = false));
	});

	// Landed: read the home again when home-read.ts says so, now with the view's day known. Never
	// offline, where the read would fail to the error page.
	afterNavigate(({ from, to }) => {
		// The log sheet's request outlives its view: Back from Body weight and Forward again must not
		// bring it up by itself.
		if (!data.screen?.weight) logSheet.open = false;
		const again = readHomeAgain({
			from,
			to,
			homeDay: data.homeDay ?? null,
			viewDay: data.viewDay ?? null
		});
		if (!again || !navigator.onLine) {
			readingHome = false;
			return;
		}
		readingHome = true;
		void invalidate(HOME_READ).finally(() => (readingHome = false));
	});

	/**
	 * Back in the foreground after a day or the TTL (today/freshness.ts): Body weight reads again,
	 * so the day its sheet logs for, and the rows, are not yesterday's.
	 */
	let loadedAt = new Date();
	$effect.pre(() => {
		void data;
		loadedAt = new Date();
	});
	let refreshing = false;
	async function refreshIfStale() {
		if (document.visibilityState !== 'visible' || refreshing || !data.screen?.weight) return;
		if (!navigator.onLine || !isStale(loadedAt, new Date())) return;
		refreshing = true;
		try {
			await refreshAll();
		} finally {
			refreshing = false;
		}
	}

	async function retry() {
		retrying = true;
		try {
			await invalidateAll();
		} finally {
			retrying = false;
		}
	}
</script>

<!-- Body weight's own rows, drawn in place of a view's rows: the newest weigh-ins, each a button
     that opens its sheet, and under a hairline of its own the way to the rest. -->
{#snippet weightRows()}
	{#if data.screen?.weight}
		<FigureRows
			rows={data.screen.weight.entries}
			onopen={(i) => openWeight({ kind: 'edit', entry: data.screen!.weight!.recent[i]! })}
			onintent={prefetchWeight}
			data-testid="weight-rows"
		/>
		<!-- Earlier entries, a link, and Set a goal or What next, which opens the goal sheet at today's
		     trend (ListRow's link takes no onclick): each row's props built on the server. -->
		{#each data.screen.weight.more as row (row.title)}
			<ListRow
				{...row}
				onpointerdown={prefetchWeight}
				onclick={() => openWeight({ kind: 'goal', hold: true })}
			/>
		{/each}
	{/if}
{/snippet}

<!-- Body weight's foot: the one button, which opens the log sheet. Without JavaScript it opens
     nothing, and says so. -->
{#snippet logFoot()}
	{#if logSheet.failed}
		<div class="sheet-failed">
			<Notice
				tone="danger"
				title="Couldn’t open {OPENS[mode.kind]}"
				data-testid="weight-sheet-failed"
			>
				<Button variant="link" onclick={logSheet.show}>Try again</Button>
			</Notice>
		</div>
	{/if}
	<Button
		size="lg"
		block
		busy={logSheet.busy}
		aria-haspopup="dialog"
		onpointerdown={prefetchWeight}
		onclick={() => openWeight({ kind: 'log' })}
		data-testid="weight-log">{data.screen?.weight?.log}</Button
	>
	<noscript><p class="noscript">Logging a weight needs JavaScript.</p></noscript>
{/snippet}

<svelte:head>
	<title>{progressTitle(data.view)} · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (offline = false)} onoffline={() => (offline = true)} />
<svelte:document onvisibilitychange={refreshIfStale} />

<!-- The sheet first: the root's last child takes the desk's column beside the list (layout.css),
     which a dialog must not. It renders nothing until its code has arrived (a dynamic component
     that is null). -->
<div
	class="progress pc-progress-screen"
	data-layout={split ? 'split' : undefined}
	data-measure={split ? 'profile' : undefined}
	data-testid="progress-screen"
	data-page={data.view === DEFAULT_VIEW ? 'home' : 'view'}
	data-view={data.view}
	data-stage={stage}
	data-ready={ready ? '' : undefined}
>
	<sheet.component
		bind:open={sheet.open}
		period={data.period}
		{keep}
		onclose={closeSheet}
		onclosed={sheetClosed}
	/>
	{#if data.screen?.weight}
		<logSheet.component
			bind:open={logSheet.open}
			weight={data.screen.weight}
			{mode}
			onclose={closeSheet}
			onsaved={(words) => toast.show(words)}
		/>
	{/if}

	{#if ready}
		<h1 class="title">Progress</h1>
		<ReviewReady {ready} action={later} {offline} />
	{:else}
		<header class="head">
			<PeriodLine
				bind:this={line}
				{back}
				period={data.period}
				{keep}
				{offline}
				{sheet}
				periodAt={data.view === 'weight' ? 'desk' : 'always'}
			/>
			<h1 class="title">Progress</h1>
			{#if split && home}<p class="subline" data-testid="progress-subline">
					{home.list.subline}
				</p>{/if}
			<p class="visually-hidden" role="status">{busy ? 'Loading the period…' : ''}</p>
		</header>

		<!-- Its children are the screen's own boxes (display: contents); while another period loads
		     they hold their place, dimmed after a beat, so a fast switch shows nothing. -->
		<div
			class="period-content"
			inert={busy}
			aria-busy={busy || waiting}
			data-testid="period-content"
		>
			{#if data.view !== DEFAULT_VIEW && split && home}
				<ProgressList list={home.list} views current={data.view} />
			{/if}
			<!-- Body weight's Goal, when a goal is set: one button, which CSS puts at the end of a phone's
			     top line and at the top of the view's column beside the list, so the focus meets it
			     after the way back, or after the list at a desk (v2/18f). -->
			{#if data.screen?.weight?.goalName}
				<button
					type="button"
					class="goal"
					aria-haspopup="dialog"
					aria-label={data.screen.weight.goalName}
					onpointerdown={prefetchWeight}
					onclick={() => openWeight({ kind: 'goal' })}
					data-testid="weight-goal-link">Goal</button
				>
			{/if}
			{#if failed}
				<section class="failed" data-testid="progress-failed">
					<h2 class="statement">Your progress didn’t load</h2>
					<p class="lead">Your training is safe. Try again in a moment.</p>
					<Button
						variant="secondary"
						size="lg"
						block
						loading={retrying}
						onclick={retry}
						data-testid="progress-retry"
					>
						Try again
					</Button>
				</section>
			{:else if data.view === DEFAULT_VIEW && home}
				<ProgressScreen screen={home.screen} period={data.period}>
					{#snippet list()}
						<ProgressList list={home.list} views={!home.screen.state} />
					{/snippet}
				</ProgressScreen>
			{:else if data.screen?.weight}
				<!-- No rows (nothing logged yet) draws no list and none of its room. -->
				<ProgressScreen
					screen={data.screen}
					period={data.period}
					body={data.screen.weight.rows.length > 0 ? weightRows : undefined}
					foot={logFoot}
				/>
			{:else if data.screen}
				<ProgressScreen screen={data.screen} period={data.period} />
			{/if}
		</div>
	{/if}
</div>

<style>
	.progress:global(.pc-progress-screen) {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	/* Body weight fills the window above the tab bar, so what stands at its foot is at the foot of a
	   phone (Today's rule); a desk's column is as tall as its content. */
	@media (width < 64rem) {
		.progress[data-view='weight'],
		.progress[data-ready] {
			min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
		}
	}

	/* The page's title: for a screen reader below 1024 px and in one column, as Today's. */
	.title {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.subline {
		display: none;
	}

	/* The children stay the screen's own boxes; the wrapper only carries busy and inert. */
	.period-content {
		display: contents;
	}

	.period-content > :global(*) {
		transition: opacity var(--duration-fast) var(--ease-standard);
	}

	.period-content[aria-busy='true'] > :global(*) {
		opacity: 0.55;
		transition-delay: 150ms;
	}

	.failed {
		display: grid;
		justify-items: start;
		align-content: start;
		gap: var(--space-3);
		padding-top: var(--space-10);
	}

	/* Earlier entries, or Set a goal: the hairline above the first is its own, as the entries' last
	   row has none; between them and after the last, ListRow's own. An answer ("Hold here or a new
	   goal") wraps at the row's end and leaves the name room at 320 px. */
	.progress :global(.body > ul + .row) {
		border-top: 1px solid var(--color-hairline);
	}

	.progress :global(.body > .row .value) {
		max-width: 60%;
		text-align: end;
	}

	/*
	 * Body weight's Goal (v2/18f, spec 3.2 and 7): one button, placed over the screen. On a phone and
	 * in one column it is the top line's end (12 down, 44 tall; 48 down from 1024 px, as the line);
	 * beside the list it is the end of the column's name line ("Body weight", 48 down, 22 tall), its
	 * 44 px target centred on it. Both ends are the root's right edge. The top line keeps its end
	 * clear for the words it says offline.
	 */
	.progress[data-view='weight'] {
		position: relative;
	}

	.progress[data-view='weight']:has(> .period-content > .goal) .head :global(.top) {
		padding-inline-end: var(--space-12);
	}

	.goal {
		position: absolute;
		top: var(--space-3);
		right: 0;
		display: flex;
		align-items: center;
		/* 44 by 44 at the least; the word stays flush with the edge. */
		justify-content: flex-end;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	@media (hover: hover) and (pointer: fine) {
		.goal:hover {
			color: var(--color-text);
		}
	}

	.goal:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/* The notice above the button, and the line under it for a page with no script (3.6). */
	.sheet-failed {
		padding-bottom: var(--space-3);
	}

	.noscript {
		margin: 0;
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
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

	/*
	 * From 1024 px the column starts 48 px down (Today's rule). With history the root is the grid
	 * layout.css draws at Profile's measure (data-layout="split", data-measure="profile"): the list
	 * column holds the top line, the title, the subline, the views and Look back (and on the home How
	 * under them, D16); the lead or the view picked spans every row of the column beside it, its
	 * hairline and its own 56 px drawn by ProgressScreen. No back link: the list is beside the view,
	 * and the rail's Progress is the way home, as from Train's session at a desk.
	 */
	@media (width >= 64rem) {
		.head :global(.top) {
			margin-top: var(--space-12);
		}

		.goal {
			top: var(--space-12);
		}

		/* 11 above the 22 px name line: the target's centre is the line's. */
		[data-layout='split'] .goal {
			top: calc(var(--space-12) - (var(--touch-target) - 1.375rem) / 2);
		}

		.progress[data-layout='split']:global(.pc-progress-screen) {
			display: grid;
			row-gap: 0;
		}

		.progress[data-layout='split'][data-page='home'] {
			grid-template-areas: 'head lead' 'body lead' 'how lead';
			grid-template-rows: auto auto 1fr;
		}

		.progress[data-layout='split'][data-page='view'] {
			grid-template-areas: 'head screen' 'body screen';
			grid-template-rows: auto 1fr;
		}

		.head {
			grid-area: head;
			min-width: 0;
		}

		[data-layout='split'] .head :global(.back-link) {
			display: none;
		}

		[data-layout='split'] .title {
			position: static;
			width: auto;
			height: auto;
			margin: 0;
			padding: var(--space-10) 0 var(--space-2);
			overflow: visible;
			clip: auto;
			white-space: normal;
			font: var(--type-title);
			letter-spacing: var(--tracking-display);
			color: var(--color-text);
		}

		[data-layout='split'] .subline {
			display: block;
			margin: 0;
			padding-bottom: var(--space-8);
			font: var(--type-body);
			color: var(--color-text-secondary);
		}

		/* A view that did not load, in the view's column beside the list. */
		[data-layout='split'] .failed {
			grid-area: screen;
			align-self: stretch;
			padding-top: calc(var(--space-12) + var(--space-10));
			padding-left: var(--space-14);
			border-left: 1px solid var(--color-hairline);
		}
	}
</style>
