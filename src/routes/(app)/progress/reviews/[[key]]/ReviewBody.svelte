<!--
  @component
  The weekly review under its facts (WeeklyReview), in a chunk of its own that loads after
  hydration (review-body.ts): the server sends it as static markup, which the page keeps and
  hydrates in place, so first paint and no-JS never wait for it, and only the reading's, Refresh's
  and the facts' code counts towards initial JS.

  - Next week's decision, when there is one to make (NextWeek): its changes as rows and the foot
    that changes next week, or a proposed deload and the foot that accepts it; or, for a stale or
    late deload, the row that asks for a new one. What was decided,
    or why nothing is, is a row of the facts. Until the code has taken the markup over, the form
    posts as sent, as it does without JavaScript.

  The trends and every section are pages of their own (Parts, spec v2/17d).
-->
<script lang="ts">
	import type { WeeklyReviewData } from './load';
	import NextWeek from './NextWeek.svelte';
	import type { BodyProps } from './review-body';

	let { review, online = true }: BodyProps<WeeklyReviewData> = $props();
</script>

{#if review.nextWeek && review.nextFact && (review.nextFact.keep || review.nextFact.ask)}
	<NextWeek next={review.nextWeek} fact={review.nextFact} reviewId={review.id} {online} />
{/if}
