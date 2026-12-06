<!--
  @component
  A set is the whole screen (v2/10d, spec 4): what to lift now, in 112 px numerals, with one Done.
  Its facts are set-screen.ts's (setScreenOf), its words set-screen-words.ts's; the view gives it
  the handlers. Top to bottom, anchored at the foot (the empty room above it grows), so the
  numerals and Done keep their place from set to set:
  - the exercise's name, drawn on its first set (W2) and visually hidden otherwise, so the screen
    is one region named by the exercise;
  - the label line ('Back squat · set 2 of 4'), a button that opens the exercise's options;
  - a changed slot's quiet line ('Swapped for this session, instead of Leg press');
  - the dashes, one per working set, a button that opens Sets so far;
  - the XL and M numerals, each a button that opens Changing a number on its field (N1); a set
    this device could not save (W8) shows its own values, which are not buttons;
  - the hint, in a cell that keeps the tallest of the exercise's planned sets' hints; when it reads
    last time it is a button that opens the exercise's history; in W8 it is the one red line;
  - Done (Try again in W8), aria-busy while its handlers load, and the one link: 'Something went
    differently' (What happened?), or 'Not now' for an extra set.
  A timed set's Done reads Start (v2/10f, 8.1). Held (`hold`, its start), the block is the hold
  (HoldClock: the label line, the time counting up, the bar to the target), the name stays the
  region's for assistive tech, and the filled button reads Stop, which logs the time held.
  Screen changes are instant: the view keys each screen, so a new set is a new subtree and nothing
  slides (15.2). The only motion is Done's press, none with reduced motion, and a hold's bar.
-->
<script lang="ts">
	import HoldClock from '#lib/ui/workout/HoldClock.svelte';
	import { doneWord } from '#lib/ui/workout/set-screen-words.ts';
	import type { SetScreen } from './set-screen.ts';

	type Field = 'load' | 'amount';

	interface Props {
		screen: SetScreen;
		/** A timed set held since `startedAt` (epoch ms): the hold is the block, and Done is Stop. */
		hold?: { startedAt: number } | null;
		/** Done waits for its handlers' chunk, tapped before it has loaded. */
		busy?: boolean;
		ondone: (event: MouseEvent) => void;
		/** 'Something went differently', or 'Not now' on an extra set. */
		onmore: (event: MouseEvent) => void;
		/** A numeral tapped: Changing a number, on that field. */
		onnumeral: (field: Field, event: MouseEvent) => void;
		/** The label line: the exercise's options (`onexerciseintent` fetches them). */
		onexercise: (event: MouseEvent) => void;
		onexerciseintent?: () => void;
		/** The dashes: Sets so far. */
		ondashes: (event: MouseEvent) => void;
		/** The hint, when it reads last time: the exercise's history. */
		onhistory: (event: MouseEvent) => void;
		onhistoryintent?: () => void;
	}

	let {
		screen,
		hold = null,
		busy = false,
		ondone,
		onmore,
		onnumeral,
		onexercise,
		onexerciseintent,
		ondashes,
		onhistory,
		onhistoryintent
	}: Props = $props();

	const numerals = $derived(screen.numerals);
	/** The XL numeral is the load when it carries the weight's unit, else the amount. */
	const xlField = $derived<Field>(numerals.xl.unit === screen.values.unit ? 'load' : 'amount');
	/** The M row is a numeral (a button) only with a unit: a word ('Bodyweight', 'Hold') is not. */
	const mField = $derived<Field | null>(
		numerals.m?.unit ? (xlField === 'load' ? 'amount' : 'load') : null
	);
	const editable = $derived(!screen.unsaved);
	/** The M row's word kinds keep the numeral's height (4.8). */
	const word = $derived(
		numerals.m && !numerals.m.unit ? (numerals.m.value.startsWith('Hold') ? 'hold' : 'load') : null
	);
	/** The timed set held, and what it is held against. */
	const holding = $derived(
		hold && screen.hold ? { ...screen.hold, startedAt: hold.startedAt } : null
	);
	const doneText = $derived(
		doneWord({ unsaved: screen.unsaved, timed: screen.hold !== null, holding: holding !== null })
	);
</script>

<section
	class="set"
	aria-labelledby="set-name"
	data-first={screen.first ? '' : undefined}
	data-testid="set-logger"
>
	<div class="room" aria-hidden="true"></div>
	{#if holding}
		<h2 id="set-name" class="visually-hidden" tabindex="-1" data-testid="set-name">
			{screen.name}
		</h2>
		<HoldClock line={holding.line} startedAt={holding.startedAt} target={holding.target} />
	{:else}
		<div class="block">
			<h2
				id="set-name"
				class="name"
				class:visually-hidden={!screen.first}
				tabindex="-1"
				data-testid="set-name"
			>
				{screen.name}
			</h2>
			<button
				type="button"
				id="set-label"
				class="label"
				aria-haspopup="dialog"
				onclick={onexercise}
				onpointerenter={onexerciseintent}
				onpointerdown={onexerciseintent}
				onfocus={onexerciseintent}
				data-testid="exercise-line"
				>{screen.line}<span class="visually-hidden">, options</span></button
			>
			{#if screen.state}<p class="state" data-testid="slot-state">{screen.state}</p>{/if}
			<button
				type="button"
				class="dashes"
				aria-haspopup="dialog"
				onclick={ondashes}
				data-testid="set-dashes"
				>{#each screen.dashes as dash, i (i)}<span class="dash" data-state={dash}
					></span>{/each}<span class="visually-hidden">{screen.dashesName}</span></button
			>
			<svelte:element
				this={editable ? 'button' : 'p'}
				class="xl"
				{...editable
					? {
							type: 'button',
							'aria-haspopup': 'dialog',
							onclick: (event: MouseEvent) => onnumeral(xlField, event)
						}
					: {}}
				data-testid="set-xl"
			>
				<span class="numeral" class:blank={numerals.xl.dash} data-testid="set-xl-value"
					>{numerals.xl.value}</span
				>
				{#if numerals.xl.unit}<span class="unit">{numerals.xl.unit}</span>{/if}
			</svelte:element>
			{#if numerals.m && word}
				<p class="m word" data-word={word} data-testid="set-m">{numerals.m.value}</p>
			{:else if numerals.m}
				<svelte:element
					this={editable && mField ? 'button' : 'p'}
					class="m"
					{...editable && mField
						? {
								type: 'button',
								'aria-haspopup': 'dialog',
								onclick: (event: MouseEvent) => onnumeral(mField, event)
							}
						: {}}
					data-testid="set-m"
				>
					<span class="numeral">{numerals.m.value}</span>
					{#if numerals.m.unit}<span class="unit">{numerals.m.unit}</span>{/if}
				</svelte:element>
			{/if}
			<!-- Every planned set's hint in one cell, the tallest keeping its height: only the set's own
		     is seen, so a longer hint on a later set never moves what is above it. -->
			<div class="hints">
				{#each screen.hints.slice(1) as ghost, i (i)}
					<p class="ghost" aria-hidden="true">{ghost}</p>
				{/each}
				{#if screen.unsaved}
					<p class="hint error" role="alert" data-testid="not-saved">{screen.hint}</p>
				{:else if screen.history}
					<button
						type="button"
						class="hint"
						aria-haspopup="dialog"
						onclick={onhistory}
						onpointerenter={onhistoryintent}
						onpointerdown={onhistoryintent}
						onfocus={onhistoryintent}
						data-testid="set-hint">{screen.hint}</button
					>
				{:else}
					<p class="hint" data-testid="set-hint">{screen.hint}</p>
				{/if}
			</div>
		</div>
	{/if}
	<div class="action">
		<button type="button" class="done" aria-busy={busy} onclick={ondone} data-testid="complete-set"
			>{doneText}</button
		>
		<button
			type="button"
			class="link"
			aria-haspopup={screen.extra ? undefined : 'dialog'}
			onclick={onmore}
			data-testid="set-more">{screen.extra ? 'Not now' : 'Something went differently'}</button
		>
	</div>
</section>

<style>
	.set {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.room {
		flex: 1;
	}

	/* Paper "S2 A set" › Set: padding-bottom 40, the gutter at the sides. The numerals size to it.
	   The label line's 44 px box reaches 9 px over and under its 26 px line (--label-overhang). */
	.block {
		--label-overhang: calc((var(--touch-target) - 1.625rem) / 2);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-10)
			max(var(--gutter), var(--safe-left));
		container-type: inline-size;
	}

	/* The first set's name (S8): Hubot 40/44, the block growing upward from the foot. */
	.name {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	/* A button the line's height on screen, its box the 44 px target around the line. */
	.label,
	.hint:is(button) {
		min-height: var(--touch-target);
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		text-align: start;
		cursor: pointer;
	}

	.hint:is(button) {
		margin-block: calc((1lh - var(--touch-target)) / 2);
	}

	/* 17/26. Its box reaches over the line into the room (or the name) above, and under it to
	   where the dashes' button begins: the two boxes meet and never overlap. */
	.label {
		margin-top: calc(-1 * var(--label-overhang));
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	/* The first set's line sits 8 under the name (S8). */
	.set[data-first] .label {
		margin-top: calc(var(--space-2) - var(--label-overhang));
	}

	/* Right under the label's line, in its box's lower reach: the words take no tap, so the label
	   keeps its whole box. */
	.state {
		margin-top: calc(-1 * var(--label-overhang));
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		pointer-events: none;
	}

	/* One dash per working set, 28 × 3, 6 apart: Paper's 14 above and 36 below are the button's,
	   less what the label's box already covers above when it comes right after the label line. */
	.dashes {
		display: flex;
		gap: var(--space-1-5);
		min-width: var(--touch-target);
		margin: 0;
		padding: var(--space-3-5) 0 var(--space-9);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		cursor: pointer;
	}

	.set[data-first] .dashes {
		padding-top: var(--space-4);
	}

	.label + .dashes {
		padding-top: calc(var(--space-3-5) - var(--label-overhang));
	}

	.set[data-first] .label + .dashes {
		padding-top: calc(var(--space-4) - var(--label-overhang));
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

	.dash[data-state='now'] {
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

	/* A numeral's glyph box is taller than its line (112 px type on a 104 px line reaches 27 px
	   above it, into the dashes' padding): the figures take no tap themselves, so each numeral
	   takes taps in its button's own box alone and the dashes keep theirs. */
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

	/* A time has no unit: the hold's 112/112. */
	.xl .numeral:only-child {
		line-height: 1;
	}

	/* A weight not set yet: the em dash, tertiary (B6). */
	.xl .numeral.blank {
		color: var(--color-text-tertiary);
	}

	.m {
		padding-top: var(--space-1);
	}

	.m .numeral {
		font: var(--type-numeral-m);
		font-size: min(var(--text-5xl), 17cqi);
		letter-spacing: var(--tracking-display-lg);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.unit {
		font: var(--type-unit);
		color: var(--color-text-tertiary);
	}

	/* 'Bodyweight' or 'No help' keeps the reps line's 68 px (B1); 'Hold' sits 12 under the time. */
	.m.word {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.m.word[data-word='load'] {
		padding-block: calc((4.25rem - 1.625rem) / 2);
	}

	.m.word[data-word='hold'] {
		padding-top: var(--space-3);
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

	.hint {
		justify-self: start;
	}

	.hint.error {
		color: var(--color-danger);
	}

	@media (hover: hover) and (pointer: fine) {
		.label:hover,
		.hint:is(button):hover {
			color: var(--color-text);
		}

		button.xl:hover .unit,
		button.m:hover .unit {
			color: var(--color-text-secondary);
		}
	}

	.label:focus-visible,
	.dashes:focus-visible,
	.xl:focus-visible,
	.m:focus-visible,
	.hint:focus-visible,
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
