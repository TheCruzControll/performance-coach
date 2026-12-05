<!--
  @component
  The top line of every Progress screen (Instrument v2, spec v2/14 3.1, 5): on a view the way back
  to the home, then the period as one quiet line that opens the period sheet (PeriodSheet, loaded
  on intent). Offline the line is words, not a control, which take the focus when the sheet closes
  over them (`focusOffline`); without JavaScript the five periods are links under it. A sheet whose
  code fails to load says so under the line, with Try again. Route-local to Progress.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { PERIODS, type Period } from '#lib/domain/analytics/period-names.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import type { LazySheet } from '../train/lazy-sheet.svelte.ts';
	import {
		DEFAULT_VIEW,
		offlineLine,
		PERIOD_WORDS,
		periodName,
		progressQuery,
		type ProgressView
	} from './params.ts';

	/** The period sheet as the line opens it: loaded on intent, and saying so when it cannot be. */
	type Sheet = Pick<LazySheet<Record<string, unknown>>, 'failed' | 'show' | 'prefetch'>;

	interface Props {
		view: ProgressView;
		period: Period;
		/** No connection: the line says what is still shown, and opens nothing. */
		offline: boolean;
		sheet: Sheet;
	}

	let { view, period, offline, sheet }: Props = $props();

	const keep = $derived(view === DEFAULT_VIEW ? '' : `view=${view}&`);

	let button: HTMLButtonElement | undefined = $state();
	let words: HTMLParagraphElement | undefined = $state();

	/**
	 * Open the sheet with the focus on the line first: BottomSheet gives the focus back to what held
	 * it as the sheet opened, which after Try again (gone as the sheet is asked for) or an arrival
	 * with `?tool=period` would otherwise be the page's body.
	 */
	export function open() {
		button?.focus({ preventScroll: true });
		sheet.show();
	}

	/**
	 * The sheet closed with the line gone to words (offline): BottomSheet's return finds the button
	 * it opened from gone, so the words take the focus, while it is nowhere else.
	 */
	export function focusOffline() {
		if (!words) return;
		returnFocus(words, () => {
			const at = document.activeElement;
			return !at || at === document.body;
		});
	}

	/** The notice can appear under the bottom navigation: bring it into view. */
	const reveal = (node: HTMLElement) => node.scrollIntoView({ block: 'nearest' });
</script>

<div class="top">
	{#if view !== DEFAULT_VIEW}
		<a
			class="back-link"
			href="{resolve('/(app)/progress')}{progressQuery({ view: DEFAULT_VIEW, period })}"
			data-testid="progress-back"><Icon name="chevron-left" size={16} />Progress</a
		>
	{/if}
	{#if offline}
		<p bind:this={words} class="period" tabindex="-1" data-testid="progress-offline">
			{offlineLine(period)}
		</p>
	{:else}
		<button
			bind:this={button}
			type="button"
			class="period"
			aria-haspopup="dialog"
			onpointerdown={sheet.prefetch}
			onpointerenter={sheet.prefetch}
			onclick={sheet.show}
			data-testid="progress-period"
			>{PERIOD_WORDS[period].line}<span class="visually-hidden">, change</span></button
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
						aria-current={option === period ? 'page' : undefined}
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
{#if sheet.failed}
	<div class="failed">
		<Notice tone="danger" title="Couldn’t open the periods">
			<button type="button" class="retry" onclick={open} use:reveal>Try again</button>
		</Notice>
	</div>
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
</style>
