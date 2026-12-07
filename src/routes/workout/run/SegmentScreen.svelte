<!--
  @component
  A run, one segment to a screen (v2/13c, Paper R2 "A segment", F2 "Steady run"): what to run now
  in 112 px numerals, with one Done, as SetScreen is for a set. Its facts and words are
  run-screen.ts's (segmentScreen), the view gives it the handlers. Top to bottom, anchored at the
  foot (the empty room above it grows), so Done keeps its place from segment to segment:
  - the heading, visually hidden: the screen is one region named by the segment ('Interval 2 of 6');
  - the label line, a button that opens Segments, and under it the dashes, one per work segment of
    a repeat group (another button for Segments), none outside a group;
  - the XL numeral (a distance, a time, or the kept time ticking) and the M row (the pace asked
    for, or the time under a distance), each a button that opens the entry sheet on its field;
  - the hint, in a cell that keeps the room of the longest hint this segment can show (`ghosts`),
    so a logged segment's words never move what is above them; when this device could not save the
    segment it is the one red line (4.9) and Done reads Try again;
  - Done, 72 px and amber, and the one link, 'Something went differently'.
  A double tap on the last Done must not log the next: the view draws each screen keyed, and
  holds the pointer off it for half a second after a tap swaps it in (RunView's createSettle,
  settle.ts), so the second click lands on nothing. Until the store is open (`disabled`) Done and
  the numerals are aria-disabled and send nothing. Screen changes are instant; the only motion is
  Done's press, none with reduced motion.
-->
<script lang="ts">
	import { type SegmentScreenWords, LOGGED_HINT, NOT_SAVED_SEGMENT } from './run-screen.ts';

	type Field = 'distance' | 'time';

	interface Props {
		words: SegmentScreenWords;
		/** The workout's title, for the document's: 'Intervals · Run · Performance Coach'. */
		title: string;
		/** This device could not save the segment: the red line, and Done reads Try again. */
		unsaved?: boolean;
		/** The store is not open yet: Done and the numerals send nothing. */
		disabled?: boolean;
		/** The other hints this segment can show, whose room the hint keeps. */
		ghosts?: readonly string[];
		/** Done, or Try again. */
		ondone: (event: MouseEvent) => void;
		/** 'Something went differently' (What happened?); `onmoreintent` fetches it. */
		onmore: (event: MouseEvent) => void;
		onmoreintent?: () => void;
		/** A numeral tapped: the entry sheet, on that field; `onnumberintent` fetches it. */
		onnumber: (field: Field, event: MouseEvent) => void;
		onnumberintent?: () => void;
		/** The label line or the dashes: Segments. */
		onsegments: (event: MouseEvent) => void;
	}

	let {
		words,
		title,
		unsaved = false,
		disabled = false,
		ghosts = [LOGGED_HINT, NOT_SAVED_SEGMENT],
		ondone,
		onmore,
		onmoreintent,
		onnumber,
		onnumberintent,
		onsegments
	}: Props = $props();

	function done(event: MouseEvent) {
		if (disabled) return;
		ondone(event);
	}

	const editable = $derived(!unsaved);
	/** The M row opens the field the XL does not: a pace is both, a time under a distance is the time. */
	const mField = $derived<Field>(words.editable === 'distance' ? 'time' : 'distance');
	const hint = $derived(unsaved ? NOT_SAVED_SEGMENT : words.hint);
	const shown = $derived(ghosts.filter((ghost) => ghost !== hint));
	/**
	 * The document's title, set again only when its words change. The screen stays drawn (hidden)
	 * under Done, and `title` is read from a view each sync answer replaces: read straight into
	 * <title>, every answer would put this title back over Done's.
	 */
	const documentTitle = $derived(`${title} · Run · Performance Coach`);

	function number(field: Field) {
		return (event: MouseEvent) => {
			if (!disabled) onnumber(field, event);
		};
	}
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<section class="segment" aria-labelledby="segment-name" data-testid="run-entry">
	<div class="room" aria-hidden="true"></div>
	<div class="block">
		<h2 id="segment-name" class="visually-hidden" data-testid="segment-name">{words.name}</h2>
		<button
			type="button"
			class="label"
			class:alone={words.dashes === null}
			onclick={onsegments}
			data-testid="run-label"
			>{words.label}<span class="visually-hidden">, all segments</span></button
		>
		{#if words.dashes}
			<button type="button" class="dashes" onclick={onsegments} data-testid="run-dashes"
				>{#each words.dashes as dash, i (i)}<span class="dash" data-state={dash}></span>{/each}<span
					class="visually-hidden">{words.dashesName}</span
				></button
			>
		{/if}
		<svelte:element
			this={editable ? 'button' : 'p'}
			class="xl"
			{...editable
				? {
						type: 'button',
						'aria-haspopup': 'dialog',
						'aria-disabled': disabled ? 'true' : undefined,
						onclick: number(words.editable),
						onpointerdown: onnumberintent,
						onfocus: onnumberintent
					}
				: {}}
			data-testid="run-xl"
		>
			<span class="numeral">{words.xl.value}</span>
			{#if words.xl.unit}<span class="unit">{words.xl.unit}</span>{/if}
		</svelte:element>
		{#if words.m}
			<svelte:element
				this={editable ? 'button' : 'p'}
				class="m"
				{...editable
					? {
							type: 'button',
							'aria-haspopup': 'dialog',
							'aria-disabled': disabled ? 'true' : undefined,
							onclick: number(mField),
							onpointerdown: onnumberintent,
							onfocus: onnumberintent
						}
					: {}}
				data-testid="run-m"
			>
				<span class="numeral">{words.m.value}</span>
				{#if words.m.unit}<span class="m-unit">{words.m.unit}</span>{/if}
			</svelte:element>
		{/if}
		<!-- Every hint this segment can show in one cell, the tallest keeping its height: only the
		     one it has is seen, so a longer one later moves nothing above it. -->
		<div class="hints">
			{#each shown as ghost, i (i)}
				<p class="ghost" aria-hidden="true">{ghost}</p>
			{/each}
			{#if unsaved}
				<p class="hint error" role="alert" data-testid="not-saved">{hint}</p>
			{:else}
				<p class="hint" data-testid="run-hint">{hint}</p>
			{/if}
		</div>
	</div>
	<div class="action">
		<button
			type="button"
			class="done"
			aria-disabled={disabled ? 'true' : undefined}
			onclick={done}
			data-testid="log-segment">{unsaved ? 'Try again' : 'Done'}</button
		>
		<button
			type="button"
			class="link"
			aria-haspopup="dialog"
			onclick={onmore}
			onpointerdown={onmoreintent}
			onfocus={onmoreintent}
			data-testid="run-more">Something went differently</button
		>
	</div>
</section>

<style>
	.segment {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.room {
		flex: 1;
	}

	/* Paper "R2 A segment" › Segment: padding-bottom 40, the gutter at the sides. The numerals size
	   to it. The label line's 44 px box reaches 9 px over and under its 26 px line. */
	.block {
		--label-overhang: calc((var(--touch-target) - 1.625rem) / 2);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-10)
			max(var(--gutter), var(--safe-left));
		container-type: inline-size;
	}

	/* A button the line's height on screen, its box the 44 px target around the line. */
	.label {
		min-height: var(--touch-target);
		margin: calc(-1 * var(--label-overhang)) 0 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-body);
		text-align: start;
		cursor: pointer;
		overflow-wrap: anywhere;
	}

	/* No dashes (F2): 36 under the line, less the box's own reach below it. */
	.label.alone {
		margin-bottom: calc(var(--space-9) - var(--label-overhang));
	}

	/* One dash per work segment, 28 × 3, 6 apart: Paper's 14 above and 36 below are the button's,
	   less what the label's box already covers. */
	.dashes {
		display: flex;
		gap: var(--space-1-5);
		min-width: var(--touch-target);
		margin: 0;
		padding: calc(var(--space-3-5) - var(--label-overhang)) 0 var(--space-9);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		cursor: pointer;
	}

	.dash {
		width: 1.75rem; /* 28, Paper */
		height: 3px;
		border-radius: var(--radius-xs);
		background: var(--color-track);
	}

	.dash[data-state='done'] {
		background: var(--color-text-tertiary);
	}

	.dash[data-state='current'] {
		background: var(--color-text);
	}

	.xl,
	.m {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-2-5);
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text);
		text-align: start;
	}

	button.xl,
	button.m {
		cursor: pointer;
	}

	/* A numeral's glyph box is taller than its line: the figures take no tap themselves, so each
	   numeral takes taps in its button's own box alone and the dashes keep theirs. */
	.xl > *,
	.m > * {
		pointer-events: none;
	}

	/* 112 px in Paper's 334 px block; smaller in a narrower one or at a large text size. */
	.xl .numeral {
		font: var(--type-numeral-xl);
		font-size: min(var(--text-7xl), 34cqi);
		letter-spacing: var(--tracking-hero);
		font-variant-numeric: lining-nums tabular-nums;
	}

	/* A time has no unit: the clock's 112/112. */
	.xl .numeral:only-child {
		line-height: 1;
	}

	.m {
		padding-top: var(--space-2);
	}

	.m .numeral {
		font: var(--type-numeral-pace);
		font-size: min(var(--text-pace), 14cqi);
		letter-spacing: var(--tracking-display);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.unit {
		font: var(--type-unit);
		color: var(--color-text-tertiary);
	}

	/* The M row's unit: 19/24, regular. */
	.m-unit {
		font: var(--weight-regular) var(--text-lg) / 1.2632 var(--font-sans);
		color: var(--color-text-tertiary);
	}

	@media (hover: hover) and (pointer: fine) {
		.label:hover {
			color: var(--color-text);
		}

		button.xl:hover .unit,
		button.m:hover .m-unit {
			color: var(--color-text-secondary);
		}
	}

	.hints {
		display: grid;
		padding-top: var(--space-5);
	}

	.hints > * {
		grid-area: 1 / 1;
	}

	.ghost {
		visibility: hidden;
	}

	.ghost,
	.hint {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.hint.error {
		color: var(--color-danger);
	}

	.label:focus-visible,
	.dashes:focus-visible,
	.xl:focus-visible,
	.m:focus-visible,
	.link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	/* Paper "Action": gap 20, padding-bottom 40 above the home indicator. */
	.action {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: 0 max(var(--gutter), var(--safe-right))
			max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5)))
			max(var(--gutter), var(--safe-left));
	}

	/* The one filled button: 72 px, radius 18. */
	.done {
		width: 100%;
		min-height: 4.5rem; /* 72, Paper */
		margin: 0;
		border: 0;
		border-radius: var(--radius-action-lg);
		background: var(--color-accent);
		color: var(--color-on-accent);
		font: var(--type-button-lg);
		cursor: pointer;
		transition:
			background-color var(--duration-fast) var(--ease-standard),
			transform var(--duration-fast) var(--ease-out);
	}

	.done[aria-disabled='true'] {
		cursor: not-allowed;
	}

	@media (hover: hover) and (pointer: fine) {
		.done:hover {
			background: var(--color-accent-hover);
		}
	}

	.done:active {
		background: var(--color-accent-pressed);
		transform: scale(0.98);
	}

	.done:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	/* The one link, centred: its box the 44 px target, the 22 px line where Paper draws it. */
	.link {
		align-self: center;
		margin-block: calc((1.375rem - var(--touch-target)) / 2);
		min-height: var(--touch-target);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-secondary);
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		.link:hover {
			color: var(--color-text);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.done {
			transition: none;
		}

		.done:active {
			transform: none;
		}
	}
</style>
