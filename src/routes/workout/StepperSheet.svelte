<!--
  @component
  Changing a number (v2/10c, spec 5): the set screen's numerals open it (v2/10d).
  - N1, `mode="numbers"`: the set's load and amount as 60 px steppers (the logger's, as the
    exercise asks for them), the dialog named by the set ('Set 2 of 4') with no title drawn, and
    one button. Use 102.5 × 5 keeps the numbers for this set only (`onuse`), as the logger keeps
    what the owner changes, and closes; Done then logs them. A timed set's button logs at once
    instead (`onlog`, Log 0:40), since nothing was held. Opened on a numeral, that field's value
    has the focus; opened by Done with a value missing (a weight, or reps not given yet), it
    shows that field's error. Use and Log ask for what is still missing the same way
    (set-input.ts's missingToLog): reps not given yet, which their stepper draws as 0, are never
    taken as 0 until the owner gives a number.
  - N2, `mode="fewer"`: How many did you get? The reps alone, from the planned reps less one up to
    them, and Log 100 × 3, which logs the set at once with the reps missed (`onlog`).
  Each opening starts from the set's values; Escape, the ×, the backdrop or a drag down close it
  without taking anything, Escape from a value too unless something is being typed there: then
  the first Escape cancels the edit and the second closes. If another device or tab logs this set meanwhile, its key changes and
  the sheet closes, as the logger's edits are dropped. What it hands back is valuesOf's ten
  fields; a logged set has no effort, which the resting screen asks after it. A BottomSheet, a
  centred 480 px dialog from 1024 px. Code-split: the caller loads it from its opener.
-->
<script lang="ts">
	import { formatDuration } from '#lib/domain/units.ts';
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import type { SetFields } from '#lib/domain/workout/logging.ts';
	import { defaultMissedReps } from '#lib/domain/workout/prefill.ts';
	import { valuesOf } from '#lib/domain/workout/set-values.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import {
		AMOUNT_STEPS,
		MISSED_REPS_MAX,
		missingToLog,
		NEEDS_AMOUNT,
		NEEDS_WEIGHT,
		parseTime
	} from '#lib/ui/workout/set-input.ts';
	import { fewerLabel, ofPlanned, useLabel } from '#lib/ui/workout/set-screen-words.ts';
	import { untrack } from 'svelte';

	type Field = 'load' | 'amount';

	interface Props {
		open: boolean;
		/** N1, the set's numbers; or N2, the reps alone, for a set with fewer than planned. */
		mode: 'numbers' | 'fewer';
		/** N1's name, kept for assistive tech only: 'Set 2 of 4'. N2's title is its question. */
		title: string;
		/** Which set this is (the logger's key): a change while open closes the sheet. */
		setKey: string;
		fields: SetFields;
		/** The set's values as its screen shows them: the prefill, with what was kept for it. */
		values: LoggedSet;
		/** The weight step: the exercise's increment. */
		increment: number;
		/** N1: the field whose numeral was tapped, which has the focus as the sheet opens. */
		focus?: Field;
		/** N1 opened by Done with a value missing: that field's error (set-input.ts). */
		error?: Field | null;
		/** N2: the reps planned (the set's own by default), the stepper's top; it starts one under. */
		planned?: number;
		/** N1's Use: the numbers kept for this set only. */
		onuse: (values: LoggedSet) => void;
		/** A timed set's Log, and N2's: the set logged at once, as Done logs it. */
		onlog: (values: LoggedSet, event: MouseEvent) => void;
	}

	let {
		open = $bindable(),
		mode,
		title,
		setKey,
		fields,
		values,
		increment,
		focus,
		error = null,
		planned,
		onuse,
		onlog
	}: Props = $props();

	const top = $derived(planned ?? values.reps ?? 0);
	let draft = $state.raw<Partial<LoggedSet>>({});
	let missing = $state<Field | null>(null);
	/** The set the sheet opened for. */
	let openedFor = '';
	/** Something was typed into the value that has the focus, since it took it. */
	let typed = false;

	// Each opening starts again from the set's values, with the error it was opened for, and
	// nothing typed.
	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			draft = mode === 'fewer' ? { reps: Math.max(0, top - 1) } : {};
			missing = error;
			openedFor = setKey;
			typed = false;
		});
	});

	// Another device or tab logged this set meanwhile: a new key, and the numbers are not its.
	$effect(() => {
		if (open && setKey !== openedFor) open = false;
	});

	const set = $derived<LoggedSet>({ ...values, ...draft });
	const column = $derived(fields.load === 'assistance' ? 'assistance' : 'weight');
	const amount = $derived(fields.amount);
	/** A timed set's numbers log it, since nothing was held. */
	const logs = $derived(mode === 'fewer' || amount === 'seconds');
	const said = $derived({ amount, load: fields.load, unit: set.unit, increment, values: set });
	const label = $derived(
		mode === 'fewer' ? fewerLabel(said) : useLabel(said, logs ? 'Log' : 'Use')
	);

	const edit = (change: Partial<LoggedSet>) => {
		draft = { ...draft, ...change };
		missing = null;
	};

	/** On opening, the tapped numeral's field takes the focus (its value, ready to type); once. */
	function focusTapped(body: HTMLElement) {
		untrack(() => {
			if (mode !== 'numbers' || !focus) return;
			const field = focus === 'load' && fields.load ? 'edit-xl' : 'edit-m';
			body.querySelector<HTMLElement>(`[data-testid="${field}"] input`)?.focus();
		});
	}

	/**
	 * Escape closes the sheet without taking anything (5.1), from a value too, which the sheet
	 * opens in: a value keeps Escape only to cancel what is being typed into it (NumberStepper), so
	 * there the first Escape cancels the edit and the second closes.
	 */
	function escape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || typed || !(event.target instanceof HTMLInputElement)) return;
		// The value's own Escape still leaves its edit; the dialog takes none of it.
		event.preventDefault();
		open = false;
	}

	/**
	 * The steppers' box hears Escape before the values do, and a value taking the focus. Attached
	 * before focusTapped, so it hears the focus the sheet opens with too.
	 */
	function listen(body: HTMLElement) {
		const focused = () => (typed = false);
		body.addEventListener('keydown', escape, { capture: true });
		body.addEventListener('focusin', focused);
		return () => {
			body.removeEventListener('keydown', escape, { capture: true });
			body.removeEventListener('focusin', focused);
		};
	}

	function take(event: MouseEvent) {
		// A tap landing while the sheet closes does nothing: it was closed without taking.
		if (!open) return;
		// Reps not given yet are asked for, as a weight is: the 0 their stepper draws is not a
		// number the owner gave, so nothing is kept or logged with it.
		const lacking = missingToLog(fields, set);
		if (lacking) {
			missing = lacking;
			return;
		}
		if (logs) {
			const missedReps =
				mode === 'fewer'
					? Math.min(MISSED_REPS_MAX, defaultMissedReps({ repsMin: top }, set.reps))
					: 0;
			// As Done logs a set: with no effort, which the resting screen asks after it.
			onlog(valuesOf({ ...set, missedReps, rpe: null }), event);
		} else {
			onuse(valuesOf(set));
		}
		open = false;
	}
</script>

<BottomSheet
	bind:open
	title={mode === 'fewer' ? 'How many did you get?' : title}
	hideTitle={mode === 'numbers'}
	data-testid={mode === 'fewer' ? 'fewer-reps' : 'stepper-sheet'}
>
	<div class="steppers" data-mode={mode} {@attach listen} {@attach focusTapped}>
		{#if mode === 'fewer'}
			<NumberStepper
				label="Reps"
				value={set.reps ?? 0}
				max={top}
				unit={AMOUNT_STEPS.reps.unit}
				chars={AMOUNT_STEPS.reps.chars}
				onchange={(v) => edit({ reps: v })}
				ondraft={() => (typed = true)}
				data-testid="fewer-reps-count"
			/>
			{#if missing === 'load'}
				<p class="note error" role="alert">{NEEDS_WEIGHT}</p>
			{:else}
				<p class="note">{ofPlanned(top, said)}</p>
			{/if}
		{:else}
			{#if fields.load}
				<NumberStepper
					label={fields.labels.load ?? 'Weight'}
					value={set[column] ?? 0}
					step={increment}
					bigStep={increment * 4}
					max={1000}
					unit={set.unit}
					decimals={String(increment).split('.')[1]?.length ?? 0}
					chars={5}
					error={missing === 'load' ? NEEDS_WEIGHT : null}
					onchange={(v) => edit({ [column]: fields.load === 'weight' || v > 0 ? v : null })}
					ondraft={() => (typed = true)}
					data-testid="edit-xl"
				/>
			{/if}
			<NumberStepper
				label={fields.labels.amount}
				value={set[amount] ?? 0}
				min={AMOUNT_STEPS[amount].min}
				step={AMOUNT_STEPS[amount].step}
				bigStep={AMOUNT_STEPS[amount].bigStep}
				max={AMOUNT_STEPS[amount].max}
				unit={AMOUNT_STEPS[amount].unit}
				format={amount === 'seconds' ? formatDuration : undefined}
				chars={AMOUNT_STEPS[amount].chars}
				parse={amount === 'seconds' ? parseTime : undefined}
				error={missing === 'amount' ? NEEDS_AMOUNT[amount] : null}
				onchange={(v) => edit({ [amount]: v })}
				ondraft={() => (typed = true)}
				data-testid="edit-m"
			/>
		{/if}
	</div>
	{#snippet footer()}
		<Button
			size="lg"
			block
			onclick={take}
			data-testid={mode === 'fewer' ? 'log-fewer' : 'use-numbers'}>{label}</Button
		>
	{/snippet}
</BottomSheet>

<style>
	/* Paper "S4 Changing a number": 32 px between the load's row and the amount's label, 12 between
	   a label and its row (NumberStepper's is 8); BottomSheet's body and footer give the 36 above
	   the button. */
	.steppers {
		display: grid;
		gap: var(--space-8);
	}

	.steppers :global(.stepper) {
		gap: var(--space-3);
	}

	/* Paper "C1 I got fewer reps": the line 12 px under the row and 24 above the button, where the
	   body and footer give 36. */
	.steppers[data-mode='fewer'] {
		gap: var(--space-3);
		margin-bottom: calc(-1 * var(--space-3));
	}

	.note {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: center;
	}

	.error {
		color: var(--color-danger);
	}
</style>
