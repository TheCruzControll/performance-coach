<!--
  @component
  An on/off setting as a row (Paper A10 "Rest and sounds", v2/11c): the label and its value at the
  end, "On" in secondary or "Off" in tertiary, no chevron, no box. A button with role="switch", so
  it is announced as on or off, and Enter and Space flip it. Its name is the label; the state is
  aria-checked, and the drawn On/Off is hidden from assistive tech so the name is not "Sound On".
  60 px tall with a hairline under each row but a container's last, the surface-2 tint on hover
  and press and the amber focus ring, as MenuRow. Put a list of them alone in their own container,
  so a footnote after them never makes the last keep its hairline. `Toggle` stays for the forms
  that carry a description.
-->
<script lang="ts">
	interface Props {
		label: string;
		checked: boolean;
		onchange?: (checked: boolean) => void;
		disabled?: boolean;
		'data-testid'?: string;
	}

	let {
		label,
		checked = $bindable(),
		onchange,
		disabled = false,
		'data-testid': testId
	}: Props = $props();

	function flip() {
		checked = !checked;
		onchange?.(checked);
	}
</script>

<button
	type="button"
	class="row"
	role="switch"
	aria-checked={checked}
	{disabled}
	onclick={flip}
	data-testid={testId}
>
	<span class="words">{label}</span>
	<span class="value" class:off={!checked} aria-hidden="true">{checked ? 'On' : 'Off'}</span>
</button>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		margin: 0;
		padding: var(--space-2) 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
		background: transparent;
		color: var(--color-text);
		font: var(--type-row);
		text-align: start;
		cursor: pointer;
	}

	.row:last-child {
		border-bottom-color: transparent;
	}

	.row:disabled {
		color: var(--color-text-disabled);
		cursor: not-allowed;
	}

	/* The hairline is straight, so the row has no radius at rest. While a tint or a ring is drawn
	   it takes the radius and lets the hairline go, so both are round (ListRow's way). */
	.row:active:not(:disabled),
	.row:focus-visible:not(:disabled) {
		border-bottom-color: transparent;
		border-radius: var(--radius-sm);
	}

	/* The tint reaches 8 px past the words (the box-shadow spread), so it never moves the layout. */
	.row:active:not(:disabled) {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover:not(:disabled) {
			border-bottom-color: transparent;
			border-radius: var(--radius-sm);
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.words {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.value {
		flex: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* Off is the quieter of the two: tertiary (A10). */
	.value.off {
		color: var(--color-text-tertiary);
	}

	.row:disabled .value {
		color: inherit;
	}
</style>
