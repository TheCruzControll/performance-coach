<!--
  /design → Workout (loaded when its section opens): every workout component in each of its
  states, from workout-fixture.ts, so each can be audited and screenshotted on its own. The set
  screen holds fixed ids (one per page), so it shows one kind of set at a time, picked above it.
  The timers run and their controls work; the history sheet asks the real endpoint, so its specs
  answer it. The set's sheets (v2/10c), which the workout opens from the set screen (v2/10d), open
  from buttons, each code-split as the workout loads it, and say under them what they handed back.
  A timed set's Start holds it on its screen and Stop ends the hold (v2/10f); Holding shows the
  hold's clock alone, 28 seconds into a 0:45 hold and counting on. The sync sheet (v2/12c) opens
  from buttons over an in-memory outbox, one kind each, code-split as the workout loads it; one
  of them (v2/12d) opens its Fix it too, the set editor over the sheet.
-->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import type { HistoryRequest } from '#lib/client/workout/exercise-history.ts';
	import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
	import {
		addRest,
		pauseRest,
		pauseStopwatch,
		resetStopwatch,
		resumeStopwatch,
		startRest
	} from '#lib/domain/workout/timers.ts';
	import type { RestState, StopwatchState } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import ExerciseHistorySheet from '#lib/ui/workout/ExerciseHistorySheet.svelte';
	import HoldClock from '#lib/ui/workout/HoldClock.svelte';
	import SetRow from '#lib/ui/workout/SetRow.svelte';
	import Stopwatch from '#lib/ui/workout/Stopwatch.svelte';
	import SyncPill from '#lib/ui/workout/SyncPill.svelte';
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import { targetWords } from '#lib/ui/workout/set-screen-words.ts';
	import type ExercisesScreen from '../workout/ExercisesScreen.svelte';
	import RestScreen from '../workout/RestScreen.svelte';
	import SetScreen from '../workout/SetScreen.svelte';
	import type SetsSheet from '../workout/SetsSheet.svelte';
	import type StepperSheet from '../workout/StepperSheet.svelte';
	import type SyncIssuesSheet from '../workout/SyncIssuesSheet.svelte';
	import type WhatHappenedSheet from '../workout/WhatHappenedSheet.svelte';
	import {
		EXERCISE_ITEMS,
		exercisesView,
		HISTORY_FALLBACK,
		HOLD,
		NUMBERS,
		SET_ROWS,
		SET_SCREENS,
		setsSoFar,
		SYNC_STATES,
		syncSpecimen,
		type SyncSpecimen,
		type SyncSpecimenKind
	} from './workout-fixture.ts';

	const choices = <K extends string>(record: Record<K, { label: string }>) =>
		(Object.keys(record) as K[]).map((value) => ({ value, label: record[value].label }));

	let setKind = $state<keyof typeof SET_SCREENS>('barbell');
	const setScreen = $derived(SET_SCREENS[setKind].screen);
	/** What the set screen's last tap asked for, in words. */
	let tapped = $state('nothing yet');

	const now = Date.now();
	const MINUTE = 60_000;
	/** Each state built at a time, so Skip and Dismiss bring it back fresh. */
	const RESTS: { name: string; rest: (at: number) => RestState }[] = [
		{ name: 'Running', rest: (at) => startRest(at, 3 * MINUTE) },
		{ name: 'Paused', rest: (at) => pauseRest(startRest(at - 40_000, 2 * MINUTE), at) },
		{ name: 'Over', rest: (at) => startRest(at - 162_000, 2 * MINUTE) }
	];
	let rests = $state(RESTS.map((r) => r.rest(now)));
	/** Each rest's effort, picked on its screen; none at first, as a set just done has none. */
	let efforts = $state<(number | null)[]>(RESTS.map(() => null));
	/** The Next row's set: the same exercise's next set, as a rest after a set shows it. */
	const REST_NEXT = {
		name: 'Back squat',
		label: null,
		sameExercise: true,
		setNumber: 3,
		of: 4,
		target: '102.5 kg × 5'
	};
	const act = (i: number, change: (rest: RestState, at: number) => RestState) =>
		(rests[i] = change(rests[i]!, Date.now()));

	let stopwatches = $state<StopwatchState[]>([
		{ startedAt: now - 25 * MINUTE, accumulatedMs: 0, runningSince: now - 25 * MINUTE },
		{ startedAt: now - 50 * MINUTE, accumulatedMs: 42 * MINUTE + 13_000, runningSince: null }
	]);
	/** The class's clock (v2/13f, Paper F7): its own, running, so the pause specimens above leave it be. */
	const classClock: StopwatchState = {
		startedAt: now - (42 * 60 + 10) * 1000,
		accumulatedMs: 0,
		runningSince: now - (42 * 60 + 10) * 1000
	};
	/** A paused stopwatch's Resume or Reset, as the workout header offers them. */
	let options = $state(false);
	let chosen = 0;
	function choose(change: (stopwatch: StopwatchState, at: number) => StopwatchState) {
		stopwatches[chosen] = change(stopwatches[chosen]!, Date.now());
		options = false;
	}

	let history = $state.raw<HistoryRequest | null>(null);
	const openHistory = () =>
		(history = {
			exerciseId: '00000000-0000-4000-8000-0000000d0101',
			name: 'Back squat',
			fallback: HISTORY_FALLBACK
		});
	/** As a coach answer's exercise source opens it: by exercise id alone. */
	const openHistoryById = () => (history = { exerciseId: '00000000-0000-4000-8000-0000000d0101' });
	const logged = () => toast.show('Set logged', { tone: 'positive' });
	/** A set screen's tap, said under it. */
	const saying = (words: string) => () => (tapped = words);
	/** The timed set's hold, from its Start, while that kind is shown (v2/10f). */
	let held = $state.raw<{ kind: keyof typeof SET_SCREENS; startedAt: number } | null>(null);
	const holding = $derived(held?.kind === setKind ? { startedAt: held.startedAt } : null);
	/** The set screen's filled button: Done logs; a timed set's Start holds it and Stop logs it. */
	function setDone() {
		if (!setScreen.hold) return logged();
		if (!holding) {
			held = { kind: setKind, startedAt: Date.now() };
			return;
		}
		held = null;
		logged();
	}
	/** The effort scale picks one value at a time; it starts unpicked, as a set just logged does. */
	let effort = $state<number | null>(null);
	let effortTen = $state<number | null>(null);

	// ---- The set's sheets (v2/10c), each fetched on its first opening ------------------------

	type SheetSet = typeof NUMBERS;
	let Stepper = $state.raw<typeof StepperSheet | null>(null);
	let Happened = $state.raw<typeof WhatHappenedSheet | null>(null);
	let Sets = $state.raw<typeof SetsSheet | null>(null);
	let Exercises = $state.raw<typeof ExercisesScreen | null>(null);
	let stepping = $state(false);
	let happening = $state(false);
	let listing = $state(false);
	/** All exercises' specimen is drawn (it is a screen, not a sheet: inline, under its button). */
	let going = $state(false);
	/** What the screen last handed back, in words. */
	let exercisesSaid = $state('nothing yet');
	/** The set N1 or N2 is open on, which of them, and the field tapped. */
	let stepper = $state.raw<{
		set: SheetSet;
		mode: 'numbers' | 'fewer';
		focus?: 'load' | 'amount';
	}>({ set: NUMBERS, mode: 'numbers' });
	/** The barbell set's numbers, as N1 last kept them for it. */
	let kept = $state.raw<LoggedSet>(NUMBERS.values);
	let sets = $state.raw(setsSoFar(1));
	let current = $state(2);
	/** What the last sheet handed back, in words. */
	let handed = $state('nothing yet');

	/** Safari never focuses a tapped button: a sheet gives the focus back to what has it. */
	const focusOn = (event: MouseEvent) => (event.currentTarget as HTMLElement).focus();

	async function openNumbers(
		event: MouseEvent,
		set: SheetSet,
		mode: 'numbers' | 'fewer',
		focus?: 'load' | 'amount'
	) {
		focusOn(event);
		if (import.meta.env.SSR) return;
		Stepper ??= (await import('../workout/StepperSheet.svelte')).default;
		stepper = { set, mode, focus };
		stepping = true;
	}

	async function openHappened(event: MouseEvent) {
		focusOn(event);
		if (import.meta.env.SSR) return;
		Happened ??= (await import('../workout/WhatHappenedSheet.svelte')).default;
		happening = true;
	}

	async function openSets(event: MouseEvent, logged: 1 | 2) {
		focusOn(event);
		if (import.meta.env.SSR) return;
		Sets ??= (await import('../workout/SetsSheet.svelte')).default;
		sets = setsSoFar(logged);
		listing = true;
	}

	/** The button that showed All exercises' specimen: the focus returns to it. */
	let opener: HTMLElement | null = null;

	async function openExercises(event: MouseEvent) {
		focusOn(event);
		opener = event.currentTarget as HTMLElement;
		if (import.meta.env.SSR) return;
		if (going) return void (going = false);
		Exercises ??= (await import('../workout/ExercisesScreen.svelte')).default;
		going = true;
	}

	// ---- The sync sheet (v2/12c), fetched on its first opening ---------------------------------

	let Sync = $state.raw<typeof SyncIssuesSheet | null>(null);
	let syncing = $state(false);
	/** The open specimen, and the status its store would show: a Discard changes both. */
	let specimen = $state.raw<SyncSpecimen | null>(null);
	let specimenStatus = $state.raw<OutboxStatus | null>(null);
	let stopSpecimen: (() => void) | null = null;

	let unmounted = false;
	onDestroy(() => {
		unmounted = true;
		stopSpecimen?.();
	});

	async function openSync(event: MouseEvent, kind: SyncSpecimenKind) {
		focusOn(event);
		if (import.meta.env.SSR) return;
		Sync ??= (await import('../workout/SyncIssuesSheet.svelte')).default;
		stopSpecimen?.();
		const next = syncSpecimen(kind);
		specimen = next;
		specimenStatus = next.status();
		stopSpecimen = next.store.onChange(() => (specimenStatus = next.status()));
		syncing = true;
		if (kind === 'fix') void pressFix(next);
	}

	/**
	 * The fix specimen opens its Fix it, once the sheet has read the outbox and drawn its rows. It
	 * gives up when another specimen opens, the sheet closes or the panel goes: it presses only the
	 * row of the specimen it was started for.
	 */
	async function pressFix(own: SyncSpecimen) {
		for (let tries = 0; tries < 100; tries++) {
			await new Promise((done) => setTimeout(done, 50));
			if (unmounted || specimen !== own || !syncing) return;
			const row = document.querySelector<HTMLElement>(
				'[data-testid="sync-sheet"] [data-testid="fix-change"]'
			);
			if (row) return row.click();
		}
	}

	/** A set's values in the words its Next row would say: `105 kg × 5`, `0:40`. */
	const said = ({ fields, increment }: SheetSet, values: LoggedSet) =>
		targetWords({ amount: fields.amount, load: fields.load, unit: values.unit, increment, values });
</script>

<div class="grid" data-testid="workout-panel">
	<Section title="Set row" gap="md">
		<ol class="rows" aria-label="Every set state" data-testid="set-rows">
			{#each SET_ROWS as row (row.state)}
				{@const editable =
					row.state === 'done' || row.state === 'missed' || row.state === 'skipped'}
				<SetRow
					{row}
					onedit={editable ? () => {} : undefined}
					onplates={row.state === 'current' ? () => {} : undefined}
				/>
			{/each}
		</ol>
	</Section>

	<Section title="Set screen" gap="md">
		<ChoiceGroup
			legend="Kind of set"
			options={choices(SET_SCREENS)}
			bind:value={setKind}
			data-testid="set-kind"
		/>
		<div class="screen" data-testid="set-screen-specimen">
			<SetScreen
				screen={setScreen}
				hold={holding}
				ondone={setDone}
				onmore={saying(setScreen.extra ? 'not now' : 'what happened')}
				onnumeral={(field) => (tapped = `change the ${field}`)}
				onexercise={saying('the exercise’s options')}
				ondashes={saying('sets so far')}
				onhistory={openHistory}
			/>
		</div>
		<p class="caption" data-testid="set-tapped">Tapped: {tapped}</p>
	</Section>

	<Section title="Holding" gap="md">
		<!-- The hold's clock alone (v2/10f): 28 seconds into a 0:45 hold, counting on past it. -->
		<div class="held" data-testid="hold-specimen">
			<HoldClock line="A2 Plank · set 1 of 3" startedAt={now - 28_000} target={45} />
		</div>
	</Section>

	<Section title="Effort scale" gap="md">
		<div class="state" data-testid="effort-state">
			<p class="caption">Picked: {effort ?? 'none'}</p>
			<EffortRow value={effort} onpick={(value) => (effort = value)} />
		</div>
		<!-- A run's and a class's effort (v2/13a): 1 to 10, the pick taken back with Leave it out. -->
		<div class="state" data-testid="effort-ten-state">
			<p class="caption">Picked: {effortTen ?? 'none'}</p>
			<EffortRow
				scale="ten"
				legend="How hard was the run?"
				value={effortTen}
				clearable
				onpick={(value) => (effortTen = value)}
				onclear={() => (effortTen = null)}
			/>
		</div>
	</Section>

	<Section title="Resting" gap="md">
		{#each RESTS as { name }, i (name)}
			<div class="state" data-testid="rest-{name.toLowerCase()}">
				<p class="caption">{name}</p>
				<RestScreen
					rest={rests[i]!}
					effort={efforts[i] ?? null}
					next={REST_NEXT}
					onadd={() => act(i, addRest)}
					onpick={(value) => (efforts[i] = value)}
					onnext={() => (rests[i] = RESTS[i]!.rest(Date.now()))}
				/>
			</div>
		{/each}
	</Section>

	<Section title="The set’s sheets" gap="md">
		<div class="inline" data-testid="sheet-openers">
			<Button
				variant="secondary"
				onclick={(event) => openNumbers(event, NUMBERS, 'numbers', 'load')}
				data-testid="open-numbers">Change the numbers</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openNumbers(event, HOLD, 'numbers', 'amount')}
				data-testid="open-hold">A hold’s numbers</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openNumbers(event, NUMBERS, 'fewer')}
				data-testid="open-fewer">Fewer reps</Button
			>
			<Button variant="secondary" onclick={openHappened} data-testid="open-happened"
				>What happened</Button
			>
			<Button variant="secondary" onclick={(event) => openSets(event, 1)} data-testid="open-sets"
				>Sets so far</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openSets(event, 2)}
				data-testid="open-sets-done">Every set done</Button
			>
		</div>
		<p class="caption" data-testid="sheet-handed">Handed back: {handed}</p>

		{#if Stepper}
			{@const set = stepper.set}
			<Stepper
				bind:open={stepping}
				mode={stepper.mode}
				title={set.title}
				setKey={set.setKey}
				fields={set.fields}
				values={set === NUMBERS ? kept : set.values}
				increment={set.increment}
				focus={stepper.focus}
				onuse={(values) => {
					if (set === NUMBERS) kept = values;
					handed = `kept for this set, ${said(set, values)}`;
				}}
				onlog={(values) => {
					const missed = values.missedReps > 0 ? `, ${values.missedReps} missed` : '';
					handed = `logged ${said(set, values)}${missed}`;
					// The set is logged: What happened? under N2 closes with it.
					happening = false;
				}}
			/>
		{/if}
		{#if Happened}
			<Happened
				bind:open={happening}
				fewer
				skipSet
				skipExercise
				onfewer={(event) => openNumbers(event, NUMBERS, 'fewer')}
				onskipset={() => (handed = 'skipped this set')}
				onskipexercise={() => (handed = 'skipped this exercise')}
				onpain={() => {
					handed = 'something hurts: the workout opens the pain sheet over this one';
					happening = false;
				}}
			/>
		{/if}
		{#if Sets}
			<Sets
				bind:open={listing}
				title="Romanian deadlift"
				rows={sets}
				adds={!sets.some((row) => row.state === 'current')}
				onedit={(set) =>
					(handed = `set ${set.setIndex}: the workout opens its editor over this sheet`)}
				onplates={(request) =>
					(handed = `${request.label}: the workout opens the plate calculator over this sheet`)}
				onadd={() => (handed = 'a set added: the workout shows it')}
			/>
		{/if}
	</Section>

	<Section title="All exercises" gap="md">
		<p class="caption">
			A screen beside the set, under the top line’s way back; the button shows it here and hides it.
		</p>
		<div class="inline">
			<Button
				variant="secondary"
				aria-expanded={going}
				onclick={openExercises}
				data-testid="open-exercises">All exercises</Button
			>
		</div>
		{#if Exercises && going}
			<div class="exercises" data-testid="exercises-specimen">
				<Exercises
					view={exercisesView()}
					items={EXERCISE_ITEMS.map((item) => ({
						...item,
						set: item.position === current ? 'Set 2 of 2' : undefined
					}))}
					{current}
					ongo={async (position) => {
						current = position;
						going = false;
						exercisesSaid = `now ${EXERCISE_ITEMS.find((item) => item.position === position)?.name}`;
						// The screen that held the focus is gone: back to the button that showed it.
						await tick();
						opener?.focus();
					}}
					onaddintent={() => {}}
					onadd={() =>
						(exercisesSaid =
							'Add an exercise: the workout opens the picker in this screen’s place')}
				/>
			</div>
		{/if}
		<p class="caption" data-testid="exercises-handed">Handed back: {exercisesSaid}</p>
	</Section>

	<Section title="Stopwatch" gap="md">
		<div class="inline" data-testid="stopwatches">
			{#each stopwatches as stopwatch, i (i)}
				<Stopwatch
					{stopwatch}
					onpause={() => (stopwatches[i] = pauseStopwatch(stopwatch, Date.now()))}
					onoptions={() => ((chosen = i), (options = true))}
				/>
			{/each}
		</div>
		<!-- The strength workout's top line (v2/10d): the time alone, running and paused. -->
		<div class="inline" data-testid="stopwatches-plain">
			{#each stopwatches as stopwatch, i (i)}
				<Stopwatch
					{stopwatch}
					variant="plain"
					onpause={() => (stopwatches[i] = pauseStopwatch(stopwatch, Date.now()))}
					onoptions={() => ((chosen = i), (options = true))}
				/>
			{/each}
		</div>
		<!-- A class's live screen (v2/13f, Paper F7): the time alone as 112 px numerals, sized to its column. -->
		<div class="clock-xl" data-testid="stopwatch-xl">
			<Stopwatch stopwatch={classClock} variant="xl" label="Class time" />
		</div>
		<BottomSheet bind:open={options} title="Workout time paused">
			{#snippet footer()}
				<div class="choice">
					<Button block icon="play" onclick={() => choose(resumeStopwatch)}
						>Resume workout time</Button
					>
					<Button block variant="danger" icon="refresh" onclick={() => choose(resetStopwatch)}
						>Reset workout time</Button
					>
				</div>
			{/snippet}
			<p class="caption">Reset sets the time back to 0:00.</p>
		</BottomSheet>
	</Section>

	<Section title="Sync status" gap="md">
		<p class="caption">
			The word beside the strength workout’s clock: red only when you are needed.
		</p>
		<ul class="pills" data-testid="sync-words">
			{#each SYNC_STATES as status (status.state)}
				<li>
					<SyncPill
						{status}
						variant="word"
						onopen={status.state === 'synced' ? undefined : () => {}}
					/>
				</li>
			{/each}
		</ul>
		<p class="caption">The pill on the run and class pages and the resume line.</p>
		<ul class="pills" data-testid="sync-pills">
			{#each SYNC_STATES as status (status.state)}
				<li><SyncPill {status} onopen={status.state === 'synced' ? undefined : () => {}} /></li>
			{/each}
		</ul>
	</Section>

	<Section title="Sync sheet" gap="md">
		<p class="caption">
			One sheet for what did not save, what is kept on this device and the way back in. Each button
			opens a fresh outbox, so Fix and Discard can be tried again.
		</p>
		<div class="inline" data-testid="sync-sheet-openers">
			<Button
				variant="secondary"
				onclick={(event) => openSync(event, 'attention')}
				data-testid="open-sync-attention">A change didn’t save</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openSync(event, 'fix')}
				data-testid="open-sync-fix">Fixing a set</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openSync(event, 'kept')}
				data-testid="open-sync-kept">Kept on this device</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openSync(event, 'signed-out')}
				data-testid="open-sync-signed-out">Sign in to sync</Button
			>
			<Button
				variant="secondary"
				onclick={(event) => openSync(event, 'passkey')}
				data-testid="open-sync-passkey">Add a passkey to sync</Button
			>
		</div>
		{#if Sync && specimen}
			{#key specimen}
				<Sync
					bind:open={syncing}
					store={specimen.store}
					view={specimen.view}
					status={specimenStatus}
				/>
			{/key}
		{/if}
	</Section>

	<Section title="Exercise history" gap="md">
		<div class="inline">
			<Button
				variant="secondary"
				icon="chevron-right"
				onclick={openHistory}
				data-testid="open-history">Exercise history</Button
			>
			<Button
				variant="secondary"
				icon="chevron-right"
				onclick={openHistoryById}
				data-testid="open-history-by-id">By exercise id</Button
			>
		</div>
		<ExerciseHistorySheet request={history} onclose={() => (history = null)} />
	</Section>
</div>

<style>
	.grid {
		display: grid;
		gap: var(--space-8);
	}

	.rows,
	.pills {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.pills {
		justify-items: start;
		gap: var(--space-2);
	}

	.state,
	.choice {
		display: grid;
		gap: var(--space-2);
	}

	.caption {
		font-size: var(--text-xs);
		color: var(--color-text-tertiary);
	}

	/* The phone's block: 390 px less the gutters, the clock sizing to it as it does in the class. */
	.clock-xl {
		display: flex;
		margin-top: var(
			--space-6
		); /* clear of the plain clock's 44 px toggle above (11 px of it is beyond its text) */
		max-width: 21rem;
		container-type: inline-size;
	}

	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
	}

	/* The set screen as the workout's column shows it: the phone's 390 px at most. */
	.screen {
		display: flex;
		max-width: 24.375rem; /* 390, Paper */
	}

	/* All exercises' specimen: the screen's 390 px column, in a frame. */
	.exercises {
		max-width: 24.375rem; /* 390, Paper */
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	/* The hold's block, as wide as the set screen's. */
	.held {
		max-width: 24.375rem; /* 390, Paper */
	}
</style>
