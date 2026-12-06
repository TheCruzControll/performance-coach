<!--
  @component
  Onboarding's review (Paper, 2 · First run, "Review" and "Something missing"; board 12,
  "Onboarding review"; the v2/05 spec §4.11): one line per answer, its word in a 96 px lead column
  (112 px from 64 rem), each a link to the step that asks it, and to the question where the line is
  one question's answer (`?q=`), which returns here. Goals, Training, Week and Where first, as
  drawn; then each other step answered, in step order; then Not told, in secondary: the optional
  steps with nothing stored, opening the first of them. What Start coaching needs and is missing
  (`gaps`, from the frame, which says the first on its button) is its row's one red line, in the
  button's words; the row stays a link to its step. The words are summary.ts's (`reviewRows`).
-->
<script lang="ts">
	import type { OnboardingStep } from '#lib/domain/profile/onboarding.ts';
	import type { TrainingProfile } from '#lib/domain/profile/types.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { reviewRows } from '#lib/ui/profile/summary.ts';
	import { fromReviewHref } from '../../paths';
	import type { Gap } from '../../questions';

	interface Props {
		profile: TrainingProfile;
		/** The steps that apply, in order: a row for each answered, the review not among them. */
		steps: OnboardingStep[];
		/** What Start coaching needs and is missing (questions.ts, `reviewGaps`). */
		gaps: Gap[];
	}

	let { profile, steps, gaps }: Props = $props();

	const rows = $derived(reviewRows(profile, steps));
	const gapOf = (key: string) => gaps.find((gap) => gap.step === key);
</script>

<!-- A missing answer's line is still a way to its step: its chevron, as every other line's. -->
{#snippet chevron()}<span class="chevron"><Icon name="chevron-right" size={14} /></span>{/snippet}

<!-- Keyed by the row's key, each the review's once (summary.test.ts). -->
<ul class="review">
	{#each rows as row (row.key)}
		{@const gap = gapOf(row.key)}
		<li>
			<ListRow
				lead={row.label}
				title={gap?.words ?? row.value ?? ''}
				href={fromReviewHref(row.step, gap?.question ?? row.question)}
				muted={row.untold}
				danger={Boolean(gap)}
				trailing={gap ? chevron : undefined}
				data-testid="review-{row.key}"
			/>
		</li>
	{/each}
</ul>

<style>
	/* The lead column: 96 px on a phone (Paper, "Review"), 112 px at a desk (board 12). */
	.review {
		--row-lead: 6rem;
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (width >= 64rem) {
		.review {
			--row-lead: 7rem;
		}
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}
</style>
