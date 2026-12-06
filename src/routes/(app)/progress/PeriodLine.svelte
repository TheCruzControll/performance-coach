<!--
  @component
  The top line of every Progress screen (Instrument v2, spec v2/14 3.1, 5; v2/15 4.2): the way back
  (`back`, a link and its words: the home, a view, How it's worked out; none on the home), then the
  period as one quiet line that opens the period sheet (PeriodSheet, loaded on intent). A page of
  all-time numbers has no period (`period` null) and draws the way back alone. `keep` is what the
  noscript links keep before their period: 'view=strength&' on a view, nothing on the home or on a
  page whose path says the view. Offline the line is words, not a control. When the sheet closes with the control it
  opened from gone, the line's current one takes the focus (`focusLine`); without JavaScript the
  five periods are links under it. A sheet whose code fails to load says so under the line, with
  Try again. Route-local to Progress.

  Body weight (v2/18) draws no period button on a phone: `periodAt="desk"` shows the button only in
  the desk's list column (from 1024 px with the list beside the view), where it is the list's line,
  and `end` is what a view puts at the line's end (the weight view's Goal), left out of that column,
  which has its own. Offline the line's words are drawn at every width, the one sign of it on a
  phone. The noscript links stay: without JavaScript they are the only way to change the period.
  The focus only goes to what is drawn: where the button is not (a phone's weight view), to the way
  back, else it stays where it is.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { PERIODS, type Period } from '#lib/domain/analytics/period-names.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import type { LazySheet } from '../train/lazy-sheet.svelte.ts';
	import { offlineLine, PERIOD_WORDS, periodName } from './params.ts';

	/** The period sheet as the line opens it: loaded on intent, and saying so when it cannot be. */
	type Sheet = Pick<LazySheet<Record<string, unknown>>, 'failed' | 'show' | 'prefetch'>;

	interface Props {
		/** The way back: where it goes and what it says. Null: there is none (the home). */
		back: { href: string; label: string } | null;
		/** The period shown; null draws no period (a page of all-time numbers). */
		period: Period | null;
		/** What the noscript links keep before `period=`: 'view=strength&', or ''. */
		keep: string;
		/** No connection: the line says what is still shown, and opens nothing. */
		offline: boolean;
		sheet: Sheet;
		/**
		 * Where the period control is drawn: always, or (the weight view) only in the desk's list
		 * column, from 1024 px with the list beside the view.
		 */
		periodAt?: 'always' | 'desk';
		/** What the line ends with: the view's own control, left out where the desk's column has it. */
		end?: Snippet;
	}

	let { back, period, keep, offline, sheet, periodAt = 'always', end }: Props = $props();

	let button: HTMLButtonElement | undefined = $state();
	let words: HTMLParagraphElement | undefined = $state();
	let backLink: HTMLAnchorElement | undefined = $state();

	/** Whether the element is in the page and drawn: a `display: none` control cannot take focus. */
	const drawn = (node: HTMLElement | undefined) =>
		!!node?.isConnected && (node.checkVisibility?.() ?? true);

	/** What takes the focus: the line's current control, else the way back, when each is drawn. */
	function target() {
		const control = offline ? words : button;
		return drawn(control) ? control : drawn(backLink) ? backLink : undefined;
	}

	/**
	 * Open the sheet with the focus on the line first: BottomSheet gives the focus back to what held
	 * it as the sheet opened, which after Try again (gone as the sheet is asked for), an arrival
	 * with `?tool=period`, or a tap in Safari (which does not focus a clicked button) would
	 * otherwise be the page's body.
	 */
	export function open() {
		target()?.focus({ preventScroll: true });
		sheet.show();
	}

	/** The focus is nowhere: on the page's body, or still inside a sheet that has closed. */
	function nowhere() {
		const at = document.activeElement;
		return !at || at === document.body || !!at.closest('dialog:not([open])');
	}

	/**
	 * The sheet has closed: when the focus is nowhere, the line's current control takes it.
	 * BottomSheet gives it back to the button the sheet opened from, which is gone when the line went
	 * to words as the sheet was open (offline), was drawn anew as the connection came back, or is
	 * not drawn (a phone's weight view): then the way back takes it, when there is one.
	 */
	export function focusLine() {
		const control = target();
		if (control && nowhere()) returnFocus(control, nowhere);
	}

	/** The notice can appear under the bottom navigation: bring it into view. */
	const reveal = (node: HTMLElement) => node.scrollIntoView({ block: 'nearest' });
</script>

<div class="top" class:at-desk={periodAt === 'desk'}>
	{#if back}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is built by the page (progressQuery, detail.ts) -->
		<a bind:this={backLink} class="back-link" href={back.href} data-testid="progress-back"
			><Icon name="chevron-left" size={16} />{back.label}</a
		>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	{/if}
	{#if period !== null && offline}
		<p bind:this={words} class="period" tabindex="-1" data-testid="progress-offline">
			{offlineLine(period)}
		</p>
	{:else if period !== null}
		<button
			bind:this={button}
			type="button"
			class="period"
			aria-haspopup="dialog"
			onpointerdown={sheet.prefetch}
			onpointerenter={sheet.prefetch}
			onclick={open}
			aria-label="{PERIOD_WORDS[period].line}, change"
			data-testid="progress-period">{PERIOD_WORDS[period].line}</button
		>
	{/if}
	{#if end}<div class="end">{@render end()}</div>{/if}
</div>
<!-- Without JavaScript the line opens nothing: the five periods as links, as before (D20). -->
{#if period !== null}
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
							aria-label="{name.before}{name.drawn}{name.after}"
							aria-current={option === period ? 'page' : undefined}>{name.drawn}</a
						>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</li>
				{/each}
			</ul>
		</nav>
	</noscript>
{/if}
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

	/* The weight view's phone has no period button (3.2); the desk's list column shows it as every
	   view's. The offline words stay at every width: on a phone they are the one sign of it. */
	.at-desk button.period {
		display: none;
	}

	.end {
		display: flex;
		align-items: center;
		flex: none;
	}

	@media (width >= 64rem) {
		:global([data-layout='split']) .at-desk button.period {
			display: block;
		}

		:global([data-layout='split']) .end {
			display: none;
		}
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
