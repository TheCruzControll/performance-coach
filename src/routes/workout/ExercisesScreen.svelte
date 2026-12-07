<!--
  @component
  All exercises (v2/11d, D1): the session's exercises as a screen beside the set, not a sheet. The
  strength view (StrengthView.svelte) draws it in the set's place, with the top line's '‹ Back
  squat' (ActiveWorkout.aside) instead of the × and the clock, and keeps the set underneath. Its
  heading is the workout's title, under it how many planned sets are done and the time on the
  clock (ticking, or the paused reading), then one row per exercise: its superset label ('A1 '),
  its name and, at the end, what it says (exerciseRowWords: 'Set 2 of 4' on the current one, in
  600 with the aria-current="step" of a list; 'Done', 'Skipped', '1 of 3 sets', '3 × 10'). A tap
  makes that exercise current (`ongo`: a goTo, stored with the workout) and closes the screen.
  Add an exercise, after the last, is the picker, a screen in this one's place (`onadd`; v2/11e: Back returns here). The section's
  test id stays the old side list's, `workout-side`; `data-aside` is its seam for the desk's
  top-anchoring (workout/+page.svelte). Code-split: the strength view loads it.
-->
<script lang="ts">
	import { formatDuration } from '#lib/domain/units.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import { setTally } from '#lib/domain/workout/selectors.ts';
	import { startStopwatch, stopwatchElapsed } from '#lib/domain/workout/timers.ts';
	import { clock } from '#lib/ui/workout/clock.ts';
	import MenuRow from './MenuRow.svelte';
	import type { ExerciseItem } from './sheet-rows.ts';
	import { exerciseRowWords, exercisesLine } from './sheet-words.ts';

	interface Props {
		view: WorkoutView;
		items: readonly ExerciseItem[];
		/** The current exercise's position. */
		current?: number;
		/** Makes the exercise at `position` current. */
		ongo: (position: number) => void;
		/** Add an exercise: the picker, in this screen's place. */
		onadd: (event: MouseEvent) => void;
		/** Add an exercise's first touch: fetch the picker. */
		onaddintent: () => void;
		/**
		 * A set this device could not save, in the set screen's words: the screen hides that set and
		 * its Try again, so it says so here, with the same Try again.
		 */
		unsaved?: string | null;
		onretry?: () => void;
	}

	let { view, items, current, ongo, onadd, onaddintent, unsaved = null, onretry }: Props = $props();

	// Once the set is saved, its line and the Try again that held the focus go, and the focus
	// would fall to the page: it goes to the title, unless the owner has moved it since.
	let retried = $state(false);
	let title: HTMLElement | undefined = $state();
	$effect(() => {
		if (unsaved || !retried) return;
		retried = false;
		const at = document.activeElement;
		if (!at || at === document.body) title?.focus({ preventScroll: true });
	});

	const started = $derived(Date.parse(view.workout.startedAt));
	const stopwatch = $derived(
		view.device.stopwatch.startedAt === null ? startStopwatch(started) : view.device.stopwatch
	);

	// The time ticks as the top line's clock did, on the screen's one clock; paused, it stands still.
	let now = $state(Date.now());
	$effect(() => {
		now = Date.now();
		const { runningSince, accumulatedMs } = stopwatch;
		if (runningSince === null) return;
		return clock.join({ anchor: runningSince - accumulatedMs, tick: (at) => (now = at) });
	});
	const line = $derived(
		exercisesLine(
			setTally(view),
			formatDuration(Math.floor(stopwatchElapsed(stopwatch, now) / 1000))
		)
	);
</script>

<section data-aside aria-labelledby="exercises-title" data-testid="workout-side">
	<header>
		<h1 id="exercises-title" tabindex="-1" bind:this={title}>{view.workout.title}</h1>
		<p data-testid="exercises-line">{line}</p>
		{#if unsaved}
			<p class="unsaved" role="alert" data-testid="aside-not-saved">
				{unsaved}
				<button
					type="button"
					class="retry"
					onclick={() => {
						retried = true;
						onretry?.();
					}}
					data-testid="aside-try-again">Try again</button
				>
			</p>
		{/if}
	</header>
	<div class="list">
		<ol>
			{#each items as item (item.position)}
				{@const here = item.position === current}
				<li>
					<MenuRow
						current={here}
						trailing={exerciseRowWords(item, here)}
						onclick={() => ongo(item.position)}
						data-testid="exercise-row"
						>{item.label ? `${item.label} ` : ''}<span data-testid="exercise-row-name"
							>{item.name}</span
						></MenuRow
					>
				</li>
			{/each}
		</ol>
		<MenuRow quiet plus onpointerdown={onaddintent} onclick={onadd} data-testid="exercise-list-add"
			>Add an exercise</MenuRow
		>
	</div>
</section>

<style>
	/* The gutters at the sides, the home indicator's inset under the last row. */
	section {
		padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
	}

	/* Paper D1: the title block 40 under the top line, 8 between its lines; 28 under it. */
	header {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.unsaved {
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.retry {
		min-height: 44px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--color-text);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}

	.retry:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	h1 {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	p {
		font: var(--type-body);
		/* After the shorthand, which resets the numerals' variant. */
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-secondary);
	}

	.list {
		padding-block: var(--space-7) max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	ol {
		padding: 0;
		list-style: none;
	}

	/* The last exercise keeps its hairline, before Add an exercise, which has none. */
	.list ol > li:last-child > :global(.row) {
		border-bottom-color: var(--color-hairline);
	}
</style>
