<!--
  @component
  Change (Instrument v2, v2/08a2): the one menu every edit of a session opens from, a
  BottomSheet of plain rows (from 1024 px the right-hand panel, `desktop="panel"`). Its steps:
  - `change`: Move it to another day, Make it shorter or easier (a run or a class), Change one
    exercise (a strength session: opens `pick`), Skip it this week, and Not sure? Ask the coach;
  - `pick`: the session's exercises, each opening `exercise`;
  - `exercise`: the exercise's summary and detail lines, then Change the weight, sets or reps
    (Adjust) and Swap it for another lift (Swap), each while the session can change. The page
    opens it from an exercise's row (v2/08a3), on a session that cannot change too: read-only.
  An edit opens over the menu: EditSheetHost, which this file imports, holds it, so the page holds
  no sheet code. The row that asked is the edit's trigger, so closing the edit returns focus to
  that row inside the still-open menu. Saving closes the edit and then the menu. The page's
  `?edit=` arrival passes `asked`: once the menu is open, that edit opens over it from its row, if
  the menu offers it there. `/design` shows it as a `specimen`, whose edit rows open nothing.
-->
<script module lang="ts">
	import type { ChangeWords, EditTarget, SessionExerciseView, SwapOptions } from './session-words';

	/** The menu's steps: the session's changes, the exercise pick, and one exercise. */
	export type MenuStep = 'change' | 'pick' | 'exercise';

	/** What the menu reads: a session that can change, with its exercises and what Swap offers. */
	export interface ChangeTarget extends EditTarget {
		change: ChangeWords | null;
		exercises: SessionExerciseView[];
		/** Streamed: what Swap offers for each exercise, or null if it could not be read. */
		swaps: Promise<SwapOptions | null> | null;
	}
</script>

<script lang="ts">
	import { onMount, tick } from 'svelte';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Button from '../components/Button.svelte';
	import ListRow from '../components/ListRow.svelte';
	import type { SwapTarget } from './session-words';
	import EditSheetHost, { type EditKind } from './EditSheetHost.svelte';

	interface Props {
		open?: boolean;
		/** The step shown; the page sets it before opening, and a step change moves it. */
		step?: MenuStep;
		/** The exercise the exercise step is about (its lineage). */
		about?: string | null;
		session: ChangeTarget;
		/** An edit to open over the menu once it is open: an arrival's `?edit=`. */
		asked?: EditKind | null;
		/**
		 * A specimen (`/design` → Plan): every row is drawn, but a row that opens an edit opens
		 * nothing, since that page has no edit actions to post to.
		 */
		specimen?: boolean;
		/** Closed, by its ×, Escape, the backdrop, a swipe, or a save: the page's cleanup. */
		onclose?: () => void;
	}

	let {
		open = $bindable(false),
		step = $bindable('change'),
		about = $bindable(null),
		session,
		asked = null,
		specimen = false,
		onclose
	}: Props = $props();

	const exercise = $derived(session.exercises.find((e) => e.lineage === about));
	/** The menu's edits are offered while the session can change, and only then. */
	const canChange = $derived(!!session.edits && !session.edits.locked && !!session.change);
	/** Adjust steps a run or a class as a whole; a strength session steps each exercise. */
	const adjustsSession = $derived(!!session.adjust && session.adjust.kind !== 'strength');
	const strength = $derived(session.adjust?.kind === 'strength');
	/** A strength session's exercises: the pick row, and each exercise's own Change. */
	const perExercise = $derived(session.exercises.length > 0 && (strength || !!session.swaps));

	const title = $derived(
		step === 'pick'
			? 'Which exercise?'
			: step === 'exercise'
				? (exercise?.name ?? session.title)
				: (session.change?.title ?? session.title)
	);

	/** Swap's alternatives, as they stream: undefined while they stream, null if they failed. */
	let swaps = $state.raw<SwapOptions | null | undefined>();
	$effect(() => {
		const streamed = session.swaps;
		swaps = undefined;
		if (!streamed) return;
		let current = true;
		streamed.then((options) => current && (swaps = options));
		return () => (current = false);
	});

	/** The row that asked for an edit: the edit's focus returns to it when it closes. */
	let opener = $state.raw<HTMLElement | undefined>();
	/** The edit open over the menu, and the exercise an edit of one (Swap, Adjust) is about. */
	let edit = $state<EditKind>('move');
	let editAbout = $state<string | null>(null);
	let editing = $state(false);

	const editTarget = $derived.by((): SwapTarget | undefined => {
		const found = session.exercises.find((e) => e.lineage === editAbout);
		if (!found) return undefined;
		// Swap's alternatives, as they stream; Adjust needs none.
		let choices: SwapTarget['choices'] = undefined;
		if (edit === 'swap') choices = swaps ? (swaps[found.lineage] ?? null) : swaps;
		return { lineage: found.lineage, name: found.name, choices };
	});

	/** Whether the menu offers `kind`, on `lineage` for an edit of one exercise. */
	function offers(kind: EditKind, lineage: string | null): boolean {
		if (!canChange) return false;
		if (kind === 'move' || kind === 'skip') return true;
		const found = session.exercises.find((e) => e.lineage === lineage);
		if (kind === 'adjust') return lineage ? strength && !!found : adjustsSession;
		return !!session.swaps && !!found;
	}

	function openEdit(next: EditKind, lineage: string | null, row: HTMLElement | undefined) {
		if (specimen) return;
		edit = next;
		editAbout = lineage;
		opener = row;
		editing = true;
	}

	/** Move's 'Skip this session', when no day is left: its sheet gives way to Skip's. */
	function skipInstead() {
		editing = false;
		openEdit('skip', null, opener);
	}

	function close() {
		open = false;
		onclose?.();
	}

	/** The menu opened on a session that could change (plain: only the effect below reads it). */
	let changing = false;

	// A menu opened while the session could change closes once it stops (saved, skipped
	// elsewhere), as the edit's own sheet closes. A session that cannot change opens only an
	// exercise's step (done, passed, skipped, an older version), read-only, and it stays open:
	// its words, with no edit rows.
	$effect(() => {
		if (!open) {
			changing = false;
		} else if (canChange) {
			changing = true;
		} else if (changing || step !== 'exercise') {
			close();
		}
	});

	let anchor: HTMLElement | undefined;

	/** A step change keeps the sheet and its position: focus moves to the sheet, so its title is read. */
	function focusSheet() {
		void tick().then(() => anchor?.closest<HTMLElement>('.sheet')?.focus());
	}

	function toPick() {
		step = 'pick';
		focusSheet();
	}

	function toExercise(lineage: string) {
		about = lineage;
		step = 'exercise';
		focusSheet();
	}

	const rowOf = (event: MouseEvent) => event.currentTarget as HTMLElement;

	/** The menu's row for an edit (its `data-testid`): of one exercise, or of the session. */
	const rowFor = (kind: EditKind, lineage: string | null) =>
		kind === 'swap' || (kind === 'adjust' && lineage) ? `${kind}-exercise` : `${kind}-session`;

	// An arrival's edit (`?edit=`) opens over the menu once the menu is open (BottomSheet's effect
	// has run), so the edit's sheet is the one on top, and only if the menu offers it. Its row is
	// the edit's opener, as a tap on it would be: focused first, so closing the edit hands the focus
	// back to it.
	onMount(() => {
		if (!asked) return;
		const kind = asked;
		const lineage = kind === 'adjust' || kind === 'swap' ? about : null;
		void tick().then(() => {
			if (!open || !offers(kind, lineage)) return;
			const row =
				anchor?.querySelector<HTMLElement>(`[data-testid="${rowFor(kind, lineage)}"]`) ?? undefined;
			row?.focus({ preventScroll: true });
			openEdit(kind, lineage, row);
		});
	});
</script>

<BottomSheet bind:open {title} desktop="panel" onclose={close} data-testid="change-sheet">
	<div class="steps" bind:this={anchor}>
		{#if step === 'pick'}
			<ul class="rows" role="list">
				{#each session.exercises as row (row.lineage)}
					<li>
						<ListRow
							title={row.name}
							value={row.line.sets}
							onclick={() => toExercise(row.lineage)}
							data-testid="pick-row"
						/>
					</li>
				{/each}
			</ul>
		{:else if step === 'exercise'}
			{#if exercise}
				<div class="exercise">
					<p class="summary">{exercise.summary}</p>
					{#each exercise.detail as line, i (i)}<p class="detail">{line}</p>{/each}
				</div>
				{#if canChange && (strength || session.swaps)}
					<ul class="rows" role="list">
						{#if strength}
							<li>
								<ListRow
									title="Change the weight, sets or reps"
									aria-haspopup="dialog"
									onclick={(event) => openEdit('adjust', about, rowOf(event))}
									data-testid="adjust-exercise"
								/>
							</li>
						{/if}
						{#if session.swaps}
							<li>
								<ListRow
									title="Swap it for another lift"
									aria-haspopup="dialog"
									onclick={(event) => openEdit('swap', about, rowOf(event))}
									data-testid="swap-exercise"
								/>
							</li>
						{/if}
					</ul>
				{/if}
			{/if}
		{:else if session.change}
			<ul class="rows" role="list">
				<li>
					<ListRow
						title="Move it to another day"
						aria-haspopup="dialog"
						onclick={(event) => openEdit('move', null, rowOf(event))}
						data-testid="move-session"
					/>
				</li>
				{#if adjustsSession}
					<li>
						<ListRow
							title="Make it shorter or easier"
							aria-haspopup="dialog"
							onclick={(event) => openEdit('adjust', null, rowOf(event))}
							data-testid="adjust-session"
						/>
					</li>
				{/if}
				{#if perExercise}
					<li>
						<ListRow
							title="Change one exercise"
							value="Pick it"
							onclick={toPick}
							data-testid="pick-exercise"
						/>
					</li>
				{/if}
				<li>
					<ListRow
						title="Skip it this week"
						aria-haspopup="dialog"
						onclick={(event) => openEdit('skip', null, rowOf(event))}
						data-testid="skip-session"
					/>
				</li>
			</ul>
			<div class="ask">
				<Button variant="link" href={session.change.askHref}>
					Not sure? Ask the coach what to do.
				</Button>
			</div>
		{/if}
	</div>
</BottomSheet>

<!-- Keyed by the edit, so each edit mounts its own host, as the page's host did. -->
{#key `${edit}:${editAbout}`}
	<EditSheetHost
		bind:open={editing}
		kind={edit}
		{session}
		trigger={opener}
		exercise={editTarget}
		onskip={skipInstead}
		onsaved={close}
	/>
{/key}

<style>
	.steps {
		display: grid;
	}

	/* A list of rows: no bullets, no indent; each row's hairline is ListRow's. */
	.rows {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.ask {
		padding-top: var(--space-5);
	}

	/* The exercise step's words: the summary, then one line per detail, in secondary. */
	.exercise {
		display: grid;
		gap: var(--space-1);
		padding-bottom: var(--space-4);
	}

	.summary,
	.detail {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.summary {
		padding-top: var(--space-1-5);
		padding-bottom: var(--space-3);
	}
</style>
