<!--
  @component
  What can be done with one goal (Paper, 9 · "A goal", "Delete goal", "Bring back a goal"): a
  sheet titled with the goal, the line under its title saying when it is for and its place in
  line (goals.ts `goalLine`), then plain sentences as rows. On Goals: Change the details, I've
  done it, Pause it for now (Pick it up again when paused), Drop it, and Delete it; on Past goals:
  Bring it back, Change the details, Delete it. A status row saves the goal with its new status
  through the route's `?/saveGoal` action, the goal as stored otherwise; Delete it asks once, in
  the same sheet, before `?/deleteGoal`. Change the details closes this sheet, then the goal's
  form opens (GoalSheet), once the focus is back on the goal's row, so closing the form returns
  it there. GoalsEditor and Past goals load it on first intent, with the form.

  In onboarding (`mode="setup"`, Paper, 2 · First run, "Edit goal sheet"), where a new owner's
  goals are all open: Make it the first goal (not on the first), Change the details (onboarding's
  form, GoalSetupSheet) and Delete this goal, which asks the same way. Make it the first goal posts
  `?/reorderGoals` with this goal at the front of `order`, the way Profile's arrows store an order,
  and hands the ranking back once the sheet has closed.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { save } from '#lib/client/profile-form.ts';
	import type { GoalStatus } from '#lib/domain/profile/catalog.ts';
	import type { Goal } from '#lib/domain/profile/types.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import ListRow from '../components/ListRow.svelte';
	import { goalDraft } from './goals';
	import type { ReplanResult } from './replan-notice.ts';

	interface Props {
		open: boolean;
		goal: Goal;
		/** 'open' on Goals, 'past' on Past goals, 'setup' in onboarding. */
		mode: 'open' | 'past' | 'setup';
		/** The words under the title (goalLine, or "Done." / "Dropped."). */
		line: string;
		/** Setup: the open goals' ids, top priority first. */
		order?: string[];
		/** Change the details: called once this sheet has closed, to open the goal's form. */
		onedit: () => void;
		/** A status saved: the goals as the services rank them, the re-plan, and the toast's words. */
		onsaved: (goals: Goal[], replan?: ReplanResult, message?: string) => void;
		/** Deleted: the goals left, as the services rank them, and the re-plan. */
		ondeleted: (goals: Goal[], replan?: ReplanResult) => void;
		/** Setup: made the first goal, as the services rank them, once this sheet has closed. */
		onmoved?: (goals: Goal[], replan?: ReplanResult) => void;
	}

	let {
		open = $bindable(),
		goal,
		mode,
		line,
		order = [],
		onedit,
		onsaved,
		ondeleted,
		onmoved
	}: Props = $props();

	/** Delete it was tapped: the sheet asks once, in place of its rows. */
	let confirming = $state(false);
	/** The row whose change is being posted: it is busy, and the others wait. */
	let busy = $state<string | null>(null);
	let failed = $state<string | null>(null);
	let rows = $state<HTMLElement>();

	const paused = $derived(goal.status === 'paused');

	const focusRow = async (testId: string) => {
		await tick();
		rows?.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
	};

	async function setStatus(status: GoalStatus, row: string, message: string) {
		if (busy) return;
		busy = row;
		failed = null;
		const outcome = await save<{ goals: Goal[]; replan?: ReplanResult }>(
			'?/saveGoal',
			{ ...goalDraft(goal), status },
			'goal'
		);
		busy = null;
		if (outcome.ok) {
			if (outcome.data) onsaved(outcome.data.goals, outcome.data.replan, message);
			return;
		}
		failed = outcome.failed ?? 'That didn’t save. Try again.';
	}

	async function remove() {
		if (busy) return;
		busy = 'goal-delete-confirm';
		failed = null;
		const outcome = await save<{ goals: Goal[]; replan?: ReplanResult }>('?/deleteGoal', {
			id: goal.id
		});
		busy = null;
		if (outcome.ok) {
			if (outcome.data) ondeleted(outcome.data.goals, outcome.data.replan);
			return;
		}
		failed = outcome.failed ?? 'That didn’t delete. Try again.';
	}

	/** Delete it: the same sheet asks, so nothing opens over it; the focus waits on Keep it. */
	function ask() {
		confirming = true;
		failed = null;
		void focusRow('goal-delete-keep');
	}

	function keep() {
		confirming = false;
		failed = null;
		void focusRow('goal-delete');
	}

	/**
	 * Close this sheet (the one `row` is in), then `then()` once it has gone, when the focus is
	 * back on the goal's row.
	 */
	function closeThen(row: HTMLElement, then: () => void) {
		const dialog = row.closest('dialog');
		open = false;
		if (dialog?.open) dialog.addEventListener('close', then, { once: true });
		else then();
	}

	/**
	 * The form opens once this sheet has gone: by then the focus is back on the goal's row, which
	 * the form then gives it back to.
	 */
	const details = (event: MouseEvent) =>
		closeThen(event.currentTarget as HTMLElement, () => onedit());

	/**
	 * Setup's Make it the first goal: the open goals in their order, this one moved to the front,
	 * stored as a reorder. The ranking comes back once the sheet has closed, so the list moves and
	 * the move is announced on the page, not behind the sheet.
	 */
	async function makeFirst(event: MouseEvent) {
		if (busy) return;
		const row = event.currentTarget as HTMLElement;
		busy = 'goal-make-first';
		failed = null;
		const ids = [goal.id, ...order.filter((id) => id !== goal.id)];
		const outcome = await save<{ goals: Goal[]; replan?: ReplanResult }>('?/reorderGoals', {
			ids
		});
		busy = null;
		if (outcome.ok) {
			const data = outcome.data;
			if (data) closeThen(row, () => onmoved?.(data.goals, data.replan));
			return;
		}
		// A list the services refuse (a goal added or gone elsewhere meanwhile) is no field here.
		failed = outcome.failed ?? 'The new order didn’t save. Try again.';
	}

	/** Disabled while another row's change is posted. */
	const waits = (row: string) => busy !== null && busy !== row;
</script>

<!-- A sentence is the whole row: no chevron, but on the one that opens the form. -->
{#snippet plain()}{/snippet}

<BottomSheet
	bind:open
	title={confirming ? 'Delete this goal?' : goal.title}
	description={confirming
		? mode === 'open'
			? 'It can’t be undone. To keep it under past goals, drop it instead.'
			: 'It can’t be undone.'
		: line}
	data-testid="goal-actions"
>
	<div class="rows" bind:this={rows}>
		{#if confirming}
			<ListRow
				title="Delete for good"
				danger
				disabled={waits('goal-delete-confirm')}
				aria-busy={busy === 'goal-delete-confirm'}
				onclick={remove}
				data-testid="goal-delete-confirm"
			/>
			<ListRow
				title="Keep it"
				trailing={plain}
				disabled={waits('goal-delete-keep')}
				onclick={keep}
				data-testid="goal-delete-keep"
			/>
		{:else}
			{#if mode === 'past'}
				<ListRow
					title="Bring it back"
					trailing={plain}
					disabled={waits('goal-bring-back')}
					aria-busy={busy === 'goal-bring-back'}
					onclick={() => setStatus('active', 'goal-bring-back', 'Goal brought back')}
					data-testid="goal-bring-back"
				/>
			{/if}
			{#if mode === 'setup' && order[0] !== goal.id}
				<ListRow
					title="Make it the first goal"
					trailing={plain}
					disabled={waits('goal-make-first')}
					aria-busy={busy === 'goal-make-first'}
					onclick={makeFirst}
					data-testid="goal-make-first"
				/>
			{/if}
			<ListRow
				title="Change the details"
				disabled={waits('goal-details')}
				onclick={details}
				data-testid="goal-details"
			/>
			{#if mode === 'open'}
				<ListRow
					title="I’ve done it"
					trailing={plain}
					disabled={waits('goal-done')}
					aria-busy={busy === 'goal-done'}
					onclick={() => setStatus('achieved', 'goal-done', 'Goal done')}
					data-testid="goal-done"
				/>
				<ListRow
					title={paused ? 'Pick it up again' : 'Pause it for now'}
					trailing={plain}
					disabled={waits('goal-pause')}
					aria-busy={busy === 'goal-pause'}
					onclick={() =>
						paused
							? setStatus('active', 'goal-pause', 'Goal back on')
							: setStatus('paused', 'goal-pause', 'Goal paused')}
					data-testid="goal-pause"
				/>
				<ListRow
					title="Drop it"
					trailing={plain}
					disabled={waits('goal-drop')}
					aria-busy={busy === 'goal-drop'}
					onclick={() => setStatus('dropped', 'goal-drop', 'Goal dropped')}
					data-testid="goal-drop"
				/>
			{/if}
			<ListRow
				title={mode === 'setup' ? 'Delete this goal' : 'Delete it'}
				danger
				disabled={waits('goal-delete')}
				onclick={ask}
				data-testid="goal-delete"
			/>
		{/if}
	</div>
	{#if failed}<p class="error" role="alert" data-testid="goal-actions-error">{failed}</p>{/if}
</BottomSheet>

<style>
	.rows {
		display: grid;
	}

	/* One red line under the rows: the words say what happened. */
	.error {
		padding-top: var(--space-2);
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
