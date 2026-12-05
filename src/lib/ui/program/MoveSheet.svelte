<!--
  @component
  Move a planned session to another day of its week, inside EditSheetHost, which loads it when
  the sheet opens and titles it ('Move the run to'). Instrument v2 (Paper, 4 · Train "Move it",
  v2/08b1): the days it can reach are one choice list, each day its weekday with what is planned
  there beside it ('with Upper body', 'a rest day'), then the clash a move there would bring and
  'Clears this week’s clash' on the day the scheduler would pick; days that have passed and its own
  day are left out, because ChoiceGroup has no disabled option. Picking a day checks it against
  the rest of the week (?/checkMove) and says what it found in one sentence before anything is
  saved: it fits, the rules it would break with the reason for the heads-up its row names (a
  warning never blocks the move, and is recorded in its decision), or that it could not check.
  The host's button reads 'Move to Sunday'; its Add a reason takes the owner's optional reason,
  which the decision keeps. With no day left, it says so (the host's title, 'No day left this
  week') and offers Skip instead. A version conflict is the host's to say: this sheet reports it
  and clears its day. Validation (zod) loads with the sheet, never the screen.
-->
<script lang="ts">
	import { applyAction, type ActionResult } from '$app/forms';
	import { focusFirstError, post } from '#lib/client/profile-form.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import Notice from '../components/Notice.svelte';
	import type { EditAction } from './EditSheetHost.svelte';
	import type { MoveOption } from './session-words';

	interface Props {
		/** The session, by lineage, on the version the screen shows. */
		lineage: string;
		version: number;
		/** The days it can move to, earliest first; none when no day of its week is left. */
		targets: readonly MoveOption[];
		/** What it says with no day left: '… If you can’t run on Saturday, skip it instead.' */
		noDayLeft: string;
		/** Skip it instead, when no day is left. */
		onskip?: () => void;
		/** The plan changed since the screen loaded: the host says so, and loads the latest. */
		onconflict?: () => void;
	}

	let { lineage, version, targets, noDayLeft, onskip, onconflict }: Props = $props();

	/** A rule the move would newly break, as ?/checkMove answers it. */
	interface Warning {
		severity: 'avoid' | 'prefer';
		message: string;
	}

	const UNREACHABLE = 'Can’t reach the server. Check your connection, then try again.';
	const NOT_SAVED = 'That didn’t save. Try again.';

	// The browser checks with the services' own schema, loaded with the sheet; when it cannot
	// load, the move is posted anyway and the server checks it.
	const checker = Promise.all([
		import('#lib/domain/training/edits.ts'),
		import('#lib/domain/validation.ts')
	]).then(
		([{ moveSessionSchema }, { validate }]) =>
			(value: unknown) =>
				validate(moveSessionSchema, value)
	);
	checker.catch(() => {});

	const options = $derived(targets.map((t) => ({ value: t.date, label: t.day, hint: t.hint })));

	let toDate = $state<string | null>(null);
	let errors = $state<FieldErrors>({});
	let failure = $state<string | null>(null);
	let fields = $state<HTMLElement>();

	const chosen = $derived(targets.find((t) => t.date === toDate));

	/** What ?/checkMove said about the day picked: null while it answers. */
	let check = $state<{ date: string; warnings: Warning[] | null; failed: boolean } | null>(null);
	let asked = 0;

	/** The plan changed: the host says so; the day is cleared, to be picked again on the latest. */
	function conflicted() {
		asked++;
		toDate = null;
		check = null;
		onconflict?.();
	}

	async function checkDay() {
		const date = toDate;
		if (!date) return;
		const n = ++asked;
		errors = {};
		check = { date, warnings: null, failed: false };
		let result: ActionResult | null = null;
		try {
			result = await post('?/checkMove', { sessionLineage: lineage, toDate: date, version });
		} catch {
			// Offline: said below, and the move can still be tried.
		}
		if (n !== asked) return; // another day was picked meanwhile
		if (result?.type === 'success') {
			const { warnings } = result.data as { warnings: Warning[] };
			check = { date, warnings: [...warnings].sort(bySeverity), failed: false };
		} else if (result?.type === 'failure' && result.data?.reason === 'version') {
			conflicted();
		} else check = { date, warnings: null, failed: true };
	}

	const bySeverity = (a: Warning, b: Warning) =>
		a.severity === b.severity ? 0 : a.severity === 'avoid' ? -1 : 1;

	/**
	 * Field errors: the day's under the days; the session's, a form's, or the reason's (kept by the
	 * host's Add a reason, its length capped there) as the red line.
	 */
	function showErrors(found: FieldErrors) {
		errors = found;
		failure = found.sessionLineage ?? found.reason ?? found[''] ?? null;
		focusFirstError(fields);
	}

	/** A refused move: its field errors, a conflict, or a message. */
	function refused(data: Record<string, unknown> | undefined) {
		const found = (data?.errors ?? {}) as FieldErrors;
		if (data?.reason === 'version') conflicted();
		else if (Object.keys(found).length) showErrors(found);
		else failure = typeof data?.message === 'string' ? data.message : NOT_SAVED;
	}

	/** EditSheetHost's button: Move to the day picked, or Move until one is; none with no day left. */
	export function action(): EditAction | null {
		if (!targets.length) return null;
		return { label: chosen ? `Move to ${chosen.day}` : 'Move', variant: 'primary' };
	}

	/** EditSheetHost's save: validate, then post the move with the version shown and its reason. */
	export async function submit(reason: string): Promise<string | null> {
		failure = null;
		const move = { sessionLineage: lineage, toDate: toDate ?? '', reason: reason || undefined };
		const checked = (await checker.catch(() => null))?.(move);
		if (checked && !checked.ok) {
			showErrors(checked.errors);
			return null;
		}
		errors = {};
		let result: ActionResult;
		try {
			result = await post('?/move', { ...move, version });
		} catch {
			failure = UNREACHABLE;
			return null;
		}
		if (result.type === 'success') {
			const moved = result.data as { version: number };
			return `Moved to ${chosen?.day ?? 'a new day'} · version ${moved.version}`;
		}
		if (result.type === 'failure') refused(result.data);
		// A redirect (the session ended) or the server's own error: SvelteKit's to handle.
		else await applyAction(result);
		return null;
	}

	/** What the check found appears below the days: bring it into view, under the thumb. */
	function reveal(node: HTMLElement) {
		const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		node.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
	}
</script>

{#if targets.length}
	<div class="move" bind:this={fields} data-testid="move-form">
		<ChoiceGroup
			legend="Move it to"
			hideLegend
			variant="card"
			hintPlacement="beside"
			{options}
			bind:value={toDate}
			error={errors.toDate}
			onchange={checkDay}
			data-testid="move-days"
		/>

		<!-- The one sentence after picking (Paper: "Two sessions on Sunday is a lot…"): what the
		     check found, announced. -->
		{#if check && chosen}
			{#if check.warnings === null && !check.failed}
				<p class="said" role="status" data-testid="move-checking">
					Checking {chosen.day} against the rest of your week…
				</p>
			{:else if check.failed}
				<p class="said" role="status" use:reveal data-testid="move-check">
					Couldn’t check {chosen.day} against the rest of your week. You can still move it.
				</p>
			{:else if check.warnings?.length}
				<!-- What the move breaks, then why the day's own heads-up matters (its rule's reason,
				     the one its row names), then that it can still move. -->
				<div class="said" role="status" use:reveal data-testid="move-warnings">
					<ul class="warnings" role="list">
						<!-- By place: two warnings can read the same, when sessions share a title. -->
						{#each check.warnings as warning, i (i)}<li>{warning.message}</li>{/each}
					</ul>
					{#if chosen.warning}<p data-testid="move-why">{chosen.warning.why}</p>{/if}
					<p>You can still move it: the warning is saved with the change.</p>
				</div>
			{:else}
				<p class="said" role="status" use:reveal data-testid="move-check">
					{chosen.day} fits the rest of your week.
				</p>
			{/if}
		{/if}

		{#if failure}<Notice tone="danger" data-testid="move-error">{failure}</Notice>{/if}
	</div>
{:else}
	<div class="empty">
		<p class="stuck" data-testid="move-empty">{noDayLeft}</p>
		<div class="skip">
			<ListRow
				title="Skip it this week"
				aria-haspopup="dialog"
				onclick={onskip}
				data-testid="move-skip"
			/>
		</div>
	</div>
{/if}

<style>
	.move {
		display: grid;
		padding-bottom: var(--space-2);
	}

	/* What the check found, in one sentence under the days. */
	.said {
		padding: var(--space-4) 0 var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* Each warning a sentence of its own, still a list item: no bullets, no indent; then the
	   rule's reason and that it can still move, the same gap apart. */
	.warnings {
		display: grid;
		gap: var(--space-2);
		margin: 0 0 var(--space-2);
		padding: 0;
		list-style: none;
	}

	.said > p + p {
		margin-top: var(--space-2);
	}

	.stuck {
		padding-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text);
	}

	/* Skip it this week, a hairline above it (Paper, "No day left"). */
	.skip {
		border-top: 1px solid var(--color-hairline);
	}
</style>
