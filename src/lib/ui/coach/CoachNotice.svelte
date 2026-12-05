<!--
  @component
  How the coach says a state, worded in coach-notices.ts and drawn in its shape (v2/19d, section
  5.5):
  - failed: a red line (the state's name, with a full stop) and what to do next, announced at once
    (role="alert"), then a 'Try again' row where trying again can work: an answer that timed out,
    was interrupted or failed on the coach's side, a message that could not be sent, a piece of
    the screen that did not load, a write that did not go through. Raised while a sheet is open,
    the page behind it is inert, so its words are said from inside the sheet as well
    (sheet-alert.ts).
  - reply: a paragraph in the coach's voice, read politely (role="status"): offline (with a 'Try
    again' row), the daily limit and an unavailable coach (with rows to Today's workout and The
    week, `elsewhere`), a rate limit, a refusal, a conversation not found, and why the coach
    cannot run. A rate limit's Try again, once its wait is over, is a quiet link under it.
  - quiet: one tertiary line with its link: another answer still running (Try again), an answer
    the owner stopped (Ask again, which puts the question back in the composer).
  The empty state is EmptyState. The action is offered only with `onretry`, and is busy while
  `retrying`; `retry` overrides whether the state offers it (a rate limit's, once its wait is
  over). `children` adds what a failure or a reply needs under its words (a rate limit's end
  time, read once). `live={false}` draws an ending from the conversation's history with no live
  role: it says what happened before, and drawing it again (the stored messages read anew, a
  Retry in its place) must not announce it again. `onshown` is told when a reply is in the page,
  with its element, which focus can be put on (not a Tab stop): after a key it shows the ring.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import EmptyState from '../components/EmptyState.svelte';
	import Icon from '../components/Icon.svelte';
	import ListRow from '../components/ListRow.svelte';
	import { sheetAlert } from '../sheet-alert.ts';
	import { COACH_NOTICES, STOPPED, TRY_AGAIN, type CoachNoticeKind } from './coach-notices.ts';

	interface Props {
		kind: CoachNoticeKind;
		onretry?: () => void;
		retrying?: boolean;
		retry?: boolean;
		/** It happened now: announced (a failure at once, the rest politely). Else history, read in place. */
		live?: boolean;
		/**
		 * A reply (Shape R) is in the page, with its rows: called with its element once it is drawn,
		 * so focus can be put on it then (the Coach screen does, when the reply shuts its composer).
		 */
		onshown?: (reply: HTMLElement) => void;
		'data-testid'?: string;
		children?: Snippet;
	}

	let {
		kind,
		onretry,
		retrying = false,
		retry,
		live = true,
		onshown,
		'data-testid': testId,
		children
	}: Props = $props();

	const copy = $derived(COACH_NOTICES[kind]);
	const offers = $derived(Boolean((retry ?? copy.retry) && onretry));
	const action = $derived(kind === 'cancelled' ? STOPPED.again : TRY_AGAIN);
	/** A reply's words: the text colour, unless Paper draws them quieter. */
	const voice = $derived(
		kind === 'offline' ? 'quiet' : kind === 'rate_limited' ? 'secondary' : undefined
	);

	function press() {
		if (!retrying) onretry?.();
	}
</script>

{#snippet row()}
	<div class="then">
		<button
			type="button"
			class="row"
			aria-busy={retrying || undefined}
			disabled={retrying}
			onclick={press}
			>{action}<span class="chevron"><Icon name="chevron-right" size={14} /></span></button
		>
	</div>
{/snippet}

{#snippet link()}
	<span class="link"
		><button
			type="button"
			class="text-link again"
			aria-busy={retrying || undefined}
			disabled={retrying}
			onclick={press}>{action}</button
		></span
	>
{/snippet}

{#if kind === 'empty'}
	<EmptyState compact title={copy.title} description={copy.body} data-testid={testId} />
{:else if copy.shape === 'failed'}
	<div
		class="ending failed"
		role={live ? 'alert' : undefined}
		data-shape="failed"
		data-testid={testId}
		{@attach live && sheetAlert(`${copy.reply} ${copy.body}`)}
	>
		<p class="line">{copy.reply}</p>
		<p class="body">{copy.body}</p>
		{@render children?.()}
		{#if offers}{@render row()}{/if}
	</div>
{:else if copy.shape === 'reply'}
	<!-- Focus can be put here (the Coach screen does, when the reply shuts its composer), not Tab. -->
	<div
		class="ending reply"
		tabindex="-1"
		role={live ? 'status' : undefined}
		data-shape="reply"
		data-voice={voice}
		data-testid={testId}
		{@attach onshown}
	>
		<p class="words">{copy.reply}</p>
		{@render children?.()}
		{#if copy.elsewhere?.length}
			<div class="rows">
				{#each copy.elsewhere as place (place.href)}
					<ListRow title={place.label} href={place.href} value={place.value} />
				{/each}
			</div>
		{/if}
		{#if offers}
			{#if kind === 'offline'}{@render row()}{:else}<p class="follow">{@render link()}</p>{/if}
		{/if}
	</div>
{:else}
	<p
		class="ended quiet ending"
		data-testid={testId}
		role={live ? 'status' : undefined}
		data-shape="quiet"
	>
		<span>{copy.reply}</span>
		{#if offers}{@render link()}{/if}
	</p>
{/if}

<style>
	.ending {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* Shape F: the red line, what to do next under it, and Try again as a row. */
	.failed {
		display: grid;
	}

	.line {
		font: var(--type-body);
		color: var(--color-danger);
	}

	.body {
		padding-top: var(--space-1);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* Shape R: the coach's words, then its rows. Focus put on it after a key shows the ring around
	   them (base.css's :focus-visible); after a tap or a click it shows none. */
	.reply {
		display: grid;
	}

	.reply:focus-visible {
		outline-offset: 2px;
	}

	.words {
		font: var(--type-body);
		color: var(--color-text);
	}

	.reply[data-voice='secondary'] .words {
		color: var(--color-text-secondary);
	}

	.reply[data-voice='quiet'] .words {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* The daily limit's rows sit 12 px under its words (Paper, 'Daily limit'). */
	.rows {
		padding-top: var(--space-3);
	}

	.follow {
		padding-top: var(--space-2);
		font: var(--type-secondary);
	}

	/* Shape S: one quiet line, its link at the end. */
	.quiet {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Try again as a 60 px row, 8 px under the words: 17/22 600 and the chevron at the end. */
	.then {
		padding-top: var(--space-2);
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem;
		padding: var(--space-2) 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		font: var(--type-button);
		color: var(--color-text);
		text-align: start;
		cursor: pointer;
	}

	.row:disabled {
		cursor: progress;
	}

	/* The tint reaches 8 px past the words (ListRow's), so it never moves the layout. */
	.row:active:enabled {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover:enabled {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.chevron {
		display: grid;
		flex: none;
		color: var(--color-text-tertiary);
	}

	/* A link's 44 px hit area through ::after, the line's height unchanged. */
	.link {
		position: relative;
		display: inline-block;
	}

	.link .text-link::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}

	.link .text-link:disabled {
		cursor: progress;
	}
</style>
