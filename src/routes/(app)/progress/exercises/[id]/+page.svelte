<!--
  Progress → one lift (Instrument v2, spec v2/15 9 and 10): is this lift going up? One sentence, its
  chart and its rows (LiftMain), with its records behind them. The lift is one read, worded on the
  server (lift.ts); the page formats nothing. Its four sub-screens are this same page at another
  `?show=`: Records and Sessions (RecordsPage, SessionsPage), How it's worked out and Week by week
  (HowPage and NumbersPage, the views' own). The load reads the id and the period alone, so a
  sub-screen opens with no request and works offline once the lift is loaded.

  - The frame is the views' pages' (PeriodLine, PeriodSheet): the way back, then the period as one
    quiet line that opens the period sheet. Records and Sessions are all-time and draw no period.
  - A period switch is a link: the page holds, dimmed and busy, until the numbers arrive. Offline
    it is cancelled and the line says what is still shown; a client navigation here offline is the
    (app) error boundary's offline state.
  - A failed load is "This lift didn’t load" with Try again, inside the screen; an unknown id is the
    404 page. Every screen has its own title (lift-page.ts), and the failed one the h1 it is titled by.
    Try again takes the focus back when it fails again, and gives it to the h1 when it works.
-->
<script lang="ts">
	import { onMount, tick, type ComponentProps } from 'svelte';
	import { beforeNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { parsePeriod } from '#lib/domain/analytics/period-names.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import { LazySheet } from '../../../train/lazy-sheet.svelte.ts';
	import HowPage from '../../HowPage.svelte';
	import NumbersPage from '../../NumbersPage.svelte';
	import PeriodLine from '../../PeriodLine.svelte';
	import type PeriodSheetType from '../../PeriodSheet.svelte';
	import type { PageProps } from './$types';
	import {
		followsPeriod,
		liftBack,
		liftHref,
		liftKeep,
		liftTitle,
		parseFrom,
		parseShow,
		type LiftAt
	} from './lift-page.ts';
	import LiftMain from './LiftMain.svelte';
	import RecordsPage from './RecordsPage.svelte';
	import SessionsPage from './SessionsPage.svelte';

	let { data }: PageProps = $props();

	let offline = $state(false);
	let retrying = $state(false);
	/** The top line: it opens the sheet, and takes the focus back from it when its button is gone. */
	let line: ReturnType<typeof PeriodLine> | undefined;
	let detail: HTMLElement | undefined = $state();
	/** The failed state's box, where Try again takes the focus back to after it fails again. */
	let failedBox: HTMLElement | undefined = $state();

	const lift = $derived(data.failed ? null : data.lift);
	/** The screen `?show=` names; a lift that did not load has the one screen. */
	const show = $derived(data.failed ? null : parseShow(page.url.searchParams.get('show')));
	/** The lift, its period and where it was opened from: what every link on the page is built from. */
	const at = $derived<LiftAt>({
		id: lift?.id ?? page.params.id ?? '',
		period: data.period,
		from: parseFrom(page.url.searchParams.get('from'))
	});
	const back = $derived(liftBack(at, show, lift?.name ?? '', lift?.records.kind === 'some'));
	/** This page's own address, for dropping an arrival's `?tool=period`. */
	const here = $derived(liftHref(at, show));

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
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- `here` is built by liftHref
		if (page.url.searchParams.has('tool')) replaceState(here, {});
	}

	// A period switch made offline would fail to load: keep the page and its numbers. A sub-screen is
	// the page at another `?show=`, which needs no request, so it still opens.
	beforeNavigate(({ to, cancel }) => {
		if (
			to?.url.pathname === page.url.pathname &&
			parsePeriod(to.url.searchParams.get('period')) !== data.period &&
			!navigator.onLine
		) {
			cancel();
			offline = true;
		}
	});

	/**
	 * Try again: the button stays enabled while it works (`busy`), so the focus stays on it. When the
	 * lift loads, the box it was in is gone: the h1 takes the focus. When it fails again the button
	 * is still there, and takes the focus if it lost it.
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
		if (data.failed) {
			if (failedBox?.contains(document.activeElement) !== true)
				failedBox?.querySelector('button')?.focus({ preventScroll: true });
		} else {
			// Whatever screen the address names, its h1 takes the focus: Records, How and the others
			// draw theirs unfocusable, so it is made focusable here.
			const title = detail?.querySelector('h1');
			if (title) {
				if (!title.hasAttribute('tabindex')) title.tabIndex = -1;
				title.focus({ preventScroll: true });
			}
		}
	}
</script>

<svelte:head>
	<title>{liftTitle(lift, show)} · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (offline = false)} onoffline={() => (offline = true)} />

<div
	bind:this={detail}
	class="detail"
	data-testid="exercise-detail"
	data-state={lift?.state ?? 'failed'}
	data-show={show ?? 'main'}
>
	<sheet.component
		bind:open={sheet.open}
		period={data.period}
		keep={liftKeep(at.from, show)}
		onclose={closeSheet}
		onclosed={sheetClosed}
	/>

	<header class="head">
		<PeriodLine
			bind:this={line}
			{back}
			period={followsPeriod(show) ? data.period : null}
			keep={liftKeep(at.from, show)}
			{offline}
			{sheet}
		/>
		<p class="visually-hidden" role="status">{busy ? 'Loading the period…' : ''}</p>
	</header>

	<!-- Its children are the page's own boxes (display: contents); while another period loads they
	     hold their place, dimmed after a beat, so a fast switch shows nothing. -->
	<div class="period-content" inert={busy} aria-busy={busy} data-testid="period-content">
		{#if !lift}
			<section bind:this={failedBox} class="failed" data-testid="exercise-failed">
				<h1 class="visually-hidden">Exercise</h1>
				<!-- It replaced a Notice, which was an alert: a screen reader is told when the lift fails. -->
				<div class="said" role="alert">
					<h2 class="statement">This lift didn’t load</h2>
					<p class="lead">Your training is safe. Try again in a moment.</p>
				</div>
				<Button
					variant="secondary"
					size="lg"
					block
					busy={retrying}
					onclick={retry}
					data-testid="progress-retry"
				>
					Try again
				</Button>
			</section>
		{:else if show === 'records'}
			<RecordsPage records={lift.records} sessionsHref={liftHref(at, 'sessions')} />
		{:else if show === 'sessions'}
			<SessionsPage sessions={lift.sessions} />
		{:else if show === 'how'}
			<HowPage how={lift.how} numbersHref={liftHref(at, 'numbers')} />
		{:else if show === 'numbers'}
			<NumbersPage numbers={lift.numbers} twins={lift.numbers.twin ? [lift.numbers.twin] : []} />
		{:else}
			<LiftMain
				{lift}
				recordsHref={lift.records.kind === 'some' ? liftHref(at, 'records') : null}
				sessionsHref={lift.records.kind !== 'some' && lift.sessions.kind === 'some'
					? liftHref(at, 'sessions')
					: null}
				longerHref={lift.state === 'empty' ? liftHref({ ...at, period: lift.longer.period }) : null}
				howHref={liftHref(at, 'how')}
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

	.said {
		display: grid;
		gap: var(--space-3);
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
