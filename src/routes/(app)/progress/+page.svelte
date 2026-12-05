<!--
  Progress (Instrument v2, spec v2/14c, v2/14d). The home is one sentence, one chart and the list
  of views (ProgressScreen, ProgressList), each built on the server (screens/home.ts). A view keeps
  its own markup under the top line until v2/14e and v2/14f. The top line (PeriodLine) is the
  period as one quiet line, which opens the period sheet (PeriodSheet, fetched on intent, as
  Train's More); on a view the way back to the home is at its start. While another period loads,
  the screen holds its frame, dimmed and busy. A failed load is the "Your progress didn’t load"
  state with Try again, never the error page. Offline the line says what is still shown, and a
  period or view switch is cancelled with the numbers left as they are.
-->
<script lang="ts">
	import { onMount, type ComponentProps } from 'svelte';
	import { beforeNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { LazySheet } from '../train/lazy-sheet.svelte.ts';
	import type { PageProps } from './$types';
	import type PeriodSheetType from './PeriodSheet.svelte';
	import type { ViewComponent } from './screen.ts';
	import { DEFAULT_VIEW, progressQuery } from './params';
	import PeriodLine from './PeriodLine.svelte';
	import ProgressList from './ProgressList.svelte';
	import ProgressScreen from './ProgressScreen.svelte';

	let { data }: PageProps = $props();

	let offline = $state(false);
	let retrying = $state(false);
	/** The top line: it opens the sheet, and takes the focus back from it offline. */
	let line: ReturnType<typeof PeriodLine> | undefined;

	/** The stage the page's data is in: the home's, or the view's (its markup says it too). */
	function stageOf(d: PageProps['data']): string | undefined {
		if (d.failed) return undefined;
		switch (d.view) {
			case 'overview':
				return d.home.screen.stage;
			case 'strength':
				return d.strength.stage;
			case 'running':
				return d.running.stage;
			case 'general':
				return d.general.stage;
		}
	}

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

	/** This screen's own address: the view and period shown, nothing else. */
	const here = $derived(
		`${resolve('/(app)/progress')}${progressQuery({ view: data.view, period: data.period })}`
	);

	onMount(() => {
		if (!navigator.onLine) offline = true;
		// The sheet asked for on arrival: a Try again whose code failed again reloads Progress with
		// ?tool=period (lazy-sheet.svelte.ts), and the sheet opens once its code has arrived.
		if (page.url.searchParams.get('tool') === 'period' && !offline) line?.open();
		return () => sheet.leave();
	});

	// The sheet closed with the line gone to words (offline, a pick in it cancelled or the
	// connection lost while it was open): BottomSheet's return finds the button it opened from gone,
	// so the words take the focus. Its dialog is there from the moment its code has arrived.
	$effect(() => {
		if (!sheet.component) return;
		const dialog = document.querySelector('[data-testid="period-sheet"]');
		const closed = () => {
			if (offline) line?.focusOffline();
		};
		dialog?.addEventListener('close', closed);
		return () => dialog?.removeEventListener('close', closed);
	});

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
	beforeNavigate(({ to, cancel }) => {
		if (to?.url.pathname !== page.url.pathname || navigator.onLine) return;
		cancel();
		offline = true;
	});

	async function retry() {
		retrying = true;
		try {
			await invalidateAll();
		} finally {
			retrying = false;
		}
	}
</script>

<svelte:head>
	<title>Progress · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (offline = false)} onoffline={() => (offline = true)} />

<!-- The home is the readable column until v2/14g. A view keeps its markup and so its width: wide
     from 1024 px (docs/design-system.md, Responsive layout), which its tiles and sections need to
     sit side by side. -->
<div
	class="progress pc-progress-screen"
	data-layout={data.view === DEFAULT_VIEW ? undefined : 'wide'}
	data-testid="progress-screen"
	data-page={data.view === 'overview' ? 'home' : 'view'}
	data-view={data.view}
	data-stage={stageOf(data)}
>
	<header class="head">
		<PeriodLine bind:this={line} view={data.view} period={data.period} {offline} {sheet} />
		<h1 class="visually-hidden">Progress</h1>
		<p class="visually-hidden" role="status">{busy ? 'Loading the period…' : ''}</p>
	</header>

	<!-- Its children are the screen's own boxes (display: contents); while another period loads
	     they hold their place, dimmed after a beat, so a fast switch shows nothing. -->
	<div class="period-content" inert={busy} aria-busy={busy} data-testid="period-content">
		{#if data.failed}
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
		{:else if data.view === 'overview'}
			<ProgressScreen screen={data.home.screen}>
				{#snippet list()}
					<ProgressList list={data.home.list} views={!data.home.screen.state} />
				{/snippet}
			</ProgressScreen>
		{:else}
			{@const View = data.View as unknown as ViewComponent | null}
			<div class="history">
				<ListRow
					title="Workout history"
					icon="clock"
					href={resolve('/(app)/progress/workouts/[[id]]', {})}
					data-testid="workout-history-row"
				/>
				<ListRow
					title="Reviews"
					icon="sparkle"
					href={resolve('/(app)/progress/reviews/[[key]]', {})}
					data-testid="reviews-row"
				/>
			</div>
			{#if View}
				{#if data.view === 'strength'}
					<View strength={data.strength} served={data.served} />
				{:else if data.view === 'running'}
					<View running={data.running} served={data.served} />
				{:else if data.view === 'general'}
					<View general={data.general} served={data.served} />
				{/if}
			{/if}
		{/if}
	</div>

	<!-- Renders nothing until its code has arrived (a dynamic component that is null). -->
	<sheet.component
		bind:open={sheet.open}
		period={data.period}
		keep={data.view === DEFAULT_VIEW ? '' : `view=${data.view}&`}
		onclose={closeSheet}
	/>
</div>

<style>
	.progress:global(.pc-progress-screen) {
		display: flex;
		flex-direction: column;
		min-width: 0;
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

	.history {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-5);
	}

	.failed {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
		padding-top: var(--space-10);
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
</style>
