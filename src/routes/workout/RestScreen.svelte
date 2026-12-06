<!--
  @component
  The resting screen (v2/10b, 6.2): while a rest is held after a set, the rest is the whole
  screen. The time left in 112 px numerals over a 3 px bar, read from the rest's timestamps
  (rest-words.ts's readRest, restAnchor and restBar) at each whole second on the screen's one clock
  (clock.ts), so it is exact after a reload and the top line's clock turns on the same frame. Over,
  it counts up, 'Rest over', and a polite status says so as it ends. Tapping the time adds 30
  seconds, in any phase. Below: how hard the set just done was (EffortRow, asked once, sent by the
  caller), the set at hand after this rest (the Next row), and the one button: 'Start next set'
  while the rest runs, 'Start set 3' or 'Start Bench press' once it is over. Pause, Resume and
  Reset are the clock sheet's rows (ClockSheet.svelte), not this screen's. The bar is one CSS
  animation of transform on the compositor, restarted from the timestamps on each change, phase
  and return to the page; with motion reduced it steps once a second. Everything said is in
  set-screen-words.ts (restNext, restButton, restHint, restTimeName) and rest-words.ts.
  The set this rest follows not saved on this device (`unsaved`, v2/10d): as the set screen says
  it (W8), the hint is the one red line and the button reads Try again (`onretry`), while the rest
  runs on above them; once saved, it is Start next set again.
-->
<script lang="ts">
	import type { RestState } from '#lib/domain/workout/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import { clock } from '#lib/ui/workout/clock.ts';
	import { readRest, restAnchor, restBar } from '#lib/ui/workout/rest-words.ts';
	import {
		type NextSetInput,
		restButton,
		restHint,
		restNext,
		restTimeName
	} from '#lib/ui/workout/set-screen-words.ts';
	import { untrack } from 'svelte';

	interface Props {
		rest: RestState;
		/** The effort picked for the set this rest follows, or null: none yet. */
		effort: number | null;
		/** The set at hand after this rest (the Next row, the button's words). */
		next: NextSetInput;
		/** +30 s. */
		onadd: () => void;
		/** An effort picked, once per pick. */
		onpick: (effort: number) => void;
		/** Start next set, or Start set 3 once over: the rest clears, the next set's screen shows. */
		onnext: () => void;
		/** What this device could not save, in words (set-screen-words.ts's notSavedLine), or null. */
		unsaved?: string | null;
		/** Try again, while something is not saved. */
		onretry?: () => void;
	}

	let {
		rest,
		effort,
		next,
		onadd,
		onpick,
		onnext,
		unsaved = null,
		onretry = () => {}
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
	const following = $derived(restNext(next));
	const button = $derived(restButton(reading.phase, next));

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
</script>

<section
	class="resting"
	aria-label="Rest timer"
	data-phase={reading.phase}
	data-testid="rest-timer"
>
	<div class="room"></div>
	<div class="rest">
		<p class="label">{reading.label}</p>
		<button
			type="button"
			class="time"
			aria-label={restTimeName(reading)}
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
		{#if unsaved}
			<p class="hint error" role="alert" data-testid="not-saved">{unsaved}</p>
		{:else}
			<p class="hint">{restHint(reading.phase)}</p>
		{/if}
		<span class="visually-hidden" role="status">{over ? 'Rest over' : ''}</span>
	</div>
	<div class="effort">
		<EffortRow value={effort} {onpick} />
	</div>
	<div class="next" data-testid="rest-next">
		<span class="next-label">Next</span>
		<span class="next-value">{following.value}</span>
		<span class="next-trailing">{following.trailing}</span>
	</div>
	<div class="action">
		<!-- One button that changes its words and weight, so the focus stays on it once over, and
		     while something is not saved, when it is Try again. -->
		<Button
			variant={over || unsaved ? 'primary' : 'secondary'}
			size="lg"
			block
			onclick={unsaved ? onretry : onnext}
			data-testid="start-next">{unsaved ? 'Try again' : button}</Button
		>
	</div>
</section>

<style>
	.resting {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.room {
		flex: 1;
	}

	.rest {
		display: grid;
		padding: 0 var(--gutter) var(--space-12);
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

	.time:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.resting[data-phase='paused'] .time {
		color: var(--color-text-secondary);
	}

	@media (hover: hover) and (pointer: fine) {
		.time:hover {
			color: var(--color-text-secondary);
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

	.resting[data-phase='paused'] .fill {
		background: var(--color-text-tertiary);
	}

	.hint {
		padding-top: var(--space-3-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.hint.error {
		color: var(--color-danger);
	}

	.effort {
		padding: 0 var(--gutter) var(--space-11);
	}

	.next {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: 0 var(--gutter) var(--space-6);
	}

	/* 84 px, Paper's label column. */
	.next-label {
		flex: 0 0 5.25rem;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.next-value {
		flex: 1;
		min-width: 0;
		font: var(--type-body);
		line-height: 1.4118; /* 17/24, Paper */
		color: var(--color-text);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.next-trailing {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		white-space: nowrap;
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
