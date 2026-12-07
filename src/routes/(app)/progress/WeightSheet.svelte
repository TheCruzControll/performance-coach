<!--
  @component
  Body weight's weight sheet (Instrument v2, spec v2/18 5.1 to 5.8; Paper 7 · "Log weight",
  "Another day sheet", "Day already has one", "Edit entry", "Goal", "Phase question"; 13 · "Logging
  a weight"). One sheet, eight steps. Logging (`mode` log): the stepper that logs a weight for a day
  (`log`), the day to log it for (`day`, four days and "An earlier day") and a date field for a day
  further back (`earlier`). Changing (`mode` edit, one weigh-in): the stepper at the entry's weight
  over its own day, which stays (`edit`), and Delete this entry, which asks once, in the same sheet
  (`confirm`). The goal (`mode` goal, v2/18f): the goal's weight and its day (`goal`), a date field
  for the day (`by`), Clear the goal when one is set, and once a goal that moves the weight is
  saved, the phase it suggests (`phase`): Switch, or keep eating as now; the goal is saved either
  way, so closing says so too. Each step has one way to save: its one filled button; the others go
  back. Progress and Weigh-ins load it on intent (LazySheet), so they ship and hydrate without it.
  From 1024 px it is a 480 px dialog.

  It starts from the weigh-ins the page held as it opened (`weight`, a snapshot: the page's data
  is read again as the sheet goes, which must not move what a closing sheet shows). A saved weight
  closes the sheet, reads the page again at once, and says what was done as the focus is back; when
  the focus is nowhere (a tap that focused nothing, a delete that took its row) it goes to the row
  that was changed, the first one, or Log. The owner's day turning while it is open starts it
  again from the new day. Route-local to Progress.
-->
<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { refreshAll } from '$app/navigation';
	import { focusFirstError, save } from '#lib/client/profile-form.ts';
	import { addDays, type IsoDate } from '#lib/domain/calendar.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import type { SheetWeight, WeighIn, WeightMode } from './screen.ts';
	import {
		asksPhase,
		changedToast,
		changeLabel,
		changePayload,
		dayChoices,
		dayLine,
		DELETED_TOAST,
		futureDay,
		GOAL_CLEARED,
		GOAL_SAVED,
		goalPayload,
		goalRate,
		goalStart,
		GONE,
		logPayload,
		longDay,
		notAfterToday,
		phaseKeep,
		phaseSwitch,
		phaseTitle,
		phaseToast,
		phaseWords,
		saveLabel,
		savedToast,
		SERVER_GONE,
		startFor,
		stepperValue,
		useDayLabel,
		weightFigure,
		type PhasePrompt
	} from './weight-sheet-words.ts';

	interface Props {
		open: boolean;
		/** What the sheet starts from: the weigh-ins the page holds, the owner's unit and day. */
		weight: SheetWeight;
		/** Log (the default), change one weigh-in, or the goal. */
		mode?: WeightMode;
		/** The sheet has closed with a weight saved and the focus is back: what to tell the owner. */
		onsaved: (toast: string) => void;
		/** The owner closed it, or a save did. */
		onclose?: () => void;
	}

	const LOG: WeightMode = { kind: 'log' };

	let { open = $bindable(), weight, mode = LOG, onsaved, onclose }: Props = $props();
	const uid = $props.id();

	type Step = 'log' | 'day' | 'earlier' | 'edit' | 'confirm' | 'goal' | 'by' | 'phase';
	const TITLES: Record<Exclude<Step, 'phase'>, string> = {
		log: 'Log your weight',
		day: 'Which day?',
		earlier: 'An earlier day',
		edit: 'Change this weigh-in',
		confirm: 'Delete this weigh-in?',
		goal: 'Your goal',
		by: 'By when?'
	};
	/** The steps whose title is for assistive technology alone: their first line says it. */
	const QUIET: readonly Step[] = ['log', 'edit', 'goal'];
	const NOT_SAVED = 'That didn’t save. Try again.';

	/**
	 * The step, day and stepper a sheet opens with: the log's today, the entry's own, or the goal's
	 * weight and its day (`day` is the goal's day on the goal's steps).
	 */
	function begin(w: SheetWeight, m: WeightMode): { step: Step; day: IsoDate; value: number } {
		if (m.kind === 'edit') {
			return { step: 'edit', day: m.entry.day, value: stepperValue(m.entry.weight) };
		}
		if (m.kind === 'goal') {
			const start = goalStart(w, !!m.hold);
			return { step: 'goal', day: start.by, value: start.value };
		}
		return { step: 'log', day: w.today, value: startFor(w.today, w.today, w.recent, w.unit).value };
	}
	// What it is created with is a real day and a real start, never a later effect's (the day '' threw).
	const first = untrack(() => begin(weight, mode));

	// What the sheet opened with, and the owner's work since: set again each time it opens.
	// svelte-ignore state_referenced_locally
	let snap = $state.raw(weight);
	/** The weigh-in being changed; null when logging. */
	let target = $state.raw<WeighIn | null>(
		untrack(() => (mode.kind === 'edit' ? mode.entry : null))
	);
	let step = $state<Step>(first.step);
	let day = $state<IsoDate>(first.day);
	let value = $state(first.value);
	/** The day the day step has under the cursor; it becomes the day when the step is left. */
	let picked = $state<IsoDate | null>(null);
	/** What the earlier day's field holds: 'YYYY-MM-DD', or ''. */
	let typed = $state('');
	let saving = $state(false);
	let valueError = $state<string | null>(null);
	let dayError = $state<string | null>(null);
	let error = $state<string | null>(null);
	/** What to say once the sheet has closed on a saved weight. */
	let toast: string | null = null;
	/** The weigh-in was deleted: its row is gone, so the focus goes to the first. */
	let deleted = false;
	/** The weigh-in was already gone: the page reads again once the sheet has closed. */
	let gone = false;
	/** The phase a saved goal asks about, and how far the goal moves the weight; null: none. */
	let asked = $state.raw<{ prompt: PhasePrompt; change: number } | null>(null);
	/** The page's read, started as a save closed the sheet. */
	let refreshing: Promise<unknown> | null = null;
	/** Which opening a save belongs to: an answer that comes back to another one is dropped. */
	let opening = 0;
	/** Each time it opens: a goal's late answer is said only while the sheet has not opened again. */
	let shown = 0;
	/** This opening's close has been said (closed() has run): a late answer says its words itself. */
	let said = false;
	/** Torn down (Back with it open): a late answer says its words itself too. */
	let destroyed = false;

	let dayButton: HTMLButtonElement | undefined = $state();
	let days: HTMLDivElement | undefined = $state();
	let dateInput: HTMLInputElement | undefined = $state();

	const unit = $derived(snap.unit);
	const start = $derived(startFor(day, snap.today, snap.recent, unit));
	const choices = $derived(dayChoices(snap.today, snap.recent, unit));
	/** The earlier day's field holds a day that can be logged. */
	const typedDay = $derived(/^\d{4}-\d\d-\d\d$/.test(typed) ? (typed as IsoDate) : null);

	// Before the sheet draws, so a reopen never shows the last step for a pass.
	$effect.pre(() => {
		if (open) untrack(reset);
		else opening++;
	});

	// The owner's day turned while it was open (the page read again as the app came back): the day
	// line, Which day? and the stepper's start are yesterday's, so it starts again from the new day.
	// Not while a save is in flight (that would drop its answer), nor over an answer the owner has
	// not seen: a failed save's line (and a weigh-in gone, which closing reads the page for), a
	// refused weight or day, or the phase question of a goal that is saved. It starts again once those
	// are dealt with; a save that is kept closes the sheet. A step it left (Which day?, By when?, the
	// ask) is gone with its focus: the control that opened it takes the focus, as going back does.
	$effect.pre(() => {
		if (
			open &&
			!saving &&
			!error &&
			!valueError &&
			!dayError &&
			step !== 'phase' &&
			weight.today !== untrack(() => snap.today)
		) {
			const was = untrack(() => step);
			untrack(reset);
			if (untrack(() => step) !== was) void go(untrack(() => step));
		}
	});

	onDestroy(() => {
		opening++;
		destroyed = true;
	});

	function reset() {
		opening++;
		shown++;
		snap = weight;
		target = mode.kind === 'edit' ? mode.entry : null;
		({ step, day, value } = begin(weight, mode));
		picked = null;
		typed = '';
		saving = false;
		valueError = dayError = error = null;
		toast = null;
		deleted = gone = false;
		asked = null;
		said = false;
	}

	/** A control of the sheet showing, by its test id (the dialog is drawn by BottomSheet). */
	const control = (id: string) =>
		document.querySelector<HTMLElement>(`[data-testid="weight-sheet"] [data-testid="${id}"]`);

	/**
	 * Move to a step, and the focus with it: the picked day, the date field, the control that asked,
	 * the phase question's Switch.
	 */
	async function go(next: Step) {
		if (next === 'day') picked = day;
		// The goal's day field starts at the day it has.
		if (next === 'by') typed = day;
		step = next;
		await tick();
		if (next === 'day') {
			const radios = [...(days?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [])];
			(radios.find((radio) => radio.checked) ?? radios[0])?.focus();
		} else if (next === 'earlier' || next === 'by') dateInput?.focus();
		else if (next === 'confirm') control('weight-delete-keep')?.focus();
		else if (next === 'edit') control('weight-delete')?.focus();
		else if (next === 'goal') control('weight-goal-by')?.focus();
		else if (next === 'phase') control('weight-phase-switch')?.focus();
		else dayButton?.focus();
	}

	/** The day is another: the stepper starts from what that day (or the days before it) holds. */
	function useDay(next: IsoDate) {
		dayError = null;
		if (next !== day) {
			day = next;
			value = startFor(next, snap.today, snap.recent, unit).value;
		}
		void go('log');
	}

	const isRadio = (target: EventTarget | null): target is HTMLInputElement =>
		target instanceof HTMLInputElement && target.type === 'radio';

	/** Arrows move the pick and stay (the radios' own); Enter or Space picks the focused day. */
	function onkeydown(event: KeyboardEvent) {
		if (!isRadio(event.target) || (event.key !== 'Enter' && event.key !== ' ')) return;
		event.preventDefault();
		useDay(event.target.value);
	}

	/** A tap or a click picks, the day it holds already too (it fires no change). */
	function onclick(event: MouseEvent) {
		if (isRadio(event.target) && event.detail > 0) useDay(event.target.value);
	}

	function useTyped() {
		dayError = null;
		if (!typedDay) return void go('log');
		const problem = futureDay(typedDay, snap.today);
		if (problem) dayError = problem;
		else useDay(typedDay);
	}

	/** The goal's day typed: after today, it is the goal's day; back to the goal either way. */
	function useBy() {
		dayError = null;
		if (!typedDay) return void go('goal');
		const problem = notAfterToday(typedDay, snap.today);
		if (problem) dayError = problem;
		else {
			day = typedDay;
			void go('goal');
		}
	}

	/** What a save answers with that the sheet reads: a replaced weigh-in, a saved goal's phase. */
	interface Answer {
		replaced?: unknown;
		phasePrompt?: PhasePrompt | null;
		goal?: { startWeight: number };
	}

	/**
	 * Post a step's one save. The answer closes the sheet, the page reads again at once, and `words`
	 * is said once the focus is back; or, when `then` names a step (a saved goal's phase question),
	 * the sheet goes on to it with the page read again under it, and `words` is said when it closes.
	 * Nothing is posted once the sheet is closing (Keep, then Switch under the finger as it slides).
	 * An answer to a sheet that has closed or gone is dropped, but for the page's read: it is saved.
	 * A goal's answer to the opening just closed (Escape, the scrim, × or Back while it saved) still
	 * says its words, and only them: as the sheet closes, or at once when it has.
	 */
	async function post(
		action: string,
		payload: unknown,
		words: (data?: Answer) => string,
		removes = false,
		then?: (data?: Answer) => Step | null
	) {
		if (saving || !open) return;
		saving = true;
		valueError = dayError = error = null;
		const mine = opening;
		const was = shown;
		const goal = mode.kind === 'goal';
		const outcome = await save<Answer>(action, payload);
		if (mine !== opening) {
			if (!outcome.ok) return;
			const read = refreshAll().catch(() => {});
			if (!goal || shown !== was) return;
			if (said || destroyed) onsaved(words(outcome.data));
			else {
				toast = words(outcome.data);
				refreshing = read;
			}
			return;
		}
		if (outcome.ok) {
			toast = words(outcome.data);
			deleted = removes;
			const next = then?.(outcome.data) ?? null;
			if (next) {
				saving = false;
				refreshing = refreshAll().catch(() => {});
				void go(next);
				return;
			}
			// Still saving as it closes: the controls stay disabled until it opens again (reset).
			open = false;
			onclose?.();
			refreshing = refreshAll().catch(() => {});
			return;
		}
		saving = false;
		const { value: tooMuch, targetWeight, measuredOn, targetOn, ...rest } = outcome.errors;
		valueError = tooMuch ?? targetWeight ?? null;
		dayError = measuredOn ?? targetOn ?? null;
		error = outcome.failed ?? Object.values(rest)[0] ?? (valueError || dayError ? null : NOT_SAVED);
		// A weigh-in that is gone (changed or deleted elsewhere), in this sheet's words; the page
		// reads again once the sheet has closed.
		if (target && error === SERVER_GONE) {
			error = GONE;
			gone = true;
		}
		if (valueError) focusFirstError();
	}

	const submit = () =>
		post('?/logWeight', logPayload(value, unit, day, snap.today), (data) =>
			savedToast(value, unit, day, snap.today, !!data?.replaced)
		);

	const change = () =>
		post('?/editWeight', changePayload(target!.id, value, unit), () =>
			changedToast(value, unit, day, snap.today)
		);

	const remove = () => post('?/deleteWeight', { id: target!.id }, () => DELETED_TOAST, true);

	/** Save goal: the phase question follows when the goal suggests one and moves the weight (5.5). */
	const saveGoal = () =>
		post(
			'?/setGoal',
			goalPayload(value, day, unit),
			() => GOAL_SAVED,
			false,
			(data) => {
				const start = data?.goal?.startWeight;
				if (start === undefined || !asksPhase(data?.phasePrompt, value, start, snap.tolerance))
					return null;
				asked = { prompt: data!.phasePrompt!, change: Math.abs(value - start) };
				return 'phase';
			}
		);

	const clearGoal = () => post('?/clearGoal', {}, () => GOAL_CLEARED);

	/** Switch: the phase the goal suggests; the goal is saved already. */
	const switchPhase = () =>
		post('?/setPhase', { nutritionPhase: asked!.prompt }, () => phaseToast(asked!.prompt));

	/** Keep eating as now: the goal is saved, the phase left as it was. Once, as the sheet closes. */
	function keep() {
		if (saving || !open) return;
		open = false;
		onclose?.();
	}

	/** The step's name: the phase question's says the phase. */
	const title = $derived(step === 'phase' ? phaseTitle(asked?.prompt ?? 'cut') : TITLES[step]);

	/**
	 * Where the focus goes when the dialog's own return left it nowhere (a tap that focused no
	 * opener, a row that is gone): the weigh-in changed, the first, or Log; after a delete, the first.
	 */
	function land() {
		const at = document.activeElement;
		if (at && at !== document.body && !at.closest('dialog') && !deleted) return;
		const ofDay = target && !deleted ? `[data-testid="weigh-in"][data-day="${target.day}"]` : null;
		const entry = target ? '[data-testid="weigh-in"]' : null;
		// The goal's opener goes when the goal changes what is drawn (Set a goal becomes Goal): the
		// goal's control drawn now takes the focus.
		const goal = mode.kind === 'goal';
		for (const selector of [
			ofDay,
			entry,
			goal ? '[data-testid="weight-goal-link"]' : null,
			goal ? '[data-testid="weight-goal-row"]' : null,
			'[data-testid="weight-log"]',
			'[data-testid="back-to-weight"]'
		]) {
			const el = selector && document.querySelector<HTMLElement>(selector);
			if (el) return el.focus();
		}
	}

	/** It has closed and the focus is back: now a saved weight is said. */
	async function closed() {
		const words = toast;
		toast = null;
		if (gone) refreshing = refreshAll().catch(() => {});
		// A deleted weigh-in's row, or one gone elsewhere, is gone once the page has read again: the
		// focus the dialog gave back to it would fall to the page with it. So may the goal's opener.
		if (deleted || gone || (words && mode.kind === 'goal')) {
			await refreshing;
			await tick();
		}
		// A goal's answer that came back as it closed, or while the page read: its words, not the last.
		const late = toast;
		toast = null;
		land();
		deleted = gone = false;
		said = true;
		const say = late ?? words;
		if (say) onsaved(say);
	}
</script>

<!-- The confirm step's second row is a sentence: no chevron. -->
{#snippet plain()}{/snippet}

<BottomSheet
	bind:open
	{title}
	description={step === 'confirm' ? 'It can’t be undone.' : undefined}
	hideTitle={QUIET.includes(step)}
	desktop="dialog"
	{onclose}
	onclosed={closed}
	data-testid="weight-sheet"
>
	{#if step === 'log'}
		<fieldset class="controls" disabled={saving}>
			<button
				bind:this={dayButton}
				type="button"
				class="day"
				aria-haspopup="dialog"
				aria-label="Day: {dayLine(day, snap.today)}, change"
				onclick={() => go('day')}
				data-testid="weight-day">{dayLine(day, snap.today)}</button
			>
			{#if dayError}
				<p class="error under" role="alert" data-testid="weight-day-error">{dayError}</p>
			{/if}
			<div class="stepper" class:hinted={!!start.hint}>
				<NumberStepper
					bind:value
					label="Body weight"
					hideLabel
					size="lg"
					format={weightFigure}
					min={snap.range[0]}
					max={snap.range[1]}
					step={0.1}
					bigStep={1}
					decimals={1}
					chars={5}
					{unit}
					error={valueError}
					data-testid="weight-stepper"
				/>
			</div>
		</fieldset>
		{#if start.hint}
			<p class="hint" class:replaces={start.replaces} data-testid="weight-hint">{start.hint}</p>
		{/if}
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
		<Button size="lg" block busy={saving} onclick={submit} data-testid="weight-save">
			{saveLabel(value, unit, start.replaces)}
		</Button>
	{:else if step === 'day'}
		<!-- The radios' keys and clicks bubble here: the group itself is the native one. -->
		<div bind:this={days} role="presentation" {onkeydown} {onclick}>
			<ChoiceGroup
				legend="Which day?"
				hideLegend
				variant="card"
				hintPlacement="end"
				options={choices}
				bind:value={picked}
				data-testid="weight-days"
			/>
		</div>
		<div class="earlier">
			<ListRow
				title="An earlier day"
				onclick={() => go('earlier')}
				data-testid="weight-earlier-day"
			/>
		</div>
	{:else if step === 'earlier'}
		<TextField
			type="date"
			label="Day"
			bind:value={typed}
			bind:input={dateInput}
			oninput={() => (dayError = null)}
			max={snap.today}
			error={dayError}
			data-testid="weight-date"
		/>
		<div class="use">
			<Button size="lg" block onclick={useTyped} data-testid="weight-date-use">
				{useDayLabel(typedDay, snap.today)}
			</Button>
		</div>
	{:else if step === 'edit'}
		<fieldset class="controls" disabled={saving}>
			<!-- An entry keeps its day: the line is words, not a button (D14). -->
			<p class="day" data-testid="weight-day">{dayLine(day, snap.today)}</p>
			<div class="stepper">
				<NumberStepper
					bind:value
					label="Body weight"
					hideLabel
					size="lg"
					format={weightFigure}
					min={snap.range[0]}
					max={snap.range[1]}
					step={0.1}
					bigStep={1}
					decimals={1}
					chars={5}
					{unit}
					error={valueError}
					data-testid="weight-stepper"
				/>
			</div>
		</fieldset>
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
		<Button size="lg" block busy={saving} onclick={change} data-testid="weight-save">
			{changeLabel(value, unit)}
		</Button>
		<div class="delete">
			<Button
				variant="ghost"
				size="sm"
				disabled={saving}
				onclick={() => go('confirm')}
				data-testid="weight-delete"
			>
				Delete this entry
			</Button>
		</div>
	{:else if step === 'confirm'}
		<div class="asks">
			<ListRow
				title="Delete for good"
				danger
				aria-busy={saving}
				onclick={remove}
				data-testid="weight-delete-confirm"
			/>
			<ListRow
				title="Keep it"
				trailing={plain}
				onclick={() => !saving && go('edit')}
				data-testid="weight-delete-keep"
			/>
		</div>
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
	{:else if step === 'goal'}
		<fieldset class="controls goal" disabled={saving}>
			<div class="goal-weight">
				<NumberStepper
					bind:value
					label="Goal weight"
					size="lg"
					format={weightFigure}
					min={snap.range[0]}
					max={snap.range[1]}
					step={0.1}
					bigStep={1}
					decimals={1}
					chars={5}
					{unit}
					error={valueError}
					data-testid="weight-goal-stepper"
				/>
			</div>
			<div class="by">
				<ListRow
					title="By"
					value={longDay(day, snap.today)}
					aria-haspopup="dialog"
					onclick={() => go('by')}
					data-testid="weight-goal-by"
				/>
			</div>
			{#if dayError}
				<p class="error under" role="alert" data-testid="weight-goal-day-error">{dayError}</p>
			{/if}
		</fieldset>
		<p class="rate" data-testid="weight-goal-rate">
			{goalRate(value, day, snap.trend ?? value, snap.today, unit, snap.tolerance)}
		</p>
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
		<Button size="lg" block busy={saving} onclick={saveGoal} data-testid="weight-goal-save">
			Save goal
		</Button>
		{#if snap.goal}
			<div class="delete">
				<!-- Busy, not disabled: a disabled button drops the focus, and a failed clear keeps it. -->
				<Button
					variant="ghost"
					size="sm"
					busy={saving}
					onclick={clearGoal}
					data-testid="weight-goal-clear"
				>
					Clear the goal
				</Button>
			</div>
		{/if}
	{:else if step === 'by'}
		<TextField
			type="date"
			label="Goal day"
			bind:value={typed}
			bind:input={dateInput}
			oninput={() => (dayError = null)}
			min={addDays(snap.today, 1)}
			error={dayError}
			data-testid="weight-goal-date"
		/>
		<div class="use">
			<Button size="lg" block onclick={useBy} data-testid="weight-date-use">
				{useDayLabel(typedDay, snap.today)}
			</Button>
		</div>
	{:else if step === 'phase' && asked}
		<!-- The question's words describe Switch, which takes the focus: a screen reader hears them. -->
		<p class="words" id="{uid}-phase" data-testid="weight-phase-words">
			{phaseWords(asked.prompt, asked.change, unit, snap.phase ?? null)}
		</p>
		{#if error}<p class="error line" role="alert" data-testid="weight-error">{error}</p>{/if}
		<Button
			size="lg"
			block
			busy={saving}
			aria-describedby="{uid}-phase"
			onclick={switchPhase}
			data-testid="weight-phase-switch"
		>
			{phaseSwitch(asked.prompt)}
		</Button>
		<div class="delete">
			<Button
				variant="ghost"
				size="sm"
				disabled={saving}
				onclick={keep}
				data-testid="weight-phase-keep"
			>
				{phaseKeep(snap.phase ?? null)}
			</Button>
		</div>
	{/if}
</BottomSheet>

<style>
	.controls {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	/* The day line is 22 tall in the layout; its button's hit area is 44 (Paper's line, the target's size). */
	.day {
		position: relative;
		display: block;
		/*
		 * Never under the ×: its hit area is 46 px (IconButton sm's 36 and the target's inset), 41 of it
		 * inside the sheet's edge, so the line stops 42 short of it.
		 */
		width: fit-content;
		max-width: calc(100% - 2.625rem);
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: start;
	}

	button.day::after {
		content: '';
		position: absolute;
		inset: -11px 0;
	}

	@media (hover: hover) and (pointer: fine) {
		button.day:hover {
			color: var(--color-text);
		}
	}

	button.day:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	/* 12 under the day line, the row 68 tall; 32 above the button, or 16 above its hint. */
	.stepper {
		padding-top: var(--space-3);
		padding-bottom: var(--space-8);
	}

	.stepper.hinted {
		padding-bottom: var(--space-4);
	}

	.hint {
		margin: 0;
		padding-bottom: var(--space-8);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: center;
	}

	.hint.replaces {
		color: var(--color-text-secondary);
	}

	/* One red line: under the day line, or (a line) 12 above the button. */
	.error {
		margin: 0;
		padding-bottom: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* Under the day line: 4 below it, and the stepper's 12 follow. */
	.error.under {
		padding-top: var(--space-1);
		padding-bottom: 0;
	}

	.error.line {
		text-align: center;
	}

	/* The hairline is drawn here, not by a last-child rule: the list above has its own. */
	.earlier {
		border-top: 1px solid var(--color-hairline);
	}

	.use {
		padding-top: var(--space-6);
	}

	/*
	 * The goal (Paper BU0-0): the label 12 above the stepper's row, the row 20 above By; By 60 tall
	 * under a hairline; the rate line 8 under By and 28 above Save; Clear the goal 20 under Save.
	 */
	.goal :global(.stepper) {
		gap: var(--space-3);
	}

	.goal-weight {
		padding-bottom: var(--space-5);
	}

	.by {
		border-top: 1px solid var(--color-hairline);
	}

	.rate {
		margin: 0;
		padding: var(--space-2) 0 var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* The phase question's words: 32 above its button. */
	.words {
		margin: 0;
		padding-bottom: var(--space-8);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* Delete this entry, Clear the goal, the phase's way out: centred, 20 under the button. */
	.delete {
		display: flex;
		justify-content: center;
		padding-top: var(--space-5);
	}

	/* Delete for good and Keep it: the rows of GoalActions' ask; the sheet's body has the gutters. */
	.asks {
		display: grid;
	}
</style>
