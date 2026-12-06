<!--
  @component
  The block review under its facts (CycleReview), in a chunk of its own that loads after hydration
  (review-body.ts): the server sends it as static markup, which the page keeps and hydrates in place,
  so first paint and no-JS never wait for it, and only the facts' code counts towards initial JS.

  - The next block, while there is one to decide (NextCycleCard, until v2/17g replaces it with one
    Start and its sheet): what it will be and why it changes, when it starts, then Start. Until the
    code has taken the markup over, the form posts as sent, as it does without JavaScript. What was
    decided, or why nothing is, is a row of the facts (next-block-facts.ts).

  Every section is a page of its own (Parts, spec v2/17f).
-->
<script lang="ts">
	import type { CycleReviewData } from './cycle-data';
	import NextCycleCard from './NextCycleCard.svelte';
	import type { BodyProps } from './review-body';

	let { review }: BodyProps<CycleReviewData> = $props();
</script>

{#if review.next?.state === 'open'}
	<div class="next-slot"><NextCycleCard next={review.next} reviewId={review.id} /></div>
{/if}

<style>
	.next-slot {
		padding-top: var(--space-7);
	}
</style>
