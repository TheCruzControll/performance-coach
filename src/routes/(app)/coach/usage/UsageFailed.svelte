<!--
  @component
  A usage page that did not load (v2/20, section 4.10): the page's back link, then at the foot of the
  screen one statement as the page's heading, what to do next, and Try again, which loads the page
  again. Its own words, not the title the page has when it loads. A red alert, so a screen reader
  hears it, and again when Try again fails again. When Try again loads the page this statement is
  gone with its button, so `onrecovered` hands focus to the page's heading.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { CONVERSATION_FAILED } from '#lib/ui/coach/coach-notices.ts';

	interface Props {
		/** Where the back link goes, and says: History from Usage, Usage from Every answer. */
		back: 'history' | 'usage';
		/** The screen's test id, on the whole page. */
		screenTestId: string;
		/** Try again loaded the page: this statement is gone, and focus with it. */
		onrecovered?: () => void;
	}

	let { back, screenTestId, onrecovered }: Props = $props();

	const BACK = {
		history: {
			href: resolve('/(app)/coach/history'),
			words: 'History',
			testId: 'back-to-history'
		},
		usage: { href: resolve('/(app)/coach/usage'), words: 'Usage', testId: 'back-to-usage' }
	} as const;

	let retrying = $state(false);
	let root = $state<HTMLElement>();
	/** Counts the attempts that failed again: each says its statement afresh, so it is announced. */
	let failedAgain = $state(0);
	async function retry() {
		retrying = true;
		await invalidateAll();
		await tick();
		retrying = false;
		if (root?.isConnected) failedAgain += 1;
		else onrecovered?.();
	}
</script>

<div class="page" data-layout="readable" data-testid={screenTestId} bind:this={root}>
	<a class="back-link" href={BACK[back].href} data-testid={BACK[back].testId}>
		<Icon name="chevron-left" size={16} />
		{BACK[back].words}
	</a>
	<section class="failed" role="alert" data-testid="usage-failed">
		{#key failedAgain}
			<h1 class="statement">Your usage didn’t load</h1>
			<p class="body">{CONVERSATION_FAILED.body}</p>
		{/key}
		<div class="again">
			<Button variant="secondary" size="lg" block loading={retrying} onclick={retry}
				>Try again</Button
			>
		</div>
	</section>
</div>

<style>
	.page {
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
