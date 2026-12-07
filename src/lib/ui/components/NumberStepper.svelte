<!--
  @component
  Big, one-handed numeric control for gym use: oversized −/+ targets, press-and-hold to repeat
  (accelerating), tap the value to type (Enter commits, Escape cancels the edit without closing
  an enclosing sheet), ArrowUp/ArrowDown/PageUp/PageDown/Home/End on the keyboard. Exposed to
  assistive tech as a spinbutton; an error marks it invalid and is announced in place of the hint.
  `format` and `parse` show and read the value another way (seconds as m:ss). `size="md"` is
  Paper's 52 px stepper (the plate calculator's), `size="xl"` the one number a screen asks
  (onboarding's session length: the 112 px numeral, its unit under it), and `hideLabel` keeps the
  label for assistive tech only, where a sheet's or a screen's title already says it. Leaving the
  field stores nothing unless the owner edited its text since focus (number-stepper.ts).
-->
<script lang="ts">
	import IconButton from './IconButton.svelte';
	import { clampRound, committed, readTyped, type StepperScale } from './number-stepper.ts';

	interface Props {
		value: number;
		label: string;
		min?: number;
		max?: number;
		step?: number;
		/**
		 * The grid a typed or stepped number lands on, when it is finer than `step`: ± moves by
		 * `step` and a typed value keeps its own (a bout of 7 s on a 5 s step). `step` by default.
		 */
		snap?: number;
		/** Larger jump for PageUp/PageDown. */
		bigStep?: number;
		unit?: string;
		/** Decimal places shown; defaults to the precision of `step`. */
		decimals?: number;
		hint?: string;
		/** Replaces the hint while shown. */
		error?: string | null;
		/** The value as shown and typed, instead of the number: seconds as '1:30'. */
		format?: (value: number) => string;
		/** Room kept for the value, in characters, so it and its unit stay put as it changes. */
		chars?: number;
		/** Reads what was typed back; NaN or null keeps the value. Number() by default. */
		parse?: (text: string) => number | null;
		onchange?: (value: number) => void;
		/** What is being typed, read as it would commit, before Enter or blur; null when unreadable. */
		ondraft?: (value: number | null) => void;
		/**
		 * `lg` (default): 60 px ± and the 64 px numeral. `md`: 52 px ± and the 56 px numeral (Paper's
		 * plate and duration steppers), stepping down to 40 px in a stepper under 19 rem wide (a
		 * container query) so 102.5 kg fits at 320. `xl`: 60 px ± at the column's edges and the
		 * 112 px numeral between them, its unit on a line of its own under it (Paper's session
		 * length), the numeral smaller in a stepper too narrow for three digits at 112 px.
		 */
		size?: 'md' | 'lg' | 'xl';
		/** Keep the label for assistive tech only: the sheet's title already says it. */
		hideLabel?: boolean;
		'data-testid'?: string;
	}

	let {
		value = $bindable(),
		label,
		min = 0,
		max = 9999,
		step = 1,
		snap,
		bigStep,
		unit,
		decimals,
		hint,
		error = null,
		format,
		chars = 2,
		parse,
		onchange,
		ondraft,
		size = 'lg',
		hideLabel = false,
		'data-testid': testId
	}: Props = $props();

	const id = $props.id();
	// Only the message on screen describes the value: the error replaces the hint.
	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
	const places = $derived(decimals ?? String(step).split('.')[1]?.length ?? 0);
	// Plain string formatting on purpose: creating an Intl formatter during hydration costs
	// ~15–20 ms on a phone-class CPU (measured), which shows up as Total Blocking Time.
	const display = $derived(format ? format(value) : String(Number(value.toFixed(places))));

	let editing = $state(false);
	let draft = $state('');
	/** Whether the owner edited the text since focus; until then leaving the field stores nothing. */
	let edited = false;

	/** The bounds and step as they are now: read after `parse`, which can change the step. */
	const scale = (): StepperScale => ({ min, max, step: snap ?? step, places });

	function store(v: number) {
		if (v !== value) {
			value = v;
			onchange?.(v);
		}
	}

	function set(next: number) {
		store(clampRound(next, scale()));
	}

	// ---- press-and-hold repeat -------------------------------------------------------
	let holdTimer: ReturnType<typeof setTimeout> | undefined;
	let repeated = false;

	function startHold(direction: 1 | -1) {
		stopHold();
		repeated = false;
		let delay = 380;
		const tick = () => {
			repeated = true;
			set(value + direction * step);
			// Stop at the bounds: a disabled button never receives the pointerup.
			if ((direction > 0 && value >= max) || (direction < 0 && value <= min)) return stopHold();
			delay = Math.max(45, delay * 0.78);
			holdTimer = setTimeout(tick, delay);
		};
		holdTimer = setTimeout(tick, delay);
		window.addEventListener('pointerup', stopHold, { once: true });
		window.addEventListener('pointercancel', stopHold, { once: true });
	}

	function stopHold() {
		clearTimeout(holdTimer);
		holdTimer = undefined;
	}

	function tap(direction: 1 | -1) {
		// A hold already applied its steps; swallow the trailing click.
		if (repeated) {
			repeated = false;
			return;
		}
		set(value + direction * step);
	}

	$effect(() => stopHold);

	// ---- keyboard + direct entry -------------------------------------------------------
	function onkeydown(event: KeyboardEvent) {
		const big = bigStep ?? step * 10;
		const actions: Record<string, () => void> = {
			ArrowUp: () => set(value + step),
			ArrowDown: () => set(value - step),
			PageUp: () => set(value + big),
			PageDown: () => set(value - big),
			Home: () => set(min),
			End: () => set(max)
		};
		const action = actions[event.key];
		if (action) {
			event.preventDefault();
			if (editing) commit();
			action();
		} else if (event.key === 'Enter') {
			commit();
			(event.currentTarget as HTMLInputElement).blur();
		} else if (event.key === 'Escape' && editing) {
			// Cancel typing only. Inside a modal <dialog> (BottomSheet) Escape is also the dialog's
			// close request; a canceled keydown is not one, so the sheet stays open.
			event.preventDefault();
			event.stopPropagation();
			editing = false;
			(event.currentTarget as HTMLInputElement).blur();
		}
	}

	function onfocus(event: FocusEvent) {
		editing = true;
		draft = display;
		edited = false;
		const input = event.currentTarget as HTMLInputElement;
		// Select after the browser has placed the caret. Only while still editing this field:
		// select() also focuses the input, so a frame that lands after Enter/Escape/blur (slow
		// devices, busy CI) would otherwise pull focus back into a field the user just left.
		requestAnimationFrame(() => {
			if (editing && document.activeElement === input) input.select();
		});
	}

	function commit() {
		if (!editing) return;
		editing = false;
		const typed = committed(draft, edited, scale, parse);
		if (typed !== null) store(typed);
	}

	function oninput(event: Event & { currentTarget: HTMLInputElement }) {
		draft = event.currentTarget.value;
		edited = true;
		if (!ondraft) return;
		const parsed = readTyped(draft, parse);
		ondraft(parsed === null ? null : clampRound(parsed, scale()));
	}
</script>

<div class="stepper" class:invalid={Boolean(error)} data-size={size} data-testid={testId}>
	<label class="label" class:visually-hidden={hideLabel} for={id}>{label}</label>
	<div class="row">
		<IconButton
			icon="minus"
			label={`Decrease ${label}`}
			variant="filled"
			size="lg"
			disabled={value <= min}
			onclick={() => tap(-1)}
			onpointerdown={(e) => e.button === 0 && startHold(-1)}
			onpointerup={stopHold}
			onpointerleave={stopHold}
			onpointercancel={stopHold}
		/>
		<div class="value-wrap">
			<input
				{id}
				class="value numeric"
				type="text"
				inputmode="decimal"
				autocomplete="off"
				enterkeyhint="done"
				role="spinbutton"
				aria-valuenow={value}
				aria-valuemin={min}
				aria-valuemax={max}
				aria-valuetext={unit ? `${display} ${unit}` : display}
				aria-invalid={error ? 'true' : undefined}
				aria-describedby={describedBy}
				value={editing ? draft : display}
				style:width={`calc(${Math.max(chars, (editing ? draft : display).length)}ch + 0.25em)`}
				style:text-align={chars > 2 && unit ? 'end' : undefined}
				{oninput}
				{onfocus}
				onblur={commit}
				{onkeydown}
			/>
			{#if unit}<span class="unit" aria-hidden="true">{unit}</span>{/if}
		</div>
		<IconButton
			icon="plus"
			label={`Increase ${label}`}
			variant="filled"
			size="lg"
			disabled={value >= max}
			onclick={() => tap(1)}
			onpointerdown={(e) => e.button === 0 && startHold(1)}
			onpointerup={stopHold}
			onpointerleave={stopHold}
			onpointercancel={stopHold}
		/>
	</div>
	{#if error}
		<p id="{id}-error" class="hint error" role="alert">{error}</p>
	{:else if hint}
		<p id="{id}-hint" class="hint">{hint}</p>
	{/if}
</div>

<style>
	.stepper {
		display: grid;
		gap: var(--space-2);
	}

	/* Instrument v2: the label sits left, above the row. The ± are round 60 px surface-3 controls
	   (IconButton lg); the value is a 64 px Mona numeral, tabular. */
	.label {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: start;
	}

	.row {
		display: grid;
		grid-template-columns: auto 1fr auto;
		align-items: center;
		gap: var(--space-3);
	}

	.value-wrap {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: var(--space-2);
		min-width: 0;
	}

	.value {
		min-width: 0;
		max-width: 100%;

		padding: var(--space-1) 0;
		background: transparent;
		border: 0;
		border-radius: var(--radius-sm);
		color: var(--color-text);
		font: var(--type-numeral-l);
		letter-spacing: var(--tracking-hero);
		/* After the shorthand, which resets the numerals' variant. */
		font-variant-numeric: lining-nums tabular-nums;
		text-align: center;
		caret-color: var(--color-accent-ring);
	}

	.value:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		background: var(--color-surface-2);
	}

	/* 19/24 beside the numeral, on its baseline. */
	.unit {
		font-size: var(--text-lg);
		line-height: 1.2632;
		font-weight: var(--weight-regular);
		color: var(--color-text-tertiary);
	}

	/* Paper's 52 px stepper (plates per side): 52 px ±, the 56/60 numeral in 600, the unit 17/26
	   6 px from it. */
	.stepper[data-size='md'] .row :global(.icon-btn) {
		--size: 3.25rem;
	}

	.stepper[data-size='md'] .value-wrap {
		gap: var(--space-1-5);
	}

	/* A md stepper measures its own width, and its numeral steps down in one where it is narrow. */
	.stepper[data-size='md'] {
		container-type: inline-size;
	}

	.stepper[data-size='md'] .value {
		font: var(--type-numeral-m);
		font-weight: var(--weight-semibold);
		line-height: 1.0714;
		letter-spacing: var(--tracking-display-lg);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.stepper[data-size='md'] .unit {
		font: var(--type-body);
	}

	/* A 320 px phone: '102.5 kg' and the two 52 px controls share 264 px, so the stepper, not the
	   window, decides: under 19 rem the md numeral steps down to 40 px. */
	@container (width < 19rem) {
		.stepper[data-size='md'] .value {
			font-size: var(--text-4xl);
		}
	}

	/*
	 * Paper's session length (2 · First run, "Session length"): the 60 px ± at the column's edges,
	 * their glyphs at 1.75, the numeral between them 112/112 in 600 (`--type-numeral-xl` at a line
	 * height of 1: no token for 112/112), and its unit 17/26 in secondary on a line of its own under
	 * it. The stepper measures its own width: where three digits at 112 px would not fit between the
	 * ± (a stepper under about 21 rem, a 320 px phone), the numeral takes the room there is.
	 */
	.stepper[data-size='xl'] {
		container-type: inline-size;
	}

	.stepper[data-size='xl'] .row {
		display: flex;
		justify-content: space-between;
		gap: 0;
	}

	.stepper[data-size='xl'] .row :global(.icon-btn svg) {
		stroke-width: 1.75;
	}

	.stepper[data-size='xl'] .value-wrap {
		flex-direction: column;
		align-items: center;
		gap: 0;
	}

	.stepper[data-size='xl'] .value {
		font: var(--type-numeral-xl);
		/* Three tabular digits and their tracking in the room the two 60 px ± leave (no token). */
		font-size: min(var(--text-7xl), calc((100cqi - 7.5rem) / 1.9));
		line-height: 1;
		letter-spacing: var(--tracking-hero);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.stepper[data-size='xl'] .unit {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.hint {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: start;
	}

	.invalid .value,
	.error {
		color: var(--color-danger);
	}
</style>
