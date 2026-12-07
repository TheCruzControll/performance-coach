<!--
  @component
  The recovery screen (v2/13c, Paper R3 "Recovery"): a planned recovery with a time is the resting
  screen again, and effort waits for the end. RestScreen's engine, unchanged: the time left in
  112 px numerals over a 3 px bar, read from the rest's timestamps (rest-words.ts's readRest,
  restAnchor, restBar) at each whole second on the screen's one clock (clock.ts), so it is exact
  after a reload. Over, it counts up, 'Recovery over', and a polite status says so as it ends.
  Tapping the time adds 30 seconds, in any phase. Below: the last segment run (Last, with Change,
  which opens its entry sheet for a correction) and the one coming (Next), and the one button:
  quiet while the recovery runs or is paused, amber once it is over. All of it is said by
  run-screen.ts's recoveryWords. Pause, Resume and Start the recovery again are the clock sheet's rows,
  not this screen's. The bar is one CSS animation of transform on the compositor, restarted from
  the timestamps on each change, phase and return to the page; with motion reduced it steps once a
  second. Start answers once the store is open (`disabled`); the view draws each recovery keyed and
  holds the pointer off a screen a tap has just swapped in for half a second (RunView's
  createSettle, settle.ts), so a double tap's second click never starts the next segment.
-->
<script lang="ts">
	import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
	import type { RestState } from '#lib/domain/workout/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import { clock } from '#lib/ui/workout/clock.ts';
	import { readRest, restAnchor, restBar } from '#lib/ui/workout/rest-words.ts';
	import { untrack } from 'svelte';
	import type { SegmentItem, SegmentValues } from './run-log.ts';
	import { recoveryWords } from './run-screen.ts';

	interface Props {
		rest: RestState;
		/** The workout's title, for the document's: 'Intervals · Run · Performance Coach'. */
		title: string;
		unit: ProfileDistanceUnit;
		/** The last segment logged before this recovery (lastLogged's), or null: no Last row. */
		last: Pick<SegmentValues, 'distanceMetres' | 'durationSeconds'> | null;
		/** The segment after this recovery, or null: no Next row, and the button reads Done. */
		next: SegmentItem | null;
		/** The store is not open yet: Start sends nothing. */
		disabled?: boolean;
		/** +30 s. */
		onadd: () => void;
		/** Start the interval, or Done: the recovery is logged and the next segment shows. */
		onstart: () => void;
		/** Change, on the Last row: the entry sheet on that segment; `onchangeintent` fetches it. */
		onchange: (event: MouseEvent) => void;
		onchangeintent?: () => void;
	}

	let {
		rest,
		title,
		unit,
		last,
		next,
		disabled = false,
		onadd,
		onstart,
		onchange,
		onchangeintent
	}: Props = $props();

	let now = $state(Date.now());

	// Ticks on the whole seconds the time turns over on, leading the screen's clock; a paused rest
	// shows no change.
	$effect(() => {
		const current = rest;
		now = Date.now();
		if (current.pausedAt !== null) return;
		return clock.join({ anchor: restAnchor(current), lead: true, tick: (at) => (now = at) });
	});

	const reading = $derived(readRest(rest, now));
	const over = $derived(reading.phase === 'over');
	const words = $derived(recoveryWords(reading, last, next, unit));

	function start() {
		if (disabled) return;
		onstart();
	}

	// Back on the page (a locked phone, another app), the bar starts again from the timestamps: the
	// animation's timeline may have stood still meanwhile.
	let returns = $state(0);
	$effect(() => {
		const back = () => {
			if (document.visibilityState !== 'visible') return;
			now = Date.now();
			returns += 1;
		};
		document.addEventListener('visibilitychange', back);
		return () => document.removeEventListener('visibilitychange', back);
	});

	/** What starts the bar's animation again: a change of the rest, its phase, or a return. */
	const barKey = $derived(
		`${rest.startedAt}:${rest.durationMs}:${rest.addedMs}:${rest.pausedAt}:${reading.phase}:${returns}`
	);
	const bar = $derived.by(() => {
		void barKey;
		return untrack(() => restBar(rest, Date.now()));
	});
	/**
	 * The document's title, set again only when its words change: under Done (Finish from the menu)
	 * the screen stays drawn, and a sync answer replaces the view `title` is read from.
	 */
	const documentTitle = $derived(`${title} · Run · Performance Coach`);
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<section
	class="recovery"
	aria-labelledby="recovery-name"
	data-phase={reading.phase}
	data-testid="rest-timer"
>
	<div class="room" aria-hidden="true"></div>
	<div class="rest">
		<h2 id="recovery-name" class="label">{words.label}</h2>
		<button
			type="button"
			class="time"
			aria-label={words.timeName}
			data-testid="rest-time"
			onclick={onadd}>{reading.time}</button
		>
		<div class="track" aria-hidden="true">
			{#key barKey}
				<div
					class="fill"
					data-testid="rest-bar"
					style:--progress={reading.progress}
					style:animation-duration="{bar.durationMs}ms"
					style:animation-delay="{bar.delayMs}ms"
					style:animation-play-state={bar.running ? 'running' : 'paused'}
				></div>
			{/key}
		</div>
		<p class="hint">{words.hint}</p>
		<span class="visually-hidden" role="status">{over ? 'Recovery over' : ''}</span>
	</div>
	<div class="rows" data-testid="rest-next">
		{#if words.last}
			<div class="row has-line" data-testid="recovery-last">
				<span class="row-label">Last</span>
				<span class="row-value">{words.last}</span>
				<button
					type="button"
					class="change"
					aria-haspopup="dialog"
					onclick={onchange}
					onpointerdown={onchangeintent}
					onfocus={onchangeintent}
					data-testid="recovery-change">Change</button
				>
			</div>
		{/if}
		{#if words.next}
			<div class="row">
				<span class="row-label">Next</span>
				<span class="row-value">{words.next.value}</span>
				<span class="trailing">{words.next.trailing}</span>
			</div>
		{/if}
	</div>
	<div class="action">
		<!-- One button that changes its words and weight, so the focus stays on it once over. -->
		<Button
			variant={over ? 'primary' : 'secondary'}
			size="lg"
			block
			{disabled}
			onclick={start}
			data-testid="start-next">{words.button}</Button
		>
	</div>
</section>

<style>
	.recovery {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.room {
		flex: 1;
	}

	/* Paper "R3 Recovery" › Rest: padding-bottom 44, the gutter at the sides. */
	.rest {
		display: grid;
		padding: 0 var(--gutter) var(--space-11);
	}

	.label {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The time is the Add 30 seconds button: a 112 px clock, its own colour and no box. */
	.time {
		justify-self: start;
		margin: 0;
		padding: var(--space-2) 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text);
		cursor: pointer;
		font: var(--type-numeral-xl);
		line-height: 1;
		letter-spacing: var(--tracking-hero);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.time:focus-visible,
	.change:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.recovery[data-phase='paused'] .time {
		color: var(--color-text-secondary);
	}

	@media (hover: hover) and (pointer: fine) {
		.time:hover {
			color: var(--color-text-secondary);
		}

		.change:hover {
			color: var(--color-text);
		}
	}

	/* A 3 px track; the fill is the rest's own text colour, and paused it is tertiary. */
	.track {
		height: 3px;
		border-radius: var(--radius-xs);
		background: var(--color-track);
		overflow: hidden;
	}

	/* Empty to full over the rest (its duration, delay and play state set inline): a transform,
	   so the compositor runs it. */
	.fill {
		height: 100%;
		background: var(--color-text);
		transform-origin: left;
		animation-name: fill;
		animation-timing-function: linear;
		animation-fill-mode: both;
	}

	.recovery[data-phase='paused'] .fill {
		background: var(--color-text-tertiary);
	}

	.hint {
		padding-top: var(--space-3-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.rows {
		padding: 0 var(--gutter) var(--space-7);
	}

	/* Two rows of 60 px, the first with its hairline under. */
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 3.75rem; /* 60, Paper */
	}

	.row.has-line {
		border-bottom: 1px solid var(--color-hairline);
	}

	/* 84 px, Paper's label column; 15/18. */
	.row-label {
		flex: 0 0 5.25rem;
		font: var(--weight-regular) var(--text-sm) / 1.2 var(--font-sans);
		color: var(--color-text-tertiary);
	}

	.row-value {
		flex: 1;
		min-width: 0;
		font: var(--type-row);
		color: var(--color-text);
		font-variant-numeric: lining-nums tabular-nums;
		overflow-wrap: anywhere;
	}

	.trailing {
		font: var(--weight-regular) var(--text-sm) / 1.2 var(--font-sans);
		color: var(--color-text-secondary);
		white-space: nowrap;
	}

	/* Change: a text link, its box 44 × 44. */
	.change {
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--weight-regular) var(--text-sm) / 1.2 var(--font-sans);
		cursor: pointer;
	}

	.action {
		padding: 0 var(--gutter) max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	/* Reduced motion: no animation; the bar steps to the reading's progress once a second. No
	   transition either: base.css gives every element a 0.01 ms one, which WebKit can hold. */
	@media (prefers-reduced-motion: reduce) {
		.fill {
			animation-name: none;
			transition-property: none;
			transform: scaleX(var(--progress));
		}
	}

	@keyframes fill {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(1);
		}
	}
</style>
