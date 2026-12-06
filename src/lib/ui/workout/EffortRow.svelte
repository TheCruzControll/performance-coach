<!--
  @component
  The effort scale (v2/10, 6.4): whole numbers 6 to 10 in five 52 px circles, asked after a set
  and reused by a run's finish ("How hard was the run?") with another legend. `scale="ten"` is a
  run's and a class's effort (v2/13, Q1): 1 to 10 as two rows of five circles, Easy under the
  first row and All out under the second, an optional error line, and with `clearable` a
  "Leave it out" link under it while one is picked (its room kept while none is, so a pick moves
  nothing), after which the focus goes back to the group's first radio. Native radios in a
  fieldset, so the row is one Tab stop, the arrow keys move the pick, and each circle is named by
  its numeral. The picked circle is the inverse fill; the focus ring is amber and drawn on the
  circle. A value that is not on the scale (a half from before) picks no circle.
-->
<script lang="ts">
	import {
		EFFORT_CLEAR,
		EFFORT_ENDS,
		EFFORT_LEGEND,
		EFFORT_SCALE,
		EFFORT_SCALE_TEN
	} from './set-screen-words.ts';

	interface Props {
		/** The picked effort, or null for none. */
		value: number | null;
		/** The fieldset's legend, which names the group. */
		legend?: string;
		/** Six to ten in one row (a set's effort), or one to ten in two (a run's, a class's). */
		scale?: 'five' | 'ten';
		/** Called with the value picked, once per pick. */
		onpick: (value: number) => void;
		/** A refused effort's one red line, under the scale. */
		error?: string | null;
		/** Offers "Leave it out" while one is picked; `onclear` takes it back. */
		clearable?: boolean;
		onclear?: () => void;
	}

	let {
		value,
		legend = EFFORT_LEGEND,
		scale = 'five',
		onpick,
		error = null,
		clearable = false,
		onclear
	}: Props = $props();

	const id = $props.id();
	const efforts = $derived(scale === 'ten' ? EFFORT_SCALE_TEN : EFFORT_SCALE);
	let group = $state<HTMLElement>();

	/** Takes the pick back, and the focus to the first radio: the link it was on goes quiet. */
	function clear() {
		onclear?.();
		group?.querySelector<HTMLInputElement>('input')?.focus();
	}
</script>

<fieldset class="effort" data-testid="effort" aria-describedby={error ? `${id}-error` : undefined}>
	<legend class="legend">{legend}</legend>
	<div class="scale" class:ten={scale === 'ten'} bind:this={group}>
		{#each efforts as effort, i (effort)}
			<label class="circle">
				<!-- `checked` through a spread, as RpeChips does: no extra runtime helper. -->
				<input
					class="input"
					type="radio"
					name={id}
					value={effort}
					{...{ checked: value === effort }}
					onchange={() => onpick(effort)}
				/>
				<span class="numeral">{effort}</span>
			</label>
			{#if scale === 'ten' && i === 4}
				<span class="end" aria-hidden="true">{EFFORT_ENDS[0]}</span>
			{/if}
		{/each}
		{#if scale === 'ten'}
			<span class="end last" aria-hidden="true">{EFFORT_ENDS[1]}</span>
		{/if}
	</div>
	{#if scale !== 'ten'}
		<div class="ends" aria-hidden="true">
			<span>{EFFORT_ENDS[0]}</span>
			<span>{EFFORT_ENDS[1]}</span>
		</div>
	{/if}
	{#if error}
		<p class="error" id="{id}-error" role="alert">{error}</p>
	{/if}
	{#if clearable}
		<button
			type="button"
			class="clear"
			class:quiet={value === null}
			data-testid="effort-clear"
			onclick={clear}
		>
			{EFFORT_CLEAR}
		</button>
	{/if}
</fieldset>

<style>
	.effort {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.legend {
		margin-bottom: var(--space-4);
		padding: 0;
		font: var(--type-body);
		color: var(--color-text);
	}

	/* Five circles in one row; at enlarged text they wrap rather than scroll sideways. */
	.scale {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2);
	}

	/* The circle is 52 px, and shrinks to the 44 px target on a narrow phone, never below it. */
	.circle {
		position: relative;
		display: flex;
		flex: 0 1 3.25rem;
		align-items: center;
		justify-content: center;
		width: 3.25rem;
		min-width: var(--touch-target);
		aspect-ratio: 1;
		border-radius: var(--radius-full);
		transition:
			background-color var(--duration-fast) var(--ease-standard),
			transform var(--duration-fast) var(--ease-out);
	}

	/* The native radio covers the circle: it is the hit area and the focus target. */
	.input {
		position: absolute;
		inset: 0;
		z-index: 1;
		width: 100%;
		height: 100%;
		margin: 0;
		appearance: none;
		opacity: 0;
		cursor: pointer;
	}

	/* Unpicked: no fill and no border; the numeral is secondary, 19/24, regular. */
	.numeral {
		font: var(--weight-regular) var(--text-lg) / 1.2632 var(--font-sans);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.input:checked + .numeral {
		/* Picked: the inverse fill and the canvas numeral, semibold. */
		font-weight: var(--weight-semibold);
		color: var(--color-canvas);
	}

	.circle:has(.input:checked) {
		background: var(--color-surface-inverse);
	}

	/* The amber ring is drawn on the circle, for the keyboard's focus on its radio. */
	.circle:has(.input:focus-visible) {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.circle:has(.input:active) {
		transform: scale(0.96);
	}

	/*
	 * One to ten: five 52 px columns in two rows 12 px apart, the ends of the scale under the
	 * rows they start and finish. At enlarged text the columns shrink to share the width and
	 * never scroll sideways.
	 */
	.scale.ten {
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 3.25rem));
		justify-content: space-between;
		gap: var(--space-3) 0;
	}

	.ten .circle {
		width: 100%;
		min-width: 0;
	}

	.end {
		grid-column: 1 / -1;
		padding-inline: var(--space-3);
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}

	.end.last {
		text-align: end;
	}

	.error {
		margin: var(--space-3) 0 0;
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* A text link under the ends: a 44 px box, centred; hidden, not removed, while none is picked. */
	.clear {
		display: block;
		min-height: var(--touch-target);
		margin: var(--space-2) auto 0;
		padding: 0 var(--space-3);
		border: 0;
		background: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-decoration: underline;
		text-underline-offset: 0.2em;
		cursor: pointer;
	}

	.clear.quiet {
		visibility: hidden;
	}

	.clear:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	@media (hover: hover) and (pointer: fine) {
		.circle:not(:has(.input:checked)):hover {
			background: var(--color-surface-2);
		}

		.clear:hover {
			color: var(--color-text);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.circle {
			transition: none;
		}

		.circle:has(.input:active) {
			transform: none;
		}
	}

	.ends {
		display: flex;
		justify-content: space-between;
		margin-top: var(--space-2);
		padding-inline: var(--space-3);
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}
</style>
