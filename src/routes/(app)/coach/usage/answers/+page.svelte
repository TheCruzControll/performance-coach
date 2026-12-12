<!--
  Every answer (v2/20, section 4.9): each answer the coach has given as one row, newest first (when
  it started, its model and why it stopped, how long it took or how it ended, what it cost), with
  Show older paging them in 20 at a time, then what they add up to: tokens, the cache, lookups and
  how answers ended, and under Every number the rest (cache writes, model calls, the slowest
  answers, each ending and each tool, the unpriced, and the rates every estimate uses). Every word
  is composed in the load (usage.server.ts). A load that failed is the shared failed statement.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { preloadData } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import UsageFailed from '../UsageFailed.svelte';
	import type { AnswerRowView } from '../usage.server';
	import type { PageData, PageProps } from './$types';

	let { data }: PageProps = $props();

	const USAGE = resolve('/(app)/coach/usage');
	const ANSWERS = resolve('/(app)/coach/usage/answers');

	const ready = $derived(data.failed ? null : data);

	// ---- 'Show older' ------------------------------------------------------------------------

	type Older = { runs: AnswerRowView[]; next: string | null };
	/**
	 * Older pages loaded below the first, kept with the first page's runs: a new first page (an
	 * answer given meanwhile) starts the list again.
	 */
	let older = $state.raw<{ after: string; pages: Older[] } | null>(null);
	const first = $derived(ready ? ready.runs.map((run) => run.id).join() : '');
	const pages = $derived(ready && older?.after === first ? older.pages : []);
	const rows = $derived.by(() => {
		if (!ready) return [];
		// A run is listed once, even if a page overlapped the one before it.
		const seen: Record<string, true> = {};
		return [ready.runs, ...pages.map((p) => p.runs)]
			.flat()
			.filter((run) => !seen[run.id] && (seen[run.id] = true));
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
		const result = await preloadData(`${ANSWERS}?before=${cursor}&attempt=${++attempt}`).catch(
			() => null
		);
		loadingOlder = false;
		if (first !== after) return; // the list was loaded again meanwhile
		const next = result?.type === 'loaded' ? (result.data as PageData) : null;
		if (next?.failed === false) {
			const shown = rows.length;
			older = { after, pages: [...pages, { runs: next.runs, next: next.next }] };
			const added = rows.slice(shown);
			if (added.length) {
				const many = added.length === 1 ? 'answer' : 'answers';
				status = `${added.length} older ${many} shown, the first from ${added[0]!.when}`;
			}
			// The last page takes its button away, and focus with it: it goes to the first new row,
			// unless the owner moved it elsewhere while the page loaded (an interrupted focus stays).
			if (next.next === null) {
				await tick();
				const now = document.activeElement;
				if (now === focused || now === document.body || now === null)
					(items[shown] ?? heading)?.focus();
			}
		} else olderFailed = true; // offline, a failed request or the load's own failure
	}
</script>

<svelte:head>
	<title>Every answer · Coach · Performance Coach</title>
</svelte:head>

{#if !ready}
	<UsageFailed back="usage" screenTestId="answers-screen" onrecovered={() => heading?.focus()} />
{:else}
	<div class="answers" data-layout="readable" data-testid="answers-screen">
		<a class="back-link" href={USAGE} data-testid="back-to-usage">
			<Icon name="chevron-left" size={16} /> Usage
		</a>
		<h1 class="title" tabindex="-1" bind:this={heading}>Every answer</h1>
		{#if rows.length === 0}
			<p class="none" data-testid="answers-empty">No coach runs yet</p>
		{:else}
			<ol class="runs">
				{#each rows as run, i (run.id)}
					<li class="run" tabindex="-1" bind:this={items[i]} data-testid="usage-run">
						<span class="when">
							<span class="time">{run.when}</span>
							<span class="model" data-testid="usage-run-model">{run.model}</span>
						</span>
						<span class="how" data-testid="usage-run-how">{run.how}</span>
						<span class="cost" data-testid="usage-run-cost">{run.cost}</span>
					</li>
				{/each}
			</ol>
		{/if}
		<p class="visually-hidden" role="status">{loadingOlder ? 'Loading older answers…' : status}</p>
		{#if cursor !== null}
			<button
				type="button"
				class="more"
				aria-busy={loadingOlder ? 'true' : undefined}
				onclick={showOlder}
				data-testid="usage-older">Show older</button
			>
		{/if}
		{#if olderFailed}
			<p class="error" role="alert" data-testid="usage-older-failed">
				Couldn’t load older answers.
			</p>
		{/if}

		{#if ready.totals}
			{@const totals = ready.totals}
			<section class="all" aria-labelledby="all-time" data-testid="usage-all-time">
				<h2 id="all-time" class="label">All time</h2>
				<ol class="list">
					<li><ListRow static title="Tokens in and out" value={totals.tokens} /></li>
					<li><ListRow static title="Read from cache" value={totals.cache} /></li>
					<li><ListRow static title="Lookups in your data" value={totals.lookups} /></li>
					<li>
						<ListRow
							static
							title="Finished, stopped, failed"
							value={totals.statuses}
							data-testid="usage-statuses"
						/>
					</li>
				</ol>
			</section>
			<details class="disclosure" data-testid="usage-more">
				<summary>
					<span>Every number</span>
					<span class="turn" aria-hidden="true"><Icon name="chevron-right" size={14} /></span>
				</summary>
				<ol class="list">
					<li>
						<ListRow static title="Cache written" value={totals.more.cacheWritten} />
					</li>
					<li><ListRow static title="Model calls" value={totals.more.modelCalls} /></li>
					<li>
						<ListRow static title="1 in 20 takes longer than" value={totals.more.slowest} />
					</li>
					{#each totals.more.endings as ending (ending.label)}
						<li>
							<ListRow
								static
								title={ending.label}
								value={String(ending.runs)}
								data-testid="usage-status-rows"
							/>
						</li>
					{/each}
					{#each totals.more.tools as tool (tool.name)}
						<li>
							<ListRow
								static
								title={tool.name}
								value={String(tool.calls)}
								data-testid="usage-tools"
							/>
						</li>
					{/each}
					{#if totals.more.unpriced}
						<li>
							<ListRow static title="Not priced" value={totals.more.unpriced} />
						</li>
					{/if}
				</ol>
				<p class="caption">{totals.more.rates}</p>
			</details>
		{/if}
	</div>
{/if}

<style>
	.answers {
		display: grid;
		align-content: start;
		padding-bottom: var(--space-11);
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

	.runs,
	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.runs {
		padding-top: var(--space-5);
	}

	.none {
		padding-top: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* One answer: its time and model, how it went, what it cost. The runs' own hairline is the
	   list's, so the last answer's stays when Show older or the totals follow it. */
	.run {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 3.75rem;
		padding-block: var(--space-3);
		border-bottom: 1px solid var(--color-hairline);
	}

	.when {
		flex: 1;
		display: grid;
		/* One column that can be narrower than its longest word (320 px: 66 px of the row). */
		grid-template-columns: minmax(0, 1fr);
		min-width: 0;
	}

	.time {
		font: var(--type-row);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	/* The first new row takes focus when Show older loads the last page. */
	.run:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	.model {
		font: var(--type-caption);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}

	.how,
	.cost {
		flex: none;
		font: var(--type-secondary);
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}

	.how {
		width: 5.625rem;
		color: var(--color-text-tertiary);
	}

	.cost {
		width: 5.25rem;
		text-align: end;
		color: var(--color-text-secondary);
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

	.more:focus-visible,
	summary:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	/* The summary's hairline is straight, so it has no radius at rest; its ring is round, and the
	   hairline goes while the ring is drawn. */
	.disclosure summary:focus-visible {
		border-bottom-color: transparent;
		border-radius: var(--radius-sm);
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

	.all {
		padding-top: var(--space-5);
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Every number: a 60 px row that opens the rest under it, its chevron turning. */
	.disclosure summary {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		min-height: 3.75rem;
		border-bottom: 1px solid var(--color-hairline);
		font: var(--type-row);
		color: var(--color-text);
		cursor: pointer;
		list-style: none;
	}

	.disclosure summary::-webkit-details-marker {
		display: none;
	}

	.disclosure summary span:first-child {
		flex: 1;
	}

	.turn {
		display: grid;
		color: var(--color-text-tertiary);
		transition: transform var(--duration-fast) ease;
	}

	.disclosure[open] .turn {
		transform: rotate(90deg);
	}

	.caption {
		padding-top: var(--space-3);
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}
</style>
