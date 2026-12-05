<!--
  @component
  The sheet every session edit opens in (Move, Swap, Adjust and Skip, each in SHEETS). It opens
  over the Change menu (ChangeSheet, which imports it), so a row of the menu is its trigger, and
  it holds its BottomSheet. It loads that edit's sheet when it opens, and owns what every edit
  shares (Instrument v2, v2/08b1, v2/08b2):
  - The title: the entry's, from the session's words ('Move the run to', 'Swap bench press for',
    'Nothing fits'), or the sheet's own once loaded (`title()`: Adjust's 'How far instead').
  - The footer's one button, worded by the sheet (`action()`: 'Move to Sunday', 'Save 75 kg', a
    quiet 'Skip it'), disabled and aria-busy while the edit is posted, so a second tap posts
    nothing. The sheet's `submit(reason)` validates and posts, and answers the toast's words once
    saved; then the sheet closes, the toast says what changed and the screen's data reloads.
  - Add a reason, under the button of an edit whose entry has a placeholder (Move, Adjust, Swap):
    a step titled 'Why' with one field, 'Kept with the change'. The sheet's own body stays mounted,
    hidden, so its choice is kept, and the reason goes with the save. A save the sheet refuses (a
    day to pick, a value out of range, no connection) shows its body again, with what went wrong;
    the reason is kept.
  - The plan changed meanwhile (the sheet's `onconflict`, on a 409 'version'): 'Your plan changed',
    one sentence that nothing was saved, and Load the latest, which reloads the screen's data and
    returns to the edit, its choice cleared and its reason kept. If the reload fails, one red line
    says so and Load the latest stays.
  - Focus: the trigger is focused before the sheet opens, so every way of closing it (Save,
    Close, Escape, a swipe) returns focus there, on Safari too, which does not focus a tapped
    button. A button disabled while it worked hands the focus back to the footer's button.
  - Loading: 'Getting it ready…' until the sheet's code arrives. If it fails, the sheet stays open
    with 'Couldn’t load this editor' and Try again, which loads it again in place (WebKit fetches
    anew); if that fails too while online, the screen reloads asking for the sheet
    (`?edit=<kind>`), because Chromium keeps a failed module fetch for the document's lifetime. An
    edit of one exercise (Swap, Adjust on an exercise) names it too (`&exercise=<lineage>`).
  The toast links to History, where the new version and its why are listed. Once saved, the
  host calls `onsaved` before the toast, so the menu it opened over closes too.
-->
<script module lang="ts">
	import type { Component } from 'svelte';
	import { adjustTitle } from './adjust-fields';
	import type { EditTarget, SessionEdits, SwapTarget } from './session-words';

	/** The footer's one button, as the sheet words it. */
	export interface EditAction {
		label: string;
		variant: 'primary' | 'secondary';
	}

	/** What the host asks of the sheet it holds. */
	export interface EditSheetExports {
		/**
		 * Validate and save the edit, with the reason Add a reason took ('' for none; a sheet that
		 * keeps its own reason field ignores it): the toast's words once saved ('Moved to Wednesday ·
		 * version 2'), or null to stay open, with what went wrong shown in the sheet.
		 */
		submit(reason: string): Promise<string | null>;
		/** The footer's button for the sheet's state; null hides the footer (nothing to save). */
		action(): EditAction | null;
		/** The title for the sheet's state, where it changes with it (Adjust's stepper); else the entry's. */
		title?(): string;
	}

	/** What the host hands a sheet beyond the session. */
	interface Hooks {
		/** Skip the session instead: Move offers it when no day is left. */
		onskip: (() => void) | undefined;
		/** The plan changed since the screen loaded (a 409, 'version'): the host says so. */
		onconflict: () => void;
	}

	/** An edit, as the host opens it on a session. */
	interface SheetEntry<P extends object> {
		/** The sheet's title, from the session's words: the same while its code loads. */
		title: (session: EditTarget, exercise: SwapTarget | undefined) => string;
		/** What nothing was, said when the plan changed meanwhile: 'moved'. */
		done: string;
		/** Add a reason's placeholder; null for a sheet with its own reason field. */
		reason: string | null;
		/** The sheet, code-split: fetched when the host first opens it. */
		load: () => Promise<{ default: Component<P, EditSheetExports> }>;
		props: (
			session: EditTarget,
			edits: SessionEdits,
			exercise: SwapTarget | undefined,
			hooks: Hooks
		) => P;
	}

	/** An entry checked against its sheet's props, then stored without their type. */
	const entry = <P extends object>(sheet: SheetEntry<P>) => sheet as unknown as SheetEntry<object>;

	/** Move's title with no day of its week left (Paper, 4 · Train "No day left"). */
	export const NO_DAY_LEFT = 'No day left this week';

	/** Swap's title: what it swaps, or that nothing fits once the alternatives say so. */
	const swapTitle = (exercise: SwapTarget | undefined) =>
		exercise?.choices && !exercise.choices.alternatives.length
			? 'Nothing fits'
			: `Swap ${exercise?.name.toLowerCase() ?? 'it'} for`;

	/** Every edit the session screen offers, by kind. */
	const SHEETS = {
		move: entry({
			title: ({ edits, change }) =>
				edits?.moveTo.length ? (change?.moveTitle ?? 'Move it to another day') : NO_DAY_LEFT,
			done: 'moved',
			reason: 'A work trip, a late shift…',
			load: () => import('./MoveSheet.svelte'),
			props: ({ lineage, change }, { version, moveTo }, _exercise, { onskip, onconflict }) => ({
				lineage,
				version,
				targets: moveTo,
				noDayLeft: change?.noDayLeft ?? '',
				onskip,
				onconflict
			})
		}),
		swap: entry({
			title: (_session, exercise) => swapTitle(exercise),
			done: 'swapped',
			reason: 'The rack was taken, it never feels right…',
			load: () => import('./SwapSheet.svelte'),
			props: ({ lineage }, { version }, exercise, { onconflict }) => ({
				sessionLineage: lineage,
				version,
				exercise: exercise!,
				onconflict
			})
		}),
		adjust: entry({
			// The exercise's name, or the question of the field that leads; the sheet's own once loaded.
			title: ({ title, adjust }, exercise) =>
				exercise?.name ?? (adjust ? adjustTitle(adjust, title) : title),
			done: 'adjusted',
			reason: 'Feeling strong, short on time…',
			load: () => import('./AdjustSheet.svelte'),
			props: ({ lineage, title, adjust }, { version }, exercise, { onconflict }) => ({
				sessionLineage: lineage,
				version,
				values: adjust!,
				exercise: exercise?.lineage,
				name: exercise?.name ?? title,
				onconflict
			})
		}),
		skip: entry({
			title: ({ change }) => change?.skipTitle ?? 'Skip it this week',
			done: 'skipped',
			reason: null,
			load: () => import('./SkipSheet.svelte'),
			props: ({ lineage, title }, { version }, _exercise, { onconflict }) => ({
				lineage,
				title,
				version,
				onconflict
			})
		})
	};

	export type EditKind = keyof typeof SHEETS;
</script>

<script lang="ts">
	import { tick } from 'svelte';
	import { goto, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Button from '../components/Button.svelte';
	import Notice from '../components/Notice.svelte';
	import TextArea from '../components/TextArea.svelte';
	import { toast } from '../toast.svelte';

	interface Props {
		open: boolean;
		kind: EditKind;
		/** The session it edits, as the screen loaded it. */
		session: EditTarget;
		/** What opened the sheet: focus returns to it. */
		trigger: HTMLElement | undefined;
		/** The exercise an edit of one exercise (Swap, Adjust) is about. */
		exercise?: SwapTarget;
		/** Skip the session instead: Move offers it when no day is left. */
		onskip?: () => void;
		/** Saved: the host has closed, and the menu it opened over closes with it. */
		onsaved?: () => void;
	}

	let { open = $bindable(), kind, session, trigger, exercise, onskip, onsaved }: Props = $props();

	/** What reopens this sheet after a reload. */
	const reopen = $derived(
		exercise ? `?edit=${kind}&exercise=${exercise.lineage}` : `?edit=${kind}`
	);

	const spec = $derived(SHEETS[kind]);

	let Sheet = $state.raw<Component<object, EditSheetExports> | null>(null);
	let sheet = $state<EditSheetExports>();
	let failed = $state(false);
	let fetching = false;
	/** A Try again after a reported failure: failing again online reloads the screen. */
	let retrying = false;

	function fetchSheet() {
		if (Sheet || fetching) return;
		fetching = true;
		failed = false;
		spec.load().then(
			(module) => {
				fetching = false;
				Sheet = module.default;
			},
			() => {
				fetching = false;
				if (retrying && navigator.onLine) return location.replace(reopen);
				failed = true;
			}
		);
	}

	function retry() {
		retrying = true;
		fetchSheet();
	}

	/** Add a reason's step, and the reason it took. */
	let reasoning = $state(false);
	let reason = $state<string | null>('');
	/** The plan changed since the screen loaded: nothing was saved, until Load the latest. */
	let conflict = $state(false);
	let reloading = $state(false);
	/** Load the latest could not load it: said, and it stays to be tried again. */
	let reloadFailed = $state(false);

	// The BottomSheet's own `open`, which follows the host's once the trigger has focus: the
	// sheet returns focus to whatever held it when it opened. Each opening starts afresh: closing
	// discards the edit, its reason too.
	let shown = $state(false);
	$effect(() => {
		if (open && !shown) {
			trigger?.focus({ preventScroll: true });
			reasoning = false;
			reason = '';
			conflict = false;
			reloadFailed = false;
			shown = true;
			fetchSheet();
		} else if (!open) shown = false;
	});

	function close() {
		open = false;
		// Opened from ?edit=<kind> (after a reload): the screen's own URL again.
		if (page.url.searchParams.has('edit')) {
			replaceState(resolve('/(app)/train/session/[key]', { key: session.lineage }), {});
		}
	}

	let busy = $state(false);
	let footer = $state<HTMLElement>();
	/** The sheet's own body, hidden under the reason's step and the conflict. */
	let body = $state<HTMLElement>();
	let why = $state<HTMLElement>();

	/**
	 * The focus is on nothing (a button disabled while it worked) or on what is now hidden, or
	 * `always`: it goes to the footer's button, unless it is there already.
	 */
	async function refocus(always = false) {
		await tick();
		const at = document.activeElement;
		const lost = !at || at === document.body || !!body?.contains(at);
		if ((always || lost) && !footer?.contains(at)) footer?.querySelector('button')?.focus();
	}

	async function save() {
		if (busy || !sheet) return;
		busy = true;
		let saved: string | null;
		try {
			saved = await sheet.submit(reason?.trim() ?? '');
		} finally {
			busy = false;
		}
		if (saved === null) {
			// What needs fixing is in the sheet's body (a day to pick, a save that failed): it shows
			// again, the reason kept. The sheet may move the focus there; otherwise the button has it.
			reasoning = false;
			await refocus();
			return;
		}
		close();
		onsaved?.();
		toast.show(saved, {
			tone: 'positive',
			action: {
				label: 'History',
				onclick: () => goto(resolve('/(app)/train/history/[[version]]', {}))
			}
		});
		await invalidateAll();
	}

	/**
	 * The sheet found the plan changed: say so, in place of its body and the reason's step, and
	 * hand the focus to the one thing left to do, Load the latest.
	 */
	function conflicted() {
		conflict = true;
		reasoning = false;
		void refocus(true);
	}

	/**
	 * Load the latest: the screen's data again, and the edit with it. If it cannot be loaded (no
	 * connection), the plan is still the changed one: the conflict stays, with one line saying so.
	 */
	async function reload() {
		if (reloading) return;
		reloading = true;
		reloadFailed = false;
		try {
			await invalidateAll();
			conflict = false;
		} catch {
			reloadFailed = true;
		} finally {
			reloading = false;
		}
		await refocus();
	}

	async function addReason() {
		reasoning = true;
		await tick();
		why?.querySelector('textarea')?.focus();
	}

	// A reload (after a conflict, or the sheet's own) can find the session skipped or done
	// elsewhere, so it takes no edit (Adjust has nothing to step, `adjust` is null): the sheet
	// closes onto the session's new state.
	const offered = $derived(
		!!session.edits && !session.edits.locked && (kind !== 'adjust' || !!session.adjust)
	);
	$effect(() => {
		if (open && !offered) close();
	});

	/** The footer's one button: the sheet's, or Load the latest once the plan has changed. */
	const action = $derived<EditAction | null>(
		conflict ? { label: 'Load the latest', variant: 'secondary' } : (sheet?.action() ?? null)
	);
	const title = $derived(
		conflict
			? 'Your plan changed'
			: reasoning
				? 'Why'
				: (sheet?.title?.() ?? spec.title(session, exercise))
	);
</script>

<BottomSheet
	bind:open={shown}
	{title}
	footer={Sheet && action ? footerBar : undefined}
	onclose={close}
	data-testid="edit-sheet"
>
	{#if Sheet && session.edits && offered}
		<div bind:this={body} hidden={reasoning || conflict}>
			<Sheet
				bind:this={sheet}
				{...spec.props(session, session.edits, exercise, { onskip, onconflict: conflicted })}
			/>
		</div>
		{#if conflict}
			<p class="conflict" role="status" data-testid={`${kind}-conflict`}>
				It changed after you opened this session, so nothing was {spec.done}. Load the latest and
				try again.
			</p>
			{#if reloadFailed}
				<div class="reload-failed">
					<Notice tone="danger" data-testid="edit-reload-failed">
						Couldn’t load the latest. Check your connection, then try again.
					</Notice>
				</div>
			{/if}
		{:else if reasoning && spec.reason !== null}
			<div class="why" bind:this={why}>
				<TextArea
					label="Kept with the change"
					optional
					bind:value={reason}
					placeholder={spec.reason}
					maxlength={200}
					rows={2}
					data-testid="edit-reason"
				/>
			</div>
		{/if}
	{:else if failed}
		<div class="failed" data-testid="edit-sheet-error">
			<Notice tone="danger" title="Couldn’t load this editor">
				Check your connection, then try again. Nothing has changed.
			</Notice>
			<!-- The strong text link (an error line's Try again), with a 44 px target. -->
			<button type="button" class="text-link again" data-strong onclick={retry}>Try again</button>
		</div>
	{:else}
		<p class="loading" role="status" aria-busy="true" data-testid="edit-sheet-loading">
			Getting it ready…
		</p>
	{/if}
</BottomSheet>

{#snippet footerBar()}
	<div bind:this={footer}>
		{#if action}
			<Button
				size="lg"
				block
				variant={action.variant}
				loading={conflict ? reloading : busy}
				onclick={conflict ? reload : save}
				data-testid="edit-save">{action.label}</Button
			>
		{/if}
		{#if spec.reason !== null && !reasoning && !conflict}
			<div class="add">
				<Button variant="link" onclick={addReason}>Add a reason</Button>
			</div>
		{/if}
	</div>
{/snippet}

<style>
	/* One secondary line while the edit's code is on its way. */
	.loading {
		padding-bottom: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The red line, what to do, and Try again as the strong text link. */
	.failed {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
		padding-bottom: var(--space-2);
	}

	.again {
		display: inline-flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-button);
	}

	.conflict {
		padding-bottom: var(--space-2);
		font: var(--type-body);
		color: var(--color-text);
	}

	.reload-failed {
		padding: var(--space-2) 0;
	}

	.why {
		padding-bottom: var(--space-2);
	}

	/* Add a reason, centred under the button. */
	.add {
		display: flex;
		justify-content: center;
		padding-top: var(--space-5);
	}
</style>
