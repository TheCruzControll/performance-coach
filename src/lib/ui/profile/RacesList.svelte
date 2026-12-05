<!--
  @component
  Recent races (Paper, 9 · "Running and Muay Thai", "A race"), the sub-screen Profile → Running and
  Muay Thai and onboarding's Running question both open: a row per race, even with one race, its
  name (the distance, or how far an "Other" one was) and time, each a sheet: Your time, When, its
  distance, Remove this race. Then "Add a race", which adds one and opens its sheet. A race needs
  its distance and time. Times go in on the phone's decimal keypad: "1.45.30" reads as 1:45:30.
  It edits the section's draft as it stands (bound), so the section's own save stores it; the host
  says what is added and removed (`announce`), and opens and closes the sub-screen.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { RACE_DISTANCES, RACE_DISTANCE_INFO } from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
	import Button from '../components/Button.svelte';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import NumberField from '../components/NumberField.svelte';
	import SheetRow from '../components/SheetRow.svelte';
	import TextField from '../components/TextField.svelte';
	import {
		newRace,
		raceErrors,
		raceName,
		raceRowError,
		type RaceDraft,
		type SpecificsDraft
	} from './specifics';

	interface Props {
		/** The section's draft: its running part holds the races. */
		value: SpecificsDraft;
		errors?: FieldErrors;
		/**
		 * The races' keys when the save's errors came (the host's, which outlives this screen): the
		 * errors stay with the races they were for when one above is removed (raceErrors).
		 */
		places: readonly string[];
		/** Says what was added or removed, in the host's live region. */
		announce: (text: string) => void;
	}

	let { value = $bindable(), errors = {}, places, announce }: Props = $props();

	// "Other" is "Another distance" here: the question is the race's distance.
	const distances = RACE_DISTANCES.map((d) => ({
		value: d,
		label: d === 'other' ? 'Another distance' : RACE_DISTANCE_INFO[d].label
	}));

	let root = $state<HTMLElement>();

	/** A new race, and its sheet open at once: from its row, so the focus comes back there. */
	async function addRace() {
		value.running?.races.push(newRace());
		announce('Added a race');
		await tick();
		const row = [...(root?.querySelectorAll<HTMLElement>('[data-testid="race"]') ?? [])].at(-1);
		row?.focus();
		row?.click();
	}

	/** Its row goes, and its sheet with it: the focus goes to the next race, the one before, or Add. */
	async function removeRace(race: RaceDraft) {
		const running = value.running!;
		const i = running.races.findIndex((r) => r.key === race.key);
		announce(`Removed ${raceName(race, running.unit)}`);
		running.races.splice(i, 1);
		await tick();
		const rows = root?.querySelectorAll<HTMLElement>('[data-testid="race"]') ?? [];
		(
			rows[i] ??
			rows[i - 1] ??
			root?.querySelector<HTMLElement>('[data-testid="add-race"]')
		)?.focus();
	}
</script>

{#if value.running}
	{@const run = value.running}
	<div class="races" bind:this={root}>
		{#if run.races.length}
			<div class="rows">
				{#each run.races as race (race.key)}
					{@const own = raceErrors(errors, places, race)}
					<SheetRow
						label={raceName(race, run.unit)}
						title="A recent race"
						value={race.time || undefined}
						error={raceRowError(errors, places, race)}
						data-testid="race"
					>
						<TextField
							label="Your time"
							bind:value={race.time}
							hint="h.mm.ss or m.ss, like 1.45.30"
							error={own.time}
							inputmode="decimal"
							autocomplete="off"
							enterkeyhint="next"
							placeholder="h.mm.ss"
						/>
						<TextField
							label="When"
							type="date"
							optional
							bind:value={() => race.racedOn ?? '', (v) => (race.racedOn = v || null)}
							error={own.racedOn}
						/>
						<ChoiceGroup
							legend="Distance"
							hideLegend
							variant="card"
							bind:value={race.distance}
							error={own.distance}
							options={distances}
						/>
						{#if race.distance === 'other'}
							<NumberField
								label="How far?"
								unit={run.unit}
								bind:value={race.customDistance}
								error={own.customDistance}
							/>
						{/if}
						<ListRow
							title="Remove this race"
							danger
							onclick={() => removeRace(race)}
							data-testid="race-remove"
						/>
					</SheetRow>
				{/each}
			</div>
		{/if}
		<div class="more">
			<Button variant="link" onclick={addRace} data-testid="add-race">Add a race</Button>
		</div>
		{#if errors['running.races']}
			<p class="error" role="alert">{errors['running.races']}</p>
		{/if}
	</div>
{/if}

<style>
	.races,
	.rows {
		display: grid;
	}

	/* A text link as wide as its words, 8 px under the last row (Paper). */
	.more {
		padding-top: var(--space-2);
	}

	/* An error about the whole list: one red line under it. */
	.error {
		padding-top: var(--space-2);
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
