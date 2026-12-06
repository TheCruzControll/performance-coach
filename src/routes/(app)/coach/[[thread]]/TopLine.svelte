<!--
  @component
  The top line of every Coach screen (v2/19a, section 3.2): the screen's name as the page's one
  heading, the practice coach's two quiet words beside it on a test build, and History at the
  right, the way to the other conversations. The name is 'Coach' on the greeting and the
  conversation's own name on a conversation (`span.name`).
  On a stored, open conversation (`manage`, v2/20d) the name is a button inside the heading, with a
  quiet chevron: press it to rename or archive the conversation (ManageSheet, fetched on first
  intent so the top line ships without it). The heading's text stays the name, and a visually hidden
  line outside the heading says what the button does. History's link carries the conversation
  (`?from=`), so History can lead back to it.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { MOCK_BADGE, SCREEN_FAILURE_LABEL } from '#lib/ui/coach/coach-notices.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';

	interface Props {
		name: string;
		practice?: boolean;
		/** The stored conversation this is the top line of: History's link leads back to it. */
		threadId?: string;
		/** The name opens Manage: an open, stored conversation, with nothing else moving. */
		manage?: boolean;
	}

	let { name, practice = false, threadId, manage = false }: Props = $props();

	type Sheet = Component<{
		open: boolean;
		thread: { id: string; title: string };
		onarchived?: (thread: { id: string; title: string }) => Promise<unknown>;
		opener?: () => HTMLElement | null | undefined;
	}>;

	const HISTORY = resolve('/(app)/coach/history');
	/** History's link names the conversation it was opened from. */
	const from = $derived(threadId ? `?from=${threadId}` : '');

	let Manage = $state.raw<Sheet | null>(null);
	let button = $state<HTMLButtonElement>();
	let open = $state(false);
	/** Each press opens a fresh sheet, with the name as it now stands. */
	let opened = $state(0);
	let failed = false;

	// Client only: left out of the server build, which never renders it, as SvelteKit links into a
	// page the CSS of every dynamic import its server build can reach. Kept apart from .then(): Vite
	// moves `import(…).then(…)` whole into its preloader, whose own failures would skip the handlers.
	const load = (): Promise<{ default: Sheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: (import('./ManageSheet.svelte') as Promise<{ default: Sheet }>);

	/** On first touch: the code starts arriving before the press lands. Quiet if it fails. */
	function warm() {
		if (!Manage)
			load().then(
				(module) => (Manage ??= module.default),
				() => {}
			);
	}

	/** A press opens the sheet; while its code is on the way it waits for it. */
	function show() {
		if (!threadId) return;
		opened += 1;
		open = true;
		if (Manage) return;
		load().then(
			(module) => (Manage ??= module.default),
			() => {
				// Nothing is open without its code: it must not mount later, already open.
				open = false;
				// A second failure while online is a deploy that moved the chunk: a reload gets it.
				if (failed && navigator.onLine) return location.reload();
				failed = true;
				toast.show(SCREEN_FAILURE_LABEL.chunk_failed, {
					tone: 'danger',
					duration: 0,
					action: { label: 'Try again', onclick: show }
				});
			}
		);
	}

	/** Archived from here: History opens, where the conversation is gone from its rows. */
	const archived = (thread: { id: string; title: string }) =>
		goto(HISTORY, { state: { justArchived: thread } });
</script>

<header class="top">
	<div class="left">
		<h1 id="thread-title" class="heading" class:control={manage && threadId}>
			{#if manage && threadId}
				<button
					type="button"
					class="manage"
					aria-haspopup="dialog"
					aria-describedby="manage-hint"
					bind:this={button}
					onpointerdown={warm}
					onclick={show}
					data-testid="thread-name"
				>
					<span class="name">{name}</span>
					<Icon name="chevron-down" size={18} />
				</button>
			{:else}
				<span class="name">{name}</span>
			{/if}
		</h1>
		{#if manage && threadId}
			<span id="manage-hint" class="visually-hidden">Rename or archive this conversation</span>
		{/if}
		{#if practice}
			<span class="practice" data-testid="mock-badge"
				>· {MOCK_BADGE.label}<span class="visually-hidden">: {MOCK_BADGE.description}</span></span
			>
		{/if}
	</div>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- History's resolved path and a query -->
	<a class="history" href={`${HISTORY}${from}`} data-testid="coach-history">History</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</header>
{#if Manage && threadId}
	{#key opened}
		<Manage
			bind:open
			thread={{ id: threadId, title: name }}
			onarchived={archived}
			opener={() => button}
		/>
	{/key}
{/if}

<style>
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 2.75rem;
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.left {
		display: flex;
		align-items: baseline;
		gap: var(--space-1-5);
		min-width: 0;
	}

	/* One heading, one line: a long name ends in an ellipsis, not a second line. */
	.heading {
		min-width: 0;
		font: inherit;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	/* The name's button draws its own ellipsis, so the heading clips nothing: the focus ring fits. */
	.heading.control {
		overflow: visible;
	}

	.name {
		color: var(--color-text-secondary);
	}

	.manage {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		max-width: 100%;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		font: inherit;
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.manage .name {
		min-width: 0;
		color: inherit;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	/* The chevron is a quiet mark: tertiary, and it never shrinks away from the name. */
	.manage :global(svg) {
		flex: none;
		color: var(--color-text-tertiary);
	}

	.manage:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.practice {
		flex: none;
		color: var(--color-text-tertiary);
		white-space: nowrap;
	}

	.history {
		display: inline-flex;
		flex: none;
		align-items: center;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		color: var(--color-text-secondary);
		border-radius: var(--radius-sm);
	}

	.history:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.history:hover,
		.manage:hover {
			color: var(--color-text);
		}
	}
</style>
