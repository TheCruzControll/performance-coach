<!--
  Archived conversations (v2/20e, section 4.5): a page, not a sheet. Each archived conversation is
  one row, newest archived first: its name and the day it was archived. A row opens the
  conversation, read-only, where Bring it back returns it to History; there is no action on the
  row. 'Show older' pages them in 20 at a time, and with none the lead says 'Nothing archived yet'.
  Every word is composed in the load (archived.server.ts). A load that failed is the shared failed
  statement with Try again.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll, preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { CONVERSATION_FAILED } from '#lib/ui/coach/coach-notices.ts';
	import type { ArchivedRowView } from './archived.server';
	import type { PageData, PageProps } from './$types';

	let { data }: PageProps = $props();

	const HISTORY = resolve('/(app)/coach/history');
	const ARCHIVED = resolve('/(app)/coach/history/archived');

	const ready = $derived(data.failed ? null : data);

	// ---- 'Show older' ------------------------------------------------------------------------

	type Older = { threads: ArchivedRowView[]; next: string | null };
	/**
	 * Older pages loaded below the first, kept with the first page's conversations: a new first
	 * page (one brought back meanwhile) starts the list again.
	 */
	let older = $state.raw<{ after: string; pages: Older[] } | null>(null);
	const first = $derived(ready ? ready.threads.map((row) => row.id).join() : '');
	const pages = $derived(ready && older?.after === first ? older.pages : []);
	const rows = $derived.by(() => {
		if (!ready) return [];
		// A conversation is listed once, even if a page overlapped the one before it.
		const seen: Record<string, true> = {};
		return [ready.threads, ...pages.map((p) => p.threads)]
			.flat()
			.filter((row) => !seen[row.id] && (seen[row.id] = true));
	});
	const cursor = $derived(ready ? (pages.at(-1) ?? ready).next : null);
	let loadingOlder = $state(false);
	let olderFailed = $state(false);
	/** What the last 'Show older' loaded, said in the status line once it has. */
	let status = $state('');
	/** The rows, and the heading: where focus goes when the control it was on is gone. */
	let items: HTMLElement[] = $state([]);
	let heading = $state<HTMLElement>();
	/** preloadData keeps its last result per URL, a soft failure too: each attempt is its own. */
	let attempt = 0;

	async function showOlder() {
		if (cursor === null || loadingOlder) return;
		const after = first;
		// Where focus is as the load starts: the last page moves it only if it is still there.
		const focused = document.activeElement;
		loadingOlder = true;
		olderFailed = false;
		status = '';
		const result = await preloadData(`${ARCHIVED}?before=${cursor}&attempt=${++attempt}`).catch(
			() => null
		);
		loadingOlder = false;
		if (first !== after) return; // the list was loaded again meanwhile
		const next = result?.type === 'loaded' ? (result.data as PageData) : null;
		if (next?.failed === false) {
			const shown = rows.length;
			older = { after, pages: [...pages, { threads: next.threads, next: next.next }] };
			const added = rows.slice(shown).length;
			if (added) status = `${added} older ${added === 1 ? 'conversation' : 'conversations'} shown`;
			// The last page takes its button away, and focus with it: it goes to the first new row,
			// unless the owner moved it elsewhere while the page loaded (an interrupted focus stays).
			if (next.next === null) {
				await tick();
				const now = document.activeElement;
				if (now === focused || now === document.body || now === null)
					(items[shown]?.querySelector('a') ?? heading)?.focus();
			}
		} else olderFailed = true; // offline, a failed request or the load's own failure
	}

	// ---- The failed statement ----------------------------------------------------------------

	let retrying = $state(false);
	/** Counts the attempts that failed again: each says its statement afresh, so it is announced. */
	let failedAgain = $state(0);
	let failure = $state<HTMLElement>();
	async function retry() {
		retrying = true;
		await invalidateAll();
		await tick();
		retrying = false;
		if (failure?.isConnected) failedAgain += 1;
		else heading?.focus(); // loaded: the statement is gone, and focus goes to the page's heading
	}
</script>

<svelte:head>
	<title>Archived · Coach · Performance Coach</title>
</svelte:head>

{#if !ready}
	<div class="failure" data-layout="readable" data-testid="archived-screen">
		<a class="back-link" href={HISTORY} data-testid="back-to-history">
			<Icon name="chevron-left" size={16} /> History
		</a>
		<section class="failed" role="alert" bind:this={failure} data-testid="archived-failed">
			{#key failedAgain}
				<h1 class="statement">Your archived conversations didn’t load</h1>
				<p class="body">{CONVERSATION_FAILED.body}</p>
			{/key}
			<div class="again">
				<Button variant="secondary" size="lg" block loading={retrying} onclick={retry}
					>Try again</Button
				>
			</div>
		</section>
	</div>
{:else}
	<div class="archived" data-layout="readable" data-testid="archived-screen">
		<a class="back-link" href={HISTORY} data-testid="back-to-history">
			<Icon name="chevron-left" size={16} /> History
		</a>
		<header class="head">
			<h1 class="title" tabindex="-1" bind:this={heading}>Archived</h1>
			{#if rows.length === 0}
				<p class="lead" data-testid="archived-empty">Nothing archived yet</p>
			{:else}
				<p class="lead">Kept to read. Open one to bring it back.</p>
			{/if}
		</header>
		{#if rows.length > 0}
			<ol class="rows">
				{#each rows as row, i (row.id)}
					<li bind:this={items[i]}>
						<ListRow
							title={row.title}
							value={row.value}
							href={resolve('/(app)/coach/[[thread]]', { thread: row.id })}
							data-testid="archived-row"
						>
							{#snippet trailing()}{/snippet}
						</ListRow>
					</li>
				{/each}
			</ol>
		{/if}
		<p class="visually-hidden" role="status">
			{loadingOlder ? 'Loading older conversations…' : status}
		</p>
		{#if cursor !== null}
			<button
				type="button"
				class="more"
				aria-busy={loadingOlder ? 'true' : undefined}
				onclick={showOlder}
				data-testid="archived-older">Show older</button
			>
		{/if}
		{#if olderFailed}
			<p class="error" role="alert" data-testid="archived-older-failed">
				Couldn’t load your archived conversations.
			</p>
		{/if}
	</div>
{/if}

<style>
	.archived {
		display: grid;
		align-content: start;
		padding-bottom: var(--space-11);
	}

	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.title {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	/* A heading takes focus only from the page (after Try again, or the last Show older). */
	.title:focus {
		outline: none;
	}

	.lead {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		margin: 0;
		padding: var(--space-5) 0 0;
		list-style: none;
	}

	.more {
		min-height: 3.75rem;
		width: 100%;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		font: var(--type-row);
		text-align: start;
		color: var(--color-text-secondary);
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

	/* The failed statement (v2/20, section 4.10): the screen's foot holds it. */
	.failure {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top));
	}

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
</style>
