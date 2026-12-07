<!--
  History (v2/20f, section 4.1; Paper, 8 · Coach "History"): the conversations, the proposals the
  coach made and what the owner decided about them, as one list (HistoryList), with three rows
  about the coach at its end. From 1024 px it is Profile's measure: the list at the left and an
  empty pane at the right, where a proposal's page (proposals/[[id]], v2/20g) draws the same list
  with the proposal it picked beside it. The pane is always rendered, so the list is never the
  container's only and last child, which Profile's measure keys on. A row being opened makes the screen busy (aria-busy), with one quiet line saying what opens.
  A load that failed is the shared failed statement, with Try again (section 4.10), in place of
  the list.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating } from '$app/state';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { CONVERSATION_FAILED } from '#lib/ui/coach/coach-notices.ts';
	import HistoryList from './HistoryList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** `‹ Coach`: the conversation History was opened from (`/coach/<id>`), else the greeting. */
	const back = $derived(
		data.back === '/coach'
			? resolve('/(app)/coach/[[thread]]', {})
			: resolve('/(app)/coach/[[thread]]', { thread: data.back.slice('/coach/'.length) })
	);

	/** A row of the list opening: a conversation, a proposal, or one of the About your coach rows. */
	const OPENS: readonly string[] = [
		'/(app)/coach/usage',
		'/(app)/profile/coach',
		'/(app)/coach/history/archived'
	];
	const opening = $derived.by(() => {
		const to = navigating.to;
		if (!to?.route.id) return false;
		if (to.route.id === '/(app)/coach/[[thread]]') return Boolean(to.params?.thread);
		if (to.route.id === '/(app)/coach/proposals/[[id]]') return Boolean(to.params?.id);
		return OPENS.includes(to.route.id);
	});

	// ---- The failed statement ----------------------------------------------------------------

	let retrying = $state(false);
	/** Counts the attempts that failed again: each says its statement afresh, so it is announced. */
	let failedAgain = $state(0);
	let failure = $state<HTMLElement>();
	async function retry() {
		if (retrying) return;
		retrying = true;
		try {
			await invalidateAll();
			await tick();
		} finally {
			retrying = false;
		}
		// Loaded: the statement is gone with its button, and focus goes to the page's heading.
		if (failure?.isConnected) failedAgain += 1;
		else document.getElementById('history-title')?.focus();
	}
</script>

<svelte:head>
	<title>History · Coach · Performance Coach</title>
</svelte:head>

{#if data.failed}
	<div class="failure" data-layout="readable" data-testid="history-screen">
		<a class="back-link" href={back} data-testid="coach-back">
			<Icon name="chevron-left" size={16} /> Coach
		</a>
		<section class="failed" role="alert" bind:this={failure} data-testid="load-failed">
			{#key failedAgain}
				<h1 class="statement">Your conversations didn’t load</h1>
				<p class="body">{CONVERSATION_FAILED.body}</p>
			{/key}
			<div class="again">
				<Button variant="secondary" size="lg" block busy={retrying} onclick={retry}
					>Try again</Button
				>
			</div>
		</section>
	</div>
{:else}
	<div
		class="history"
		data-layout="split"
		data-measure="profile"
		data-testid="history-screen"
		aria-busy={opening ? 'true' : undefined}
	>
		<HistoryList {data} />
		<div class="pane" aria-hidden="true" data-testid="history-pane"></div>
	</div>
{/if}

<style>
	/* Below 1024 px the list is the whole screen. */
	.pane {
		display: none;
	}

	@media (width >= 64rem) {
		.pane {
			display: block;
		}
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
