<!--
  @component
  Body weight's log sheet (Instrument v2, spec v2/18 5.1 to 5.3 and 5.7; Paper 7 · "Log weight",
  "Another day sheet", "Day already has one"; 13 · "Logging a weight"). One sheet and three steps:
  the stepper that logs a weight for a day (`log`), the day to log it for (`day`, four days and
  "An earlier day") and a date field for a day further back (`earlier`). Each step has one way
  to save: the log step's one filled button; the others go back to it. Progress loads it on intent
  (LazySheet), so Progress ships and hydrates without it. From 1024 px it is a 480 px dialog.

  It starts from the weigh-ins the page held as it opened (`weight`, a snapshot: the page's data
  is read again as the sheet goes, which must not move what a closing sheet shows). A saved weight
  closes the sheet, reads the page again at once, and says what was done as the focus is back.
  Route-local to Progress.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { focusFirstError, save } from '#lib/client/profile-form.ts';
	import type { IsoDate } from '#lib/domain/calendar.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import type { WeightParts } from './screen.ts';
	import {
		dayChoices,
		dayLine,
		saveLabel,
		savedToast,
		startFor,
		useDayLabel
	} from './weight-sheet-words.ts';

	interface Props {
		open: boolean;
		weight: WeightParts;
		/** The sheet has closed with a weight saved and the focus is back: what to tell the owner. */
		onsaved: (toast: string) => void;
		/** The owner closed it, or a save did. */
		onclose?: () => void;
	}

	let { open = $bindable(), weight, onsaved, onclose }: Props = $props();

	type Step = 'log' | 'day' | 'earlier';
	const TITLES: Record<Step, string> = {
		log: 'Log your weight',
		day: 'Which day?',
		earlier: 'An earlier day'
	};
	const NOT_SAVED = 'That didn’t save. Try again.';

	// What the sheet opened with, and the owner's work since: set again each time it opens.
	// svelte-ignore state_referenced_locally
	let snap = $state.raw(weight);
	let step = $state<Step>('log');
	let day = $state<IsoDate>('');
	let value = $state(0);
	/** The day the day step has under the cursor; it becomes the day when the step is left. */
	let picked = $state<IsoDate | null>(null);
	/** What the earlier day's field holds: 'YYYY-MM-DD', or ''. */
	let typed = $state('');
	let saving = $state(false);
	let valueError = $state<string | null>(null);
	let dayError = $state<string | null>(null);
	let error = $state<string | null>(null);
	/** What to say once the sheet has closed on a saved weight. */
	let toast: string | null = null;

	let dayButton: HTMLButtonElement | undefined = $state();
	let days: HTMLDivElement | undefined = $state();
	let dateInput: HTMLInputElement | undefined = $state();

	const unit = $derived(snap.unit);
	const start = $derived(startFor(day, snap.today, snap.recent, unit));
	const choices = $derived(dayChoices(snap.today, snap.recent, unit));
	/** The earlier day's field holds a day that can be logged. */
	const typedDay = $derived(/^\d{4}-\d\d-\d\d$/.test(typed) ? (typed as IsoDate) : null);

	$effect(() => {
		if (open) untrack(reset);
	});

	function reset() {
		snap = weight;
		step = 'log';
		day = weight.today;
		value = startFor(day, weight.today, weight.recent, weight.unit).value;
		picked = null;
		typed = '';
		saving = false;
		valueError = dayError = error = null;
		toast = null;
	}

	/** Move to a step, and the focus with it: the picked day, the date field, the control that asked. */
	async function go(next: Step) {
		if (next === 'day') picked = day;
		step = next;
		await tick();
		if (next === 'day') {
			const radios = [...(days?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [])];
			(radios.find((radio) => radio.checked) ?? radios[0])?.focus();
		} else if (next === 'earlier') dateInput?.focus();
		else dayButton?.focus();
	}

	/** The day is another: the stepper starts from what that day (or the days before it) holds. */
	function useDay(next: IsoDate) {
		if (next !== day) {
			day = next;
			value = startFor(next, snap.today, snap.recent, unit).value;
			dayError = null;
		}
		void go('log');
	}

	const isRadio = (target: EventTarget | null): target is HTMLInputElement =>
		target instanceof HTMLInputElement && target.type === 'radio';

	/** Arrows move the pick and stay (the radios' own); Enter or Space picks the focused day. */
	function onkeydown(event: KeyboardEvent) {
		if (!isRadio(event.target) || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		useDay(event.target.value);
	}

	/** A tap or a click picks, the day it holds already too (it fires no change). */
	function onclick(event: MouseEvent) {
		if (isRadio(event.target) && event.detail > 0) useDay(event.target.value);
	}

	function useTyped() {
		if (!typedDay) void go('log');
		else if (typedDay > snap.today) dayError = 'That day hasn’t come yet';
		else useDay(typedDay);
	}

	async function submit() {
		if (saving) return;
		saving = true;
		valueError = dayError = error = null;
		const outcome = await save<{ replaced: unknown }>('?/logWeight', {
			value,
			unit,
			measuredOn: day
		});
		saving = false;
		if (outcome.ok) {
			toast = savedToast(value, unit, day, snap.today, !!outcome.data?.replaced);
			open = false;
			onclose?.();
			void refreshAll();
			return;
		}
		const { value: tooMuch, measuredOn, ...rest } = outcome.errors;
		valueError = tooMuch ?? null;
		dayError = measuredOn ?? null;
		error = outcome.failed ?? Object.values(rest)[0] ?? (tooMuch || measuredOn ? null : NOT_SAVED);
		if (valueError) focusFirstError();
	}

	/** It has closed and the focus is back: now a saved weight is said. */
	function closed() {
		const words = toast;
		toast = null;
		if (words) onsaved(words);
	}
</script>

<BottomSheet
	bind:open
	title={TITLES[step]}
	hideTitle={step === 'log'}
	desktop="dialog"
	{onclose}
	onclosed={closed}
	data-testid="weight-sheet"
>
	{#if step === 'log'}
		<fieldset class="controls" disabled={saving}>
			<button
				bind:this={dayButton}
				type="button"
				class="day"
				aria-haspopup="dialog"
				aria-label="Day: {dayLine(day, snap.today)}, change"
				onclick={() => go('day')}
				data-testid="weight-day">{dayLine(day, snap.today)}</button
			>
			<div class="stepper" class:hinted={!!start.hint}>
				<NumberStepper
					bind:value
					label="Body weight"
					hideLabel
					size="lg"
					min={snap.range[0]}
					max={snap.range[1]}
					step={0.1}
					bigStep={1}
					decimals={1}
					chars={5}
					{unit}
					error={valueError}
					data-testid="weight-stepper"
				/>
			</div>
		</fieldset>
		{#if dayError}<p class="error" role="alert" data-testid="weight-day-error">{dayError}</p>{/if}
		{#if start.hint}
			<p class="hint" class:replaces={start.replaces} data-testid="weight-hint">{start.hint}</p>
		{/if}
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
		<Button size="lg" block busy={saving} onclick={submit} data-testid="weight-save">
			{saveLabel(value, unit, start.replaces)}
		</Button>
	{:else if step === 'day'}
		<!-- The radios' keys and clicks bubble here: the group itself is the native one. -->
		<div bind:this={days} role="presentation" {onkeydown} {onclick}>
			<ChoiceGroup
				legend="Which day?"
				hideLegend
				variant="card"
				hintPlacement="end"
				options={choices}
				bind:value={picked}
				data-testid="weight-days"
			/>
		</div>
		<div class="earlier">
			<ListRow
				title="An earlier day"
				onclick={() => go('earlier')}
				data-testid="weight-earlier-day"
			/>
		</div>
	{:else}
		<TextField
			type="date"
			label="Day"
			bind:value={typed}
			bind:input={dateInput}
			max={snap.today}
			error={dayError}
			data-testid="weight-date"
		/>
		<div class="use">
			<Button size="lg" block onclick={useTyped} data-testid="weight-date-use">
				{useDayLabel(typedDay, snap.today)}
			</Button>
		</div>
	{/if}
</BottomSheet>

<style>
	.controls {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	/* The day line is 22 tall in the layout; its hit area is 44 (Paper's line, the target's size). */
	.day {
		position: relative;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: start;
	}

	.day::after {
		content: '';
		position: absolute;
		inset: -11px 0;
	}

	@media (hover: hover) and (pointer: fine) {
		.day:hover {
			color: var(--color-text);
		}
	}

	.day:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/* 12 under the day line, the row 68 tall; 32 above the button, or 16 above its hint. */
	.stepper {
		padding-top: var(--space-3);
		padding-bottom: var(--space-8);
	}

	.stepper.hinted {
		padding-bottom: var(--space-4);
	}

	.hint {
		margin: 0;
		padding-bottom: var(--space-8);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: center;
	}

	.hint.replaces {
		color: var(--color-text-secondary);
	}

	/* One red line: under the day line, or (a line) 12 above the button. */
	.error {
		margin: 0;
		padding-bottom: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.error.line {
		text-align: center;
	}

	/* The hairline is drawn here, not by a last-child rule: the list above has its own. */
	.earlier {
		border-top: 1px solid var(--color-hairline);
	}

	.use {
		padding-top: var(--space-6);
	}
</style>
