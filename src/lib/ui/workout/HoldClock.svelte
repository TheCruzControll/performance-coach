<!--
  @component
  The hold of a timed set (v2/10f, spec 8.2, Paper B4): while the owner holds it, the set screen's
  block. The label line, the time held counting up from 0:00 in 112 px numerals, a 3 px bar
  filling to the target, and `of 0:45` under it. Read from the hold's start (a timestamp, so a
  reload resumes it exactly; set-screen-words.ts's holdReading) at each whole second on the
  screen's one clock (clock.ts), which it leads: the top line's clock turns on the same frame. The
  count goes on past the target, as the owner may hold longer, and a polite status says 'Time' as
  it is reached. The bar is one CSS animation of transform on the compositor over the target,
  full past it, started again from the timestamp on each return to the page; with motion reduced
  it steps once a second. Stop and the link under it are the set screen's (SetScreen.svelte).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { clock } from './clock.ts';
	import { HOLD_NAME, HOLD_REACHED, holdHint, holdReading } from './set-screen-words.ts';

	interface Props {
		/** The label line: `Plank · set 1 of 3`. */
		line: string;
		/** Epoch ms of Start's tap. */
		startedAt: number;
		/** The seconds it is held against: the set's time. */
		target: number;
	}

	let { line, startedAt, target }: Props = $props();

	let now = $state(Date.now());

	// Ticks on the whole seconds from the start, leading the screen's clock.
	$effect(() => {
		const anchor = startedAt;
		now = Date.now();
		return clock.join({ anchor, lead: true, tick: (at) => (now = at) });
	});

	const reading = $derived(holdReading(startedAt, target, now));
	/** An hour or more held, h:mm:ss: seven characters or more, a size down to fit the block. */
	const long = $derived(reading.time.length >= 7);

	// Back on the page (a locked phone, another app), the bar starts again from the timestamp: the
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

	/**
	 * What starts the bar's animation again: another hold or target, a return, or the target
	 * reached (then full, whatever the animation's timeline did meanwhile).
	 */
	const barKey = $derived(`${startedAt}:${target}:${returns}:${reading.reached}`);
	/** How far into the hold the bar starts, as its delay: what has passed, read as it restarts. */
	const delayMs = $derived.by(() => {
		void barKey;
		return untrack(() => Math.min(0, startedAt - Date.now()));
	});
</script>

<div class="hold" data-testid="hold">
	<p class="label">{line}</p>
	<p
		class="time"
		class:long
		style:--chars={long ? reading.time.length : undefined}
		role="timer"
		aria-label={HOLD_NAME}
		data-testid="hold-time"
	>
		{reading.time}
	</p>
	<div class="track" aria-hidden="true">
		{#key barKey}
			<div
				class="fill"
				data-testid="hold-bar"
				style:--progress={reading.progress}
				style:animation-duration="{target * 1000}ms"
				style:animation-delay="{delayMs}ms"
			></div>
		{/key}
	</div>
	<p class="hint">{holdHint(target)}</p>
	<span class="visually-hidden" role="status">{reading.reached ? HOLD_REACHED : ''}</span>
</div>

<style>
	/* Paper "B4 Holding": the resting screen's block, 48 above the action, the gutter at the sides.
	   The time sizes to it. */
	.hold {
		display: grid;
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-12)
			max(var(--gutter), var(--safe-left));
		container-type: inline-size;
	}

	.label {
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	/* 112/112 in Paper's 334 px block, smaller in a narrower one or at a large text size, as the
	   set's numeral; tabular, so only its text changes as it counts. */
	.time {
		justify-self: start;
		padding: var(--space-2) 0 var(--space-4);
		color: var(--color-text);
		font: var(--type-numeral-xl);
		font-size: min(var(--text-7xl), 34cqi);
		line-height: 1;
		letter-spacing: var(--tracking-hero);
		font-variant-numeric: lining-nums tabular-nums;
	}

	/* An hour or more (h:mm:ss, the XL would reach past the block): a size down, the numeral L's,
	   and smaller still where the block is too narrow for its characters (--chars) at 0.75 em
	   each, a margin over a tabular figure's width. Its line keeps the XL's height, so as the hour
	   turns nothing above it moves. */
	.time.long {
		font-size: min(var(--text-6xl), calc(100cqi / (var(--chars) * 0.75)));
		line-height: min(var(--text-7xl), 34cqi);
	}

	.track {
		height: 3px;
		border-radius: var(--radius-xs);
		background: var(--color-track);
		overflow: hidden;
	}

	/* Empty to full over the target (its duration and delay set inline), then full: a transform, so
	   the compositor runs it. */
	.fill {
		height: 100%;
		background: var(--color-text);
		transform-origin: left;
		animation-name: fill;
		animation-timing-function: linear;
		animation-fill-mode: both;
	}

	.hint {
		padding-top: var(--space-3-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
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
