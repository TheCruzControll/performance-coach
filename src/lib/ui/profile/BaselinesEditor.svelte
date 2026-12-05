<!--
  @component
  Profile → Strength (Paper, 9 · "Strength", "A lift", "Strength unknown"): the owner's best
  lifts, every one optional (PRD §3). A lift is a row with what is known of it ("102.5 kg × 5",
  "About 150 kg", "140 kg"), opening a sheet that takes the set or the max, when, and how the
  owner knows it: measured (tested, or lifted in competition) or estimated (from a recent set, or
  a best guess). The server derives the kind from that, and works out a set's 1RM with the same
  function the sheet's line shows live. "Add a lift" picks one from a sheet and opens its own.
  "I don't know my numbers" is an answer of its own, and the section then says one thing: week
  one establishes them with RPE-based sets.

  In onboarding (`setup`; Paper, 2 · First run, "Optional step", "Add lift sheet"; the v2/05 spec
  §4.4) the list is the four main lifts (`MAIN_LIFTS`), each a row whether entered or not, its
  answer or "Add"; then any other lift, then "Add another lift", the list's last line. Tapping a
  main lift not entered adds it and opens its sheet, the same sheet as Profile's; one it added and
  left without an answer leaves the draft once its sheet has gone, so its row says "Add" again and
  nothing half-filled is posted (a saved lift stays, and a save refuses blank numbers on its row,
  as Profile's does). Adding a lift clears "I don't know my numbers", which the step's skip link
  answers in onboarding (questions.ts), so the row and the statement are not shown; a lift looked
  at and left puts that answer back.
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import {
		BASELINE_SOURCES,
		BASELINE_SOURCE_LABEL,
		LIFTS,
		LIFT_LABEL,
		type Lift
	} from '#lib/domain/profile/catalog.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Button from '../components/Button.svelte';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import NumberField from '../components/NumberField.svelte';
	import SheetRow from '../components/SheetRow.svelte';
	import TextField from '../components/TextField.svelte';
	import type { EditorProps } from './editors';
	import {
		estimateLine,
		liftName,
		liftValue,
		MAIN_LIFTS,
		newLift,
		suggestedLifts,
		type BaselinesDraft,
		type LiftDraft
	} from './strength';
	import { leavesOnClose } from './strength-setup';

	let {
		value = $bindable(),
		errors = {},
		context,
		setup = false
	}: EditorProps<BaselinesDraft> = $props();

	const id = $props.id();
	const sources = BASELINE_SOURCES.map((s) => ({ value: s, label: BASELINE_SOURCE_LABEL[s] }));
	const suggested = $derived(suggestedLifts(context.disciplines));
	const listed = $derived(new Set(value.lifts.map((l) => l.lift)));
	/**
	 * The named lifts not listed yet, suggestions first, then one of the owner's own. In setup the
	 * main lifts are rows of their own, entered or not, so the sheet offers every other.
	 */
	const addable = $derived(
		[...suggested, ...LIFTS.filter((l) => l !== 'custom' && !suggested.includes(l))]
			.filter((l) => !listed.has(l) && !(setup && MAIN_LIFTS.includes(l)))
			.concat('custom')
			.map((l) => ({ value: l, label: LIFT_LABEL[l] }))
	);

	/** Setup: the main lift's entry in the draft, if it has one (each lift is listed once). */
	const mainLift = (lift: Lift) => value.lifts.find((l) => l.lift === lift);
	/** Setup: the lifts in the draft that no main lift's row shows, in the draft's order. */
	const others = $derived(
		value.lifts.filter((l) => !MAIN_LIFTS.includes(l.lift) || mainLift(l.lift)?.key !== l.key)
	);

	// Errors come keyed by position when a save answers. They stay with the rows they were for
	// when a row above is removed, and a row added since has none.
	const erred = $derived.by(() => {
		void errors;
		return untrack(() => value.lifts.map((l) => l.key));
	});
	const err = (key: string, field: string) => {
		const i = erred.indexOf(key);
		return i === -1 ? undefined : errors[`lifts.${i}.${field}`];
	};
	/** In the sheet's order: the row shows the first, and opening it shows each by its field. */
	const FIELDS = ['customLabel', 'setWeight', 'setReps', 'setRpe', 'value', 'achievedOn', 'source'];
	const liftError = (key: string) => FIELDS.map((field) => err(key, field)).find(Boolean);

	let root = $state<HTMLElement>();
	/** The lift whose sheet is open: its row opened it, or it was just added. */
	let opened = $state<string | null>(null);
	let adding = $state(false);
	let choice = $state<Lift | null>(null);

	let announcement = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	/** Clear, then set: a live region speaks only when its text changes, even to the same words. */
	function announce(text: string) {
		announcement = '';
		clearTimeout(timer);
		timer = setTimeout(() => (announcement = text), 100);
	}

	const rows = () => [
		...(root?.querySelectorAll<HTMLElement>('[data-testid="baseline-lift"]') ?? [])
	];
	const byTestId = (testId: string) =>
		root?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

	/** Resolves once `dialog` has closed (at once if it is not open). */
	function closed(dialog: HTMLDialogElement | null | undefined): Promise<void> {
		return new Promise((resolve) => {
			if (!dialog?.open) resolve();
			else dialog.addEventListener('close', () => resolve(), { once: true });
		});
	}

	/**
	 * Where the lift's row is among the rows drawn: on Profile the draft's order; in setup the four
	 * main lifts' rows first, entered or not, then the others in the draft's order.
	 */
	function rowAt(key: string): number {
		const i = value.lifts.findIndex((l) => l.key === key);
		if (!setup || i === -1) return i;
		const main = MAIN_LIFTS.indexOf(value.lifts[i]!.lift);
		return main !== -1 && mainLift(MAIN_LIFTS[main]!)?.key === key
			? main
			: MAIN_LIFTS.length + others.findIndex((l) => l.key === key);
	}

	/** Adding a lift took back "I don't know my numbers" (setup): the last one gone gives it back. */
	let cleared = false;

	/** A lift into the draft. Its numbers are what the owner knows, so "I don't know" goes. */
	function include(draft: LiftDraft): LiftDraft {
		value.lifts.push(draft);
		if (value.unknown) {
			value.unknown = false;
			cleared = true;
		}
		return draft;
	}

	/** The last lift has gone: "I don't know my numbers" again, if adding a lift took it back. */
	function restore() {
		if (!cleared || value.lifts.length) return;
		value.unknown = true;
		cleared = false;
	}

	function startAdding() {
		choice = null;
		adding = true;
	}

	/** A lift picked from "Add a lift": listed, then its own sheet opens over its new row. */
	async function add(lift: Lift) {
		if (!adding) return;
		adding = false;
		const draft = include(newLift(lift, context.units.weight));
		announce(`Added ${liftName(draft)}`);
		// Once "Add a lift" has gone, the new row takes the focus, so its sheet hands it back there.
		await closed(root?.querySelector<HTMLDialogElement>('[data-testid="add-lift-sheet"]'));
		await tick();
		rows()[rowAt(draft.key)]?.focus();
		opened = draft.key;
	}

	/** Setup: the keys of the main lifts this step added for their rows (strength-setup.ts). */
	const added: string[] = [];

	/**
	 * Setup: a main lift's row opens its sheet, the lift added to the draft first when it is not
	 * there, or closes it. Its row is there either way, so the focus comes back to it.
	 */
	function openMain(lift: Lift, open: boolean) {
		const entry = mainLift(lift);
		if (open) {
			const draft = entry ?? include(newLift(lift, context.units.weight));
			if (!entry) added.push(draft.key);
			opened = draft.key;
			return;
		}
		opened = null;
		if (entry && leavesOnClose(entry, added)) void dropWhenClosed(entry.key);
	}

	/**
	 * Setup: a main lift this step added, closed without an answer, leaves the draft once its sheet
	 * has gone (not while it slides away, which would empty it), unless it was opened again or
	 * answered since. A lift that was saved stays, whatever its sheet was left with.
	 */
	async function dropWhenClosed(key: string) {
		await closed(root?.querySelector<HTMLDialogElement>('dialog[open]'));
		const i = value.lifts.findIndex((l) => l.key === key);
		if (i === -1 || opened === key || !leavesOnClose(value.lifts[i]!, added)) return;
		value.lifts.splice(i, 1);
		added.splice(added.indexOf(key), 1);
		restore();
	}

	/** An arrow key is moving the pick: the change it fires adds nothing. */
	let stepping = false;
	const isRadio = (target: EventTarget | null): target is HTMLInputElement =>
		target instanceof HTMLInputElement && target.type === 'radio';

	function picked() {
		const stepped = stepping;
		stepping = false;
		if (!stepped && choice) void add(choice);
	}

	/** Arrows step through the lifts; Enter or Space adds the focused one. */
	function onAddKey(event: KeyboardEvent) {
		if (!isRadio(event.target)) return;
		stepping = event.key.startsWith('Arrow');
		if (event.key !== 'Enter' && event.key !== ' ') return;
		event.preventDefault();
		void add(event.target.value as Lift);
	}

	/** A tap adds the lift, also the one an arrow key had stepped to (it fires no change). */
	function onAddClick(event: MouseEvent) {
		if (isRadio(event.target) && event.detail > 0) void add(event.target.value as Lift);
	}

	async function remove(key: string) {
		const i = value.lifts.findIndex((l) => l.key === key);
		if (i === -1) return;
		const at = rowAt(key);
		announce(`Removed ${liftName(value.lifts[i]!)}`);
		opened = null;
		value.lifts.splice(i, 1);
		restore();
		// Its row went with its sheet: the focus takes its place, on the next lift, the one
		// before, or Add a lift. A main lift's row stays in setup, and takes the focus back.
		await tick();
		const left = rows();
		(left[at] ?? left[at - 1] ?? byTestId('add-lift'))?.focus();
	}

	/** "I don't know my numbers", or back: the focus goes to the row that turns it round. */
	async function setUnknown(unknown: boolean) {
		value.unknown = unknown;
		await tick();
		byTestId(unknown ? 'baselines-known' : 'baselines-unknown')?.focus();
	}
</script>

<!-- A lift's sheet: the set or the max, when, how you know, and Remove this lift. -->
{#snippet fields(lift: LiftDraft)}
	{#if lift.lift === 'custom'}
		<TextField
			label="Lift name"
			bind:value={() => lift.customLabel ?? '', (v) => (lift.customLabel = v || null)}
			error={err(lift.key, 'customLabel')}
			placeholder="e.g. Zercher squat"
			maxlength={40}
		/>
	{/if}
	{#if lift.source === 'set'}
		<div class="group" role="group" aria-labelledby="{id}-{lift.key}-set">
			<p class="label" id="{id}-{lift.key}-set">A recent hard set</p>
			<div class="set">
				<!-- Weight and reps share a row; RPE and the date get their own, so a date
				     input never has to shrink below what the browser draws it at. -->
				<div class="pair">
					<NumberField
						label="Weight"
						unit={lift.unit}
						bind:value={lift.setWeight}
						error={err(lift.key, 'setWeight')}
						enterkeyhint="next"
					/>
					<NumberField
						label="Reps"
						integer
						bind:value={lift.setReps}
						error={err(lift.key, 'setReps')}
						enterkeyhint="next"
					/>
				</div>
				<div class="hinted">
					<NumberField
						label="RPE"
						optional
						bind:value={lift.setRpe}
						error={err(lift.key, 'setRpe')}
						placeholder="8"
					/>
					<p class="estimate" role="status" data-testid="baseline-estimate">
						{estimateLine(lift)}
					</p>
				</div>
			</div>
		</div>
	{:else if lift.source}
		<NumberField
			label="1RM"
			unit={lift.unit}
			bind:value={lift.value}
			error={err(lift.key, 'value')}
		/>
	{/if}
	{#if lift.source}
		<TextField
			label="When"
			type="date"
			optional
			bind:value={() => lift.achievedOn ?? '', (v) => (lift.achievedOn = v || null)}
			error={err(lift.key, 'achievedOn')}
		/>
	{/if}
	<div class="group">
		<!-- The list's own legend names it for assistive tech. -->
		<p class="label" aria-hidden="true">How you know</p>
		<ChoiceGroup
			legend="How you know"
			hideLegend
			variant="card"
			options={sources}
			bind:value={lift.source}
			error={err(lift.key, 'source')}
		/>
	</div>
	<ListRow
		title="Remove this lift"
		danger
		onclick={() => remove(lift.key)}
		data-testid="baseline-remove"
	/>
{/snippet}

<!-- A lift in the draft: its row, with its answer ("Choose" on Profile until it has one, "Add" in
     setup, as the main lifts' rows say), opening its sheet. -->
{#snippet liftRow(lift: LiftDraft)}
	<SheetRow
		label={liftName(lift)}
		value={liftValue(lift)}
		placeholder={setup ? 'Add' : 'Choose'}
		error={liftError(lift.key)}
		bind:open={() => opened === lift.key, (open) => (opened = open ? lift.key : null)}
		data-testid="baseline-lift"
	>
		{@render fields(lift)}
	</SheetRow>
{/snippet}

<!-- A line that is a way in, not an answer: no chevron. -->
{#snippet plain()}{/snippet}

<div class="strength" bind:this={root}>
	{#if setup}
		<!-- Onboarding: the four main lifts, entered or not, then any other lift, then the way to add
		     one, as one list (Paper, "Optional step"). -->
		<div class="rows">
			{#each MAIN_LIFTS as main (main)}
				{@const lift = mainLift(main)}
				<SheetRow
					label={LIFT_LABEL[main]}
					value={lift && liftValue(lift)}
					error={lift && liftError(lift.key)}
					bind:open={
						() => opened !== null && mainLift(main)?.key === opened, (open) => openMain(main, open)
					}
					data-testid="baseline-lift"
				>
					{#if lift}{@render fields(lift)}{/if}
				</SheetRow>
			{/each}
			{#each others as lift (lift.key)}
				{@render liftRow(lift)}
			{/each}
			<ListRow
				title="Add another lift"
				muted
				trailing={plain}
				onclick={startAdding}
				data-testid="add-lift"
			/>
		</div>
		{#if errors.lifts}<p class="error" role="alert">{errors.lifts}</p>{/if}
	{:else if value.unknown}
		<div class="explainer" data-testid="baselines-explainer">
			<h2 class="statement">Week one finds your numbers</h2>
			<p class="lede">
				I’ll set manageable sets. You log the weight, the reps and how hard it felt. No maxing out.
			</p>
			{#if value.lifts.length}
				<p class="note">Saving sets your lifts aside; any you saved before stay in your history.</p>
			{/if}
		</div>
		<div class="rows">
			<ListRow
				title="I know some of my lifts"
				onclick={() => setUnknown(false)}
				data-testid="baselines-known"
			/>
		</div>
	{:else}
		{#if value.lifts.length}
			<div class="rows">
				{#each value.lifts as lift (lift.key)}
					{@render liftRow(lift)}
				{/each}
			</div>
		{/if}
		{#if errors.lifts}<p class="error" role="alert">{errors.lifts}</p>{/if}
		<!-- A text link as wide as its words (Paper), 8 px under the last row. -->
		<div class="more">
			<Button variant="link" onclick={startAdding} data-testid="add-lift">Add a lift</Button>
		</div>
		<div class="rows unknown">
			<ListRow
				title="I don’t know my numbers"
				onclick={() => setUnknown(true)}
				data-testid="baselines-unknown"
			/>
		</div>
	{/if}
	{#if setup || !value.unknown}
		<BottomSheet bind:open={adding} title="Add a lift" data-testid="add-lift-sheet">
			<!-- The radios' keys and clicks bubble here: the group itself is the native one. -->
			<div
				role="presentation"
				onkeydown={onAddKey}
				onclick={onAddClick}
				onpointerdown={() => (stepping = false)}
			>
				<ChoiceGroup
					legend="Add a lift"
					hideLegend
					variant="card"
					options={addable}
					bind:value={choice}
					onchange={picked}
				/>
			</div>
		</BottomSheet>
	{/if}
	<p class="visually-hidden" role="status">{announcement}</p>
</div>

<style>
	.strength,
	.rows {
		display: grid;
	}

	.more {
		padding-top: var(--space-2);
	}

	/* "I don't know my numbers": 28 px under Add a lift. */
	.unknown {
		margin-top: var(--space-7);
	}

	/* The answer that replaces the lifts, at the top (on a phone the tab bar has the foot). */
	.explainer {
		display: grid;
		gap: var(--space-4);
		padding-bottom: var(--space-6);
	}

	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.lede {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.note,
	.estimate {
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}

	/* A group's label sits directly on what it labels. */
	.group {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.set {
		display: grid;
		gap: var(--space-5);
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-3);
		align-items: start;
	}

	/* The estimate is RPE's hint: 8 px under it. */
	.hinted {
		display: grid;
		gap: var(--space-2);
	}

	.error {
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
