<!--
  @component
  The clock's sheet (v2/11a, A9), what the strength workout's and the run's top-line clock opens,
  running or paused (Stopwatch's `onopen`): the workout's title, a line saying the time on the clock and where
  the workout is saved ('12:40 on the clock · everything saved', ticking each second on the
  screen's one clock while it is open), and plain rows, no filled button:
  - All exercises and Add an exercise, which close the sheet as the strength view's screen opens
    (ActiveWorkout.strength; Add an exercise fetches its picker on a first touch); a run has
    neither (no `strength`);
  - Pause the clock, or Resume the clock and Reset the clock to 0:00 once it is paused: the acts a
    tap on the clock used to write (stopwatchTap, timers.ts: one this device never started starts
    at the workout's start first), written through the page's store, now or once it opens; a
    run's clock has no Reset (its kept time reads the stopwatch from its start, v2/13);
  - while a rest is held (the resting screen's, or one behind the logger's 'Not saved on this
    device'): Pause or Resume the rest, which an over rest has none of, and Start the rest again
    (v2/10b), worded 'the recovery' on a run; a stale rest the device still holds (another device
    logged a newer set) gets none;
  - Rest and sounds, which loads the settings (SettingsSheet.svelte, on a first touch) and opens
    them over this sheet, so closing them comes back to this row.
  Lives in the menu's chunk (WorkoutMenu.svelte re-exports it), so the first render carries none of
  it. A BottomSheet: a centred dialog from 1024 px, Escape closes it and focus returns to the clock.
-->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { StrengthMenu, StoreWrite } from '#lib/client/workout/active.svelte.ts';
	import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import type { RestState, WorkoutView } from '#lib/domain/workout/index.ts';
	import {
		restDone,
		startStopwatch,
		stopwatchElapsed,
		stopwatchTap
	} from '#lib/domain/workout/timers.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import { clock } from '#lib/ui/workout/clock.ts';
	import MenuRow from './MenuRow.svelte';
	import { clockLine, restRowWords } from './sheet-words.ts';
	import type SettingsSheet from './SettingsSheet.svelte';

	interface Props {
		open: boolean;
		view: WorkoutView;
		/** Writes through the page's store, now or once it opens (ActiveWorkout.write). */
		write: StoreWrite;
		/** The sync status the top line shows; null until the engine has said. */
		status: OutboxStatus | null | undefined;
		/** The rest that is running (ActiveWorkout.resting), null for none. */
		rest: RestState | null;
		/** The strength view's rows (ActiveWorkout.strength); null in a run, which has none. */
		strength: StrengthMenu | null;
	}

	let { open = $bindable(), view, write, status, rest: held, strength }: Props = $props();

	const started = $derived(Date.parse(view.workout.startedAt));
	const stopwatch = $derived(
		view.device.stopwatch.startedAt === null ? startStopwatch(started) : view.device.stopwatch
	);
	const paused = $derived(stopwatch.runningSince === null);
	/** A run's rest is its recovery (v2/13). */
	const rest = $derived(restRowWords(view.workout.kind));
	/**
	 * A run's kept time is its stopwatch less what is logged (run-screen.ts keptSeconds), which a
	 * reset to 0:00 would zero until the run passes what was logged: a run's clock has no Reset.
	 */
	const run = $derived(view.workout.kind === 'run');

	// The time ticks while the sheet is open, as the top line's clock does.
	let now = $state(Date.now());
	$effect(() => {
		if (!open) return;
		now = Date.now();
		const { runningSince, accumulatedMs } = stopwatch;
		if (runningSince === null) return;
		return clock.join({ anchor: runningSince - accumulatedMs, tick: (at) => (now = at) });
	});
	const line = $derived(
		clockLine(formatDuration(Math.floor(stopwatchElapsed(stopwatch, now) / 1000)), paused, status)
	);

	/** A row of the strength view: this sheet closes as the screen it asks for opens. */
	const opens = (act: (event: MouseEvent) => void) => (event: MouseEvent) => {
		if (!open) return;
		open = false;
		act(event);
	};

	// A closing sheet keeps its rows mounted and clickable until its transition ends, and a tap
	// changes what a row means (Pause becomes Resume): a second click must not undo the first.
	function tap(type: 'stopwatch.pause' | 'stopwatch.resume' | 'stopwatch.reset') {
		if (!open) return;
		const at = Date.now();
		open = false;
		write((store) => {
			const [action, ...followUps] = stopwatchTap(view, type, at);
			store.dispatch(action!, ...followUps);
		});
	}

	/** A rest's row: Pause or Resume, or Start the rest again, at the time of the tap. */
	function restTap(type: 'rest.pause' | 'rest.resume' | 'rest.reset') {
		if (!open) return;
		const at = Date.now();
		const workoutId = view.workout.id;
		open = false;
		write((store) => store.dispatch({ type, workoutId, at }));
	}

	let Settings = $state.raw<typeof SettingsSheet | null>(null);
	let settingsOpen = $state(false);
	let settingsFailed = $state(false);

	const loadSettings = async () =>
		(Settings ??= (await import('./SettingsSheet.svelte').catch(() => null))?.default ?? null);

	async function settings(event: MouseEvent) {
		const row = event.currentTarget as HTMLElement;
		settingsFailed = false;
		const loaded = await loadSettings();
		// Closed while the chunk loaded: Settings must not open over a page with no sheet under it.
		if (!open) return;
		if (!loaded) {
			settingsFailed = true;
			return;
		}
		// Safari never focuses a tapped row: closing the settings returns here.
		row.focus();
		settingsOpen = true;
	}

	$effect(() => {
		if (!open) settingsFailed = false;
	});

	// Unmounted while open (the workout ended on another device, or the page signed out): the
	// bound state must not stay true, or the sheet pops open when it mounts again.
	onDestroy(() => {
		open = false;
	});
</script>

<BottomSheet bind:open title={view.workout.title} description={line} data-testid="clock-sheet">
	<div class="rows">
		{#if strength}
			{#if strength.exercises}
				<MenuRow next onclick={opens(strength.onexercises)} data-testid="menu-exercises"
					>All exercises</MenuRow
				>
			{/if}
			<MenuRow
				next
				onpointerdown={strength.onaddintent}
				onclick={opens(strength.onadd)}
				data-testid="menu-add-exercise">Add an exercise</MenuRow
			>
		{/if}
		<MenuRow
			onclick={() => tap(paused ? 'stopwatch.resume' : 'stopwatch.pause')}
			data-testid="clock-pause">{paused ? 'Resume the clock' : 'Pause the clock'}</MenuRow
		>
		{#if paused && !run}
			<MenuRow onclick={() => tap('stopwatch.reset')} data-testid="clock-reset"
				>Reset the clock to 0:00</MenuRow
			>
		{/if}
		{#if held}
			{#if !restDone(held, Date.now())}
				<MenuRow
					onclick={() => restTap(held.pausedAt === null ? 'rest.pause' : 'rest.resume')}
					data-testid="menu-rest-pause">{held.pausedAt === null ? rest.pause : rest.resume}</MenuRow
				>
			{/if}
			<MenuRow onclick={() => restTap('rest.reset')} data-testid="menu-rest-reset"
				>{rest.again}</MenuRow
			>
		{/if}
		<MenuRow
			opens
			onpointerdown={() => void loadSettings()}
			onclick={settings}
			data-testid="menu-settings">Rest and sounds</MenuRow
		>
	</div>
	{#if settingsFailed}
		<p class="error" role="alert">
			Couldn’t open the settings. Check your connection and try again.
		</p>
	{/if}
</BottomSheet>

{#if Settings}<Settings bind:open={settingsOpen} />{/if}

<style>
	.error {
		margin-top: var(--space-3);
		color: var(--color-danger);
		font-weight: var(--weight-medium);
	}
</style>
