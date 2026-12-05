<!--
  @component
  The effort scale (v2/10, 6.4): whole numbers 6 to 10 in five 52 px circles, asked after a set
  and reused by a run's finish ("How hard was the run?") with another legend. Native radios in a
  fieldset, so the row is one Tab stop, the arrow keys move the pick, and each circle is named by
  its numeral. The picked circle is the inverse fill; the focus ring is amber and drawn on the
  circle. A value that is not on the scale (a half from before) picks no circle.
-->
<script lang="ts">
	import { EFFORT_ENDS, EFFORT_LEGEND, EFFORT_SCALE } from './set-screen-words.ts';

	interface Props {
		/** The picked effort, or null for none. */
		value: number | null;
		/** The fieldset's legend, which names the group. */
		legend?: string;
		/** Called with the value picked, once per pick. */
		onpick: (value: number) => void;
	}

	let { value, legend = EFFORT_LEGEND, onpick }: Props = $props();

	const id = $props.id();
</script>

<fieldset class="effort" data-testid="effort">
	<legend class="legend">{legend}</legend>
	<div class="scale">
		{#each EFFORT_SCALE as effort (effort)}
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
		{/each}
	</div>
	<div class="ends" aria-hidden="true">
		<span>{EFFORT_ENDS[0]}</span>
		<span>{EFFORT_ENDS[1]}</span>
	</div>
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

	@media (hover: hover) and (pointer: fine) {
		.circle:not(:has(.input:checked)):hover {
			background: var(--color-surface-2);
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
