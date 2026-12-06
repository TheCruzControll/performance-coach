<!--
  @component
  Recent conversations, newest first: each a row that opens it, with its title and when it was
  last active, and an options button that opens its sheet (ManageSheet: Rename, Archive with
  Undo, Start a new chat). 'Show older' under them is busy while the next page loads, and its failure says so
  inline with Retry. With none, the coach's empty state: the page renders the same one on the
  server until this code arrives, so it paints with the page. 'Archived conversations' is a link to
  the Archived page (v2/20e), so nothing archived is out of reach, with none in Recent too.
  The options sheet's code is fetched on the first press; the sheet opens when it arrives. A failed
  fetch says so in a toast whose Retry fetches again; failing again while online reloads the page,
  as the lazy sheets on the knows page do.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import IconButton from '#lib/ui/components/IconButton.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import CoachNotice from '#lib/ui/coach/CoachNotice.svelte';
	import { SCREEN_FAILURE_LABEL } from '#lib/ui/coach/coach-notices.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { ThreadRowView } from './words';

	interface Props {
		rows: ThreadRowView[];
		/** There is an older page. */
		more: boolean;
		loadingOlder: boolean;
		olderFailed: boolean;
		onolder: () => void;
		/** A conversation was renamed, archived or unarchived: the older pages are stale. */
		onchanged: () => void;
	}

	let { rows, more, loadingOlder, olderFailed, onolder, onchanged }: Props = $props();

	type Sheet = Component<{
		open: boolean;
		thread: ThreadRowView;
		onchanged: () => void;
		opener?: () => HTMLElement | null | undefined;
	}>;

	let Manage = $state.raw<Sheet | null>(null);
	/** The conversation whose sheet is open, and the options button that opened it. */
	let managing = $state.raw<ThreadRowView | null>(null);
	let trigger: HTMLElement | null = null;
	let manageOpen = $state(false);
	/** Each press opens a fresh sheet, with the title as it now stands. */
	let opened = $state(0);
	/** A second failure of the sheet's code reloads the page. */
	let failed = false;

	// Client only: left out of the server build, which never renders it, as SvelteKit links into a
	// page the CSS of every dynamic import its server build can reach. Kept apart from .then(): Vite
	// moves `import(…).then(…)` whole into its preloader, whose own failures would skip the handlers.
	const load = (): Promise<{ default: Sheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: (import('./ManageSheet.svelte') as Promise<{ default: Sheet }>);

	function fetchSheet() {
		load().then(
			(module) => (Manage = module.default),
			() => {
				if (failed && navigator.onLine) return location.reload();
				failed = true;
				toast.show(SCREEN_FAILURE_LABEL.chunk_failed, {
					tone: 'danger',
					duration: 0,
					action: { label: 'Try again', onclick: fetchSheet }
				});
			}
		);
	}

	function manage(row: ThreadRowView, from: HTMLElement) {
		managing = row;
		trigger = from;
		opened += 1;
		manageOpen = true;
		if (!Manage) fetchSheet();
	}
</script>

<section class="recent" aria-labelledby="recent-heading">
	<h2 id="recent-heading" class="eyebrow">Recent conversations</h2>
	{#if rows.length === 0}
		<CoachNotice kind="empty" data-testid="coach-empty" />
	{:else}
		<ul class="rows">
			{#each rows as row (row.id)}
				<li class="row">
					<ListRow
						href={resolve('/(app)/coach/[[thread]]', { thread: row.id })}
						icon="coach"
						title={row.title}
						subtitle={row.when}
						data-testid="thread-row"
					>
						{#snippet trailing()}<span class="room" aria-hidden="true"></span>{/snippet}
					</ListRow>
					<span class="options">
						<IconButton
							icon="more"
							label={`Manage ${row.title}`}
							onclick={(event) => manage(row, event.currentTarget as HTMLElement)}
							data-testid="manage-thread"
						/>
					</span>
				</li>
			{/each}
		</ul>
	{/if}
	<p class="visually-hidden" role="status">{loadingOlder ? 'Loading older conversations…' : ''}</p>
	{#if more}
		<Button
			variant="secondary"
			icon="clock"
			loading={loadingOlder}
			onclick={onolder}
			data-testid="show-older">Show older</Button
		>
	{/if}
	{#if olderFailed}
		<CoachNotice kind="load_failed" onretry={onolder} data-testid="older-failed" />
	{/if}
	<a class="archived" href={resolve('/(app)/coach/history/archived')} data-testid="archived-link">
		Archived conversations
	</a>
</section>

{#if Manage && managing}
	{#key opened}<Manage
			bind:open={manageOpen}
			thread={managing}
			{onchanged}
			opener={() => trigger}
		/>{/key}
{/if}

<style>
	.recent {
		display: grid;
		gap: var(--space-2);
	}

	.rows {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The options button sits over the row's trailing edge, beside (never inside) its link. */
	.row {
		position: relative;
	}

	.room {
		flex: none;
		width: var(--touch-target);
	}

	.options {
		position: absolute;
		top: 50%;
		right: var(--space-2);
		translate: 0 -50%;
	}

	.archived {
		display: inline-flex;
		align-items: center;
		justify-self: start;
		min-height: var(--touch-target);
		padding: 0 var(--space-1);
		font: inherit;
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--color-accent-text);
		border-radius: var(--radius-sm);
	}

	.archived:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.archived:hover {
			text-decoration: underline;
		}
	}
</style>
