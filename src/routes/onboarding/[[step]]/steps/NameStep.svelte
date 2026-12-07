<!--
  @component
  Onboarding's first question (Paper, 2 · First run, "Name" and "Units sheet"; the v2/05 spec
  §4.1): the name, and under it one line that says the units the coach plans in, kilograms and
  kilometres until the owner changes them. Its Change opens "Which units?", four pairs in one list:
  a tap picks both units and closes the sheet, and the step's Continue, Back or Finish later saves
  them with the name. From the keyboard the arrow keys move the pick and keep the sheet open, and
  Enter or Space closes it on the focused pair. The draft, schema and afterSave are Profile's
  (bodies.ts), so the step stores what Profile → Name and units stores; Profile's BasicsEditor is
  unchanged.
-->
<script lang="ts">
	import type { BasicsInput } from '#lib/domain/profile/schemas.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import type { EditorProps } from '#lib/ui/profile/editors.ts';
	import { pairOf, UNIT_PAIRS, unitsLine, unitsOf, type UnitPair } from '../../units';

	let {
		value = $bindable(),
		errors = {},
		heading = 'What’s your name?'
	}: EditorProps<BasicsInput> = $props();

	let open = $state(false);
	/** An arrow key is moving the pick: the change it fires keeps the sheet open. */
	let stepping = false;

	const isRadio = (target: EventTarget | null): target is HTMLInputElement =>
		target instanceof HTMLInputElement && target.type === 'radio';

	/** A pair sets both units in the draft; the step's own save stores them. */
	function pick(pair: UnitPair | null) {
		if (!pair) return;
		const units = unitsOf(pair);
		value.weightUnit = units.weightUnit;
		value.distanceUnit = units.distanceUnit;
	}

	function picked() {
		const stepped = stepping;
		stepping = false;
		if (!stepped) open = false;
	}

	/** Arrows step through the pairs; Enter or Space picks the focused one and closes. */
	function onkeydown(event: KeyboardEvent) {
		if (!isRadio(event.target)) return;
		stepping = event.key.startsWith('Arrow');
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		if (!event.target.checked) event.target.click();
		open = false;
	}

	/** A tap or a click closes the sheet, on the pair already picked too (it fires no change). */
	function onclick(event: MouseEvent) {
		if (isRadio(event.target) && event.detail > 0) open = false;
	}
</script>

<div class="name">
	<!-- The step's title asks the question: the label is for assistive tech. -->
	<TextField
		label={heading}
		hideLabel
		placeholder="A first name or a nickname"
		bind:value={value.name}
		error={errors.name}
		autocomplete="given-name"
		autocapitalize="words"
		enterkeyhint="done"
		maxlength={64}
		data-testid="basics-name"
	/>
	<div class="units">
		<p>{unitsLine(value)}</p>
		<Button variant="ghost" size="sm" onclick={() => (open = true)} data-testid="units-change"
			>Change<span class="visually-hidden">&nbsp;units</span></Button
		>
	</div>
</div>

<BottomSheet bind:open title="Which units?" data-testid="units-sheet">
	<!-- The radios' keys and clicks bubble here: the group itself is the native one. -->
	<div role="presentation" {onkeydown} {onclick} onpointerdown={() => (stepping = false)}>
		<ChoiceGroup
			legend="Which units?"
			hideLegend
			variant="card"
			options={UNIT_PAIRS}
			bind:value={() => pairOf(value), pick}
			onchange={picked}
		/>
	</div>
</BottomSheet>

<style>
	/* The field, then the units line 16 px under it (Paper, "Name"). */
	.name {
		display: grid;
		gap: var(--space-4);
	}

	/* The units in one sentence, Change at its end. */
	.units {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	/*
	 * Change is the line's last words, flush with the field's right edge, and the line is 22 px
	 * tall (Paper, "Name"): no padding, border or button height of its own. The button's ::after
	 * still gives it a 44 px hit area.
	 */
	.units :global(.btn) {
		--btn-height: 1.375rem;
		--btn-pad: 0;
		border-width: 0;
	}

	.units p {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}
</style>
