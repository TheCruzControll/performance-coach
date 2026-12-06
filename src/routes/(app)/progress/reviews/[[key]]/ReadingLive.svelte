<!--
  @component
  The reading's live part (review-narrative-ui; spec v2/17, 6.3), loaded after hydration by Reading
  in place of the frame the server rendered, with the same layout, so none of it is initial JS:

  - room held for six lines until the words are written (being written, or a notice), so nothing
    shifts when they arrive; written, it grows with its text
  - written: M5's AnswerBlocks draw the run's display blocks over the stored released text,
    loaded on demand (write-up-client.ts)
  - being written: one sentence that says what is happening and how long, requested once on idle
    or polled when another request runs it. No spinner. Back from one of the review's parts it
    starts from the view this visit last had, so it follows the run it started instead of asking
    again
  - no write-up: why, in one paragraph (not launched, switched off, budget, rate limited, offline,
    failed), with Try again where asking again can help: the review's foot draws it (`onstate`), or
    this paragraph's end when the foot holds something else (`inlineRetry`)
-->
<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { CompletedBlock } from '#lib/domain/coach/events.ts';
	import type { Narration } from './load';
	import type { NarrationView, ReadingState } from './write-up';
	import { answerBlocks, follow, request, startView } from './write-up-client';

	let {
		narration,
		onstate,
		inlineRetry = true
	}: {
		narration: Narration;
		/** Called with what the reading is doing, and with nothing once it is gone. */
		onstate?: (state: ReadingState | undefined) => void;
		inlineRetry?: boolean;
	} = $props();
	// svelte-ignore state_referenced_locally
	let view = $state(startView(narration.target, narration.view));
	let Blocks = $state<
		Component<{
			blocks: readonly CompletedBlock[];
			onopenexercise?: (exerciseId: string) => void;
		}>
	>();
	const openExercise = (id: string) => goto(resolve('/(app)/progress/exercises/[id]', { id }));
	let region = $state<HTMLElement>();
	const stop = new AbortController();
	/** Between the notice's words and its control: a space the template would trim as a literal. */
	const SPACE = ' ';
	const io = { set: (next: NarrationView) => (view = next), signal: stop.signal };

	/**
	 * Ask again. The control that was pressed goes with the notice, so the reading takes the focus,
	 * and says what is happening (it is a polite live region).
	 */
	async function retry() {
		const done = request(narration.target, io);
		await tick();
		region?.focus({ preventScroll: true });
		await done;
	}

	onMount(() => {
		follow(narration.target, view, io);
		return () => {
			stop.abort();
			// The review's foot must not keep asking through a reading that is gone.
			onstate?.(undefined);
		};
	});

	$effect(() => {
		if (view.state === 'written' && !Blocks)
			answerBlocks().then((loaded) => (Blocks = loaded.default));
	});

	// The review's foot draws Try again: it is told what the reading is doing, and what asks again.
	$effect(() => {
		onstate?.({ view, retry: view.state === 'notice' && view.action ? retry : null });
	});
</script>

{#snippet again(action: string)}
	<span class="again"
		><button
			type="button"
			class="text-link"
			data-strong
			data-testid="write-up-retry"
			onclick={retry}>{action}</button
		></span
	>
{/snippet}

<section
	class="reading"
	class:held={view.state !== 'written'}
	aria-labelledby="reading-title"
	data-testid="review-write-up"
	data-state={view.state}
	tabindex="-1"
	bind:this={region}
>
	<h3 id="reading-title" class="visually-hidden">What your coach says</h3>
	<div class="words" aria-live="polite" aria-busy={view.state === 'writing'}>
		{#if view.state === 'written'}
			{#if Blocks && view.blocks.length > 0}
				<Blocks blocks={view.blocks} onopenexercise={openExercise} />
			{:else}
				{#each view.text.split('\n\n') as line, i (i)}<p>{line}</p>{/each}
			{/if}
		{:else if view.state === 'writing'}
			<p class="quiet">{narration.writing}</p>
		{:else}
			<p class="quiet" data-testid="write-up-notice">
				{view.words}{#if view.action && inlineRetry}{SPACE}{@render again(view.action)}{/if}
			</p>
		{/if}
	</div>
</section>

<style>
	.reading {
		display: grid;
		align-content: start;
	}

	.reading:focus {
		outline: none;
	}

	.held {
		min-height: 9.75rem; /* six lines of 26, no token */
	}

	.words {
		display: grid;
		gap: var(--space-4);
		align-content: start;
	}

	p {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text);
	}

	.quiet {
		color: var(--color-text-secondary);
	}

	/* Try again at the end of the paragraph: the words' own size, a 44 px hit area through ::after. */
	.again {
		position: relative;
		display: inline-block;
	}

	.again .text-link {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: var(--weight-semibold);
		cursor: pointer;
	}

	.again .text-link::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}
</style>
