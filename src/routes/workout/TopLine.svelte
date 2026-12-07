<!--
  @component
  The workout's top line in focus mode (v2/10d, spec 3.2): the × at the left (the `close` snippet:
  the workout menu's trigger until v2/11's Leaving), and at the right the sync status (`status`,
  one quiet word, v2/12a) and a dot before the clock (`time`, the stopwatch, plain): 'Saved · 12:40'.
  The dot shows only between a word and a clock (Done has no clock, Finished no clock). No title:
  the exercise is the screen; the workout's title stays the page's heading for assistive tech,
  visually hidden (`title`; 'Workout' while restoring). Each place is kept while its piece loads,
  the × a 44 × 44 box, so the line never moves when they arrive. It applies --safe-top and the
  side safe areas itself, as the workout's header did; at a desk it sits at the window's corners,
  40 px down and 48 px in (v2/10e). With `back` (Done, before Finish, v2/10g, D12) the ×'s place
  holds the app's back link instead, its way back: '‹ Workout' from Done, '‹ Interval 3' (the
  segment Segments came from, v2/13), '‹ Back squat' from All exercises (v2/11d): `back` gives its
  words, its test id (`keep-going` for the first two) and what it does; Add an exercise and Add my
  own (v2/11e) take a `mark: 'close'`: a × named 'Close' in the ×'s own box. Kind-agnostic, so the run
  and class pages take it in v2/13. Keeps `data-testid="workout-header"`, which the
  safe-area checks read.
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import IconButton from '#lib/ui/components/IconButton.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		/** The workout's title, the page's heading for assistive tech; null while restoring. */
		title: string | null;
		/** The ×: the workout menu's trigger. */
		close?: Snippet;
		/** The workout's title is drawn as the page's h1; false when a screen in its place has its own. */
		heading?: boolean;
		/**
		 * The way back, in the ×'s place: its words after the chevron, test id and tap; `mark: 'close'`
		 * (Add an exercise, Add my own, v2/11e) is a × named `label` in the workout's own × box.
		 */
		back?: { label: string; testid: string; mark?: 'back' | 'close'; onclick: () => void };
		/** The sync status, once it has loaded. */
		status?: Snippet;
		/** The clock, when there is a workout to time and it has loaded. */
		time?: Snippet;
	}

	let { title, heading = true, close, back, status, time }: Props = $props();

	/** Between the word and the clock, as Paper's one text draws it: U+0020 U+00B7 U+0020. A value, not
	    markup, which Svelte would trim. */
	const DOT = ' · ';
</script>

<header class="top" data-testid="workout-header">
	{#if heading}<h1 class="visually-hidden">{title ?? 'Workout'}</h1>{/if}
	{#if back?.mark === 'close'}
		<!-- The × of a screen that is a task: the workout's own × box, where the menu's × sits. -->
		<div class="close" data-mark="close">
			<IconButton
				icon="close"
				label={back.label}
				onclick={back.onclick}
				data-testid={back.testid}
			/>
		</div>
	{:else if back}
		<button type="button" class="back-link" onclick={back.onclick} data-testid={back.testid}
			><Icon name="chevron-left" size={16} /> {back.label}</button
		>
	{:else}
		<!-- The ×'s place, kept while the menu loads. -->
		<div class="close">{@render close?.()}</div>
	{/if}
	<div class="right">
		{@render status?.()}
		<span class="dot" aria-hidden="true">{DOT}</span>
		{@render time?.()}
	</div>
</header>

<style>
	/* Paper "Top": 44 tall, 12 under the status bar, the gutter at the sides. */
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: calc(var(--safe-top) + var(--space-3) + var(--touch-target));
		padding: calc(var(--safe-top) + var(--space-3)) max(var(--gutter), var(--safe-right)) 0
			max(var(--gutter), var(--safe-left));
	}

	/* The ghost ×'s 16 px glyph lines up with the gutter, its 44 px target overhanging it. */
	.close {
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--touch-target);
		height: var(--touch-target);
		margin-left: calc((var(--touch-target) - 1rem) / -2);
	}

	/* A task screen's ×, like the menu's: a 16 px glyph in its 44 px target (Paper "Top"). */
	.close[data-mark='close'] :global(.icon-btn svg) {
		width: 1rem;
		height: 1rem;
	}

	/* The app's back link (layout.css), as a button, on the line: no space of its own above it. */
	.back-link {
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}

	/* The rest of the line, the status and the clock at its end: the status arriving beside the
	   clock grows nothing that is on screen, so the app starting shifts no layout. */
	.right {
		display: flex;
		flex: 1;
		align-items: center;
		justify-content: flex-end;
		/* The dot is the space between the word and the clock (v2/12a). */
		gap: 0;
		min-width: 0;
		min-height: var(--touch-target);
	}

	/* Paper 'Saved · 12:40': one text, so the dot's spaces are drawn (U+0020 U+00B7 U+0020). It shows
	   only between a word and a clock: Done (no clock) and Finished (the word alone) have none, and
	   it appears with them, a box that is new, not a shift. */
	.dot {
		display: none;
		white-space: pre;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.right:has(:global([data-testid='sync-pill'])):has(:global([role='timer'])) .dot {
		display: inline;
	}

	/* At a desk the line sits at the window's corners, 40 down and 48 in, with no bar (Paper 11
	   "Workout" › Top, v2/10e). */
	@media (width >= 64rem) {
		.top {
			padding: calc(var(--safe-top) + var(--space-10)) var(--space-12) 0;
		}
	}
</style>
