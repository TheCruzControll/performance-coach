<!--
  A page behind a Progress view (Instrument v2, spec v2/15 4.3): the frame every one shares, and the
  page it draws. v2/15a has How it's worked out (HowPage) and v2/15b a chart as numbers
  (NumbersPage), for every view and the home, v2/15c each Look closer row's page (CloserPage) and
  v2/15e Strength's All lifts, with its search (LiftsPage). The frame is the top line (PeriodLine:
  the way back, then the period as one quiet line that opens the period sheet), the page, and the
  period sheet (PeriodSheet, fetched on intent, as /progress). While
  another period loads the page holds, dimmed and busy; offline the line says what is still shown
  and a period switch is cancelled; a failed read is "Your progress didn’t load" with Try again, as
  Progress's own. The page is one readable column at every width: no list beside it. Each page has
  its own title, which SvelteKit announces. The way back is the browser's Back when the page was
  reached from the address it goes to (a client navigation from the view), so the view comes back
  where the owner left it, the Look closer row in view; the installed app has no Back button. A
  deep link, a new tab, a modified click and no JavaScript follow the link's address as a link does.
  A second tap while Back is on its way is ignored, and an empty page's row back is the same way.
-->
<script lang="ts">
	import { onMount, tick, type ComponentProps } from 'svelte';
	import { afterNavigate, beforeNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import { LazySheet } from '../../../train/lazy-sheet.svelte.ts';
	import type { PageProps } from './$types';
	import { detailHref, periodQuery } from '../../detail';
	import { cameFromBack, detailBack, detailName, detailTitle } from '../../detail-page';
	import CloserPage from '../../CloserPage.svelte';
	import HowPage from '../../HowPage.svelte';
	import LiftsPage from '../../LiftsPage.svelte';
	import NumbersPage from '../../NumbersPage.svelte';
	import type PeriodSheetType from '../../PeriodSheet.svelte';
	import PeriodLine from '../../PeriodLine.svelte';

	let { data }: PageProps = $props();

	let offline = $state(false);
	let retrying = $state(false);
	/** The top line: it opens the sheet, and takes the focus back from it when its button is gone. */
	let line: ReturnType<typeof PeriodLine> | undefined;
	/** The page's box, which holds both ways back (the top line's and an empty page's row): read here, not in PeriodLine. */
	let root: HTMLElement | undefined = $state();
	/** The entry before this one is the way back's address (the view this page was opened from). */
	let fromBack = false;
	/** The browser's Back is on its way: a second tap (or a held Enter) must not step back again. */
	let leaving = false;

	const back = $derived(detailBack(data.view, data.detail, data.period));
	/** The numbers page is named by its rows ('Week by week'); a failed read has no part to name it. */
	const named = $derived(data.part?.detail === 'numbers' ? data.part.numbers?.title : undefined);
	/** This page's own address: the view, the detail and the period shown, nothing else. */
	const here = $derived(
		`${resolve('/(app)/progress/[view]/[detail]', { view: data.view, detail: data.detail })}${periodQuery(data.period)}`
	);

	/** Another period on its way to this page: it holds, dimmed, inert and busy. */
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
				: import('../../PeriodSheet.svelte'),
		'period'
	);

	afterNavigate((navigation) => {
		leaving = false;
		const { from, type } = navigation;
		// A link or a goto pushed this entry on top of `from`, and a Forward one step (delta 1) came
		// from the entry just before it. A Back (or a longer jump) says nothing of the entry before.
		const before =
			type === 'link' ||
			type === 'goto' ||
			(navigation.type === 'popstate' && navigation.delta === 1);
		fromBack = !!from && before && cameFromBack(from.url, back.href);
	});

	/**
	 * The way back, when this page was opened from it: the browser's Back, which keeps the view's
	 * scroll. The top line's link and an empty page's row go the same way.
	 */
	function goBack(event: MouseEvent) {
		if (!(event.target instanceof Element)) return;
		if (!event.target.closest('a.back-link, a[data-testid="detail-empty"]')) return;
		const plain =
			event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
		// A second tap while Back is on its way would step back past the view.
		if (leaving && plain) {
			event.preventDefault();
			return;
		}
		if (!fromBack || !plain || event.defaultPrevented) return;
		event.preventDefault();
		leaving = true;
		history.back();
	}

	$effect(() => {
		const box = root;
		box?.addEventListener('click', goBack);
		return () => box?.removeEventListener('click', goBack);
	});

	onMount(() => {
		if (!navigator.onLine) offline = true;
		// The sheet asked for on arrival: a Try again whose code failed again reloads this page with
		// ?tool=period (lazy-sheet.svelte.ts), and the sheet opens once its code has arrived.
		if (page.url.searchParams.get('tool') === 'period' && !offline) line?.open();
		return () => sheet.leave();
	});

	/** The sheet has closed and given the focus back: the line's current control takes it if it is nowhere. */
	function sheetClosed() {
		line?.focusLine();
	}

	/**
	 * The sheet closed, or a period picked in it: an arrival's ?tool=period goes from this entry, so
	 * Back lands on the page, not on a request for the sheet.
	 */
	function closeSheet() {
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- `here` is resolved above
		if (page.url.searchParams.has('tool')) replaceState(here, {});
	}

	// A period switch made offline would fail to load: keep the page and its numbers.
	beforeNavigate(({ to, cancel }) => {
		if (to?.url.pathname === page.url.pathname && !navigator.onLine) {
			cancel();
			offline = true;
		}
	});

	// All lifts' "Look back over …" rows follow a link to this same page over another period, which
	// replaces the page (it is keyed by its period) and takes the focus with it: it lands on the new
	// page's title, which says what it is, not on the body. A period picked in the sheet is a link
	// too, but the sheet hands the focus back to the period line, so only a focus left nowhere moves.
	afterNavigate(({ type, from, to }) => {
		if (type !== 'link' || from?.url.pathname !== to?.url.pathname) return;
		if (data.part?.detail !== 'lifts') return;
		void tick().then(() => {
			const at = document.activeElement;
			if (at && at !== document.body) return;
			document.querySelector<HTMLElement>('[data-testid="closer-page"] h1')?.focus();
		});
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
	<title>{detailTitle(data.view, data.detail, named, data.failed)} · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (offline = false)} onoffline={() => (offline = true)} />

<div
	class="detail"
	bind:this={root}
	data-testid="progress-detail"
	data-view={data.view}
	data-detail={data.detail}
>
	<sheet.component
		bind:open={sheet.open}
		period={data.period}
		keep=""
		onclose={closeSheet}
		onclosed={sheetClosed}
	/>

	<header class="head">
		<PeriodLine bind:this={line} {back} period={data.period} keep="" {offline} {sheet} />
		<p class="visually-hidden" role="status">{busy ? 'Loading the period…' : ''}</p>
	</header>

	<!-- Its children are the page's own boxes (display: contents); while another period loads they
	     hold their place, dimmed after a beat, so a fast switch shows nothing. -->
	<div class="period-content" inert={busy} aria-busy={busy} data-testid="period-content">
		{#if data.failed}
			<section class="failed" data-testid="progress-failed">
				<h1 class="visually-hidden">{detailName(data.detail)}</h1>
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
		{:else if data.part.detail === 'how'}
			<HowPage how={data.part.how} numbersHref={detailHref(data.view, 'numbers', data.period)} />
		{:else if data.part.detail === 'numbers'}
			<NumbersPage numbers={data.part.numbers} twins={data.part.twins} />
		{:else if data.part.detail === 'lifts'}
			<!-- The search's text is this page's alone: another period starts it empty. -->
			{#key data.period}
				<LiftsPage lifts={data.part.lifts} {back} period={data.period} />
			{/key}
		{:else}
			<CloserPage
				detail={data.part.detail}
				closer={data.part.closer}
				state={data.part.state}
				{back}
				period={data.period}
			/>
		{/if}
	</div>
</div>

<style>
	.detail {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	/* The children stay the page's own boxes; the wrapper only carries busy and inert. */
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
		padding-bottom: var(--space-11);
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

	/* From 1024 px the column starts 48 px down (Today's rule). */
	@media (width >= 64rem) {
		.head :global(.top) {
			margin-top: var(--space-12);
		}
	}
</style>
