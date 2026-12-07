<!--
  @component
  What actually happened (v2/13c, Paper R4 and F3): one segment's distance and time as two 60 px
  steppers, the pace worked out under them as either is typed (before it commits), the average
  heart rate as one optional row, and one button: Use 400 m in 1:41. It is the only way to save
  (D8): it sends at once (`onuse`, the view logs or corrects the segment) and closes. Escape, the
  backdrop, the × or a drag down close it without sending anything, Escape from a value too unless
  something is being typed there: then the first Escape cancels the edit and the second closes.
  The heart rate's sheet, opened over it, has its own Escape.
  If another device or tab logs this segment meanwhile (`itemKey` changes), it closes.
  Each opening starts from `initial`, a snapshot: the logged values, the screen's, or the target's
  (run-log.ts's prefillOf), so a kept time ticking on the screen never moves what is typed. The
  distance is in the owner's unit (0.4 km, hundredths, D3), stored in metres; the time reads 1:32,
  1.32 and 92 (parseClock). Neither asks for 'Enter a distance or a time' under Time and holds Use;
  a heart rate out of 20 to 250 says so under its row and holds it too. A BottomSheet, a centred
  480 px dialog from 1024 px. Code-split: the run view loads it from its opener.
-->
<script lang="ts">
	import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import { segmentPace } from '#lib/domain/workout/run.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import NumberField from '#lib/ui/components/NumberField.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import SheetRow from '#lib/ui/components/SheetRow.svelte';
	import { untrack } from 'svelte';
	import {
		ENTRY_ERRORS,
		entryError,
		inUnit,
		normalized,
		parseClock,
		toStoredMetres,
		type SegmentValues
	} from './run-log.ts';
	import { paceWords, useWords } from './run-screen.ts';

	type Field = 'distance' | 'time';

	interface Props {
		open: boolean;
		/** Which segment this is (its position and logged id): a change while open closes the sheet. */
		itemKey: string;
		unit: ProfileDistanceUnit;
		/** What each opening starts from. */
		initial: SegmentValues;
		/** The field whose numeral was tapped, which has the focus as the sheet opens. */
		focus?: Field;
		/** The store is not open yet: Use sends nothing. */
		disabled?: boolean;
		/** Use: the values to log or correct the segment with (run-log.ts's normalized). */
		onuse: (values: SegmentValues) => void;
	}

	let {
		open = $bindable(),
		itemKey,
		unit,
		initial,
		focus,
		disabled = false,
		onuse
	}: Props = $props();

	let base = $state.raw<SegmentValues>(untrack(() => initial));
	let edits = $state.raw<Partial<SegmentValues>>({});
	/** What is being typed, ahead of its commit, so the pace follows each keystroke. */
	let drafts = $state.raw<Partial<SegmentValues>>({});
	/** The segment the sheet opened for. */
	let openedFor = '';
	/** Something was typed into the value that has the focus, since it took it. */
	let typed = false;

	// Each opening starts again from the segment's values, with nothing typed.
	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			base = initial;
			edits = {};
			drafts = {};
			openedFor = itemKey;
			typed = false;
		});
	});

	// Another device or tab logged this segment meanwhile: a new key, and the values are not its.
	$effect(() => {
		if (open && itemKey !== openedFor) open = false;
	});

	const values = $derived<SegmentValues>({ ...base, ...edits });
	const error = $derived(entryError(values));
	const pace = $derived.by(() => {
		const { distanceMetres, durationSeconds } = normalized({ ...values, ...drafts });
		const perKm = segmentPace({ distanceMetres, durationSeconds }, 'km');
		return perKm === null ? '—' : paceWords(perKm, unit);
	});

	const metres = (v: number) => (v > 0 ? toStoredMetres(v, unit) : null);

	function edit(change: Partial<SegmentValues>) {
		edits = { ...edits, ...change };
	}

	/** A field's typed value ahead of its commit; undefined drops it. */
	function draft(key: 'distanceMetres' | 'durationSeconds', value: number | null | undefined) {
		const next = { ...drafts };
		if (value === undefined) delete next[key];
		else next[key] = value;
		drafts = next;
	}

	/** On opening, the tapped numeral's field takes the focus (its value, ready to type); once. */
	function focusTapped(body: HTMLElement) {
		untrack(() => {
			if (!focus) return;
			body.querySelector<HTMLElement>(`[data-testid="segment-${focus}"] input`)?.focus();
		});
	}

	/**
	 * Escape closes the sheet without sending, from a value too, which the sheet opens in: a value
	 * keeps Escape only to cancel what is being typed into it (NumberStepper), so there the first
	 * Escape cancels the edit and the second closes.
	 */
	function escape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || typed || !(event.target instanceof HTMLInputElement)) return;
		// The heart rate's own sheet is inside this body: its Escape is its own, never this sheet's.
		if (event.target.closest('dialog') !== (event.currentTarget as HTMLElement).closest('dialog'))
			return;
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

	function use() {
		// A tap landing while the sheet closes does nothing: it was closed without sending.
		if (!open || disabled || error) return;
		onuse(normalized(values));
		open = false;
	}
</script>

<BottomSheet bind:open title="What actually happened" hideTitle data-testid="run-entry-sheet">
	<div class="fields" {@attach listen} {@attach focusTapped} onfocusout={() => (drafts = {})}>
		<NumberStepper
			label="Distance"
			value={values.distanceMetres ? inUnit(values.distanceMetres, unit) : 0}
			step={0.01}
			bigStep={0.1}
			max={unit === 'km' ? 500 : 310}
			{unit}
			chars={5}
			ondraft={(v) => {
				typed = true;
				draft('distanceMetres', v === null ? undefined : metres(v));
			}}
			onchange={(v) => {
				draft('distanceMetres', undefined);
				edit({ distanceMetres: metres(v) });
			}}
			data-testid="segment-distance"
		/>
		<NumberStepper
			label="Time"
			value={values.durationSeconds ?? 0}
			step={1}
			bigStep={10}
			max={86_400}
			chars={5}
			error={error === 'amount' ? ENTRY_ERRORS.amount : null}
			format={formatDuration}
			parse={parseClock}
			ondraft={(v) => {
				typed = true;
				draft('durationSeconds', v === null ? undefined : v || null);
			}}
			onchange={(v) => {
				draft('durationSeconds', undefined);
				edit({ durationSeconds: v || null });
			}}
			data-testid="segment-time"
		/>
		<p class="pace" aria-live="polite" data-testid="segment-pace">{pace}</p>
		<div class="heart">
			<SheetRow
				label="Average heart rate"
				value={values.avgHr === null ? undefined : `${values.avgHr} bpm`}
				error={error === 'heart-rate' ? ENTRY_ERRORS['heart-rate'] : null}
				data-testid="segment-hr-row"
			>
				<NumberField
					label="Average heart rate"
					value={values.avgHr}
					unit="bpm"
					integer
					optional
					error={error === 'heart-rate' ? ENTRY_ERRORS['heart-rate'] : null}
					oninput={(avgHr) => edit({ avgHr })}
					data-testid="segment-hr"
				/>
			</SheetRow>
		</div>
	</div>
	{#snippet footer()}
		<Button
			size="lg"
			block
			disabled={disabled || error !== null}
			onclick={use}
			data-testid="use-segment">{useWords(values, unit)}</Button
		>
	{/snippet}
</BottomSheet>

<style>
	/* Paper "F3 What happened": 28 under the distance's row, the pace 8 under the time and 20 above
	   the heart-rate row, whose top is a hairline; BottomSheet's body and footer give the 36 above
	   the button, where Paper draws 20. */
	.fields {
		display: grid;
		gap: var(--space-7);
		margin-bottom: calc(-1 * var(--space-4));
	}

	.fields :global(.stepper) {
		gap: var(--space-3);
	}

	.pace {
		margin-top: calc(var(--space-2) - var(--space-7));
		padding-bottom: var(--space-5);
		font: var(--type-secondary);
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-tertiary);
		text-align: center;
	}

	.heart {
		margin-top: calc(-1 * var(--space-7));
		border-top: 1px solid var(--color-hairline);
	}
</style>
