<!--
  @component
  The workout menu: the header's More button (an IconButton, 44 px, with hover and :focus-visible
  states; the Shell loads it on idle with the store, its place kept meanwhile) and its sheet:
  Finish workout, which opens the finish sheet; Settings, which opens the workout settings
  (SettingsSheet.svelte, loaded then) over the menu, so closing them comes back to it; and
  Discard workout, which asks first and says what it does. The workout is kept in History as
  abandoned, synced or not, since its start may have reached the server; only one whose start the
  server refused is deleted from this device with everything logged in it (start.ts's
  discardInProgress, the start conflict's Discard). A BottomSheet: a centred dialog from 1024 px,
  Escape closes it and focus returns. Every action is a primitive Button (44 px, hover and
  :focus-visible states).
  Every workout page is in focus mode since v2/13f, so only the `close` trigger is drawn; the More
  button above and its Finish, Settings and Discard buttons are no page's now.
  In focus mode (v2/10d, 7.3) its trigger is the top line's ghost × (`trigger
  ="close"`, 'Leave the workout'), and the sheet asks to leave (v2/11b, A6): Come back to it later (a
  link to Today), Finish here and Discard it, three plain rows, no filled button. Finish here goes
  on to Finish here? (S9: the sets still open and what finishing keeps, then Finish workout, which
  opens Done) when planned sets are open, else straight to Done; Discard it goes on to Discarding
  (A7: what discarding does, then Discard it and Keep going). Each step moves the focus to its safe
  control, which its sentence describes. Opening and closing both go back to the first step, and
  every action ignores a closed sheet (a fading one stays clickable for its transition), so a tap
  or Enter after Escape or Keep going never discards. A7's Discard it takes no touch for 300 ms
  after it draws, where a double tap on A6's would land.
  What the header's Minimise, Previous and Next, the side list and Up next's Add exercise
  did, the rest's rows and the settings are the clock's sheet's now (ClockSheet.svelte, v2/11a,
  exported from here so it loads with the menu): the strength view's All exercises and Add an
  exercise, Pause the rest and Start the rest again, and Rest and sounds.
  ReplannedSheet.svelte (v2/11i, A5: 'The plan changed', which the Shell asks once before the first
  set) is exported from here too, so it loads with the menu.
  FocusGuards.svelte (exported from here too, as `Guards`) is the focus pages' hold on a key held
  down and on a double tap on Done.
  While a class's live screen shows (v2/13, ActiveWorkout.session, Q12) the sheet's first rows are
  its own: Pause the clock or Resume the clock (a class has no clock in its top line, so this is
  where its clock pauses, as its paused hint says), Swap to a lighter session (when a lighter
  format exists), which closes the menu as the swap opens, and Ask the coach, a link.
-->
<script module lang="ts">
	export { default as ClockSheet } from './ClockSheet.svelte';
	export { default as ReplannedSheet } from './ReplannedSheet.svelte';
	export { default as Guards } from './FocusGuards.svelte';
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import type { SessionMenu } from '#lib/client/workout/active.svelte.ts';
	import type { InProgress } from '#lib/client/workout/start.ts';
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import IconButton from '#lib/ui/components/IconButton.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { tick } from 'svelte';
	import { openPlanned, setTally } from '#lib/domain/workout/selectors.ts';
	import { stopwatchTap } from '#lib/domain/workout/timers.ts';
	import { inSentence } from '#lib/ui/workout/set-screen-words.ts';
	import MenuRow from './MenuRow.svelte';
	import type SettingsSheet from './SettingsSheet.svelte';
	import { finishEarlyWords, sessionMenuRows } from './sheet-words.ts';

	interface Props {
		view: WorkoutView;
		store: WorkoutStore;
		onfinish: () => void;
		/** The header's More button, or the strength top line's ghost × (focus mode). */
		trigger?: 'more' | 'close';
		/** The class's live screen's rows (ActiveWorkout.session); null for none. */
		session?: SessionMenu | null;
	}

	let { view, store, onfinish, trigger = 'more', session = null }: Props = $props();

	const uid = $props.id();
	let open = $state(false);

	/** The × asks to leave (v2/11b): the strength workout's focus mode. */
	const leaving = $derived(trigger === 'close');
	/** The title as a sentence names it: 'lower body & pull' (A6, A7). */
	const name = $derived(inSentence(view.workout.title));

	/** The workout as Discard's question shows it, once asked. */
	let discarding = $state.raw<InProgress | null>(null);
	/** Finish here? (S9), asked because planned sets are still open. */
	let early = $state(false);
	let busy = $state(false);
	let failed = $state(false);
	/**
	 * A7 has just drawn: for a moment its Discard it takes no touch, since a second tap of a double
	 * tap on A6's Discard it lands where A7's now is (v2/11b review).
	 */
	let settling = $state(false);
	/** Which asking this is: a late answer to one that has closed or been reopened is dropped. */
	let round = 0;
	let settleTimer: ReturnType<typeof setTimeout> | undefined;
	let body = $state<HTMLElement>();

	const start = () => import('#lib/client/workout/start.ts');

	let Settings = $state.raw<typeof SettingsSheet | null>(null);
	let settingsOpen = $state(false);
	let settingsLoading = $state(false);
	let settingsFailed = $state(false);

	async function settings(event: MouseEvent) {
		const button = event.currentTarget as HTMLElement;
		settingsFailed = false;
		settingsLoading = true;
		Settings ??= (await import('./SettingsSheet.svelte').catch(() => null))?.default ?? null;
		settingsLoading = false;
		settingsFailed = Settings === null;
		if (!Settings) return;
		// Disabled while it loaded, the button lost focus (Chromium): give it back, so closing the
		// settings returns there rather than to the menu.
		await tick();
		button.focus();
		settingsOpen = true;
	}

	/** The first step again, nothing asked and nothing late left to answer. */
	function rewind() {
		round += 1;
		clearTimeout(settleTimer);
		settling = false;
		discarding = null;
		early = false;
		settingsFailed = false;
	}

	/** Opened afresh: on its first step, never where the last asking left it. */
	function openAfresh() {
		rewind();
		open = true;
	}

	// Closed, by any means: back to the first step at once, so a sheet fading out never shows
	// Discarding, with a Discard it that could still be pressed. (Opening rewinds too, for the
	// opening that comes before this runs.)
	$effect(() => {
		if (!open) rewind();
	});

	function finish() {
		if (!open) return;
		open = false;
		onfinish();
	}

	/** The safe control of a step: in the body or the footer, both inside this sheet's dialog. */
	async function focusOn(testId: string) {
		await tick();
		body?.closest('dialog')?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
	}

	/** Come back to it later (A6) is a link: a tap on the closing sheet's row stays put. */
	function stay(event: MouseEvent) {
		if (!open) event.preventDefault();
	}

	/**
	 * Finish here (A6): Finish here? (S9) when planned sets are open, else Done at once. A tap on
	 * the closing sheet's row does nothing.
	 */
	function finishHere() {
		if (!open) return;
		if (openPlanned(view) === 0) return finish();
		early = true;
		void focusOn('finish-early-go');
	}

	/** The class's clock is stopped (the device's own; one it never started runs from the start). */
	const clockPaused = $derived(
		view.device.stopwatch.startedAt !== null && view.device.stopwatch.runningSince === null
	);

	/**
	 * Pause the clock or Resume it (the class's, v2/13f): the menu closes, and the write is the one
	 * the clock's sheet makes. A tap on the closing sheet's row does nothing.
	 */
	function pauseClock() {
		if (!open) return;
		const at = Date.now();
		open = false;
		const [action, ...followUps] = stopwatchTap(
			view,
			clockPaused ? 'stopwatch.resume' : 'stopwatch.pause',
			at
		);
		store.dispatch(action!, ...followUps);
	}

	/** Swap to a lighter session: the menu closes as the swap's sheet opens. */
	function swap() {
		if (!open) return;
		open = false;
		session?.onswap?.();
	}

	async function ask() {
		if (!open) return;
		const mine = round;
		failed = false;
		const held = await (await start()).inProgress(store).catch(() => null);
		if (!open || round !== mine || held?.workoutId !== view.workout.id) return;
		settling = leaving;
		clearTimeout(settleTimer);
		settleTimer = setTimeout(() => (settling = false), 300);
		discarding = held;
		// Keep it (Keep going) is in the sheet's footer, or its rows: both inside this dialog.
		await focusOn('keep-workout');
	}

	/** Only while the sheet is open and asking: a tap on a fading one never discards. */
	async function discard() {
		const asked = discarding;
		if (!open || !asked || busy) return;
		const mine = round;
		busy = true;
		const { discardInProgress } = await start();
		const done = await discardInProgress(asked, { store }).catch(() => false);
		busy = false;
		if (done) open = false;
		else if (round === mine) {
			failed = true;
			// The row went disabled while it wrote and lost its focus: back to it, with the line.
			void focusOn('confirm-discard');
		}
	}
</script>

<span class="trigger" data-trigger={trigger}>
	<IconButton
		icon={trigger === 'close' ? 'close' : 'more'}
		label={leaving ? 'Leave the workout' : 'Workout options'}
		onclick={(event) => {
			// Safari never focuses a tapped button: the sheet returns focus to what has it.
			(event.currentTarget as HTMLElement).focus();
			openAfresh();
		}}
		data-testid="workout-menu-button"
	/>
</span>

<BottomSheet
	bind:open
	title={leaving
		? discarding
			? `Discard ${name}?`
			: early
				? 'Finish here?'
				: `Leave ${name}?`
		: discarding
			? 'Discard this workout?'
			: view.workout.title}
	description={leaving || discarding ? undefined : 'Workout'}
	footer={leaving ? undefined : actions}
	data-testid="workout-menu"
>
	<div bind:this={body}>
		{#if discarding}
			<p
				id={`${uid}-discard`}
				class={leaving ? 'sentence discard' : 'consequence'}
				data-testid="discard-consequence"
			>
				{discarding.startParked === 'refused'
					? 'The server refused it, so discarding deletes it from this device, with everything logged in it.'
					: leaving
						? 'It stays in your history as abandoned, with what you logged. It never shows as done.'
						: 'Discarding keeps it in your history as abandoned. It never shows as done.'}
			</p>
			{#if failed}
				<p class="error" class:leave={leaving} role="alert">Not saved on this device. Try again.</p>
			{/if}
			{#if leaving}
				<div class="rows" class:settling>
					<MenuRow danger disabled={busy} {busy} onclick={discard} data-testid="confirm-discard"
						>Discard it</MenuRow
					>
					<MenuRow
						disabled={busy}
						describedby={`${uid}-discard`}
						onclick={() => (open = false)}
						data-testid="keep-workout">Keep going</MenuRow
					>
				</div>
			{/if}
		{:else if early}
			<p id={`${uid}-early`} class="sentence early" data-testid="finish-early-sentence">
				{finishEarlyWords({ open: openPlanned(view), logged: setTally(view).done })}
			</p>
			<Button
				size="lg"
				block
				aria-describedby={`${uid}-early`}
				onclick={finish}
				data-testid="finish-early-go">Finish workout</Button
			>
			<div class="keep">
				<Button variant="link" onclick={() => (open = false)} data-testid="finish-early-keep"
					>Keep going</Button
				>
			</div>
		{:else if leaving}
			<div class="rows">
				{@render sessionRows()}
				<MenuRow href={resolve('/(app)/today')} onclick={stay} data-testid="menu-minimise"
					>Come back to it later</MenuRow
				>
				<MenuRow next onclick={finishHere} data-testid="menu-finish">Finish here</MenuRow>
				<MenuRow next onclick={ask} data-testid="menu-discard">Discard it</MenuRow>
			</div>
			<p class="footnote">Coming back keeps the clock and every set. Today holds the way in.</p>
		{:else}
			{#if session}
				<div class="rows">{@render sessionRows()}</div>
			{/if}
			{#if settingsFailed}
				<p class="error" role="alert">
					Couldn't open the settings. Check your connection and try again.
				</p>
			{/if}
		{/if}
	</div>
</BottomSheet>

{#snippet sessionRows()}
	{#if session}
		<MenuRow onclick={pauseClock} data-testid="menu-pause"
			>{clockPaused ? 'Resume the clock' : 'Pause the clock'}</MenuRow
		>
		{#each sessionMenuRows(session) as row (row.id)}
			{#if row.href}
				<ListRow icon="coach" title={row.label} href={row.href} data-testid={row.id} />
			{:else}
				<MenuRow opens onclick={swap} data-testid={row.id}>{row.label}</MenuRow>
			{/if}
		{/each}
	{/if}
{/snippet}

{#snippet actions()}
	<div class="actions">
		{#if discarding}
			<Button
				block
				variant="secondary"
				disabled={busy}
				onclick={() => (discarding = null)}
				data-testid="keep-workout">Keep it</Button
			>
			<Button
				block
				variant="danger"
				icon="trash"
				loading={busy}
				onclick={discard}
				data-testid="confirm-discard">Discard workout</Button
			>
		{:else}
			<Button block icon="check" onclick={finish} data-testid="menu-finish">Finish workout</Button>
			<Button
				block
				variant="secondary"
				icon="timer"
				loading={settingsLoading}
				onclick={settings}
				data-testid="menu-settings">Settings</Button
			>
			<Button block variant="secondary" icon="trash" onclick={ask} data-testid="menu-discard"
				>Discard workout</Button
			>
		{/if}
	</div>
{/snippet}

{#if Settings}<Settings bind:open={settingsOpen} />{/if}

<style>
	.trigger {
		display: contents;
	}

	/* The top line's ghost ×: a 16 px glyph in its 44 px target (Paper "Top"). */
	.trigger[data-trigger='close'] :global(.icon-btn svg) {
		width: 1rem;
		height: 1rem;
	}

	/* A6's footnote, S9's and A7's sentences (Paper: 16 under the rows, 32 and 12 above the next). */
	.sentence {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.discard {
		margin-bottom: var(--space-3);
	}

	.early {
		margin-bottom: var(--space-8);
	}

	.footnote {
		margin-top: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.keep {
		display: flex;
		justify-content: center;
		margin-top: var(--space-5);
	}

	.error + .rows {
		margin-top: var(--space-3);
	}

	.consequence {
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
		color: var(--color-text-secondary);
	}

	.error {
		margin-top: var(--space-3);
		color: var(--color-danger);
		font-weight: var(--weight-medium);
	}

	/* A7's line (spec 5.3): the secondary type, in the danger colour. */
	.error.leave {
		font: var(--type-secondary);
	}

	/* A7 has just drawn: no touch reaches its Discard it (a second tap of a double tap). */
	.settling :global(.danger) {
		pointer-events: none;
	}

	.actions {
		display: grid;
		gap: var(--space-2);
	}
</style>
