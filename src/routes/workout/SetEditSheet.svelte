<!--
  @component
  A logged set's editor, in a BottomSheet (a centred dialog from 1024 px), as Paper's C3 to C4
  draw it (v2/11g): the fields its exercise records (logging-rules' setFields: the load, the
  amount) as the 60 px steppers of Changing a number, then three plain rows, each answering with
  its value at its end: Missed reps (a reps set; StepperRow, "None" for 0), RPE (PickRow, "None"
  for no effort) and Warm-up (SwitchRow, On or Off). Save, the one filled button, hands back every
  value (set.edit is absolute); "Delete this set" is a link under it. Delete asks first, as a step
  of this sheet ("Delete set 2?", "There's no undo. You can log it again after.", a red "Delete it"
  and "Keep it", which has the focus), because there is no undo (an undelete would be a new
  mutation type). A skipped set has no values to edit: it opens on the same step as "Undo
  skipping set 2?", with "Undo the skip" (plain: nothing logged is lost) and "Keep it skipped".
  Code-split: the strength view loads it on intent (a row's hover, focus or touch), so neither it
  nor logging-rules weigh on /workout's initial JavaScript. The sync sheet reuses it as the Fix
  editor for set mutations (v2/12d): `Fix set n`, the sentence the sheet passes (`fix`) on one red
  line ('Not sent. Weight: Up to 1000 kg.'), only the fields that can fix it (the load and the
  amount, and any `fixFields` it names, in the same rows), and Save and send. Discard is the sync
  sheet's, so it offers Delete only for a skip: the dialog stays `Fix set n`, and the undo step's
  question ('Undo skipping set 2?') is a line under the red one.
  History's Fix reuses it for a set of a finished workout (spec v2/16 9.3): `deletable` false
  leaves out Delete and its confirmation (there is no deleting from History), `saving` (given by a
  host whose save takes a request) makes Save busy and leaves closing to the host, which closes the
  sheet only when the save was accepted, and `saveError` is the line shown first when it was refused.
  `deletable`, `saving` and `saveError` must survive a restyle: without `saving`, Save closes the
  sheet before the answer and a refused fix vanishes with it.
-->
<script lang="ts">
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import { setFields } from '#lib/domain/workout/logging.ts';
	import { RPE_CHIPS } from '#lib/domain/workout/prefill.ts';
	import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import PickRow from '#lib/ui/components/PickRow.svelte';
	import StepperRow from '#lib/ui/components/StepperRow.svelte';
	import SwitchRow from '#lib/ui/components/SwitchRow.svelte';
	import {
		AMOUNT_STEPS,
		MISSED_REPS_MAX,
		fixShows,
		missingInput,
		NEEDS_AMOUNT,
		NEEDS_WEIGHT,
		parseTime
	} from '#lib/ui/workout/set-input.ts';
	import { tick } from 'svelte';
	import MenuRow from './MenuRow.svelte';

	interface Props {
		open: boolean;
		/** Which edit this is: a new one starts again from `values`. */
		editKey: string;
		setIndex: number;
		/** What it records; the sheet does not name it (v2/11g: the row it opened from did). */
		exercise: { measure: Measure; loadType: LoadType };
		/** The set as it is now. */
		values: LoggedSet;
		skipped: boolean;
		/** The weight step: the exercise's increment. */
		increment: number;
		/** Every value after the edit. */
		onsave: (set: LoggedSet) => void;
		/** Confirmed: the set goes. Never called when `deletable` is false. */
		ondelete?: () => void;
		onclose?: () => void;
		/** Fixing a refused change: why it was refused. */
		fix?: string;
		/**
		 * Fixing: the last segment of each path the refusal names that has a control (`fixableFields`),
		 * such as `rpe`. Empty shows every field: nothing says which one is wrong.
		 */
		fixFields?: readonly string[];
		/** Whether the set can be deleted from here; false in History, where nothing is deleted. */
		deletable?: boolean;
		/** Why the last save was refused, drawn first as one red line. */
		saveError?: string;
		/**
		 * Given by a host whose save takes a request: Save is busy while true, and Save does not
		 * close the sheet (the host does, once the save is accepted). Left out, Save closes it.
		 */
		saving?: boolean;
	}

	let {
		open = $bindable(),
		editKey,
		setIndex,
		exercise,
		values,
		skipped,
		increment,
		onsave,
		ondelete,
		onclose,
		fix,
		fixFields = [],
		deletable = true,
		saveError,
		saving
	}: Props = $props();

	const id = $props.id();
	const fields = $derived(setFields(exercise.measure, exercise.loadType));
	const column = $derived(fields.load === 'assistance' ? 'assistance' : 'weight');
	const amount = $derived(fields.amount);

	interface Edits {
		key: string;
		set: Partial<LoggedSet>;
		error: 'load' | 'amount' | null;
		/** Delete was tapped: its step shows. */
		confirming: boolean;
	}
	const fresh = (key: string): Edits => ({ key, set: {}, error: null, confirming: false });
	let edits = $state.raw<Edits>(fresh(''));
	const mine = $derived(edits.key === editKey ? edits : fresh(editKey));
	const set = $derived<LoggedSet>({ ...values, ...mine.set });
	/**
	 * Fixing: whether this field shows. The refusal's named fields only, the others out of the way,
	 * unless it names none the editor can fix: then every field shows.
	 */
	const named = (field: string) => fixShows(fixFields, field);
	const edit = (change: Partial<LoggedSet>) =>
		(edits = { ...mine, set: { ...mine.set, ...change }, error: null });

	/** The delete step ('Delete set 2?'), or a skipped set's undo, which it opens on. */
	const asking = $derived(skipped || (deletable && mine.confirming));
	/** A skipped set's step asks this: its title, or, fixing, the line under the red one. */
	const undoQuestion = $derived(`Undo skipping set ${setIndex}?`);
	// Fixing keeps the dialog named for what it is, whatever step it is on.
	const title = $derived(
		fix
			? `Fix set ${setIndex}`
			: skipped
				? undoQuestion
				: asking
					? `Delete set ${setIndex}?`
					: `Set ${setIndex}`
	);
	const missedShows = $derived(amount === 'reps' && (!fix || named('missedReps')));
	const rpeShows = $derived(!fix || named('rpe'));
	const warmupShows = $derived(!fix || named('isWarmup'));

	/** RPE_CHIPS, then none: PickRow's options are strings. */
	const RPE_OPTIONS = [
		...RPE_CHIPS.map((chip) => ({ value: String(chip), label: String(chip) })),
		{ value: 'none', label: 'No RPE' }
	];

	let root: HTMLDivElement | undefined = $state();

	/** The step is drawn: the focus goes to its safe row, which is Keep it. */
	function safe(rows: HTMLElement) {
		rows.querySelector<HTMLElement>('[data-testid="keep-set"]')?.focus({ preventScroll: true });
	}

	function ask() {
		edits = { ...mine, confirming: true };
	}

	async function keepIt() {
		// A skipped set has no editor to go back to: keeping it is closing.
		if (skipped) {
			open = false;
			return;
		}
		edits = { ...mine, confirming: false };
		await tick();
		// Back on Delete this set, where the step was asked from.
		root?.querySelector<HTMLElement>('[data-testid="delete-set"]')?.focus();
	}

	function save() {
		if (saving) return;
		const error = missingInput(fields, set);
		if (error) {
			edits = { ...mine, error };
			return;
		}
		onsave({ ...set, missedReps: amount === 'reps' ? set.missedReps : 0 });
		if (saving === undefined) open = false;
	}

	/**
	 * The step stays drawn while the sheet closes (420 ms): a second tap on Delete it or Undo the
	 * skip must not act again. Set by the first, cleared when the sheet opens.
	 */
	let acted = false;
	$effect(() => {
		if (open) acted = false;
	});

	function remove() {
		if (acted) return;
		acted = true;
		ondelete?.();
		open = false;
	}
</script>

<BottomSheet bind:open {title} {onclose} data-testid="set-editor">
	<div class="editor" bind:this={root}>
		{#if saveError}
			<p class="save-error" role="alert" data-testid="fix-error">{saveError}</p>
		{/if}
		{#if fix}
			<p class="fix" role="alert" data-testid="fix-reason">Not sent. {fix}</p>
		{/if}
		{#if asking}
			{#if fix && skipped}
				<p class="question">{undoQuestion}</p>
			{/if}
			<p class="sentence" id="{id}-sentence">
				{skipped ? 'It becomes a set to do again.' : 'There’s no undo. You can log it again after.'}
			</p>
			<div class="rows" {@attach safe}>
				{#if deletable}
					<MenuRow
						danger={!skipped}
						onclick={remove}
						describedby="{id}-sentence"
						data-testid="confirm-delete">{skipped ? 'Undo the skip' : 'Delete it'}</MenuRow
					>
				{/if}
				<MenuRow onclick={keepIt} data-testid="keep-set"
					>{skipped ? 'Keep it skipped' : 'Keep it'}</MenuRow
				>
			</div>
		{:else}
			<div class="steppers" data-fix={fix ? '' : undefined}>
				{#if fields.load}
					<NumberStepper
						label={fields.labels.load ?? 'Weight'}
						value={set[column] ?? 0}
						step={increment}
						bigStep={increment * 4}
						max={1000}
						unit={set.unit}
						decimals={String(increment).split('.')[1]?.length ?? 0}
						chars={5}
						error={mine.error === 'load' ? NEEDS_WEIGHT : null}
						onchange={(v) => edit({ [column]: fields.load === 'weight' || v > 0 ? v : null })}
						data-testid="edit-load"
					/>
				{/if}
				<NumberStepper
					label={fields.labels.amount}
					value={set[amount] ?? 0}
					min={AMOUNT_STEPS[amount].min}
					step={AMOUNT_STEPS[amount].step}
					bigStep={AMOUNT_STEPS[amount].bigStep}
					max={AMOUNT_STEPS[amount].max}
					unit={AMOUNT_STEPS[amount].unit}
					format={amount === 'seconds' ? formatDuration : undefined}
					chars={AMOUNT_STEPS[amount].chars}
					parse={amount === 'seconds' ? parseTime : undefined}
					error={mine.error === 'amount' && amount !== 'reps' ? NEEDS_AMOUNT[amount] : null}
					onchange={(v) => edit({ [amount]: v })}
					data-testid="edit-amount"
				/>
			</div>
			{#if missedShows || rpeShows || warmupShows}
				<div class="rows">
					{#if missedShows}
						<StepperRow
							label="Missed reps"
							question="How many reps did you miss?"
							bind:value={
								() => set.missedReps,
								(missedReps) => {
									if (missedReps !== null) edit({ missedReps });
								}
							}
							start={0}
							max={MISSED_REPS_MAX}
							answer={(missedReps) => (missedReps === 0 ? 'None' : String(missedReps))}
							canClear={false}
							data-testid="edit-missed"
						/>
					{/if}
					{#if rpeShows}
						<PickRow
							label="RPE"
							options={RPE_OPTIONS}
							summary={set.rpe === null ? 'None' : String(set.rpe)}
							bind:value={
								() => (set.rpe === null ? 'none' : String(set.rpe)),
								(pick) => edit({ rpe: pick === null || pick === 'none' ? null : Number(pick) })
							}
							data-testid="edit-rpe"
						/>
					{/if}
					{#if warmupShows}
						<SwitchRow
							label="Warm-up"
							checked={set.isWarmup}
							onchange={(isWarmup) => edit({ isWarmup })}
							data-testid="edit-warmup"
						/>
					{/if}
				</div>
			{/if}
			<div class="action">
				<Button size="lg" block busy={saving === true} onclick={save} data-testid="save-set"
					>{fix ? 'Save and send' : 'Save'}</Button
				>
				{#if deletable && !fix}
					<div class="delete">
						<Button variant="link" onclick={ask} data-testid="delete-set">Delete this set</Button>
					</div>
				{/if}
			</div>
		{/if}
	</div>
</BottomSheet>

<style>
	.save-error {
		margin-bottom: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* One red line over the fix editor (v2/12d, Paper E4). */
	.fix {
		margin: calc(var(--space-2) - var(--space-4)) 0 var(--space-7);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* Fixing a refused skip: the undo step's question, under the red line, where the title would be. */
	.question {
		margin-bottom: var(--space-2);
		font: var(--type-body);
		font-weight: var(--weight-semibold);
		color: var(--color-text);
	}

	/* Paper C4: the sentence 16 above the rows. */
	.sentence {
		margin-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* Paper C3: the first label 24 under the title (the sheet's body gives 16), 12 between a
	   label and its row (NumberStepper's is 8) and 24 between one stepper's row and the next label. */
	.steppers {
		display: grid;
		gap: var(--space-6);
		margin-top: var(--space-2);
	}

	.steppers :global(.stepper) {
		gap: var(--space-3);
	}

	/* Fixing a set: StepperSheet's spacing, the reason's line above. */
	.steppers[data-fix] {
		gap: var(--space-8);
		margin-top: 0;
	}

	/* The rows after the steppers: 16 under the last stepper's row (a fix keeps its 32). */
	.steppers + .rows {
		margin-top: var(--space-4);
	}

	.steppers[data-fix] + .rows {
		margin-top: var(--space-8);
	}

	/* Paper's 20 above Save. */
	.action {
		display: flex;
		flex-direction: column;
		margin-top: var(--space-5);
	}

	.delete {
		display: flex;
		justify-content: center;
		margin-top: var(--space-5);
	}
</style>
