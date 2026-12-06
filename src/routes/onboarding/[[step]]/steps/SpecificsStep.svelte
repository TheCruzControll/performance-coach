<!--
  @component
  Onboarding's Running and Muay Thai step (Paper, 2 · First run, "Running", "Number sheet", "Race
  sheet", "Muay Thai"; the v2/05 spec §4.5): two questions, each only for a part in play or saved,
  shown one at a time by the frame (`question`). Running is a line per number, each a `StepperRow`
  (number-rows.ts): a week's distance and runs, the longest run, the easy pace and the three heart
  rates; then "Add a recent race", or with races "Recent races" and how many, which opens Profile's
  Recent races (RacesList) as a sub-screen. Muay Thai is a week's sessions and sparring, and fights
  so far. The draft, schema and payload are Profile's (bodies.ts), so the step stores what Profile →
  Running and Muay Thai stores, and Profile edits what it entered. A number Profile saved off its
  row's step (24.5 km) is kept by opening the row and leaving it (the stepper stores nothing it was
  not given), and its − and + move it by its own last place, a number typed to that place kept as
  typed (stepperFor). No "Add running" or "Add Muay Thai" here: a discipline added on Experience
  brings its question (spec Q19).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import StepperRow from '#lib/ui/components/StepperRow.svelte';
	import type { EditorProps } from '#lib/ui/profile/editors.ts';
	import RacesList from '#lib/ui/profile/RacesList.svelte';
	import { racesErred, racesValue, type SpecificsDraft } from '#lib/ui/profile/specifics.ts';
	import { useSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';
	import { MUAY_THAI_ROWS, runningRows, stepperFor } from '../../number-rows';

	let { value = $bindable(), errors = {}, question }: EditorProps<SpecificsDraft> = $props();

	const RACES = 'races';

	/** The host's sub-screens: none where a body is rendered alone (a test). */
	const subs = useSubScreens();
	const racesOpen = $derived(subs?.top?.id === RACES && !!value.running);
	/** The part the question shown asks; alone (a test), the first part there is. */
	const part = $derived(
		question === 'muay-thai' || (question !== 'running' && !value.running) ? 'muayThai' : 'running'
	);
	const runRows = $derived(value.running ? runningRows(value.running.unit) : []);

	// Errors come keyed by position when a save answers: the races' keys then, kept here while
	// Recent races opens and closes (specifics.ts, raceErrors), as Profile keeps them.
	const erred = $derived.by(() => {
		void errors;
		return untrack(() => value.running?.races.map((r) => r.key) ?? []);
	});
	/** Something about the races needs fixing: their row says so, in words. */
	const racesWrong = $derived(racesErred(errors, erred, value.running?.races ?? []));

	let announcement = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** Clear, then set: a live region speaks only when its text changes, even to the same words. */
	function announce(text: string) {
		announcement = '';
		clearTimeout(timer);
		timer = setTimeout(() => (announcement = text), 100);
	}

	function openRaces() {
		subs?.open({
			id: RACES,
			title: 'Recent races',
			back: 'Running',
			lede: 'A recent race time tells the coach what shape you’re in.'
		});
	}
</script>

<!-- A line that is a way in, not an answer: no chevron. -->
{#snippet plain()}{/snippet}

<div class="specifics">
	{#if racesOpen}
		<RacesList bind:value {errors} places={erred} {announce} />
	{:else if part === 'running' && value.running}
		{@const run = value.running}
		<div class="rows" data-part="running">
			{#each runRows as row (row.id)}
				{@const grid = stepperFor(row, row.get(run))}
				<StepperRow
					label={row.label}
					question={row.question}
					bind:value={() => row.get(run), (n) => row.set(run, n)}
					start={row.start}
					min={row.min}
					max={row.max}
					step={grid.step}
					decimals={grid.decimals}
					unit={row.unit}
					format={row.format}
					parse={row.parse}
					answer={row.answer}
					error={errors[row.field]}
					data-testid={row.id}
				/>
			{/each}
			{#if run.races.length || racesWrong}
				<ListRow
					title="Recent races"
					value={racesWrong ? 'Needs an answer' : racesValue(run.races, run.unit)}
					valueTone={racesWrong ? 'warning' : undefined}
					onclick={openRaces}
					aria-invalid={racesWrong ? 'true' : undefined}
					data-opens={RACES}
					data-testid="races-row"
				/>
			{:else}
				<ListRow
					title="Add a recent race"
					muted
					trailing={plain}
					onclick={openRaces}
					data-opens={RACES}
					data-testid="races-row"
				/>
			{/if}
		</div>
	{:else if value.muayThai}
		{@const mt = value.muayThai}
		<div class="rows" data-part="muay-thai">
			{#each MUAY_THAI_ROWS as row (row.id)}
				{@const grid = stepperFor(row, row.get(mt))}
				<StepperRow
					label={row.label}
					question={row.question}
					bind:value={() => row.get(mt), (n) => row.set(mt, n)}
					start={row.start}
					min={row.min}
					max={row.max}
					step={grid.step}
					decimals={grid.decimals}
					unit={row.unit}
					format={row.format}
					parse={row.parse}
					answer={row.answer}
					error={errors[row.field]}
					data-testid={row.id}
				/>
			{/each}
		</div>
	{/if}

	<p class="visually-hidden" role="status">{announcement}</p>
</div>

<style>
	.specifics,
	.rows {
		display: grid;
	}
</style>
