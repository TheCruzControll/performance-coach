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
	import { onDestroy, tick, untrack } from 'svelte';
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
		futureDay,
		logPayload,
		saveLabel,
		savedToast,
		startFor,
		useDayLabel,
		weightFigure
	} from './weight-sheet-words.ts';

	interface Props {
		open: boolean;
		weight: WeightParts;
		/** The sheet has closed with a weight saved and the focus is back: what to tell the owner. */
		onsaved: (toast: string) => void;
		/** The owner closed it, or a save did. */
		onclose?: () => void;
		/** It has closed and its opener has had the focus back: the page puts it somewhere if it is nowhere. */
		onclosed?: () => void;
	}

	let { open = $bindable(), weight, onsaved, onclose, onclosed }: Props = $props();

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
	// Set again as it opens (reset); starting from the page's own, so the first draw is a real day.
	let day = $state<IsoDate>(untrack(() => weight.today));
	let value = $state(
		untrack(() => startFor(weight.today, weight.today, weight.recent, weight.unit).value)
	);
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
	/** Which opening a save belongs to: an answer that comes back to another one is dropped. */
	let opening = 0;

	let dayButton: HTMLButtonElement | undefined = $state();
	let days: HTMLDivElement | undefined = $state();
	let dateInput: HTMLInputElement | undefined = $state();

	const unit = $derived(snap.unit);
	const start = $derived(startFor(day, snap.today, snap.recent, unit));
	const choices = $derived(dayChoices(snap.today, snap.recent, unit));
	/** The earlier day's field holds a day that can be logged. */
	const typedDay = $derived(/^\d{4}-\d\d-\d\d$/.test(typed) ? (typed as IsoDate) : null);

	// Before the sheet draws, so a reopen never shows the last step for a pass.
	$effect.pre(() => {
		if (open) untrack(reset);
		else opening++;
	});

	onDestroy(() => opening++);

	function reset() {
		opening++;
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
		dayError = null;
		if (next !== day) {
			day = next;
			value = startFor(next, snap.today, snap.recent, unit).value;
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
		dayError = null;
		if (!typedDay) return void go('log');
		const problem = futureDay(typedDay, snap.today);
		if (problem) dayError = problem;
		else useDay(typedDay);
	}

	async function submit() {
		if (saving) return;
		saving = true;
		valueError = dayError = error = null;
		const mine = opening;
		const outcome = await save<{ replaced: unknown }>(
			'?/logWeight',
			logPayload(value, unit, day, snap.today)
		);
		// Closed or torn down meanwhile: the weight is saved, so the page reads again, and nothing else.
		if (mine !== opening) {
			if (outcome.ok) void refreshAll();
			return;
		}
		if (outcome.ok) {
			// Still saving as it closes: the controls stay disabled until it opens again (reset).
			toast = savedToast(value, unit, day, snap.today, !!outcome.data?.replaced);
			open = false;
			onclose?.();
			void refreshAll();
			return;
		}
		saving = false;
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
		onclosed?.();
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
			{#if dayError}
				<p class="error under" role="alert" data-testid="weight-day-error">{dayError}</p>
			{/if}
			<div class="stepper" class:hinted={!!start.hint}>
				<NumberStepper
					bind:value
					label="Body weight"
					hideLabel
					size="lg"
					format={weightFigure}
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
			oninput={() => (dayError = null)}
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
		/* Never under the ×: its 44 px hit area (40 of it inside the sheet's edge) is the corner's. */
		width: fit-content;
		max-width: calc(100% - 2.5rem);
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

	/* Under the day line: 4 below it, and the stepper's 12 follow. */
	.error.under {
		padding-top: var(--space-1);
		padding-bottom: 0;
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
