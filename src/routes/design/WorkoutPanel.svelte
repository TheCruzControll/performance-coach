<!--
  /design → Workout (loaded when its section opens): every src/lib/ui/workout component in each
  of its states, from workout-fixture.ts, so each can be audited and screenshotted on its own.
  Components that hold a fixed id (ExerciseCard, SetLogger, UpNext: one per page) show one state
  at a time, picked above them. The timers run and their controls work; the history sheet asks
  the real endpoint, so its specs answer it. The set's sheets (v2/10c), which the workout opens
  from v2/10d, open from buttons, each code-split as the workout will load it, and say under them
  what they handed back.
-->
<script lang="ts">
	import type { HistoryRequest } from '#lib/client/workout/exercise-history.ts';
	import { defaultMissedReps } from '#lib/domain/workout/prefill.ts';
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
	import ExerciseCard from '#lib/ui/workout/ExerciseCard.svelte';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import ExerciseHistorySheet from '#lib/ui/workout/ExerciseHistorySheet.svelte';
	import SetLogger from '#lib/ui/workout/SetLogger.svelte';
	import SetRow from '#lib/ui/workout/SetRow.svelte';
	import Stopwatch from '#lib/ui/workout/Stopwatch.svelte';
	import SyncPill from '#lib/ui/workout/SyncPill.svelte';
	import UpNext from '#lib/ui/workout/UpNext.svelte';
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import { targetWords } from '#lib/ui/workout/set-screen-words.ts';
	import type ExercisesSheet from '../workout/ExercisesSheet.svelte';
	import RestScreen from '../workout/RestScreen.svelte';
	import type SetsSheet from '../workout/SetsSheet.svelte';
	import type StepperSheet from '../workout/StepperSheet.svelte';
	import type WhatHappenedSheet from '../workout/WhatHappenedSheet.svelte';
	import {
		CARDS,
		type CardFixture,
		EXERCISE_ITEMS,
		HISTORY_FALLBACK,
		HOLD,
		LOGGERS,
		NUMBERS,
		SET_ROWS,
		setsSoFar,
		SYNC_STATES,
		UP_NEXT,
		upNextView
	} from './workout-fixture.ts';

	const choices = <K extends string>(record: Record<K, { label: string }>) =>
		(Object.keys(record) as K[]).map((value) => ({ value, label: record[value].label }));

	let loggerKind = $state<keyof typeof LOGGERS>('weight');
	let cardKind = $state<keyof typeof CARDS>('baseline');
	let upNextKind = $state<keyof typeof UP_NEXT>('partner');
	const logger = $derived(LOGGERS[loggerKind]);
	const card: CardFixture = $derived(CARDS[cardKind]);
	const view = $derived(upNextView(UP_NEXT[upNextKind]));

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
	/** The effort scale picks one value at a time; it starts unpicked, as a set just logged does. */
	let effort = $state<number | null>(null);

	// ---- The set's sheets (v2/10c), each fetched on its first opening ------------------------

	type SheetSet = typeof NUMBERS;
	let Stepper = $state.raw<typeof StepperSheet | null>(null);
	let Happened = $state.raw<typeof WhatHappenedSheet | null>(null);
	let Sets = $state.raw<typeof SetsSheet | null>(null);
	let Exercises = $state.raw<typeof ExercisesSheet | null>(null);
	let stepping = $state(false);
	let happening = $state(false);
	let listing = $state(false);
	let going = $state(false);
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

	async function openExercises(event: MouseEvent) {
		focusOn(event);
		if (import.meta.env.SSR) return;
		Exercises ??= (await import('../workout/ExercisesSheet.svelte')).default;
		going = true;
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

	<Section title="Set logger" gap="md">
		<ChoiceGroup
			legend="Measure and load"
			options={choices(LOGGERS)}
			bind:value={loggerKind}
			data-testid="logger-kind"
		/>
		<div class="thumb">
			<SetLogger
				setKey={loggerKind}
				heading={logger.heading}
				fields={logger.fields}
				values={logger.values}
				increment={logger.increment}
				loadHint={logger.loadHint}
				oncomplete={logged}
				missedFor={(reps) => defaultMissedReps({ repsMin: logger.values.reps }, reps)}
				secondary={{ label: 'Skip set', icon: 'arrow-right', onclick: () => {} }}
			/>
		</div>
	</Section>

	<Section title="Effort scale" gap="md">
		<div class="state" data-testid="effort-state">
			<p class="caption">Picked: {effort ?? 'none'}</p>
			<EffortRow value={effort} onpick={(value) => (effort = value)} />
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
			<Button variant="secondary" onclick={openExercises} data-testid="open-exercises"
				>All exercises</Button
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
		{#if Exercises}
			<Exercises
				bind:open={going}
				items={EXERCISE_ITEMS}
				{current}
				ongo={(position) => {
					current = position;
					handed = `now ${EXERCISE_ITEMS.find((item) => item.position === position)?.name}`;
				}}
			/>
		{/if}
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

	<Section title="Sync pill" gap="md">
		<ul class="pills" data-testid="sync-pills">
			{#each SYNC_STATES as status (status.state)}
				<li><SyncPill {status} onopen={status.state === 'synced' ? undefined : () => {}} /></li>
			{/each}
		</ul>
	</Section>

	<Section title="Up next" gap="md">
		<ChoiceGroup
			legend="Moment"
			options={choices(UP_NEXT)}
			bind:value={upNextKind}
			data-testid="up-next-kind"
		/>
		<UpNext {view} onstart={() => {}} onfinish={() => {}} onadd={() => {}} />
	</Section>

	<Section title="Exercise card" gap="md">
		<ChoiceGroup
			legend="Card state"
			options={choices(CARDS)}
			bind:value={cardKind}
			data-testid="card-kind"
		/>
		<ExerciseCard
			exercise={card.exercise}
			status={card.status}
			noPrevious={card.noPrevious}
			onhistory={openHistory}
		>
			{#snippet actions()}
				{#if !card.status || card.status.text !== 'Stopped'}
					<Button variant="secondary" icon="refresh" aria-label="Exercise options">Options</Button>
				{/if}
			{/snippet}
			{#each card.rows as row (row.setIndex)}
				<SetRow {row} />
			{/each}
		</ExerciseCard>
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

	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
	}

	/*
	 * The logger as it sits in the thumb zone: full-bleed below 1024 px, its negative foot margin
	 * paid back here, and sticky only within this box, so it never floats over the gallery.
	 */
	.thumb {
		display: flow-root;
		padding-bottom: calc(var(--space-8) + var(--safe-bottom));
	}

	@media (width >= 64rem) {
		.thumb {
			padding-bottom: 0;
		}
	}
</style>
