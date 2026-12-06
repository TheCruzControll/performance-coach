<!--
  @component
  The weekly review under its facts (WeeklyReview), in a chunk of its own that loads after
  hydration (review-body.ts): the server sends it as static markup, which the page keeps and
  hydrates in place, so first paint and no-JS never wait for it, and only the hero's, Refresh's and
  the facts' code counts towards initial JS.

  - Next week's changes to take, change or skip, or what was decided (NextWeekCard). Until its code
    has taken the markup over, its forms post as sent, as they do without JavaScript.

  The trends and every section are pages of their own now (Parts, spec v2/17d); v2/17e replaces the
  card with its rows.
-->
<script lang="ts">
	import type { WeeklyReviewData } from './load';
	import NextWeekCard from './NextWeekCard.svelte';
	import type { BodyProps } from './review-body';

	let { review, online = true }: BodyProps<WeeklyReviewData> = $props();
</script>

{#if review.nextWeek}<NextWeekCard next={review.nextWeek} reviewId={review.id} {online} />{/if}
