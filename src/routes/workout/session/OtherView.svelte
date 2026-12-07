<!--
  @component
  An other session's "How was it?" (PRD §7, §8; Instrument v2, Paper F8 "A class, after", v2/13e):
  the heading, the duration's stepper (the stopwatch's minutes until changed, 60 px), the effort
  question inline (EffortRow, 1 to 10 in two rows, Leave it out), then What kind and the plan's
  metrics or the owner's own as rows (KeepRows, inline; "Add something to track" on a session of
  your own), and Save at the foot with "Add a note" under it, a sheet for the one note. The title
  is still the workout header's (v2/13f takes the header away and gives the class its live screen).
  - Every change is a draft on this device (session.draft), so a reload restores it; nothing is
    sent until Save. Save sends one other.log with every value and clears the draft
    (session-log.ts); saving again after a change sends another, which edits the one record, after
    it synced too. Its words are Save class, Save session, or Save changes once one is saved.
  - A value Save cannot send is marked at its row (and in its sheet), and the first such row takes
    the focus; a change this device could not save says so, with Retry.
  - Session options (until 13f's live screen carries its words) opens the session's quick
    actions, What happened? (SessionActionsSheet.svelte, loaded on its first intent): Something
    hurts, which ends the session, Swap to a lighter session, where Muay Thai has a lighter format
    (the type it picks sets What kind here, a draft as any change, and Save sends it), and Ask the
    coach.
  One column at every width: from 1024 px the Shell centres it at the readable width. Every control
  has hover and :focus-visible states (the primitives').
-->
<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type {
		ActiveSnapshot,
		ActiveWorkout,
		ChunkLoad
	} from '#lib/client/workout/active.svelte.ts';
	import type { OtherFields } from '#lib/domain/workout/index.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import PickRow from '#lib/ui/components/PickRow.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import KeepRows from './KeepRows.svelte';
	import {
		KIND_WORDS,
		saveActions,
		SESSION_MINUTES,
		shownValues,
		templateOf,
		unsaved,
		type SessionErrors
	} from './session-log.ts';
	import {
		AFTER_WORDS,
		KIND_CHOICES,
		noteLink,
		ownSessionLine,
		saveWords
	} from './session-words.ts';
	import type SessionActionsSheet from '../SessionActionsSheet.svelte';

	interface Props {
		snapshot: ActiveSnapshot;
		/** The page's chunk loader, for the quick actions. */
		load: ChunkLoad;
		active: ActiveWorkout;
	}

	let { snapshot, load, active }: Props = $props();
	const view = $derived(snapshot.view);
	const plan = $derived(view.kit?.kind === 'other' ? view.kit.other : null);
	const template = $derived(templateOf(view));

	// The stopwatch's minutes move on while the duration is untouched.
	let now = $state(Date.now());
	$effect(() => {
		const timer = setInterval(() => (now = Date.now()), 15_000);
		return () => clearInterval(timer);
	});

	/** What this page changed since its last Save, over the device's draft until the store has it. */
	let changed = $state.raw<Partial<OtherFields>>({});
	const values = $derived<OtherFields>({ ...shownValues(view, now), ...changed });
	const dirty = $derived(unsaved(view, values));
	let errors = $state.raw<SessionErrors>({});

	/** The draft, kept on this device; a page opened before the store connects keeps it on arrival. */
	function persist() {
		if (Object.keys(changed).length === 0) return;
		const draft = { ...view.device.session, ...changed };
		active.store?.dispatch({ type: 'session.draft', workoutId: view.workout.id, draft });
	}
	$effect(() => {
		if (active.store) untrack(persist);
	});

	function edit(change: Partial<OtherFields>) {
		changed = { ...changed, ...change };
		const cleared = { ...errors };
		for (const key of Object.keys(change)) delete cleared[key];
		if (change.metrics)
			for (const key of Object.keys(cleared)) {
				if (key.startsWith('metric:')) delete cleared[key];
			}
		errors = cleared;
		persist();
	}

	let main: HTMLElement | undefined = $state();

	async function save() {
		const result = saveActions(view, values, new Date().toISOString());
		if (!result.ok) {
			errors = result.errors;
			// The first value Save refused: its field, or the row that opens it.
			await tick();
			main?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		active.store?.dispatch(...result.actions);
		changed = {};
		errors = {};
	}

	const retry = async () => {
		for (const { id } of snapshot.notSaved) await active.store?.retry(id);
	};

	const status = $derived(
		!view.other
			? 'Not saved yet'
			: dirty
				? 'Changes not saved'
				: view.other.pending
					? 'Saved on this device'
					: 'Saved'
	);

	// The note: its sheet edits a copy, and Save note sets the value (a draft, as any change).
	let noting = $state(false);
	let noteDraft = $state('');
	function openNote(event: MouseEvent) {
		(event.currentTarget as HTMLElement).focus();
		noteDraft = values.notes ?? '';
		noting = true;
	}
	function saveNote() {
		edit({ notes: noteDraft });
		noting = false;
	}

	// The page's title is the screen's while it shows. Not a <title> element: Svelte never puts a
	// page's title back, so finishing through the header would leave this one in the tab.
	$effect(() => {
		const before = document.title;
		const mine = `${AFTER_WORDS.title} · Session · Performance Coach`;
		document.title = mine;
		return () => {
			// Whatever took the screen's place may have set its own title already.
			if (document.title === mine) document.title = before;
		};
	});

	// The quick actions: fetched on the row's first intent, opened on each tap.
	let Actions = $state.raw<typeof SessionActionsSheet | null>(null);
	let acting = $state.raw<object | null>(null);
	function prefetchActions() {
		void load(() => import('../SessionActionsSheet.svelte')).then((module) => {
			if (module) Actions = module.default;
		});
	}
	function openActions(event: MouseEvent) {
		(event.currentTarget as HTMLElement).focus();
		prefetchActions();
		acting = {};
	}
</script>

<section
	class="main"
	aria-labelledby="session-after-title"
	bind:this={main}
	data-testid="session-after"
>
	<div class="entry" data-testid="session-entry">
		<div class="head">
			<h2 id="session-after-title" class="title">{AFTER_WORDS.title}</h2>
			{#if plan && view.workout.plannedSessionId}
				<p class="line" data-testid="session-plan">
					{[
						KIND_WORDS[plan.kind],
						`${plan.durationMinutes} min`,
						plan.targetRpe !== null && `RPE ${plan.targetRpe}`
					]
						.filter(Boolean)
						.join(' · ')}
				</p>
			{:else}
				<p class="line" data-testid="session-line">
					{ownSessionLine(view.workout.startedAt, now)}
				</p>
			{/if}
		</div>
		<div class="duration">
			<NumberStepper
				label="Duration"
				size="lg"
				value={values.durationMinutes}
				min={SESSION_MINUTES[0]}
				max={SESSION_MINUTES[1]}
				step={1}
				bigStep={5}
				chars={3}
				unit="min"
				error={errors.durationMinutes}
				onchange={(durationMinutes) => edit({ durationMinutes })}
				ondraft={(durationMinutes) => durationMinutes !== null && edit({ durationMinutes })}
				data-testid="session-duration"
			/>
		</div>
		<div class="effort">
			<EffortRow
				scale="ten"
				clearable
				legend={AFTER_WORDS.effort}
				value={values.rpe}
				error={errors.rpe}
				onpick={(rpe) => edit({ rpe })}
				onclear={() => edit({ rpe: null })}
			/>
		</div>
		<div class="rows">
			<PickRow
				label="What kind"
				options={KIND_CHOICES}
				bind:value={() => values.kind, (kind) => kind !== null && edit({ kind })}
				error={errors.kind}
				data-testid="session-kind"
			/>
			<KeepRows
				metrics={values.metrics}
				{template}
				{errors}
				onchange={(metrics) => edit({ metrics })}
			/>
			<ListRow
				title="Session options"
				aria-haspopup="dialog"
				onpointerdown={prefetchActions}
				onclick={openActions}
				data-testid="session-actions"
			/>
		</div>
		<div class="room"></div>
	</div>

	<div class="save" data-testid="session-save">
		{#if snapshot.notSaved.length > 0}
			<Notice tone="danger" title="Not saved on this device" data-testid="not-saved">
				This browser couldn't save it.
				<Button size="sm" variant="secondary" icon="refresh" onclick={retry}>Try again</Button>
			</Notice>
		{/if}
		<p class="status" role="status" data-testid="session-status">{status}</p>
		<Button
			size="lg"
			block
			disabled={!active.store || !dirty}
			onclick={save}
			data-testid="save-session"
		>
			{view.other ? 'Save changes' : saveWords(values.kind)}
		</Button>
		<button
			type="button"
			class="link"
			aria-haspopup="dialog"
			onclick={openNote}
			data-testid="session-note">{noteLink(values.notes)}</button
		>
	</div>
	<BottomSheet bind:open={noting} title={AFTER_WORDS.noteTitle} data-testid="session-note-sheet">
		<TextArea
			label="Note"
			maxlength={500}
			error={errors.notes}
			bind:value={noteDraft}
			data-testid="session-notes"
		/>
		{#snippet footer()}
			<Button size="lg" block onclick={saveNote} data-testid="save-note">Save note</Button>
		{/snippet}
	</BottomSheet>
</section>

{#if Actions && acting && active.store}
	<Actions
		{view}
		request={acting}
		store={active.store}
		{load}
		skipTo={null}
		minutesLeft={null}
		sessionKind={values.kind}
		onlighter={(kind) => edit({ kind })}
		onfinish={() => (active.finishing = true)}
	/>
{/if}

<style>
	.main {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.entry {
		display: flex;
		flex: 1;
		flex-direction: column;
	}

	/* Paper F8: the statement 32/38 in Hubot, 28 above the duration; the plan's line (kept until
	   13f's live screen has its hint) quiet under it. */
	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.title {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.line {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.duration {
		padding-top: var(--space-7);
	}

	/* The scale's legend 17/26 with 16 under it; 24 under the scale, then the rows' hairline. */
	.effort {
		padding-top: var(--space-8);
		padding-bottom: var(--space-6);
	}

	.rows {
		display: grid;
		border-top: 1px solid var(--color-hairline);
	}

	.room {
		flex: 1;
		min-height: var(--space-8);
	}

	/* Save stays in the thumb zone, stuck to the screen's foot above the home indicator; the rows
	   scroll under it. */
	.save {
		position: sticky;
		bottom: 0;
		z-index: var(--z-sticky);
		display: grid;
		gap: var(--space-2);
		margin: auto calc(-1 * max(var(--gutter), var(--safe-right)))
			calc(-1 * (var(--space-8) + var(--safe-bottom)))
			calc(-1 * max(var(--gutter), var(--safe-left)));
		padding: var(--space-5) max(var(--gutter), var(--safe-right))
			calc(var(--space-5) + var(--safe-bottom)) max(var(--gutter), var(--safe-left));
		background: var(--color-canvas);
	}

	.status {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: center;
	}

	/* The one link under Save, centred: its box the 44 px target. */
	.link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		justify-self: center;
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

	@media (width >= 64rem) {
		.save {
			position: static;
			margin: 0;
			padding: var(--space-5) 0 0;
			background: none;
		}
	}
</style>
