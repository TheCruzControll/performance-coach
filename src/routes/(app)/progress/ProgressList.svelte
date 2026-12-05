<!--
  @component
  The home's list (Instrument v2, spec v2/14 3.1, 4.3, 4.4), in two parts the page places apart.
  `head` is the top line of every Progress screen: on a view the way back to the home, then the
  period as one quiet line that opens the period sheet (PeriodSheet, loaded on intent); offline
  the line is words, not a control, and without JavaScript the five periods are links under it. A
  sheet whose code fails to load says so under the line, with Try again. `body` is the views, one
  figure row each, then "Look back" with Workout history and Reviews; the rows are left out in a
  state that has its own (the first week, an empty period), and Look back stays (D18).
  Route-local to Progress.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { PERIODS, type Period } from '#lib/domain/analytics/period-names.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import type { LazySheet } from '../train/lazy-sheet.svelte.ts';
	import FigureRows from './FigureRows.svelte';
	import {
		DEFAULT_VIEW,
		offlineLine,
		PERIOD_WORDS,
		periodName,
		progressQuery,
		type ProgressView
	} from './params.ts';
	import type { ProgressList } from './screen.ts';

	/** The period sheet as the line opens it: loaded on intent, and saying so when it cannot be. */
	type Sheet = Pick<LazySheet<Record<string, unknown>>, 'failed' | 'show' | 'prefetch'>;

	type Props =
		| {
				part: 'head';
				view: ProgressView;
				period: Period;
				/** No connection: the line says what is still shown, and opens nothing. */
				offline: boolean;
				sheet: Sheet;
		  }
		| {
				part: 'body';
				list: ProgressList;
				/** Whether the views are listed: not in a state that stands in for them. */
				views: boolean;
		  };

	let props: Props = $props();

	/** The notice can appear under the bottom navigation: bring it into view. */
	const reveal = (node: HTMLElement) => node.scrollIntoView({ block: 'nearest' });
</script>

{#if props.part === 'head'}
	{@const keep = props.view === DEFAULT_VIEW ? '' : `view=${props.view}&`}
	<div class="top">
		{#if props.view !== DEFAULT_VIEW}
			<a
				class="back-link"
				href="{resolve('/(app)/progress')}{progressQuery({
					view: DEFAULT_VIEW,
					period: props.period
				})}"
				data-testid="progress-back"><Icon name="chevron-left" size={16} />Progress</a
			>
		{/if}
		{#if props.offline}
			<p class="period" data-testid="progress-offline">{offlineLine(props.period)}</p>
		{:else}
			<button
				type="button"
				class="period"
				aria-haspopup="dialog"
				onpointerdown={props.sheet.prefetch}
				onpointerenter={props.sheet.prefetch}
				onclick={props.sheet.show}
				data-testid="progress-period"
				>{PERIOD_WORDS[props.period].line}<span class="visually-hidden">, change</span></button
			>
		{/if}
	</div>
	<!-- Without JavaScript the line opens nothing: the five periods as links, as before (D20). -->
	<noscript>
		<nav class="periods" aria-label="Period">
			<ul role="list">
				{#each PERIODS as option (option)}
					{@const name = periodName(option)}
					<li>
						<!-- eslint-disable svelte/no-navigation-without-resolve -- a query on this screen's own path, as PeriodPicker's -->
						<a
							class="choice"
							href="?{keep}period={option}"
							aria-current={option === props.period ? 'page' : undefined}
							>{#if name.before}<span class="visually-hidden">{name.before}</span
								>{/if}{name.drawn}{#if name.after}<span class="visually-hidden">{name.after}</span
								>{/if}</a
						>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</li>
				{/each}
			</ul>
		</nav>
	</noscript>
	{#if props.sheet.failed}
		<div class="failed">
			<Notice tone="danger" title="Couldn’t open the periods">
				<button type="button" class="retry" onclick={props.sheet.show} use:reveal>Try again</button>
			</Notice>
		</div>
	{/if}
{:else}
	{#if props.views && props.list.rows.length > 0}
		<div class="rows">
			<FigureRows rows={props.list.rows} data-testid="progress-rows" />
		</div>
	{/if}

	<section class="more" aria-labelledby="progress-look-back" data-testid="progress-more">
		<p class="heading" id="progress-look-back">Look back</p>
		<ListRow
			title="Workout history"
			href="/progress/workouts"
			icon="clock"
			data-testid="workout-history-row"
		/>
		<ListRow
			title="Reviews"
			value={props.list.reviews.value ?? undefined}
			href={props.list.reviews.href}
			icon="sparkle"
			data-testid="reviews-row"
		/>
	</section>
{/if}

<style>
	/* The top line: on a view the way back at the start, the period at the end; on the home the
	   period alone, at the start (Paper's "Top"). */
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: var(--touch-target);
		margin-top: var(--space-3);
	}

	.top > .back-link {
		margin-top: 0;
	}

	.period {
		min-width: 0;
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: start;
	}

	/* After the way back, at the line's end: words that wrap (offline) keep to that end. */
	.back-link + .period {
		text-align: end;
	}

	button.period {
		flex: none;
		min-height: var(--touch-target);
		padding: 0;
	}

	@media (hover: hover) and (pointer: fine) {
		button.period:hover {
			color: var(--color-text);
		}
	}

	button.period:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	.periods ul {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.choice {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-decoration: none;
	}

	.choice[aria-current='page'] {
		color: var(--color-text);
	}

	.failed {
		padding-top: var(--space-2);
	}

	/* The notice's inline action, as Train's: accent, underlined, with a full 44 × 44 px target
	   that clears the bottom navigation when scrolled into view. */
	.retry {
		display: flex;
		align-items: center;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		padding: 0 var(--space-2);
		margin: calc(var(--space-2) * -1);
		scroll-margin-bottom: calc(var(--nav-inset-bottom) + var(--space-4));
		font-size: var(--text-sm);
		font-weight: var(--weight-bold);
		color: var(--color-accent-text);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.rows {
		padding-top: var(--space-8);
	}

	.more {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-11);
	}

	.heading {
		margin: 0;
		padding-bottom: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}
</style>
