<!--
  @component
  Rest and sounds (PRD §8, Paper A10, v2/11c), from the clock's sheet (and the run and class
  pages' More menu): values you tap, no boxes. The rest per exercise type when a prescription
  names none, a row each with its length at the end ("3:00"; tapping opens StepperRow's sheet,
  "Rest for isolation", a stepper and "Use 1:00", with no "I don't know": a rest length always has
  a value); then a row per on/off setting this browser can act on (settings-rows.ts), each a
  SwitchRow with On or Off at its end. Every change is kept on this device at once (settings.ts)
  and the workout reads it at its next set, so there is no Save; storage that cannot keep it says
  so in one red line, and the change still applies to this page. A BottomSheet: a centred dialog
  from 1024 px; the rows are 60 px with hover and :focus-visible states. The workout menu loads it
  when asked for.
-->
<script lang="ts">
	import { feedbackSupport } from '#lib/client/workout/feedback.ts';
	import {
		readWorkoutSettings,
		REST_SETTING_LIMITS,
		writeWorkoutSettings,
		type WorkoutSettingsChange
	} from '#lib/client/workout/settings.ts';
	import { formatDuration, parseDuration } from '#lib/domain/units.ts';
	import { DEFAULT_REST_SECONDS } from '#lib/domain/workout/timers.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import StepperRow from '#lib/ui/components/StepperRow.svelte';
	import SwitchRow from '#lib/ui/components/SwitchRow.svelte';
	import { REST_CLASS_WORDS } from '#lib/ui/workout/rest-words.ts';
	import { toggleRows } from './settings-rows.ts';

	interface Props {
		open: boolean;
	}

	let { open = $bindable() }: Props = $props();

	const rows = toggleRows(feedbackSupport());
	let settings = $state.raw(readWorkoutSettings());
	let notSaved = $state(false);

	// Read again on each opening: another tab may have changed them meanwhile.
	$effect(() => {
		if (open) settings = readWorkoutSettings();
	});

	function save(change: WorkoutSettingsChange) {
		const written = writeWorkoutSettings(change);
		settings = written.settings;
		notSaved = !written.saved;
	}
</script>

<BottomSheet
	bind:open
	title="Rest and sounds"
	description="Kept on this device. A rest your plan sets always wins."
	data-testid="workout-settings"
>
	<div class="rows">
		{#each REST_CLASS_WORDS as row (row.restClass)}
			<StepperRow
				label={row.label}
				question="Rest for {row.label.toLowerCase()}"
				bind:value={
					() => settings.rest[row.restClass],
					(seconds) => {
						if (seconds !== null) save({ rest: { [row.restClass]: seconds } });
					}
				}
				start={DEFAULT_REST_SECONDS[row.restClass]}
				min={REST_SETTING_LIMITS.min}
				max={REST_SETTING_LIMITS.max}
				step={15}
				bigStep={60}
				format={formatDuration}
				parse={parseDuration}
				canClear={false}
				data-testid="rest-{row.restClass}"
			/>
		{/each}
	</div>
	<div class="rows switches">
		{#each rows as row (row.key)}
			<SwitchRow
				label={row.label}
				checked={settings[row.key]}
				onchange={(on) => save({ [row.key]: on })}
				data-testid="setting-{row.key}"
			/>
		{/each}
	</div>
	{#if notSaved}
		<p class="error" role="alert" data-testid="settings-not-saved">
			Not saved on this device. This browser can’t keep settings. They apply until you leave this
			page.
		</p>
	{/if}
</BottomSheet>

<style>
	/* Paper's 20 between the rest lengths and the switches. */
	.switches {
		margin-top: var(--space-5);
	}

	.error {
		margin-top: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-danger);
	}
</style>
