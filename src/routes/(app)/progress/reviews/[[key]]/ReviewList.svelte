<!--
  @component
  The reviews as one list of rows (Instrument v2, spec v2/17 section 5): newest first, a written
  review a ListRow (its title, its sessions or 'Ready' at the end, the chevron), the one to read in
  semibold with 'Ready', and the one open beside the list at a desk marked aria-current. There is no
  Create button: reviews write themselves (load.ts), so what is left to write is a row that writes
  when tapped, a form that works without JavaScript too (a block's posts ?/createCycle):

  - 'Not written yet': the due review whose write failed; 'Not reviewed': an older week
  - pending: 'Writing…', aria-busy and disabled, so a second tap posts nothing (the service is
    idempotent under the owner lock as well)
  - not reviewable yet (409): 'Not ready', when it will be, and why
  - failure (500, or the request never answered): 'Try again', and a red line; the next tap resends
  - offline: 'Offline', disabled

  The row is a submit button the size of a ListRow, which draws a button of type "button" only.
-->
<script lang="ts">
	import { applyAction, enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { ReviewRow } from './load';

	/**
	 * Shown when writing is refused because the week is not reviewable yet. The rule is the m6-plan
	 * open question 'early review' (EARLY_REVIEW in services/reviews/weekly.ts): change both, and
	 * the review prompt's copy of these words (NOT_READY in progress/review-prompt.server.ts).
	 */
	const NOT_REVIEWABLE_WORDS =
		'Your review is ready after Sunday, or once every session is done or skipped';
	/** A block's refusal: the rule is cycle-review-service's reviewableBlock (NOT_READY too). */
	const CYCLE_NOT_REVIEWABLE_WORDS =
		'Your cycle review is ready once the block ends, or once its last week is done';

	type Refusal = { weekStartsOn?: string; blockLineage?: string; ready?: string };
	type WriteState = { kind: 'pending' } | { kind: 'failed' } | ({ kind: 'refused' } & Refusal);

	interface Props {
		rows: readonly ReviewRow[];
		/** The review shown beside the list. */
		selected: string | null;
		/** A refusal the server rendered (a form posted without JavaScript). */
		refused?: Refusal | null;
		/** The list's accessible name; the page's title (#reviews-title) names it without. */
		label?: string;
	}

	let { rows, selected, refused = null, label }: Props = $props();

	/**
	 * navigator.onLine and its events, read here rather than through client/connectivity: sharing
	 * that module with the shell would split it into a chunk of its own on every route.
	 */
	let online = $state(true);
	onMount(() => (online = navigator.onLine));

	let list = $state<HTMLOListElement>();
	let states = $state<Record<string, WriteState>>({});
	const refusedHere = (row: ReviewRow) =>
		row.cycle
			? refused?.blockLineage === row.cycle.blockLineage
			: refused?.weekStartsOn === row.weekStartsOn;
	const stateOf = (row: ReviewRow): WriteState | undefined =>
		states[row.key] ?? (refused && refusedHere(row) ? { kind: 'refused', ...refused } : undefined);

	/** What the row says at its end while it is in `state`. */
	const valueOf = (row: ReviewRow, state: WriteState | undefined) => {
		if (!online) return 'Offline';
		if (state?.kind === 'pending') return 'Writing…';
		if (state?.kind === 'failed') return 'Try again';
		if (state?.kind === 'refused') return 'Not ready';
		return row.value ?? '';
	};

	const write =
		(key: string): SubmitFunction =>
		({ cancel }) => {
			if (states[key]?.kind === 'pending' || !online) return cancel();
			states[key] = { kind: 'pending' };
			return async ({ result }) => {
				if (result.type === 'failure' && result.data?.reason === 'not_reviewable')
					states[key] = { kind: 'refused', ready: result.data.ready };
				else if (result.type === 'redirect') {
					await applyAction(result);
					delete states[key];
					// The write row was the focus and is now a link: its navigation reset the focus to the
					// page. At a desk the list stays (a phone shows the review alone, and the page moves
					// the focus to its title), so the written review's row, now the one open, takes it back.
					await tick();
					if (list?.getClientRects().length)
						list.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
				} else states[key] = { kind: 'failed' };
			};
		};
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

<!-- A client navigation here keeps the list where it is (data-sveltekit-reset, read from the row's
     ancestors by SvelteKit). Loading Reviews writes, so a pointer over a row or a touch that starts a
     scroll must not run it: no preload (data-sveltekit-preload-data), only a real navigation. -->
<ol
	bind:this={list}
	class="rows"
	role="list"
	aria-label={label}
	aria-labelledby={label ? undefined : 'reviews-title'}
	data-sveltekit-reset="false"
	data-sveltekit-preload-data="off"
>
	{#each rows as row (row.key)}
		<li data-key={row.key}>
			{#if row.state === 'reviewed'}
				<ListRow
					href={resolve('/(app)/progress/reviews/[[key]]', { key: row.key })}
					title={row.title}
					value={row.value ?? undefined}
					valueTone={row.ready ? undefined : 'muted'}
					strong={row.ready}
					aria-current={row.key === selected ? 'page' : undefined}
					data-testid="review-row"
				/>
			{:else}
				{@const state = stateOf(row)}
				{@const value = valueOf(row, state)}
				<form
					class="write"
					method="POST"
					action={row.cycle ? '?/createCycle' : '?/create'}
					use:enhance={write(row.key)}
					data-state={row.state}
					data-testid="review-create"
				>
					{#if row.cycle}
						<input type="hidden" name="programId" value={row.cycle.programId} />
						<input type="hidden" name="blockLineage" value={row.cycle.blockLineage} />
					{:else}
						<input type="hidden" name="weekStartsOn" value={row.weekStartsOn} />
					{/if}
					<button
						type="submit"
						class="row"
						disabled={!online || state?.kind === 'pending'}
						aria-busy={state?.kind === 'pending' ? 'true' : undefined}
						aria-label="{row.title}, {value}"
					>
						<span class="title">{row.title}</span>
						<span
							class="value"
							data-tone="muted"
							data-testid={online ? undefined : 'create-offline'}>{value}</span
						>
						<span class="chevron"><Icon name="chevron-right" size={14} /></span>
					</button>
					{#if online && state?.kind === 'refused'}
						<p class="line" role="status" data-testid="create-refused">
							{row.cycle ? CYCLE_NOT_REVIEWABLE_WORDS : NOT_REVIEWABLE_WORDS}{state.ready
								? ` · ${state.ready}`
								: ''}
						</p>
					{:else if online && state?.kind === 'failed'}
						<p class="line" data-tone="danger" role="alert" data-testid="create-failed">
							Couldn’t write this review. Your training is safe: try again.
						</p>
					{/if}
				</form>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* A row that writes the review: ListRow's look (60 px, the title over the value at its end, the
	   chevron, the same hover, press and focus), and the hairline under the whole form, so a note
	   under the row sits above it. */
	.write {
		border-bottom: 1px solid var(--color-hairline);
	}

	li:last-child > .write {
		border-bottom-color: transparent;
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem;
		padding: var(--space-2) 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text);
		font: var(--type-row);
		text-align: left;
		cursor: pointer;
	}

	.row:disabled {
		cursor: default;
	}

	.row:active:not(:disabled) {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover:not(:disabled) {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.title {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.value {
		flex: none;
		font: var(--type-secondary);
		font-variant-numeric: tabular-nums;
		color: var(--color-text-tertiary);
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}

	.line {
		margin: 0;
		padding: 0 0 var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.line[data-tone='danger'] {
		color: var(--color-danger);
	}
</style>
