<!--
  @component
  Profile → Running and Muay Thai (Paper, 9 · "Running and Muay Thai", "A race"): groups of rows,
  each with its answer in words ("24 km in 3 runs", "5:45 a km") and each opening a short sheet of
  fields. Running is a usual week, the longest run, the easy pace and Recent races; Heart rate is
  max, resting and threshold (max or threshold sets the run zones in bpm, and resting refines them
  with max); Muay Thai is a usual week and fights so far. Every number is optional. Recent races
  is a sub-screen (subscreens.svelte.ts) of race rows (RacesList, which onboarding's Running
  question opens too), even with one race, each race a sheet: its time, when, its distance and
  Remove this race; a race needs its distance and time. Each part is shown while its discipline is
  in play or something about it is saved, and either can be added here. Times go in on the phone's
  decimal keypad: "1.45.30" reads as 1:45:30. Saved with the section's Save.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import Button from '../components/Button.svelte';
	import ListRow from '../components/ListRow.svelte';
	import NumberField from '../components/NumberField.svelte';
	import SheetRow from '../components/SheetRow.svelte';
	import TextField from '../components/TextField.svelte';
	import type { EditorProps } from './editors';
	import RacesList from './RacesList.svelte';
	import {
		bpmValue,
		distanceValue,
		fightsValue,
		muayThaiDraft,
		muayThaiWeekValue,
		paceValue,
		racesErred as erredRaces,
		racesValue,
		runningDraft,
		runningWeekValue,
		timeError,
		type SpecificsDraft
	} from './specifics';
	import { useSubScreens } from './subscreens.svelte.ts';

	let { value = $bindable(), errors = {}, context }: EditorProps<SpecificsDraft> = $props();

	const id = $props.id();
	const PACE_FORMAT = 'Type it as m.ss, like 5.45';
	const HEART_RATE =
		'Your max or threshold heart rate sets your run zones in beats per minute; resting refines them with max.';
	const RACES = 'races';

	/** The host's sub-screens: none where an editor is rendered alone (a test). */
	const subs = useSubScreens();
	const racesOpen = $derived(subs?.top?.id === RACES && !!value.running);

	// Errors come keyed by position when a save answers. They stay with the races they were for
	// when one above is removed, and a race added since has none: the races' keys then, kept here
	// while Recent races opens and closes (specifics.ts, raceErrors).
	const erred = $derived.by(() => {
		void errors;
		return untrack(() => value.running?.races.map((r) => r.key) ?? []);
	});
	/** Something about the races needs fixing: the Recent races row says so, in words. */
	const racesErred = $derived(erredRaces(errors, erred, value.running?.races ?? []));

	let root = $state<HTMLElement>();
	let announcement = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** Clear, then set: a live region speaks only when its text changes, even to the same words. */
	function announce(text: string) {
		announcement = '';
		clearTimeout(timer);
		timer = setTimeout(() => (announcement = text), 100);
	}

	/** Once it is on screen, straight to the first row of what was just added. */
	async function focusFirstRow(group: string) {
		await tick();
		root?.querySelector<HTMLElement>(`[data-group="${group}"] .row`)?.focus();
	}

	function addRunning() {
		value.running = runningDraft(null, context.units.distance);
		announce('Added running');
		void focusFirstRow('running');
	}

	function addMuayThai() {
		value.muayThai = muayThaiDraft(null);
		announce('Added Muay Thai');
		void focusFirstRow('muay-thai');
	}

	function openRaces() {
		subs?.open({
			id: RACES,
			title: 'Recent races',
			back: 'Running and Muay Thai',
			lede: 'A recent race time tells the coach what shape you’re in.'
		});
	}

	// Without running (a save from elsewhere, a remount), Recent races has nothing to show.
	$effect(() => {
		if (subs?.top?.id === RACES && !value.running) subs.reset();
	});
</script>

<div class="specifics" bind:this={root}>
	{#if racesOpen}
		<RacesList bind:value {errors} places={erred} {announce} />
	{:else}
		{#if value.running}
			{@const run = value.running}
			<section class="group" aria-labelledby="{id}-run" data-group="running">
				<h2 class="label" id="{id}-run">Running</h2>
				<SheetRow
					label="A usual week"
					value={runningWeekValue(run)}
					error={errors['running.weeklyDistance'] ?? errors['running.runsPerWeek']}
					data-testid="run-week"
				>
					<div class="pair">
						<NumberField
							label="Weekly distance"
							unit={run.unit}
							bind:value={run.weeklyDistance}
							error={errors['running.weeklyDistance']}
							enterkeyhint="next"
						/>
						<NumberField
							label="Runs"
							unit="a week"
							bind:value={run.runsPerWeek}
							error={errors['running.runsPerWeek']}
						/>
					</div>
				</SheetRow>
				<SheetRow
					label="Longest run"
					value={distanceValue(run.longestRun, run.unit)}
					error={errors['running.longestRun']}
					data-testid="run-longest"
				>
					<NumberField
						label="Longest run"
						unit={run.unit}
						bind:value={run.longestRun}
						error={errors['running.longestRun']}
					/>
				</SheetRow>
				<SheetRow
					label="Easy pace"
					value={paceValue(run.easyPace, run.unit)}
					error={timeError(run.easyPace, errors['running.easyPaceSeconds'], PACE_FORMAT)}
					data-testid="run-pace"
				>
					<TextField
						label="Easy pace"
						bind:value={run.easyPace}
						hint="m.ss per {run.unit}, like 5.45"
						error={timeError(run.easyPace, errors['running.easyPaceSeconds'], PACE_FORMAT)}
						inputmode="decimal"
						autocomplete="off"
						enterkeyhint="done"
						placeholder="m.ss"
					/>
				</SheetRow>
				<ListRow
					title="Recent races"
					value={racesErred ? 'Needs an answer' : racesValue(run.races, run.unit)}
					valueTone={racesErred ? 'warning' : undefined}
					onclick={openRaces}
					aria-invalid={racesErred ? 'true' : undefined}
					data-opens={RACES}
					data-testid="races-row"
				/>
			</section>

			<section class="group" aria-labelledby="{id}-hr" data-group="heart-rate">
				<h2 class="label" id="{id}-hr">Heart rate</h2>
				<SheetRow
					label="Max"
					title="Max heart rate"
					description={HEART_RATE}
					value={bpmValue(run.heartRate.max)}
					error={errors['running.heartRate.max']}
					data-testid="hr-max"
				>
					<NumberField
						label="Max heart rate"
						unit="bpm"
						integer
						bind:value={run.heartRate.max}
						error={errors['running.heartRate.max']}
					/>
				</SheetRow>
				<SheetRow
					label="Resting"
					title="Resting heart rate"
					description={HEART_RATE}
					value={bpmValue(run.heartRate.resting)}
					error={errors['running.heartRate.resting']}
					data-testid="hr-resting"
				>
					<NumberField
						label="Resting heart rate"
						unit="bpm"
						integer
						bind:value={run.heartRate.resting}
						error={errors['running.heartRate.resting']}
					/>
				</SheetRow>
				<SheetRow
					label="Threshold"
					title="Threshold heart rate"
					description={HEART_RATE}
					value={bpmValue(run.heartRate.threshold)}
					error={errors['running.heartRate.threshold']}
					data-testid="hr-threshold"
				>
					<NumberField
						label="Threshold heart rate"
						unit="bpm"
						integer
						bind:value={run.heartRate.threshold}
						error={errors['running.heartRate.threshold']}
					/>
				</SheetRow>
			</section>
		{/if}

		{#if value.muayThai}
			{@const mt = value.muayThai}
			<section class="group" aria-labelledby="{id}-mt" data-group="muay-thai">
				<h2 class="label" id="{id}-mt">Muay Thai</h2>
				<SheetRow
					label="A usual week"
					value={muayThaiWeekValue(mt)}
					error={errors['muayThai.sessionsPerWeek'] ?? errors['muayThai.sparringPerWeek']}
					data-testid="mt-week"
				>
					<div class="pair">
						<NumberField
							label="Sessions"
							unit="a week"
							bind:value={mt.sessionsPerWeek}
							error={errors['muayThai.sessionsPerWeek']}
							enterkeyhint="next"
						/>
						<NumberField
							label="Sparring"
							unit="a week"
							bind:value={mt.sparringPerWeek}
							error={errors['muayThai.sparringPerWeek']}
						/>
					</div>
				</SheetRow>
				<SheetRow
					label="Fights so far"
					value={fightsValue(mt.fights)}
					error={errors['muayThai.fights']}
					data-testid="mt-fights"
				>
					<NumberField
						label="Fights"
						hint="So far"
						integer
						bind:value={mt.fights}
						error={errors['muayThai.fights']}
					/>
				</SheetRow>
			</section>
		{/if}

		{#if !value.running || !value.muayThai}
			<div
				class="missing"
				data-testid={!value.running && !value.muayThai ? 'specifics-empty' : undefined}
			>
				{#if !value.running && !value.muayThai}
					<p class="empty">
						If you also run or train Muay Thai, add it: the coach plans your week around it.
					</p>
				{/if}
				<div class="links">
					{#if !value.running}
						<Button variant="link" onclick={addRunning}>Add running</Button>
					{/if}
					{#if !value.muayThai}
						<Button variant="link" onclick={addMuayThai}>Add Muay Thai</Button>
					{/if}
				</div>
			</div>
		{/if}
	{/if}

	<p class="visually-hidden" role="status">{announcement}</p>
</div>

<style>
	.specifics,
	.group {
		display: grid;
	}

	/* Each group's label sits directly on its rows, 28 px under the group before (Paper). */
	.group + .group {
		margin-top: var(--space-7);
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Two short numbers side by side in a sheet, on a phone and in a desktop dialog alike. */
	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
		align-items: start;
	}

	.missing {
		display: grid;
		gap: var(--space-2);
	}

	.group + .missing {
		margin-top: var(--space-7);
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-6);
	}

	.empty {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}
</style>
