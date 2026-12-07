<!--
  @component
  The sync sheet (v2/12c; the brief's failed-sync recovery): one sheet, opened from the sync word
  (or the pill) and loaded only then. Which sheet it is follows the outbox (sheetKind,
  sync-sheet-words.ts) and is read again on every change:
  - A change that did not save: what it is and why, in one sentence, then plain rows, for the
    oldest parked change (the rest follow one at a time; the title counts them all):
    - Fix it, from the registry by type (fix/registry.ts): the set editor with the refused values,
      a family's own editor (loaded then), or a one-tap rewrite that reads its own label. The
      corrected change is checked with the schemas (loaded on demand), then re-queued under its id,
      in its place. 'Deleted on another device' offers Discard only.
    - Try again, for a change parked after the cap: queued again, its count cleared.
    - Discard it, which asks once in the same sheet ('Discard 3 changes?'): the change and every
      later one that depends on it. A start that kept failing may have reached the server, so its
      Discard keeps it and ends the workout as abandoned: only the changes logged in it go, and the
      start and its abandon wait to sync, however often it gets stuck. A toast says so when the
      store refuses it, because it would bring a workout back into progress beside the one in
      progress. The finish or abandon of a workout a sign-out stripped from this device (the
      store's heldEnds) offers no Discard: the server holds it in progress, so it waits for the
      server, and a line says so. Nothing re-sends a parked one by itself, so it offers Try again,
      refused too: the same change through Fix, at the time now when the server named its time
      (sentAgain). Discard of a change it depends on leaves it queued.
  - Kept on this device: a plain list of what waits, nothing to do.
  - Saved: the sheet was open as the last change went.
  - Sign in to sync (after a 401) and Add a passkey to sync (a recovery session): a sentence and
    one filled button. The signed-out sheet shows no change and no name; nothing is deleted.
  It re-reads the outbox whenever the store reports a change, so an answer shows at once.
-->
<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import { STUCK_AFTER } from '#lib/client/workout/outbox-rules.ts';
	import type { OutboxEntry, OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
	import { ActiveWorkoutError } from '#lib/client/workout/store.ts';
	import { DEFAULT_LOAD_INCREMENT } from '#lib/domain/units.ts';
	import {
		changeRow,
		problemSentence,
		type DescribeContext
	} from '#lib/domain/workout/describe.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import { SYNC_CODE_LABEL } from '#lib/domain/workout/index.ts';
	import type { LoggedSet, Mutation, WorkoutView } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { fixableFields } from '#lib/ui/workout/set-input.ts';
	import {
		attentionLine,
		attentionNote,
		attentionTitle,
		beforeOf,
		confirmLine,
		confirmRows,
		confirmTitle,
		discardCount,
		keptLine,
		sheetKind,
		saveToast,
		SHEET_WORDS,
		signedOutLine
	} from '#lib/ui/workout/sync-sheet-words.ts';
	import { fixFor, type FixEntry } from './fix/registry.ts';
	import { discardOffer, sentAgain } from './fix/workout.ts';
	import SetEditSheet from './SetEditSheet.svelte';
	import { createSettle, followsTap, type SettleMode } from './settle.ts';
	import type { SyncSheetStore } from './sync-store.ts';

	interface Props {
		open: boolean;
		store: SyncSheetStore;
		/** The workout shown, for the names in the words; null when there is none. */
		view: WorkoutView | null;
		status: OutboxStatus | null;
	}

	let { open = $bindable(), store, view, status }: Props = $props();

	let entries = $state.raw<OutboxEntry[]>([]);
	/** The ends kept for the server (the store's heldEnds): no Discard for them. */
	let held = $state.raw<ReadonlySet<number>>(new Set());
	/** The outbox has been read once: until then the sheet says only what the status does. */
	let loaded = $state(false);
	let now = $state(Date.now());
	let fixes = $state.raw<Partial<Record<string, FixEntry>>>({});
	/** The entry whose Discard is being confirmed. */
	let confirming = $state<number | null>(null);
	/** A fix the schemas refused here, by seq. */
	let notes = $state.raw<Partial<Record<number, string>>>({});
	/** An answer is on its way: a second tap waits for it. */
	let working = $state(false);
	let list: HTMLDivElement | undefined = $state();

	/**
	 * The rows take no touch for a double tap's interval after a tap draws new ones (settle.ts): the
	 * second click of a double tap on Discard it would land on the red row drawn in its place, or
	 * on the next change's first row once an answer has gone, and discard or rewrite what nobody
	 * chose. Pointer only: focus and keys are never held back.
	 */
	let settling = $state<SettleMode | null>(null);
	const settle = createSettle((mode) => (settling = mode));
	/** When the last pointerdown came (performance.now()); nothing is drawn from it. */
	let lastPointerDown: number | null = null;
	const drawn = () => {
		if (followsTap(lastPointerDown, performance.now())) settle.start();
	};

	interface Editing {
		seq: number;
		m: Extract<Mutation, { type: 'set.log' | 'set.skip' | 'set.edit' }>;
		setIndex: number;
		exerciseId: string;
		position: number;
		values: LoggedSet;
		problem: string;
		/** The fields the refusal names that the editor can fix (`fixableFields`); none shows them all. */
		fields: string[];
	}
	let editing = $state.raw<Editing | null>(null);
	let editorOpen = $state(false);
	/** A family's own editor, open on a refused change. */
	let custom = $state.raw<{
		seq: number;
		m: Mutation;
		problem: string;
		errors: FieldErrors;
		Editor: Awaited<ReturnType<Extract<FixEntry, { kind: 'editor' }>['editor']>>['default'];
	} | null>(null);

	async function read() {
		try {
			[entries, held] = await Promise.all([store.outbox(), store.heldEnds()]);
			now = Date.now();
			for (const { parked, envelope } of entries) {
				if (parked && !fixes[envelope.type]) {
					fixes = { ...fixes, [envelope.type]: await fixFor(envelope.type) };
				}
			}
		} catch {
			// Closed (sign-out), or a family module gone after a deploy: Discard still works.
		}
		loaded = true;
	}

	/** This sheet has gone: a late answer must not act on the page the owner has moved to. */
	let gone = false;
	onMount(() => {
		void read();
		const stop = store.onChange(() => void read());
		return () => {
			gone = true;
			settle.stop();
			stop();
		};
	});
	// Leaving the page closes the sheet: it shows this workout's changes.
	beforeNavigate(() => {
		open = false;
	});

	const setById = (id: string) =>
		view?.slots.flatMap((slot) => slot.sets).find((set) => set.id === id);
	const context: DescribeContext = {
		exerciseName: (id) => view?.exercises[id]?.name,
		set: setById
	};

	const kind = $derived(sheetKind(status, entries));
	/** Signed out and a recovery session say all they have to from the status alone. */
	const settled = $derived(loaded || kind === 'signed-out' || kind === 'passkey');
	const parked = $derived(entries.filter((e) => e.parked).sort((a, b) => a.seq - b.seq));
	/** The oldest parked change: the sheet shows it, and the others follow one at a time. */
	const shown = $derived(parked[0]);
	const offer = $derived(shown ? discardOffer(entries, shown.seq, held) : null);
	const how = $derived(shown ? fixes[shown.envelope.type] : undefined);
	/** How many go with Discard: this one and what depends on it; an abandon is one question. */
	const n = $derived(offer ? discardCount(offer) : 1);
	const asking = $derived(!!shown && !!offer && offer.kind !== 'held' && confirming === shown.seq);
	const triesOf = (e: OutboxEntry) =>
		e.failingSince !== null && now - e.failingSince >= STUCK_AFTER.ms ? null : e.attempts;
	/** The editors' line: the sentence, which ends in a full stop (they say 'Not sent. {problem}'). */
	const problemOf = (e: OutboxEntry) => problemSentence(e.parked!, triesOf(e));

	/** The shown change as one sentence, or, asked about Discard, the question. */
	const sentence = $derived.by(() => {
		if (!shown || !offer) return '';
		if (asking) return `${confirmTitle(n)} ${confirmLine(offer, how?.discard)}`;
		const row = changeRow(shown.envelope, context, beforeOf(entries, shown.seq));
		return attentionLine(row, problemSentence(shown.parked!, triesOf(shown)));
	});

	const words = $derived.by((): { title: string; description?: string } => {
		if (!settled) {
			if (status?.state === 'attention') return { title: attentionTitle(status.count) };
			return { title: !status || status.state === 'synced' ? SHEET_WORDS.saved : SHEET_WORDS.kept };
		}
		switch (kind) {
			case 'signed-out':
				return {
					title: SHEET_WORDS.signIn.title,
					description: signedOutLine(status?.state === 'signed-out' ? status.waiting : 0)
				};
			case 'passkey':
				return { title: SHEET_WORDS.passkey.title, description: SHEET_WORDS.passkey.line };
			case 'attention':
				return asking && offer
					? { title: confirmTitle(n), description: confirmLine(offer, how?.discard) }
					: { title: attentionTitle(parked.length), description: sentence };
			case 'kept':
				return { title: SHEET_WORDS.kept, description: keptLine(status, entries.length) };
			case 'saved':
				return { title: SHEET_WORDS.saved, description: SHEET_WORDS.savedLine };
		}
	});

	const rows = $derived(confirmRows(n));
	const note = $derived(shown && !asking ? attentionNote(entries, shown.seq) : null);
	const deleted = $derived(shown?.parked?.message === SYNC_CODE_LABEL.deleted);
	const showFix = $derived(
		!!shown &&
			!!how &&
			how.kind !== 'discard-only' &&
			!deleted &&
			shown.parked?.reason === 'refused'
	);

	/**
	 * Focus on the first row left, else on the sheet (Kept, Saved). An editor's Save answers while
	 * that editor is still closing, modal over this sheet: the focus call does nothing then, so it
	 * is made again each frame until it lands inside the sheet (focus-return.ts).
	 */
	async function refocus() {
		await tick();
		if (gone) return;
		const inside = list?.closest<HTMLElement>('.sheet');
		const target = list?.querySelector<HTMLElement>('.rows button') ?? inside;
		if (!target || !inside) return;
		returnFocus(target, () => open && !gone && !inside.contains(document.activeElement));
	}

	/**
	 * Runs an answer and reads the outbox again, then puts focus on what is left. The sheet stays
	 * busy until then (its rows inert, the question still drawn), so nothing taps a row of a change
	 * that is going away. `run` returns false when it did nothing (a fix the schemas refused), and
	 * the outbox is then not read again. It says why it did not run: the sheet has gone, another
	 * answer is still on its way (a second press of the same one: nothing to say), or the store
	 * refused it (the page shows why; the toast is the caller's, as a Save's).
	 */
	async function act(
		run: () => Promise<void | false>
	): Promise<'done' | 'busy' | 'gone' | 'failed'> {
		if (gone) return 'gone';
		if (working) return 'busy';
		// Inert rows drop the focus of the one just pressed to the body: it moves to the sheet first,
		// the element refocus() falls back to, so it stays inside the modal.
		if (list?.contains(document.activeElement)) {
			list.closest<HTMLElement>('.sheet')?.focus({ preventScroll: true });
		}
		working = true;
		try {
			if ((await run()) !== false) await read();
		} catch (error) {
			// Discard refused: it would bring a workout back into progress beside the one in progress.
			// The sheet closes first: under its modal the toast is dimmed and never announced.
			if (error instanceof ActiveWorkoutError) {
				open = false;
				toast.show('Finish or end the workout in progress first.', { tone: 'danger' });
				return 'done';
			}
			// Otherwise the store closed: the page shows why.
			return 'failed';
		} finally {
			if (!gone) drawn();
			confirming = null;
			working = false;
		}
		if (open && !gone) await refocus();
		return 'done';
	}

	/** Discard it: asked once, in place, with the safe choice focused. */
	async function ask(seq: number) {
		if (!open || working) return;
		drawn();
		confirming = seq;
		await tick();
		list?.querySelector<HTMLElement>('[data-testid="keep-change"]')?.focus();
	}

	async function keep() {
		if (!open || working) return;
		drawn();
		confirming = null;
		await tick();
		list?.querySelector<HTMLElement>('[data-testid="discard-change"]')?.focus();
	}

	/** Closed: nothing is being asked, and focus is not left on nothing. */
	function closed() {
		confirming = null;
		// Focus still on the closed dialog's own sheet is nowhere (the page cannot reach it).
		const at = document.activeElement;
		if (at && at !== document.body && !at.closest('dialog:not([open])')) return;
		// The word is a button still: the sheet's own return puts the focus back on it.
		if (document.querySelector('button[data-testid="sync-pill"]')) return;
		document.querySelector<HTMLElement>('main#main')?.focus({ preventScroll: true });
	}

	const EMPTY: LoggedSet = {
		reps: null,
		seconds: null,
		metres: null,
		weight: null,
		assistance: null,
		unit: 'kg',
		rpe: null,
		missedReps: 0,
		isWarmup: false,
		isExtra: false
	};

	function fix(entry: OutboxEntry, how: FixEntry, event: MouseEvent) {
		if (!open || working) return;
		// Safari never focuses a tapped row: the editor returns focus to what has it.
		(event.currentTarget as HTMLElement).focus();
		const m = entry.envelope;
		if (how.kind === 'rewrite') return act(() => store.fix(entry.seq, how.rewrite(m)));
		if (how.kind === 'editor') {
			const { seq } = entry;
			const problem = problemOf(entry);
			const errors = entry.parked?.errors ?? {};
			// A chunk gone after a deploy leaves Discard, which always works.
			return how.editor().then(
				({ default: Editor }) => {
					if (!open || gone) return;
					editing = null;
					custom = { seq, m, problem, errors, Editor };
					editorOpen = true;
				},
				() => {}
			);
		}
		if (m.type !== 'set.log' && m.type !== 'set.skip' && m.type !== 'set.edit') return;
		const set = m.type === 'set.edit' ? setById(m.entityId) : m.payload;
		custom = null;
		editing = {
			seq: entry.seq,
			m,
			setIndex: set?.setIndex ?? 1,
			exerciseId: set?.exerciseId ?? '',
			position: set?.position ?? 0,
			values:
				m.type === 'set.skip' ? { ...EMPTY, unit: m.payload.unit } : { ...EMPTY, ...m.payload },
			problem: problemOf(entry),
			fields: fixableFields(Object.keys(entry.parked?.errors ?? {}))
		};
		editorOpen = true;
	}

	/** The corrected set, checked here first: the schemas load now, never before. */
	async function save(values: LoggedSet) {
		if (!editing) return;
		const { seq, m } = editing;
		const next = (
			m.type === 'set.log'
				? { ...m, payload: { ...m.payload, ...values } }
				: { ...m, payload: values }
		) as Mutation;
		await requeue(seq, next);
	}

	/**
	 * A corrected change, checked here first (the schemas load now, never before), re-queued; then
	 * `then`, a change it brings (a segment's new totals), queued after every older one. The sheet
	 * is busy from the press, so a second press of the same Save waits for the first and says
	 * nothing: it is told only when this one did not happen.
	 */
	async function requeue(seq: number, next: Mutation, then?: Mutation) {
		let lost = false;
		/** The fix reached the store: whatever follows, the owner's Save was kept. */
		let wrote = false;
		/** The totals the fix brings were not written, though the fix was. */
		let totalsLost = false;
		const answer = await act(async () => {
			try {
				const [{ validate }, { envelopeSchema }] = await Promise.all([
					import('#lib/domain/validation.ts'),
					import('#lib/domain/workout/schemas.ts')
				]);
				const checked = validate(envelopeSchema, next);
				if (!checked.ok) {
					const why = problemSentence(
						{ reason: 'refused', errors: checked.errors, message: '' },
						0
					);
					notes = { ...notes, [seq]: why };
					return false;
				}
			} catch {
				// The schemas' chunk is gone after a deploy: the server checks it anyway.
			}
			// A Save the owner pressed goes through even once the sheet is closed; it is dropped, aloud,
			// only when the sheet is gone.
			if (gone) {
				lost = true;
				return false;
			}
			notes = { ...notes, [seq]: undefined };
			await store.fix(seq, next);
			// The change is re-queued: a store that closes after this one did not lose the Save.
			wrote = true;
			if (then) {
				try {
					await store.dispatch(then).saved;
				} catch (error) {
					totalsLost = true;
					throw error;
				}
			}
		});
		if (answer === 'busy') return;
		if (answer === 'failed') open = false;
		const line = saveToast({ answer, lost, wrote, totalsLost });
		if (line) toast.show(line, { tone: 'danger' });
	}

	const exerciseOf = (id: string) => view?.exercises[id];
</script>

{#snippet plain()}{/snippet}

<svelte:window onpointerdown={() => (lastPointerDown = performance.now())} />

<!-- One parked change: its rows (what the sheet offers for it), or the question about Discard. -->
{#snippet attention(entry: OutboxEntry, lead?: string)}
	<div class="attention" data-testid="sync-issue">
		{#if lead}<p class="line">{lead}</p>{/if}
		<!-- Empty until asked, then filled: a dialog's title and description are not read again when
		     they change under a focus already inside it, so the question is said here. -->
		<p class="visually-hidden" role="alert" data-testid="sync-question">{asking ? sentence : ''}</p>
		{#if notes[entry.seq] && !asking}
			<p class="invalid" role="alert">{SHEET_WORDS.stillInvalid(notes[entry.seq]!)}</p>
		{/if}
		<div
			class="rows"
			class:settling={settling === 'pointer'}
			inert={working || undefined}
			aria-busy={working}
		>
			{#if asking}
				<ListRow
					danger
					title={rows.discard}
					onclick={() => act(() => store.discard(entry.seq))}
					data-testid="confirm-discard"
				/>
				<ListRow title={rows.keep} trailing={plain} onclick={keep} data-testid="keep-change" />
			{:else}
				{#if showFix && how}
					{#if how.kind === 'rewrite'}
						<ListRow
							title={how.label}
							trailing={plain}
							onclick={(event) => fix(entry, how, event)}
							data-testid="fix-change"
						/>
					{:else}
						<ListRow
							title={SHEET_WORDS.fix}
							aria-haspopup="dialog"
							onclick={(event) => fix(entry, how, event)}
							data-testid="fix-change"
						/>
					{/if}
				{/if}
				{#if entry.parked?.reason === 'stuck'}
					<ListRow
						title={SHEET_WORDS.tryAgain}
						trailing={plain}
						onclick={() => act(() => store.tryAgain(entry.seq))}
						data-testid="try-again"
					/>
				{:else if offer?.kind === 'held' && offer.resend}
					<ListRow
						title={SHEET_WORDS.tryAgain}
						trailing={plain}
						onclick={() =>
							requeue(entry.seq, sentAgain(entry.envelope, entry.parked!.errors, new Date()))}
						data-testid="try-again"
					/>
				{/if}
				{#if offer && offer.kind !== 'held'}
					<ListRow
						title={SHEET_WORDS.discard}
						trailing={plain}
						onclick={() => ask(entry.seq)}
						data-testid="discard-change"
					/>
				{/if}
			{/if}
		</div>
		{#if offer?.kind === 'held' && !asking}
			<p class="note" data-testid="held-end">{offer.words}</p>
		{/if}
		{#if note}
			<p class="note" data-testid="sync-more">{note}</p>
		{/if}
	</div>
{/snippet}

<BottomSheet
	bind:open
	title={words.title}
	description={words.description}
	onclosed={closed}
	data-testid="sync-sheet"
>
	<div bind:this={list}>
		<!-- Until the outbox is read, the status's words stand alone. -->
		{#if settled}
			{#if kind === 'signed-out'}
				{@const next = encodeURIComponent(location.pathname)}
				<div class="cta">
					<Button size="lg" block href={`${resolve('/')}?next=${next}`} data-testid="sync-sign-in"
						>{SHEET_WORDS.signIn.action}</Button
					>
				</div>
			{:else if kind === 'passkey'}
				<div class="cta">
					<Button size="lg" block href={resolve('/recover/passkey')} data-testid="add-passkey"
						>{SHEET_WORDS.passkey.action}</Button
					>
				</div>
				{#if shown}
					<div class="parked">
						{@render attention(shown, sentence)}
					</div>
				{/if}
			{:else if kind === 'attention' && shown}
				{@render attention(shown)}
			{:else if kind === 'kept'}
				<ul class="rows">
					{#each entries as entry (entry.seq)}
						{@const row = changeRow(entry.envelope, context, beforeOf(entries, entry.seq))}
						<li>
							<ListRow
								static
								muted
								title={row.label}
								value={row.value ?? undefined}
								data-testid="sync-pending"
							/>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</BottomSheet>

{#if custom}
	{@const { Editor, seq, m, problem, errors } = custom}
	{#key seq}
		<Editor
			bind:open={editorOpen}
			{m}
			{problem}
			{errors}
			{view}
			onsave={(next, then) => requeue(seq, next, then)}
		/>
	{/key}
{/if}

{#if editing}
	{@const exercise = exerciseOf(editing.exerciseId)}
	{@const slot = view?.slots.find((s) => s.position === editing!.position)}
	<SetEditSheet
		bind:open={editorOpen}
		editKey={String(editing.seq)}
		setIndex={editing.setIndex}
		exercise={{
			name: exercise?.name ?? 'Exercise',
			measure: exercise?.measure ?? 'reps',
			loadType: exercise?.loadType ?? 'external'
		}}
		values={editing.values}
		skipped={editing.m.type === 'set.skip'}
		increment={slot?.kit?.exercise.increment ?? DEFAULT_LOAD_INCREMENT[editing.values.unit]}
		fix={editing.problem}
		fixFields={editing.fields}
		onsave={save}
		ondelete={() => act(() => store.discard(editing!.seq))}
	/>
{/if}

<style>
	/* The rows sit apart from the notes: a row drops its hairline when it is its parent's last
	   child, and a note after it in the same parent would keep one under the last row. */
	.rows {
		margin: calc(var(--space-3) - var(--space-4)) 0 0;
		padding: 0;
		list-style: none;
	}

	/* A fresh tap's window (settle.ts): no pointer reaches the rows; a key or a focus move still does. */
	.rows.settling {
		pointer-events: none;
	}

	.line,
	.invalid,
	.note {
		font: var(--type-secondary);
	}

	.line {
		color: var(--color-text-secondary);
	}

	.invalid {
		margin-bottom: var(--space-3);
		color: var(--color-danger);
	}

	.note {
		margin-top: var(--space-5);
		color: var(--color-text-tertiary);
	}

	/* The one filled button: 28 under the sentence (the body's 16 and these 12). */
	.cta {
		margin-top: var(--space-3);
	}

	/* A change parked before a recovery sign-in keeps its rows, 28 under the button. */
	.parked {
		margin-top: var(--space-7);
	}
</style>
