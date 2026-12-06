<!--
  @component
  The sync status in words (sync-words.ts): Saved, Saving, Offline, N waiting, Can’t connect, N
  waiting, Retrying in n s, N need attention, Sign in to sync, Add a passkey to sync. Always words,
  never colour alone, in a polite status region, so a change is announced without moving focus.
  Two looks, one component (v2/12a): `variant="word"` is one quiet word of tertiary text with no
  icon and no pill, red only when the owner is needed, which the strength workout's top line draws
  before the clock; `pill` (the default) is the small bordered capsule with its icon that the run
  and class pages' header and the resume bar keep, with a warning tint when the owner is needed
  and Saved as quiet text with its check. With `onopen` (whenever there is something to show) it
  is a 44 px button that opens the sync sheet, the face inside it taking the hover (fine pointers)
  and the focus ring (the pill's box, the word's words); `onintent` (pointer down, hover, focus)
  lets the page fetch the sheet first. It sits flush right, so its box never depends on the words:
  the two longest any state can show sit hidden in the same grid cell, in tabular figures, and
  size it at every text size (counts stop at "999+"), and the 44 px height is held whether or not
  it is a button. A change of words, which comes without input, never moves or resizes it: the
  visible words are a new node each time, which counts no layout shift.
-->
<script lang="ts">
	import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
	import Icon from '../components/Icon.svelte';
	import { syncWords, type SyncWords } from './sync-words.ts';

	interface Props {
		/** null until the engine has read the outbox: the pill's place stays empty. */
		status: OutboxStatus | null;
		/** `word`: the strength top line's quiet word, with no icon; `pill`: the capsule. */
		variant?: 'pill' | 'word';
		onopen?: (event: MouseEvent) => void;
		onintent?: () => void;
	}

	let { status, variant = 'pill', onopen, onintent }: Props = $props();
	const words = $derived(status && syncWords(status));
	const widest = [
		syncWords({ state: 'unreachable', waiting: 1000 }).text,
		syncWords({ state: 'offline', pending: 1000 }).text
	];
</script>

{#snippet face(words: SyncWords, testid?: string)}
	<span
		class="pill"
		data-variant={variant}
		data-alert={words.alert || undefined}
		data-quiet={words.quiet || undefined}
		data-a={widest[0]}
		data-b={widest[1]}
		data-testid={testid}
	>
		{#key words.text}
			<span class="words"
				>{#if variant === 'pill'}<Icon
						name={words.icon}
						size={14}
						strokeWidth={2}
					/>{/if}{words.text}</span
			>
		{/key}
	</span>
{/snippet}

<div class="sync" role="status" data-testid="sync-status">
	{#if words}
		{#if onopen}
			<button
				type="button"
				class="hit"
				aria-haspopup="dialog"
				onclick={onopen}
				onpointerdown={onintent}
				onpointerenter={onintent}
				onfocus={onintent}
				data-testid="sync-pill"
			>
				{@render face(words)}
			</button>
		{:else}
			{@render face(words, 'sync-pill')}
		{/if}
	{/if}
</div>

<style>
	.sync {
		display: flex;
		align-items: center;
		min-width: 0;
		min-height: 2.75rem;
		margin-left: auto;
	}

	.pill {
		display: inline-grid;
		align-items: center;
		max-width: 100%;
		min-height: 1.75rem;
		padding: 0 var(--space-2);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-full);
		background: var(--color-surface-1);
		color: var(--color-text-secondary);
		font: inherit;
		font-size: var(--text-xs);
		font-weight: var(--weight-medium);
		font-variant-numeric: tabular-nums;
		text-align: start;
	}

	/* The words and the hidden longest words share one cell: it, not the words, sizes the pill. */
	.words,
	.pill::before,
	.pill::after {
		grid-area: 1 / 1;
	}

	.pill::before,
	.pill::after {
		padding-left: calc(14px + var(--space-1-5));
		visibility: hidden;
	}

	.pill::before {
		content: attr(data-a);
	}

	.pill::after {
		content: attr(data-b);
	}

	.words {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
	}

	/* Saved: quiet text with its check, flush with the reserved box's end (beside the title from
	   1024 px), with no pill around it, so no empty field the width of the longest words shows. */
	.pill[data-quiet] {
		justify-items: end;
		border-color: transparent;
		background: none;
	}

	.pill[data-alert] {
		border-color: color-mix(in srgb, var(--color-warning) 45%, transparent);
		background: color-mix(in srgb, var(--color-warning) 12%, var(--color-surface-1));
		color: light-dark(color-mix(in srgb, var(--color-warning) 82%, #000), var(--color-warning));
	}

	/* The button is the 44 px target; the pill inside it draws the state and the focus ring. */
	.hit {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.hit:focus-visible {
		outline: none;
	}

	.hit:focus-visible .pill {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.hit:hover .pill {
			border-color: var(--color-border-strong);
			background: var(--color-surface-3);
		}
	}
	/* The word (v2/12a, spec 3.2): the same box, one quiet line of words flush right, no icon. */
	.pill[data-variant='word'] {
		min-height: 0;
		padding: 0;
		/* Zero wide, but transparent: the shorthand alone resets the colour to currentcolor. */
		border: 0 solid transparent;
		background: none;
		font: var(--type-secondary);
		/* After the shorthand, which resets it (repo rule). */
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-tertiary);
		justify-items: end;
		text-align: end;
	}

	.pill[data-variant='word']::before,
	.pill[data-variant='word']::after {
		padding-left: 0;
	}

	/* Its border is 0 and its background none, set after the pill's alert tint: only the colour is red. */
	.pill[data-variant='word'][data-alert] {
		color: var(--color-danger);
	}

	.hit:focus-visible .pill[data-variant='word'] {
		outline: none;
	}

	.hit:focus-visible .pill[data-variant='word'] .words {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-xs);
	}

	@media (hover: hover) and (pointer: fine) {
		.hit:hover .pill[data-variant='word'] {
			background: none;
			color: var(--color-text);
		}

		.hit:hover .pill[data-variant='word'][data-alert] {
			color: var(--color-danger);
			text-decoration: underline 1px currentColor;
			text-underline-offset: 4px;
		}
	}
</style>
