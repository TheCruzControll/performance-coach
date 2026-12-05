<!--
  @component
  The period sheet (Instrument v2, spec v2/14 5; Paper 6 · Progress "Period sheet"): "Look back
  over" and the five periods, opened from the period line on every Progress screen. Progress loads
  it on intent, as Train loads More. Each period is a link, not a radio, since a period is a place
  with a URL and Back returns to it (D19): drawn as the choice list's rows (ChoiceGroup "card":
  60 px, a hairline between, the current one in 600 with the check at its end) and named by the
  period line ("Last 6 months", params.ts `periodName`). A tap closes the sheet as the navigation
  starts, and the focus goes back to the period line (BottomSheet's return); the current period
  closes it and goes nowhere, or back to itself while another loads. From 1024 px it is the
  centred dialog, as a pick-one is.
-->
<script lang="ts">
	import { navigating } from '$app/state';
	import { PERIODS, type Period } from '#lib/domain/analytics/period-names.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { periodName } from './params.ts';

	interface Props {
		open: boolean;
		/** The period shown. */
		period: Period;
		/** What each link keeps before its period: 'view=strength&' on a view, nothing on the home. */
		keep: string;
		onclose?: () => void;
		/** It has closed, by any means, and given the focus back (BottomSheet's `onclosed`). */
		onclosed?: () => void;
	}

	let { open = $bindable(), period, keep, onclose, onclosed }: Props = $props();

	/**
	 * A period tapped: the sheet goes as its navigation starts. The one shown goes nowhere, unless
	 * another is on its way, which the tap then supersedes. Every pick tells the page, which drops an
	 * arrival's `?tool=period` from the entry being left.
	 */
	function pick(event: MouseEvent, picked: Period) {
		if (picked === period && !navigating.to) event.preventDefault();
		onclose?.();
		open = false;
	}
</script>

<BottomSheet
	bind:open
	title="Look back over"
	desktop="dialog"
	{onclose}
	{onclosed}
	data-testid="period-sheet"
>
	<nav aria-label="Period" data-sveltekit-reset="false">
		<ul class="periods" role="list">
			{#each PERIODS as option (option)}
				{@const name = periodName(option)}
				<li>
					<!-- eslint-disable svelte/no-navigation-without-resolve -- a query on this screen's own path, as PeriodPicker's -->
					<a
						class="period"
						href="?{keep}period={option}"
						aria-current={option === period ? 'page' : undefined}
						aria-label="{name.before}{name.drawn}{name.after}"
						onclick={(event) => pick(event, option)}
						><span class="words">{name.drawn}</span><span class="mark" aria-hidden="true"
							>{#if option === period}<Icon name="check" size={16} />{/if}</span
						></a
					>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</li>
			{/each}
		</ul>
	</nav>
</BottomSheet>

<style>
	.periods {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* ChoiceGroup's card row, as a link: 60 px on the sheet, a hairline under each but the last. */
	.period {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		min-height: 3.75rem; /* 60, Paper */
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--color-hairline);
		font: var(--type-row);
		color: var(--color-text);
		text-decoration: none;
	}

	li:last-child .period {
		border-bottom-color: transparent;
	}

	.period[aria-current='page'] {
		font-weight: var(--weight-semibold);
	}

	.words {
		flex: 1;
		min-width: 0;
	}

	/* The check's slot is always there, so the rows line up; the check shows on the current one. */
	.mark {
		display: grid;
		flex: none;
		place-items: center;
		width: 1rem;
		height: 1rem;
	}

	.period:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/* A row tints to surface-2 when pressed, and when hovered with a fine pointer, as the choice
	   list's do; the tint reaches 8 px past the words, so it never moves the layout. */
	.period:active {
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.period:hover {
			border-radius: var(--radius-sm);
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}
</style>
