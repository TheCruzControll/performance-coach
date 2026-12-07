<!--
  @component
  A number asked as a row (Paper, 2 · First run, "Running", "Number sheet": every number in setup
  opens the gym's stepper): the label, the answer at its end ("24 km") or "Add" in tertiary, no
  chevron. Tapping opens a BottomSheet titled with the question ("How far in a week?") holding a
  `NumberStepper` (lg, its label for assistive tech only), "Use 24 km", and "I don't know". An
  empty row's stepper starts at a suggestion (`start`), which is stored only by "Use": a number the
  row does not show is never posted. "I don't know" clears the answer; Escape, the scrim or × close
  the sheet and change nothing. `canClear={false}` (a rest length, a set's number: always has a
  value) leaves "I don't know" out. What is being typed in the stepper counts as soon as it reads as a
  number, so "Use" says it and stores it before the field has let go. An error is one red line under
  the row, and the row is `aria-invalid`, so a refused save focuses it. From 1024 px the sheet is the
  centred dialog.

  The sheet sits inside the row's wrapper, so a list of rows keeps a hairline under each but the
  last, as ListRow's own do.
-->
<script lang="ts">
	import BottomSheet from './BottomSheet.svelte';
	import Button from './Button.svelte';
	import ListRow from './ListRow.svelte';
	import NumberStepper from './NumberStepper.svelte';

	interface Props {
		/** The row's words ("In a week"), and the stepper's name for assistive tech. */
		label: string;
		/** The sheet's title: the question the number answers ("How far in a week?"). */
		question: string;
		/** The answer; null while untold (the row says "Add"). */
		value: number | null;
		/** Where an empty row's stepper starts: a suggestion, not an answer, until "Use". */
		start: number;
		min?: number;
		max?: number;
		step?: number;
		/** The grid a typed or stepped number lands on, when finer than `step` (NumberStepper). */
		snap?: number;
		/** The stepper's PageUp/PageDown jump. */
		bigStep?: number;
		/** After the number, on the row, in the stepper and on "Use" ("km", "bpm", "a km"). */
		unit?: string;
		/** Decimal places shown; the step's own by default. */
		decimals?: number;
		/** The number as shown and typed (seconds as "5:45"), and how typing reads back. */
		format?: (value: number) => string;
		parse?: (text: string) => number | null;
		/** The row's answer in words, when it is not the number and its unit (no fights: "None"). */
		answer?: (value: number) => string;
		error?: string | null;
		/** Offer "I don't know" (the default). A number that always has a value says false. */
		canClear?: boolean;
		'data-testid'?: string;
	}

	let {
		label,
		question,
		value = $bindable(),
		start,
		min = 0,
		max = 9999,
		step = 1,
		snap,
		bigStep,
		unit,
		decimals,
		format,
		parse,
		answer,
		error,
		canClear = true,
		'data-testid': testId
	}: Props = $props();

	const id = $props.id();
	const places = $derived(decimals ?? String(step).split('.')[1]?.length ?? 0);

	/** A number as the stepper shows it: "24", "5:45". */
	const numeral = (n: number) => (format ? format(n) : String(Number(n.toFixed(places))));
	/** With its unit, as the row and "Use" say it: "24 km", "5:45 a km", "3". */
	const said = (n: number) => `${numeral(n)}${unit ? ` ${unit}` : ''}`;
	/** Room for the widest number the stepper can show, so its numeral never shifts. */
	const chars = $derived(Math.max(numeral(min).length, numeral(max).length));

	let open = $state(false);
	let wrap: HTMLDivElement | undefined = $state();
	/** The stepper's number while the sheet is open: the answer, or the suggestion. */
	let shown = $state(0);
	/** What is being typed, read as it would commit; null when nothing is, or it is unreadable. */
	let typed = $state<number | null>(null);
	const chosen = $derived(typed ?? shown);

	function openSheet() {
		shown = value ?? start;
		typed = null;
		open = true;
	}

	function use() {
		value = chosen;
		open = false;
	}

	function untold() {
		value = null;
		open = false;
	}
</script>

<!-- A row that opens a number, not a list: no chevron. -->
{#snippet plain()}{/snippet}

<div class="stepper-row" bind:this={wrap}>
	<ListRow
		title={label}
		value={value == null ? 'Add' : (answer ?? said)(value)}
		valueTone={value == null ? 'muted' : undefined}
		trailing={plain}
		onclick={openSheet}
		aria-haspopup="dialog"
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={error ? `${id}-error` : undefined}
		data-testid={testId}
	/>
	{#if error}<p class="error" id="{id}-error">{error}</p>{/if}

	<BottomSheet
		bind:open
		title={question}
		returnTo={() => wrap?.querySelector<HTMLElement>(':scope > .row')}
	>
		<div class="body">
			<!-- Typing counts once it reads as a number. Leaving the field (Enter, Escape, a tap on
			     Use) settles it into the stepper's own number, so `typed` gives way to it. -->
			<div class="number" onfocusout={() => (typed = null)}>
				<NumberStepper
					bind:value={shown}
					{label}
					hideLabel
					{min}
					{max}
					{step}
					{snap}
					{bigStep}
					{unit}
					{decimals}
					{format}
					{parse}
					{chars}
					ondraft={(n) => (typed = n)}
				/>
			</div>
			<Button size="lg" block onclick={use}>Use {said(chosen)}</Button>
			{#if canClear}
				<Button variant="ghost" size="sm" onclick={untold}>I don’t know</Button>
			{/if}
		</div>
	</BottomSheet>
</div>

<style>
	.stepper-row {
		display: grid;
	}

	/* The last row of a list has no hairline; the sheet after the row keeps it from being last. */
	.stepper-row:last-child > :global(.row) {
		border-bottom-color: transparent;
	}

	.error {
		margin-top: var(--space-1);
		font: var(--type-caption);
		color: var(--color-danger);
	}

	/* Paper's "Number sheet": the stepper 28 px under the title (the sheet's body starts 16 px
	   under it), Use 32 px under the stepper, and I don't know 20 px under Use, centred. */
	.body {
		display: grid;
		padding-top: var(--space-3);
	}

	.body > :global(.btn.block) {
		margin-top: var(--space-8);
	}

	.body > :global(.btn[data-variant='ghost']) {
		justify-self: center;
		margin-top: var(--space-5);
	}
</style>
