<!--
  @component
  The coach's words on a weekly or block review (review-narrative-ui; spec v2/17, 6.3), under the
  statement and above the facts, which it never moves or blocks. No box, no heading: the region is
  named by a visually hidden h3. The server renders its frame: the stored released text, the
  sentence that says the coach is writing it, or why there is none, in room held for six lines so
  the rows below do not jump when the words arrive. After hydration ReadingLive takes its place
  with the same layout (the request, the polls, Try again, M5's AnswerBlocks), loaded as a chart's
  frame is, so neither its code nor its styles are initial JS or render-blocking CSS. Without
  JavaScript the frame is what shows.

  The control that asks again belongs to the review's foot (spec 6.2), which `onstate` tells what
  the live reading is doing; `inlineRetry` draws it at the end of the notice when the foot holds
  something else (or the review has no foot).
-->
<script lang="ts">
	import type { Narration } from './load';
	import type { ReadingState } from './write-up';

	let {
		narration,
		onstate,
		inlineRetry = true
	}: {
		narration: Narration;
		onstate?: (state: ReadingState | undefined) => void;
		inlineRetry?: boolean;
	} = $props();
	// The m6-plan budget lever: the live part's code and styles load after hydration.
	const never = () => new Promise<never>(() => {});
	const live = import.meta.env.SSR ? never() : import('./ReadingLive.svelte');
	const view = $derived(narration.view);
</script>

{#snippet frame()}
	<section
		class="reading"
		class:held={view.state !== 'written'}
		aria-labelledby="reading-title"
		data-testid="review-write-up"
		data-state={view.state}
	>
		<h3 id="reading-title" class="visually-hidden">What your coach says</h3>
		{#each narration.lines as line, i (i)}
			{#if view.state === 'notice'}
				<p class="quiet" data-testid="write-up-notice">{line}</p>
			{:else}
				<p class:quiet={view.state === 'writing'}>{line}</p>
			{/if}
		{/each}
	</section>
{/snippet}

{#await live}
	{@render frame()}
{:then { default: Live }}
	<!-- A refresh keeps the page's key: the live revision's write-up starts afresh. -->
	{#key narration.target.id}<Live {narration} {onstate} {inlineRetry} />{/key}
{/await}

<style>
	.reading {
		display: grid;
		gap: var(--space-4);
		align-content: start;
	}

	/* Room for six lines of 26 until the words are written (a notice too): nothing below moves. */
	.held {
		min-height: 9.75rem; /* six lines of 26, no token */
	}

	p {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text);
	}

	.quiet {
		color: var(--color-text-secondary);
	}
</style>
