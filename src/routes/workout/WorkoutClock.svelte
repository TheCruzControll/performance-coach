<!--
  @component
  The header's stopwatch for the workout shown: this device's, or, before this device has started
  one, the time since the workout started. Loaded with the view, never in the first render. It
  can be paused, resumed and reset: device actions, stored with the workout, so a reload keeps
  them. A tap before the store is open (right after the first paint) waits for it, and is decided
  then, on the workout as the store has it, at the time of the tap. One this device never
  started starts from the workout's start first. Paused, the time opens a sheet with Resume and
  Reset, so the header holds one control and keeps its geometry in both states. The sheet loads
  once the first frame has painted, so the first paint waits for the stopwatch alone; a tap
  before then opens it as it arrives.
  With `onopen` (the strength workout's top line, v2/11a) the time opens the clock's sheet instead
  (ClockSheet.svelte, in the Shell): Pause, Resume and Reset are its rows, and this component
  draws no sheet of its own; the acts it writes are stopwatchTap's (timers.ts).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { ChunkLoad, StoreWrite } from '#lib/client/workout/active.svelte.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import { startStopwatch, stopwatchTap } from '#lib/domain/workout/timers.ts';
	import type BottomSheetComponent from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Stopwatch from '#lib/ui/workout/Stopwatch.svelte';
	import { afterPaint } from './lazy.ts';

	interface Props {
		view: WorkoutView;
		/** Writes through the page's store, now or once it opens (ActiveWorkout.write). */
		write: StoreWrite;
		/** The page's chunk loader, for the sheet. */
		load: ChunkLoad;
		/** The header's pill, or the strength top line's plain time (v2/10d). */
		variant?: 'pill' | 'plain';
		/** The time opens the clock's sheet (the strength top line); no paused sheet of its own. */
		onopen?: () => void;
	}

	let { view, write, load, variant = 'pill', onopen }: Props = $props();

	let BottomSheet = $state.raw<typeof BottomSheetComponent | null>(null);
	onMount(() => {
		// The clock's sheet (onopen) draws its own, in the menu's chunk.
		if (onopen) return;
		afterPaint(() => {
			void load(() => import('#lib/ui/components/BottomSheet.svelte')).then((module) => {
				if (module) BottomSheet = module.default;
			});
		});
	});

	const started = $derived(Date.parse(view.workout.startedAt));
	const stopwatch = $derived(
		view.device.stopwatch.startedAt === null ? startStopwatch(started) : view.device.stopwatch
	);

	function act(type: 'stopwatch.pause' | 'stopwatch.resume' | 'stopwatch.reset') {
		const at = Date.now();
		write((store) => {
			const [action, ...followUps] = stopwatchTap(view, type, at);
			store.dispatch(action!, ...followUps);
		});
	}

	let options = $state(false);
	function choose(type: 'stopwatch.resume' | 'stopwatch.reset') {
		act(type);
		options = false;
	}
</script>

<!-- Its controls show from the first render, so the header never shifts when the store opens. -->
<Stopwatch
	{stopwatch}
	{variant}
	onpause={() => act('stopwatch.pause')}
	onoptions={() => (options = true)}
	{onopen}
/>
{#if BottomSheet && !onopen}
	<BottomSheet bind:open={options} title="Workout time paused" data-testid="stopwatch-sheet">
		{#snippet footer()}
			<div class="actions">
				<Button block icon="play" onclick={() => choose('stopwatch.resume')}
					>Resume workout time</Button
				>
				<Button block variant="danger" icon="refresh" onclick={() => choose('stopwatch.reset')}
					>Reset workout time</Button
				>
			</div>
		{/snippet}
		<p class="note">Reset sets the time back to 0:00.</p>
	</BottomSheet>
{/if}

<style>
	.note {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.actions {
		display: grid;
		gap: var(--space-2);
	}
</style>
