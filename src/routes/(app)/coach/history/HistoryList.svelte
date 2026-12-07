<!--
  @component
  History's list (v2/20f, section 4.1; Paper, 8 · Coach "History" and 14 · "Coach, history"): the
  proposals waiting for the owner, their conversations, the proposals they decided, and three rows
  about the coach, as one list under `‹ Coach` and `New chat`. Every word is composed in the load
  (history.server.ts), so the rows cost the page no script.
  - Groups: Waiting for you, Conversations and Past proposals are `h2` labels directly over their
    first row, and a group with nothing is left out; Conversations always shows, saying `No
    conversations yet` when it has none. About your coach always shows: What it knows about you,
    Usage (with today's spend) and Archived conversations, the only rows with a chevron.
  - A row is a link, 60 px, with its day or where it ended at its end. A waiting proposal's title
    is semibold, and a row being opened is busy with `Opening…` for its value and one quiet line
    for screen readers (no skeleton).
  - Show older (a 60 px quiet row, not a button the colour of an action) reads the next page of its
    list without navigating, and keeps focus; a page that failed is one red line, and Show older
    is the retry.
  - A conversation just archived from its own page (page state `justArchived`, which Manage's
    Archive sets) is one line first under Conversations with Undo, which brings it back. A pending
    Undo stays busy until the list has loaded again, and clears the line from the history entry
    too, so a reload or Back does not bring it back; its late answer acts only on this page, and,
    if History was left and opened again meanwhile, loads that list again and clears the line.
  - `heading` is the level of the list's title: 1 on History, where it is the page's heading; 2
    beside a proposal's page (v2/20g), whose own title is the one. `picked` is the proposal open
    beside it: its row is `aria-current="page"` (ListRow's tint), and the proposal rows keep the
    scroll and the focus when they open, so the list stays where it is.
  The page draws the screen around it (the failed statement, the pane beside the list at a desk).
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import { invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { openingWords } from '#lib/ui/coach/coach-notices.ts';
	import { manageThread } from '../[[thread]]/manage';
	import type { HistoryData, HistoryRow } from './history.server';
	import { OlderPages } from './pages.svelte';

	interface Props {
		data: Extract<HistoryData, { failed: false }>;
		/** The level of the title: the page's `h1` on History, an `h2` beside a proposal. */
		heading?: 1 | 2;
		/** The proposal open beside the list, whose row is the one picked. */
		picked?: string | null;
	}

	let { data, heading = 1, picked = null }: Props = $props();

	const HOME = resolve('/(app)/coach/[[thread]]', {});
	const HISTORY = resolve('/(app)/coach/history');
	const USAGE = resolve('/(app)/coach/usage');
	const ARCHIVED = resolve('/(app)/coach/history/archived');
	/** What the coach knows, a page of Profile's: `?from=history` makes its back link come here. */
	const KNOWS = `${resolve('/(app)/profile/coach')}?from=history`;

	/** `‹ Coach`: the conversation History was opened from (`/coach/<id>`), else the greeting. */
	const back = $derived(
		data.back === '/coach'
			? HOME
			: resolve('/(app)/coach/[[thread]]', { thread: data.back.slice('/coach/'.length) })
	);
	const threadHref = (id: string) => resolve('/(app)/coach/[[thread]]', { thread: id });
	const proposalHref = (id: string) => resolve('/(app)/coach/proposals/[[id]]', { id });

	const MORE = (param: 'before' | 'past') => (cursor: string, attempt: number) =>
		`${HISTORY}?${param}=${cursor}&attempt=${attempt}`;

	const threads = new OlderPages<HistoryRow>(
		() => ({ rows: data.threads, next: data.next }),
		MORE('before'),
		(read) => {
			const next = read as HistoryData;
			return !next.failed && next.page === 'threads'
				? { rows: next.threads, next: next.next }
				: null;
		},
		['conversation', 'conversations']
	);
	const past = new OlderPages<HistoryRow>(
		() => ({ rows: data.past, next: data.pastNext }),
		MORE('past'),
		(read) => {
			const next = read as HistoryData;
			return !next.failed && next.page === 'past' ? { rows: next.past, next: next.pastNext } : null;
		},
		['proposal', 'proposals']
	);

	// ---- Opening a row -----------------------------------------------------------------------

	/** The address SvelteKit is navigating to, without its query. */
	const going = $derived(navigating.to?.url.pathname ?? null);
	/** What each row opens, by address, for the quiet line that says what is opening. */
	const titles = $derived.by(() => {
		const known: Record<string, string> = {
			[USAGE]: 'Usage',
			[resolve('/(app)/profile/coach')]: 'What it knows about you',
			[ARCHIVED]: 'Archived conversations'
		};
		for (const row of threads.rows) known[threadHref(row.id)] = row.title;
		for (const row of [...data.waiting, ...past.rows]) known[proposalHref(row.id)] = row.title;
		return known;
	});
	const opening = $derived(going === null ? null : (titles[going] ?? null));

	// ---- Just archived -----------------------------------------------------------------------

	/** The conversation archived from its own page, until it is back in the list. */
	const archivedLine = $derived.by(() => {
		const archived = page.state.justArchived;
		return archived && !threads.rows.some((row) => row.id === archived.id) ? archived : null;
	});
	/** Undo is on its way: busy until the list has loaded again. */
	let undoing = $state(false);
	let undoFailed = $state(false);
	/** This list has gone: a late answer must not act on the page the owner has moved to. */
	let gone = false;
	onMount(() => () => (gone = true));
	let conversations = $state<HTMLElement>();
	let conversationsLabel = $state<HTMLElement>();

	async function undo() {
		// The conversation sent, kept for the answer: the page state is whatever it is by then.
		const target = page.state.justArchived;
		if (!target || undoing) return;
		undoing = true;
		undoFailed = false;
		try {
			const done = await manageThread(target.id, { action: 'unarchive' });
			if (gone) {
				// History was left. If it was opened again meanwhile, its list is the one that changed,
				// and its entry, which may still hold the line, no longer should.
				if (done && page.url.pathname === HISTORY) await reload(target.id);
				return;
			}
			if (!done) {
				undoFailed = true;
				return;
			}
			threads.reset();
			await reload(target.id);
			if (gone) return;
			await tick();
			const row = conversations?.querySelector<HTMLElement>(`a[href="${threadHref(target.id)}"]`);
			(row ?? conversationsLabel)?.focus();
		} finally {
			if (!gone) undoing = false;
		}
	}

	/**
	 * Loads the list again and clears the entry's page state of the line for `id`. Loading again
	 * resets `page.state` without rewriting the history entry, so the line would come back on a
	 * reload or Back (and, with persistState, a reload after Undo).
	 */
	async function reload(id: string) {
		const line = page.state.justArchived?.id === id;
		await invalidateAll();
		if (line && page.url.pathname === HISTORY) replaceState('', {});
	}

	// A line over the list the owner had paged through: its older pages are from before it.
	$effect(() => {
		if (page.state.justArchived) untrack(() => threads.reset());
	});

	// ---- Show older --------------------------------------------------------------------------

	let threadRows = $state<HTMLElement>();
	let pastRows = $state<HTMLElement>();

	/**
	 * Reads the next page of a list. The last page takes the button away, and focus with it: it
	 * goes to the first new row, unless the owner moved it elsewhere while the page loaded.
	 */
	async function older(list: OlderPages<HistoryRow>, rows: HTMLElement | undefined) {
		const focused = document.activeElement;
		const shown = list.rows.length;
		await list.more();
		if (list.cursor !== null || list.rows.length === shown) return;
		await tick();
		const now = document.activeElement;
		if (now === focused || now === document.body || now === null)
			rows?.querySelectorAll<HTMLElement>('a')[shown]?.focus();
	}
</script>

{#snippet plain()}{/snippet}

{#snippet row(item: HistoryRow, href: string, testId: string, strong: boolean)}
	{@const here = going === href}
	{@const proposal = testId === 'inbox-row'}
	<!-- A proposal opens beside the list (a desk) without moving it: its place and focus stay. -->
	<li data-sveltekit-reset={proposal && heading === 2 ? 'false' : undefined}>
		<ListRow
			{strong}
			title={item.title}
			value={here ? 'Opening…' : item.value}
			valueTone={here ? 'muted' : undefined}
			{href}
			trailing={plain}
			aria-current={proposal && item.id === picked ? 'page' : undefined}
			aria-busy={here || undefined}
			data-testid={testId}
		/>
	</li>
{/snippet}

<div class="list-column">
	<header class="top">
		<a class="back-link" href={back} data-testid="coach-back">
			<Icon name="chevron-left" size={16} /> Coach
		</a>
		<a class="new" href={HOME} data-testid="new-chat">New chat</a>
	</header>
	<svelte:element this={heading === 1 ? 'h1' : 'h2'} class="title" id="history-title" tabindex="-1"
		>History</svelte:element
	>

	{#if data.waiting.length > 0}
		<section class="group" aria-labelledby="waiting-label" data-testid="inbox-waiting">
			<h2 id="waiting-label" class="label">Waiting for you</h2>
			<ol class="rows">
				{#each data.waiting as item (item.id)}
					{@render row(item, proposalHref(item.id), 'inbox-row', true)}
				{/each}
			</ol>
		</section>
	{/if}

	<section
		class="group"
		aria-labelledby="conversations-label"
		bind:this={conversations}
		data-testid="history-conversations"
	>
		<h2 id="conversations-label" class="label" tabindex="-1" bind:this={conversationsLabel}>
			Conversations
		</h2>
		{#if archivedLine}
			<div class="line" data-testid="just-archived">
				<span class="words">{archivedLine.title}, archived</span>
				<button
					type="button"
					class="text-link undo"
					aria-busy={undoing || undefined}
					onclick={undo}
					data-testid="archived-undo">Undo</button
				>
			</div>
			{#if undoFailed}
				<p class="error" role="alert" data-testid="undo-failed">
					That didn’t go through. Nothing has changed.
				</p>
			{/if}
		{/if}
		{#if threads.rows.length === 0}
			<p class="none" data-testid="coach-empty">No conversations yet</p>
		{:else}
			<ol class="rows" bind:this={threadRows}>
				{#each threads.rows as item (item.id)}
					{@render row(item, threadHref(item.id), 'thread-row', false)}
				{/each}
			</ol>
		{/if}
		<p class="visually-hidden" role="status">
			{threads.loading ? 'Loading older conversations…' : threads.status}
		</p>
		{#if threads.cursor !== null}
			<button
				type="button"
				class="more"
				aria-busy={threads.loading ? 'true' : undefined}
				onclick={() => older(threads, threadRows)}
				data-testid="show-older">Show older</button
			>
		{/if}
		{#if threads.failed}
			<p class="error" role="alert" data-testid="older-failed">Couldn’t load your conversations.</p>
		{/if}
	</section>

	{#if past.rows.length > 0}
		<section class="group" aria-labelledby="past-label" data-testid="inbox-decided">
			<h2 id="past-label" class="label">Past proposals</h2>
			<ol class="rows" bind:this={pastRows}>
				{#each past.rows as item (item.id)}
					{@render row(item, proposalHref(item.id), 'inbox-row', false)}
				{/each}
			</ol>
			<p class="visually-hidden" role="status">
				{past.loading ? 'Loading older proposals…' : past.status}
			</p>
			{#if past.cursor !== null}
				<button
					type="button"
					class="more"
					aria-busy={past.loading ? 'true' : undefined}
					onclick={() => older(past, pastRows)}
					data-testid="past-older">Show older</button
				>
			{/if}
			{#if past.failed}
				<p class="error" role="alert" data-testid="past-older-failed">
					Couldn’t load your proposals.
				</p>
			{/if}
		</section>
	{/if}

	<section class="group about" aria-labelledby="about-label" data-testid="history-about">
		<h2 id="about-label" class="label">About your coach</h2>
		<ListRow
			title="What it knows about you"
			href={KNOWS}
			value={going === resolve('/(app)/profile/coach') ? 'Opening…' : undefined}
			valueTone="muted"
			aria-busy={going === resolve('/(app)/profile/coach') || undefined}
			data-testid="knows-link"
		/>
		<ListRow
			title="Usage"
			href={USAGE}
			value={going === USAGE ? 'Opening…' : `${data.spentToday} today`}
			valueTone={going === USAGE ? 'muted' : undefined}
			aria-busy={going === USAGE || undefined}
			data-testid="usage-link"
		/>
		<ListRow
			title="Archived conversations"
			href={ARCHIVED}
			value={going === ARCHIVED ? 'Opening…' : undefined}
			valueTone="muted"
			aria-busy={going === ARCHIVED || undefined}
			data-testid="archived-link"
		/>
	</section>

	{#if opening}
		<p class="visually-hidden" role="status" data-testid="coach-loading">
			{openingWords(opening)}
		</p>
	{/if}
</div>

<style>
	.list-column {
		display: grid;
		align-content: start;
		min-width: 0;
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

	/* A heading takes focus only from the page (after Try again), and is not a control. */
	.title:focus {
		outline: none;
	}

	/* Each group 28 px under the one before it, the first 32 under the title. */
	.group {
		padding-top: var(--space-7);
	}

	.title + .group {
		padding-top: var(--space-8);
	}

	.about {
		padding-bottom: var(--space-11);
	}

	/* Directly over the first row: the group's own name, not a label above a heading. */
	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.label:focus {
		outline: none;
	}

	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.none {
		display: flex;
		align-items: center;
		min-height: 3.75rem;
		font: var(--type-row);
		color: var(--color-text-secondary);
	}

	/* A conversation just archived: one line, its hairline under it, Undo at its end. */
	.line {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		min-height: 3.75rem;
		border-bottom: 1px solid var(--color-hairline);
	}

	.words {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: var(--color-text-tertiary);
	}

	/* Undo: 15/22 in the text colour, underlined (.text-link), a 44 px target. */
	.undo {
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		padding: 0;
		border: 0;
		background: transparent;
		font: var(--type-secondary);
		color: var(--color-text);
		cursor: pointer;
	}

	.undo:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/* Show older: a 60 px quiet row, the list's end, so no hairline under it. */
	.more {
		display: block;
		width: 100%;
		min-height: 3.75rem;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		font: var(--type-row);
		text-align: start;
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.more:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.more:hover {
			color: var(--color-text);
		}
	}

	.error {
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* From 1024 px the list sits level with the screen beside it (Profile's measure): 48 px down,
	   its top line 22 px tall (the links keep their 44 px targets, centred on it), and the first
	   group 28 px under the title. */
	@media (width >= 64rem) {
		.list-column {
			padding-top: var(--space-12);
		}

		.top {
			min-height: 0;
			height: 1.375rem;
			padding-top: 0;
		}

		.title + .group {
			padding-top: var(--space-7);
		}
	}
</style>
