<!--
  @component
  Labelled single-line text input. Large (56 px) for thumbs, a visible label above (never a
  placeholder-as-label), hint or error text wired to the input with aria-describedby, and a
  16 px font so iOS Safari does not zoom on focus. `type="date"` takes and gives `YYYY-MM-DD`;
  `min` and `max` bound a date in that form. `hideLabel` keeps the label for assistive tech only,
  where the screen's own question already says it (the exercise search). `icon` draws a leading
  18 px glyph inside the field (a search field's magnifier), which the text then clears.
-->
<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import type { IconName } from '../icons/icons';
	import Icon from './Icon.svelte';

	interface Props {
		label: string;
		/** Keep the label for assistive tech only: the screen's title already asks the question. */
		hideLabel?: boolean;
		value?: string;
		name?: string;
		type?: 'text' | 'search' | 'date';
		hint?: string;
		/** Replaces the hint while shown. */
		error?: string | null;
		/** Show "Optional" beside the label. */
		optional?: boolean;
		placeholder?: string;
		autocomplete?: HTMLInputAttributes['autocomplete'];
		autocapitalize?: HTMLInputAttributes['autocapitalize'];
		inputmode?: HTMLInputAttributes['inputmode'];
		enterkeyhint?: HTMLInputAttributes['enterkeyhint'];
		spellcheck?: boolean;
		required?: boolean;
		disabled?: boolean;
		maxlength?: number;
		/** The earliest and latest a date field takes, `YYYY-MM-DD`. */
		min?: string;
		max?: string;
		/** Monospace, tracked-out text (codes). */
		mono?: boolean;
		/** A leading glyph inside the field, for the eye only: the label still names it. */
		icon?: IconName;
		input?: HTMLInputElement;
		oninput?: (event: Event & { currentTarget: HTMLInputElement }) => void;
		onchange?: (event: Event & { currentTarget: HTMLInputElement }) => void;
		'data-testid'?: string;
	}

	let {
		label,
		hideLabel = false,
		value = $bindable(''),
		type = 'text',
		hint,
		error = null,
		optional = false,
		mono = false,
		icon,
		input = $bindable(),
		'data-testid': testId,
		...rest
	}: Props = $props();

	const id = $props.id();
	// Only the message on screen: the error replaces the hint.
	const describedBy = $derived(error ? `${id}-error` : hint ? `${id}-hint` : undefined);
</script>

{#snippet control(iconed: boolean)}
	<input
		bind:this={input}
		bind:value
		{id}
		{type}
		class="input"
		class:mono
		class:iconed
		aria-invalid={error ? 'true' : undefined}
		aria-describedby={describedBy}
		data-testid={testId}
		{...rest}
	/>
{/snippet}

<div class="field" class:invalid={Boolean(error)}>
	<label class="label" class:visually-hidden={hideLabel} for={id}>
		{label}{#if optional}<span class="eyebrow">&nbsp;Optional</span>{/if}
	</label>
	{#if icon}
		<div class="control">
			{@render control(true)}
			<span class="icon"><Icon name={icon} size={18} strokeWidth={2.33} /></span>
		</div>
	{:else}
		{@render control(false)}
	{/if}
	{#if error}
		<p class="error" id="{id}-error" role="alert">{error}</p>
	{:else if hint}
		<p class="hint" id="{id}-hint">{hint}</p>
	{/if}
</div>

<style>
	.field {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* Instrument v2: 56 px, 14 px corners, no border. The font is 17 px, so iOS never zooms. */
	.input {
		width: 100%;
		min-height: 3.5rem;
		padding: 0 var(--space-4-5);
		border: 1px solid transparent;
		border-radius: var(--radius-sm);
		/* Surface-2 on the page; a sheet sets surface-3 (BottomSheet's --field-fill). */
		background: var(--field-fill, var(--color-surface-2));
		color: var(--color-text);
		font: var(--type-row);
		transition: box-shadow var(--duration-fast) var(--ease-standard);
	}

	.input::placeholder {
		color: var(--field-quiet, var(--color-text-tertiary));
	}

	/* A leading icon: the input only is the box it sits in, not the label above it. */
	.control {
		position: relative;
	}

	/* 18 px from the field's start, centred; the text starts after it (18 + 18 + 12 = 48). */
	.icon {
		position: absolute;
		inset-inline-start: var(--space-4-5);
		top: 50%;
		translate: 0 -50%;
		display: flex;
		color: var(--color-text-tertiary);
		pointer-events: none;
	}

	.input.iconed {
		padding-inline-start: calc(var(--space-4-5) + 18px + var(--space-3));
	}

	/* iOS Safari centres a date's value; keep it aligned with every other field's text. */
	.input::-webkit-date-and-time-value {
		text-align: start;
	}

	.input:focus-visible {
		/* The ring is the shadow; forced colours drop shadows and draw this outline instead. */
		outline: 2px solid transparent;
		box-shadow: 0 0 0 3px var(--color-accent-ring);
	}

	.input:disabled {
		opacity: 1;
		color: var(--color-text-disabled);
	}

	.mono {
		font-family: var(--font-numeric);
		font-variant-numeric: tabular-nums;
		text-transform: uppercase;
	}

	/* The example's shape at 15 px (Paper), so a 29-character one fits a phone's 294 px. Only the
	   placeholder is smaller: iOS decides its zoom by the input's own 17 px, so a typed value
	   stays 17 px and scrolls inside the field rather than being cut. */
	.mono::placeholder {
		font-size: var(--text-sm);
		text-transform: none;
	}

	/* No red border: the error is one red line under the field (the words are the message). */
	.hint,
	.error {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* 8 px field gap plus 2 px: the error sits 10 px under the field. */
	.error {
		padding-top: var(--space-0-5);
		color: var(--color-danger);
	}
</style>
