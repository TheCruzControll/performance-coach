<!--
  @component
  A proposal's page (M5 plan, coach-proposals-inbox; the list itself is History's, v2/20f and
  v2/20g): the proposal at /coach/proposals/<id>. Without an id the route goes to History (the
  load redirects).
  - From 1024 px it is Profile's measure (data-layout="split" data-measure="profile"; Paper, 14 ·
    "Coach, history"): History's list (HistoryList, its title an `h2`, the proposal open beside it
    `aria-current`) at the left and the proposal at the right, behind a hairline, whose title is
    the page's one `h1`. A row of the list opens another proposal in place, keeping the list's
    scroll and the focus. The list's own `‹ Coach` and New chat stay, this page's back links are
    hidden, and when the conversation opened the proposal (`?from=chat`) the list's `‹ Coach` leads
    back to that conversation (the load gives the list its id).
  - Below it a proposal is its own page (Instrument v2, v2/19e), with one back link and no list
    (the list is in the page for the desk, hidden), whose column fills the screen so its Accept
    sits at the foot. Its back link is '‹ Coach', to the conversation, when the conversation
    opened it (`?from=chat`), else '‹ History', to History; it is read from the URL, so the server
    and the browser draw the same one.
  - Opening a proposal keeps the one shown, dimmed and aria-busy, until the next renders. While its
    code loads the pane says `Opening {title}` in one quiet line; a failed load of its code, or of
    the proposal, is the failed statement 'This proposal didn’t load' with Try again, and a list
    that failed to load is 'Your conversations didn’t load' in the list's column (spec 4.10).
-->
<script lang="ts">
	import { tick, type Component } from 'svelte';
	import { afterNavigate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { CONVERSATION_FAILED, openingWords } from '#lib/ui/coach/coach-notices.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import HistoryList from '../../history/HistoryList.svelte';
	import type { InboxDetail } from './inbox.server';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const ROUTE = '/(app)/coach/proposals/[[id]]';
	const COACH = resolve('/(app)/coach/[[thread]]', {});
	const HISTORY = resolve('/(app)/coach/history');

	const detail = $derived(data.state === 'ready' ? data.detail : null);
	/** The conversation opened this proposal (its link adds `?from=chat`). */
	const fromChat = $derived(page.url.searchParams.get('from') === 'chat');
	/** Back to that conversation, when it did; else History. */
	const backToChat = $derived(
		fromChat && detail?.threadId
			? resolve('/(app)/coach/[[thread]]', { thread: detail.threadId })
			: null
	);

	/** The list's `‹ Coach`: the conversation that opened this proposal (`?from=chat`), else the greeting. */
	const listBack = $derived(
		data.history.back === '/coach'
			? COACH
			: resolve('/(app)/coach/[[thread]]', { thread: data.history.back.slice('/coach/'.length) })
	);

	// ---- The failed statements ---------------------------------------------------------------

	/** Which statement's Try again is on its way: the list's or the proposal's. */
	let retrying = $state<'list' | 'proposal' | null>(null);
	/** Counts the attempts that failed again: each says its statement afresh, so it is announced. */
	let listAgain = $state(0);
	let proposalAgain = $state(0);

	const statement = (testId: string) =>
		document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

	/** The list: loaded, focus goes to its heading; failed again, it is said again. */
	async function retryList() {
		if (retrying) return;
		retrying = 'list';
		const before = statement('load-failed');
		try {
			await invalidateAll();
			await tick();
		} finally {
			retrying = null;
		}
		await tick();
		const now = statement('load-failed');
		if (now && now === before) listAgain += 1;
		else document.getElementById('history-title')?.focus();
	}

	/**
	 * The proposal: its code again, or, when its read failed, the page's load. Once the proposal's
	 * code has arrived (it renders after it) focus goes to its title; failed again, the statement
	 * is said again and Try again keeps the focus.
	 */
	async function retryProposal() {
		if (retrying) return;
		retrying = 'proposal';
		const before = statement('detail-failed');
		try {
			if (detail) detailAttempt++;
			else await invalidateAll();
			await tick();
			await detailCode?.catch(() => {});
			await tick();
		} finally {
			retrying = null;
		}
		await tick();
		const title = document.getElementById('proposal-title');
		const now = statement('detail-failed');
		if (title && !now) title.focus();
		else if (now) {
			if (now === before) proposalAgain += 1;
			now.querySelector('button')?.focus();
		}
	}

	// ---- The proposal's code ----------------------------------------------------------------

	/**
	 * Budget lever (M5 plan: ProposalCard, RejectSheet and the decisions load on demand): the
	 * detail's code (Detail.svelte, with the decision client) loads in the browser once a proposal
	 * is open, so the page's initial JavaScript stays small and the route node adds few bytes to
	 * every route's router. One quiet line holds its place meanwhile; a failed import offers Try
	 * again, and failing again while online reloads the page, as Detail.svelte's sheet does.
	 */
	type DetailCode = Component<{ detail: InboxDetail; canAsk: boolean; fromChat: boolean }>;
	const never = () => new Promise<never>(() => {});
	// Kept apart from .catch(): Vite moves `import(…).then(…)` whole into its preloader.
	const loadDetail = (): Promise<{ default: DetailCode }> => import('./Detail.svelte');
	const wantsDetail = $derived(!!detail);
	let detailAttempt = $state(0);
	let detailFailures = 0;
	const detailCode = $derived.by((): Promise<{ default: DetailCode }> | null => {
		void detailAttempt;
		if (!wantsDetail) return null;
		if (import.meta.env.SSR) return never();
		return loadDetail().catch((error: unknown) => {
			// Chromium keeps a failed module fetch for the document's lifetime: start again.
			if (++detailFailures >= 2 && navigator.onLine) location.reload();
			throw error;
		});
	});

	// ---- Opening a proposal ------------------------------------------------------------------

	const opening = $derived(
		navigating.to?.route.id === ROUTE &&
			!!navigating.to.params?.id &&
			navigating.to.params.id !== page.params.id
	);

	// A row keeps focus and scroll on a desktop window. On a phone the list is hidden once a
	// proposal opens (its column has no box): focus moves to the proposal, at the top.
	let list = $state<HTMLElement>();
	afterNavigate(async ({ type }) => {
		if (type !== 'link' || !detail || !list || list.getClientRects().length > 0) return;
		window.scrollTo(0, 0);
		await detailCode?.catch(() => {}); // its heading renders once its code has arrived
		await tick();
		document.getElementById('proposal-title')?.focus();
	});
</script>

<!-- The failed statement (spec 4.10): the words, the shared line under them and Try again. At the
     foot of a phone's screen, at the top of a desk's column. `level` is the heading it is: the
     page's one h1 for the proposal, an h2 for the list beside it. -->
{#snippet failure(
	words: string,
	testId: string,
	level: 1 | 2,
	busy: boolean,
	again: number,
	onretry: () => void
)}
	<section class="failed" role="alert" data-testid={testId}>
		{#key again}
			<svelte:element this={level === 1 ? 'h1' : 'h2'} class="statement">{words}</svelte:element>
			<p class="body">{CONVERSATION_FAILED.body}</p>
		{/key}
		<div class="again">
			<Button variant="secondary" size="lg" block {busy} onclick={onretry}>Try again</Button>
		</div>
	</section>
{/snippet}

<svelte:head>
	<title>{detail ? `${detail.card.title} · Proposals` : 'Proposals'} · Performance Coach</title>
</svelte:head>

<div class="inbox" data-layout="split" data-measure="profile" data-testid="inbox">
	{#if backToChat}
		<a class="back-link" href={backToChat} data-testid="back-to-coach">
			<Icon name="chevron-left" size={16} /> Coach
		</a>
	{:else}
		<a class="back-link" href={HISTORY} data-testid="all-proposals">
			<Icon name="chevron-left" size={16} /> History
		</a>
	{/if}

	<!-- History's list: at a desk only, beside the proposal. -->
	<div class="list" bind:this={list}>
		{#if data.history.failed}
			<a class="back-link" href={listBack} data-testid="coach-back">
				<Icon name="chevron-left" size={16} /> Coach
			</a>
			{@render failure(
				'Your conversations didn’t load',
				'load-failed',
				2,
				retrying === 'list',
				listAgain,
				retryList
			)}
		{:else}
			<HistoryList data={data.history} heading={2} picked={detail?.card.id ?? null} />
		{/if}
	</div>

	<div class="pane" aria-busy={opening ? 'true' : undefined} data-testid="inbox-pane">
		{#if !detail}
			{@render failure(
				'This proposal didn’t load',
				'detail-failed',
				1,
				retrying === 'proposal',
				proposalAgain,
				retryProposal
			)}
		{:else}
			{#await detailCode}
				<p class="opening" role="status" data-testid="detail-loading">
					{openingWords(detail.card.title)}
				</p>
			{:then code}
				{#if code}{#key detail.card.id}<code.default
							{detail}
							canAsk={data.canAsk}
							{fromChat}
						/>{/key}{/if}
			{:catch}
				{@render failure(
					'This proposal didn’t load',
					'detail-failed',
					1,
					retrying === 'proposal',
					proposalAgain,
					retryProposal
				)}
			{/await}
		{/if}
	</div>
</div>

<style>
	/* Below 1024 px an open proposal is a page of its own (the flex column below); from 1024 px
	   the split screen's two columns are Profile's measure (layout.css), the list beside the
	   proposal. No grid rule here: a scoped one would outrank layout.css's columns. */
	.list {
		min-width: 0;
	}

	.pane {
		min-width: 0;
		transition: opacity var(--duration-fast) var(--ease-standard);
	}

	/* Opening another proposal: the one shown dims until the next renders. */
	.pane[aria-busy='true'] {
		opacity: 0.6;
	}

	.back-link {
		-webkit-tap-highlight-color: transparent;
	}

	.back-link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	/* The failed statement (v2/20, section 4.10): a phone's foot holds it. */
	.failed {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
		padding-bottom: var(--space-11);
	}

	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.body {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.again {
		padding-top: var(--space-8);
	}

	/* One quiet line where the proposal will appear: no skeleton. */
	.opening {
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Below 1024 px the list and a proposal are separate screens: the list is not shown, and the
	   proposal is a page of its own, in a column that fills the screen above the tab bar (and the
	   shell's foot), so its Accept sits at the foot. */
	@media (width < 64rem) {
		.list {
			display: none;
		}

		.inbox {
			display: flex;
			flex-direction: column;
			min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-8));
		}

		.pane {
			display: flex;
			flex: 1;
			flex-direction: column;
		}
	}

	@media (width >= 64rem) {
		/* The list says where you are, and the rail is the way out. */
		.inbox > .back-link {
			display: none;
		}

		/* Level with the list: its top line starts 48 px down, and the proposal's title 22 px (the
		   hidden back link's place) and 40 px under that (Paper, 14: the detail pads 48 + 22 + 40). */
		.pane {
			padding-top: calc(var(--space-12) + 1.375rem);
		}

		/* The line's own box starts at the title's top, so it is a margin, not padding. */
		.opening {
			padding-top: 0;
			margin-top: var(--space-10);
		}

		.failed {
			padding-top: var(--space-10);
		}

		.failed {
			margin-top: 0;
			padding-bottom: 0;
		}

		/* The list's failed statement sits under its top line, level with History's (a 44 px link
		   centred on the 22 px line). */
		.list > .back-link {
			margin-top: calc(var(--space-12) - 0.6875rem);
		}
	}
</style>
