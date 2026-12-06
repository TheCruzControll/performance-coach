<!--
  @component
  The workout's running time, pauses left out (timers.ts), ticking on its whole seconds while it
  runs, on the screen's one clock (clock.ts): while a rest runs it changes on the rest timer's
  frame, at most a second after its own turn, so the two never tick apart. A
  timer role, which is not announced every second. With its handlers, the time itself is the
  Pause button while it runs; once paused (the time dimmed and called paused) it opens Resume and
  Reset (onoptions), so the header never gains a control. The button lies over the time, 44 px
  tall and at least 44 px wide, so the time keeps its width and the header's row its height in both
  states.
  With `onopen` (the strength workout's top line, v2/11a) the one button opens the clock's sheet in
  both states instead, named 'Workout clock' ('…, paused'); Pause and Resume are rows of the sheet.
  `variant="plain"` (the strength workout's top line, v2/10d): the time alone, 15/22 tertiary, with
  no icon, pill or border; paused, it reads the same, and says so in its name.
-->
<script lang="ts">
	import { formatDuration } from '#lib/domain/units.ts';
	import { stopwatchElapsed } from '#lib/domain/workout/timers.ts';
	import type { StopwatchState } from '#lib/domain/workout/index.ts';
	import Icon from '../components/Icon.svelte';
	import { clock } from './clock.ts';

	interface Props {
		stopwatch: StopwatchState;
		label?: string;
		onpause?: () => void;
		/** Paused, the time opens Resume and Reset. */
		onoptions?: () => void;
		/** The time opens the clock's sheet, running or paused (it never pauses on a tap). */
		onopen?: () => void;
		/** A pill with its icon (the resume bar, the run and class pages), or the time alone. */
		variant?: 'pill' | 'plain';
	}

	let {
		stopwatch,
		label = 'Workout time',
		onpause,
		onoptions,
		onopen,
		variant = 'pill'
	}: Props = $props();

	let now = $state(Date.now());

	$effect(() => {
		now = Date.now();
		const { runningSince, accumulatedMs } = stopwatch;
		if (runningSince === null) return;
		// Its reading turns over each whole second on from when it would have read 0.
		return clock.join({ anchor: runningSince - accumulatedMs, tick: (at) => (now = at) });
	});

	const elapsed = $derived(formatDuration(Math.floor(stopwatchElapsed(stopwatch, now) / 1000)));
	const paused = $derived(stopwatch.runningSince === null);
</script>

<span class="clock">
	<span class="face">
		<span
			class="stopwatch"
			role="timer"
			aria-label={paused ? `${label}, paused` : label}
			data-paused={paused ? '' : undefined}
			data-variant={variant}
			data-testid="stopwatch"
		>
			{#if variant === 'pill'}
				<Icon name={!onpause ? 'clock' : paused ? 'play' : 'pause'} size={16} />
			{/if}
			<span class="time">{elapsed}</span>
		</span>
		{#if onopen}
			<button
				type="button"
				class="toggle"
				aria-label={paused ? 'Workout clock, paused' : 'Workout clock'}
				aria-haspopup="dialog"
				onclick={(event) => {
					// Safari never focuses a tapped button: the sheet returns focus to what has it.
					event.currentTarget.focus();
					onopen();
				}}
				data-testid="workout-clock"
			></button>
		{:else if onpause && onoptions}
			<!-- One button that changes, so the focus stays on it. -->
			<button
				type="button"
				class="toggle"
				aria-label={paused ? 'Workout time paused: resume or reset' : 'Pause workout time'}
				aria-haspopup={paused ? 'dialog' : undefined}
				onclick={paused ? onoptions : onpause}
			></button>
		{/if}
	</span>
</span>

<style>
	.clock {
		display: inline-flex;
		align-items: center;
	}

	.face {
		position: relative;
		display: inline-flex;
	}

	/* 44 × 44 at least, centred on the time: the plain time alone is narrower than a target. */
	.toggle {
		position: absolute;
		top: 50%;
		left: 50%;
		width: max(100%, var(--touch-target));
		height: var(--touch-target);
		translate: -50% -50%;
		/* Its hover paints the time's pill only, not the whole 44 px. */
		padding-block: calc((var(--touch-target) - 2rem) / 2);
		background-clip: content-box;
		border-radius: var(--radius-full);
	}

	@media (hover: hover) and (pointer: fine) {
		.toggle:hover {
			background-color: color-mix(in srgb, var(--color-text) 8%, transparent);
		}
	}

	.stopwatch {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		min-height: 2rem;
		padding: var(--space-1) var(--space-3);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border);
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
	}

	.time {
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
	}

	.stopwatch[data-paused] .time {
		color: var(--color-text-secondary);
	}

	/* The time alone, tertiary in both states (Paper's clock): its name says when it is paused. */
	.stopwatch[data-variant='plain'] {
		padding: var(--space-1) 0;
		border: 0;
		background: none;
	}

	.stopwatch[data-variant='plain'] .time {
		font: var(--type-secondary);
		/* After the shorthand, which resets the numerals' variant. */
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-tertiary);
	}
</style>
