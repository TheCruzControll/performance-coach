<!--
  @component
  Something hurts (PRD §7), in a BottomSheet (a centred dialog from 1024 px), loaded when
  Something hurts is tapped, over What happened? or the exercise sheet. Three flows share it:
  - The strength workout (v2/11h, Paper S7): one choice. "Stopping is always fine", a sentence
    saying what Stop does and where it goes (actions.ts nextAfterSkip, the exercise the skip
    moves to), the one filled button "Stop {exercise}" (`onreport`; the strength view sends it,
    actions.ts reportPain, with no area, severity or note) and a footnote: a lasting problem to
    Profile → Injuries, sharp or lasting pain to a doctor or physio. The words never suggest
    carrying on through pain and name no diagnosis (copy.ts PAIN_STOP). Where it hurts, how bad and
    a note are Profile's; the gentler options are the exercise sheet's Swap it for today.
  - A run or a class (no exercise): End the workout here is the one choice (SESSION_PAIN_CHOICES),
    at any severity, folded details under it, and the description is the session's title;
    SessionActionsSheet sends it.
  - Fix (fix/pain.ts) opens it on a refused pain.report, `m`: the refused details, unfolded, with
    the server's errors in place, and Save in place of the choices and the fold; it hands back the
    report with the corrected details under the same id (actions.ts correctedReport).
  Nothing needs the network. Its props are the Fix registry's (FixEditorProps), with `position` and
  `onreport` for the flows.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { BODY_AREA_LABEL, BODY_AREAS, SEVERITIES } from '#lib/domain/profile/catalog.ts';
	import type { BodyArea, Severity } from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import { PAIN_COPY, PAIN_STOP, SEVERITY_COPY } from '#lib/domain/workout/copy.ts';
	import type { Mutation, WorkoutView } from '#lib/domain/workout/index.ts';
	import { toDo } from '#lib/domain/workout/flow.ts';
	import { slotAt } from '#lib/domain/workout/selectors.ts';
	import { SESSION_PAIN_CHOICES } from '#lib/domain/workout/substitution.ts';
	import type { PainChoice } from '#lib/domain/workout/substitution.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import { inSentence } from '#lib/ui/workout/set-screen-words.ts';
	import { untrack } from 'svelte';
	import { correctedReport, nextAfterSkip } from './actions.ts';
	import type { PainDetails } from './actions.ts';

	interface Props {
		open: boolean;
		view: WorkoutView | null;
		/** The flow: the slot that hurts, and where the choice goes. */
		position?: number;
		onreport?: (choice: PainChoice, details: PainDetails) => void;
		/** Fix: the refused report, why, the server's errors and where the correction goes. */
		m?: Mutation;
		problem?: string;
		errors?: FieldErrors;
		onsave?: (next: Mutation) => void;
	}

	let {
		open = $bindable(),
		view,
		position,
		onreport,
		m,
		problem,
		errors,
		onsave
	}: Props = $props();

	/** The server's note limit (pain.report's payload.note). */
	const NOTE_MAX = 500;
	/** Stands for none in the area and severity choices. */
	const UNSURE = 'unsure';
	type Unsure = typeof UNSURE;

	const refused = $derived(m?.type === 'pain.report' ? m : null);
	const slot = $derived(view && slotAt(view, refused?.payload.position ?? position ?? 0));
	const session = $derived(view !== null && view.workout.kind !== 'strength');
	/** The strength workout's flow: one choice, Stop (S7). */
	const stopping = $derived(!refused && !session);
	const name = $derived(
		session
			? view!.workout.title
			: ((view && view.exercises[refused?.payload.exerciseId ?? slot?.exerciseId ?? '']?.name) ??
					'Exercise')
	);
	/** The exercise Stop goes to, as the skip moves there (nextAfterSkip), or none left. */
	const next = $derived.by(() => {
		if (!view || !slot) return null;
		const target = nextAfterSkip(view, slot.position);
		return target ? (view.exercises[target.exerciseId]?.name ?? 'Exercise') : null;
	});

	/**
	 * Whether any set of the exercise was still to do when the sheet opened; with none, Stop has
	 * nothing to skip. Taken on open: Stop's own report fills the sets while the sheet slides out.
	 */
	let left = $state(true);
	/** Set when a choice is made, so a second tap while the sheet slides out does nothing. */
	let acted = false;

	// Each time it opens: empty for the run's and class's flow, the refused report's for Fix.
	let area = $state<BodyArea | Unsure | null>(null);
	let severity = $state<Severity | Unsure | null>(null);
	let note = $state('');
	/** Whether 'Add details (optional)' is unfolded; Fix always shows the details. */
	let more = $state(false);
	$effect.pre(() => {
		if (!open) return;
		untrack(() => {
			area = refused?.payload.area ?? null;
			severity = refused?.payload.severity ?? null;
			note = refused?.payload.note ?? '';
			more = false;
			acted = false;
			left = slot ? toDo(slot) !== null : true;
		});
	});

	const unsure = <T extends string>(value: T | Unsure | null): T | null =>
		value === UNSURE ? null : value;
	const details = (): PainDetails => ({
		area: unsure(area),
		severity: unsure(severity),
		note: note || null
	});
	const ends = $derived(session && SESSION_PAIN_CHOICES.some((c) => c.action === 'ended_workout'));

	const areas = [
		...BODY_AREAS.map((a) => ({ value: a, label: BODY_AREA_LABEL[a] })),
		{ value: UNSURE, label: PAIN_COPY.unsure }
	];
	const severities = [
		...SEVERITIES.map((s) => ({
			value: s,
			label: SEVERITY_COPY[s].label,
			hint: SEVERITY_COPY[s].detail
		})),
		{ value: UNSURE, label: PAIN_COPY.unsure }
	];
	const fieldError = (field: keyof PainDetails) => errors?.[`payload.${field}`] ?? null;

	function choose(choice: PainChoice) {
		if (acted) return;
		acted = true;
		open = false;
		onreport?.(choice, details());
	}

	function save() {
		if (!refused) return;
		open = false;
		onsave?.(correctedReport(refused, details()));
	}
</script>

<BottomSheet
	bind:open
	title={stopping ? PAIN_STOP.title : refused ? PAIN_COPY.fixTitle : PAIN_COPY.title}
	description={stopping ? undefined : name}
	data-testid="pain-sheet"
>
	{#if stopping}
		<p class="sentence" data-testid="pain-stop-sentence">
			{PAIN_STOP.sentence(inSentence(name), next === null ? null : inSentence(next), left)}
		</p>
		<div class="action">
			<Button size="lg" block onclick={() => choose({ action: 'stopped' })} data-testid="pain-stop"
				>{PAIN_STOP.stop(inSentence(name))}</Button
			>
		</div>
		<p class="footnote" data-testid="pain-care">
			{PAIN_STOP.footnote.before}<a
				class="text-link"
				href={resolve('/(app)/profile/[section]', { section: 'injuries' })}
				data-testid="pain-injuries">{PAIN_STOP.footnote.link}</a
			>{PAIN_STOP.footnote.after}
		</p>
	{:else}
		<div class="body">
			{#if problem}
				<p class="error" role="alert" data-testid="pain-error">Not sent. {problem}</p>
			{:else}
				<p class="intro">{PAIN_COPY.intro}</p>
			{/if}
			{#if !refused}
				<section class="choices" aria-labelledby="pain-choices">
					<h3 id="pain-choices" class="heading">{PAIN_COPY.choices}</h3>
					{#if ends}
						<button
							type="button"
							class="entry end"
							onclick={() => choose({ action: 'ended_workout' })}
							data-testid="pain-end"
						>
							<span class="label">{PAIN_COPY.end.label}</span>
							<span class="detail">{PAIN_COPY.end.detail}</span>
						</button>
					{/if}
				</section>
				<Button
					variant="ghost"
					iconEnd="chevron-down"
					aria-expanded={more}
					aria-controls={more ? 'pain-details' : undefined}
					onclick={() => (more = !more)}
					data-testid="pain-details-toggle"
				>
					Add details (optional)
				</Button>
			{/if}

			{#if refused || more}
				<div class="details" id="pain-details">
					<ChoiceGroup
						legend={PAIN_COPY.area.label}
						bind:value={area}
						error={fieldError('area')}
						options={areas}
						data-testid="pain-area"
					/>
					<ChoiceGroup
						legend={PAIN_COPY.severity.label}
						variant="card"
						bind:value={severity}
						error={fieldError('severity')}
						options={severities}
						data-testid="pain-severity"
					/>
					<TextArea
						label={PAIN_COPY.note.label}
						bind:value={note}
						error={fieldError('note')}
						rows={2}
						placeholder={PAIN_COPY.note.placeholder}
						maxlength={NOTE_MAX}
						data-testid="pain-note"
					/>
				</div>
			{/if}

			{#if refused}
				<Button block icon="check" onclick={save} data-testid="pain-save">{PAIN_COPY.save}</Button>
			{/if}

			<div class="care" data-testid="pain-care">
				<p>{PAIN_COPY.professional}</p>
				<p>
					{PAIN_COPY.injuries.text}
					<a
						href={resolve('/(app)/profile/[section]', { section: 'injuries' })}
						data-testid="pain-injuries"
					>
						{PAIN_COPY.injuries.link}
					</a>
				</p>
			</div>
		</div>
	{/if}
</BottomSheet>

<style>
	/* S7 (Paper): the sentence, 32 under it the one button, 28 under that the footnote. */
	.sentence {
		margin-bottom: var(--space-8);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.footnote {
		margin-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.body,
	.choices,
	.details {
		display: grid;
		gap: var(--space-4);
	}

	/* The details' fold, its chevron turned while open. */
	.body > :global([aria-expanded]) {
		justify-self: start;
	}

	.body > :global([aria-expanded='true'] svg) {
		transform: rotate(180deg);
	}

	.choices {
		gap: var(--space-2);
	}

	.intro,
	.care p {
		line-height: var(--leading-normal);
	}

	.intro,
	.detail,
	.care {
		color: var(--color-text-secondary);
	}

	.heading {
		margin: var(--space-2) 0 0;
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-text-secondary);
	}

	.error {
		color: var(--color-danger);
		font-weight: var(--weight-medium);
	}

	.entry {
		display: grid;
		gap: var(--space-0-5);
		width: 100%;
		min-height: 56px;
		padding: var(--space-3);
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: inherit;
		text-align: start;
		cursor: pointer;
		transition:
			border-color var(--duration-fast) var(--ease-standard),
			background-color var(--duration-fast) var(--ease-standard);
	}

	.entry:active {
		background: var(--color-surface-3);
	}

	.entry:focus-visible,
	.care a:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.end {
		border-color: var(--color-border-strong);
	}

	@media (hover: hover) and (pointer: fine) {
		.entry:hover {
			border-color: var(--color-border-strong);
			background: var(--color-surface-3);
		}
	}

	.label {
		font-weight: var(--weight-semibold);
	}

	.detail {
		font-size: var(--text-sm);
	}

	.care {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border);
		font-size: var(--text-sm);
	}

	.care a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--color-accent-text);
		font-weight: var(--weight-semibold);
	}

	@media (hover: hover) and (pointer: fine) {
		.care a:hover {
			color: var(--color-accent-hover);
		}
	}
</style>
