<script lang="ts">
	import { invalidateAll, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating } from '$app/state';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import CoachNotice from '#lib/ui/coach/CoachNotice.svelte';
	import LoadingRows from '#lib/ui/coach/LoadingRows.svelte';
	import { openingWords } from '#lib/ui/coach/coach-notices.ts';
	import ProposalsLink from '../[[thread]]/ProposalsLink.svelte';
	import type { ThreadRowView } from '../[[thread]]/words';
	import type { PageData, PageProps } from './$types';

	/**
	 * History (v2/19a, the holding page until v2/20): the conversations the Coach screen no longer
	 * lists, their list and its sheets, moved as they were. v2/20 redraws it.
	 */
	let { data }: PageProps = $props();

	const HOME = resolve('/(app)/coach/[[thread]]', {});
	const HISTORY = resolve('/(app)/coach/history');

	const USAGE = resolve('/(app)/coach/usage');
	/** What the coach knows, a page of Profile's: `?from=history` makes its back link come here. */
	const KNOWS = `${resolve('/(app)/profile/coach')}?from=history`;

	const ready = $derived(data.failed ? null : data);

	/** A conversation opening from this list: the screen is busy until its page renders. */
	const opening = $derived(
		navigating.to?.route.id === '/(app)/coach/[[thread]]' && Boolean(navigating.to.params?.thread)
	);

	/** Usage opening from the About your coach row: the row is busy until its page renders. */
	const openingUsage = $derived(navigating.to?.route.id === '/(app)/coach/usage');

	/** What the coach knows opening from the About your coach row: busy the same way. */
	const openingKnows = $derived(navigating.to?.route.id === '/(app)/profile/coach');

	let retrying = $state(false);
	async function retry() {
		retrying = true;
		await invalidateAll();
		retrying = false;
	}

	// ---- 'Show older' ------------------------------------------------------------------------

	type Older = { rows: ThreadRowView[]; next: string | null };
	/**
	 * Older pages loaded below the first, kept with the first page's conversations: a new first
	 * page (a conversation answered meanwhile), or a conversation renamed, archived or unarchived
	 * (onchanged), starts the list again.
	 */
	let older = $state.raw<{ after: string; pages: Older[] } | null>(null);
	const first = $derived(ready ? ready.threads.map((row) => row.id).join() : '');
	const pages = $derived(ready && older?.after === first ? older.pages : []);
	const rows = $derived(ready ? [ready.threads, ...pages.map((p) => p.rows)].flat() : []);
	const cursor = $derived(ready ? (pages.at(-1) ?? ready).next : null);
	let loadingOlder = $state(false);
	let olderFailed = $state(false);
	/** preloadData keeps its last result per URL, a soft failure too: each attempt is its own. */
	let attempt = 0;

	async function showOlder() {
		if (cursor === null || loadingOlder) return;
		const after = first;
		loadingOlder = true;
		olderFailed = false;
		const result = await preloadData(`${HISTORY}?before=${cursor}&attempt=${++attempt}`).catch(
			() => null
		);
		loadingOlder = false;
		if (first !== after) return; // the list was loaded again meanwhile
		const next = result?.type === 'loaded' ? (result.data as PageData) : null;
		if (next?.failed === false) {
			older = { after, pages: [...pages, { rows: next.threads, next: next.next }] };
		} else olderFailed = true; // offline, a failed request or the load's own failure
	}

	/**
	 * The list's code loads on demand, in the browser only, as the Coach screen's list did: loading
	 * rows hold its place meanwhile, and Retry imports it again. With no conversation the empty
	 * state paints with the page instead, as it always did.
	 */
	let listAttempt = $state(0);
	const never = () => new Promise<never>(() => {});
	const listCode = $derived.by(() => {
		void listAttempt;
		return import.meta.env.SSR ? never() : import('../[[thread]]/ThreadList.svelte');
	});
</script>

<svelte:head>
	<title>History · Coach · Performance Coach</title>
</svelte:head>

{#snippet failed()}
	<CoachNotice kind="load_failed" onretry={retry} {retrying} data-testid="load-failed" />
{/snippet}

{#snippet empty()}
	<section class="recent" aria-labelledby="recent-heading">
		<h2 id="recent-heading" class="eyebrow">Recent conversations</h2>
		<CoachNotice kind="empty" data-testid="coach-empty" />
	</section>
{/snippet}

<div
	class="history"
	data-layout="readable"
	data-testid="history-screen"
	aria-busy={opening || openingUsage || openingKnows ? 'true' : undefined}
>
	<header class="top">
		<a class="back-link" href={HOME} data-testid="coach-back">
			<Icon name="chevron-left" size={16} /> Coach
		</a>
		<a class="new" href={HOME} data-testid="new-chat">New chat</a>
	</header>
	<h1 class="title">History</h1>
	<div class="actions">
		<ProposalsLink />
	</div>
	{#if ready}
		{#await listCode}
			{#if rows.length === 0}
				{@render empty()}
			{:else}
				<LoadingRows label="Loading your conversations…" data-testid="list-loading" />
			{/if}
		{:then code}
			{#if code}<code.default
					{rows}
					more={cursor !== null}
					{loadingOlder}
					{olderFailed}
					onolder={showOlder}
					onchanged={() => (older = null)}
				/>{/if}
		{:catch}
			{#if rows.length === 0}{@render empty()}{/if}
			<CoachNotice kind="chunk_failed" onretry={() => listAttempt++} data-testid="list-failed" />
		{/await}
		<section class="about" aria-labelledby="about-heading" data-testid="history-about">
			<h2 id="about-heading" class="label">About your coach</h2>
			<ListRow
				title="What it knows about you"
				href={KNOWS}
				value={openingKnows ? 'Opening…' : undefined}
				valueTone="muted"
				aria-busy={openingKnows || undefined}
				data-testid="knows-link"
			/>
			<ListRow
				title="Usage"
				href={USAGE}
				value={openingUsage ? 'Opening…' : undefined}
				valueTone="muted"
				aria-busy={openingUsage || undefined}
				data-testid="usage-link"
			/>
		</section>
	{:else}
		{@render failed()}
	{/if}
	{#if opening}
		<p class="opening" role="status" data-testid="coach-loading">{openingWords()}</p>
	{:else if openingUsage}
		<p class="visually-hidden" role="status" data-testid="coach-loading">
			{openingWords('Usage')}
		</p>
	{:else if openingKnows}
		<p class="visually-hidden" role="status" data-testid="coach-loading">
			{openingWords('What it knows about you')}
		</p>
	{/if}
</div>

<style>
	.history {
		display: grid;
		gap: var(--space-5);
		align-content: start;
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 2.75rem;
		padding-top: var(--space-3);
	}

	.back-link {
		margin-top: 0;
	}

	.new {
		display: inline-flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.new:focus-visible,
	.back-link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.new:hover {
			color: var(--color-text);
		}
	}

	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.recent {
		display: grid;
		gap: var(--space-2);
	}

	/* 28 px under the list: the grid's 20 and this. */
	.about {
		padding-top: var(--space-2);
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.opening {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}
</style>
