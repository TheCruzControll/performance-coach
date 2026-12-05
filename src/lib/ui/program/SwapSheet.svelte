<!--
  @component
  Swap one planned exercise for an alternative, inside EditSheetHost, which loads it when the
  sheet opens and titles it ('Swap bench press for', or 'Nothing fits'). Instrument v2 (Paper,
  4 · Train "Swap one lift", "Nothing fits"; v2/08b2): a plain choice. The alternatives are the ones
  the session screen streamed (alternativesFor's ranking, best first), each with why it does the
  same job, as one choice list; the host's one button reads 'Swap for dumbbell bench press', and
  its Add a reason takes the reason, posted with the swap.
  - Off, 'Never give me bench press again' keeps the swap to this session, with no preference
    saved; on, it says what it does before anything is saved: a dislike is saved (Profile →
    Exercises) and every session from today swaps it too.
  - Nothing fits the owner's equipment and injuries: one sentence says so and why, then Update your
    equipment; with no alternative the host draws no button, so nothing can be posted.
  - While the alternatives stream, one line says so; if they could not be read, one red line and
    Try again, which reads them again.
  - A version conflict is the host's to say: this sheet reports it and clears its choice.
  It gives no medical advice: pain belongs to the workout's own flow (M4, M5), not this sheet.
  Decision (m3 plan open question, 'add my own exercise' here): not in M3. Custom exercises are
  in the schema and services only, and M4's in-workout substitution brings the way to add one.
  Validation (zod) loads with the sheet, never the screen.
-->
<script lang="ts">
	import { applyAction, type ActionResult } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { focusFirstError, post } from '#lib/client/profile-form.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import Notice from '../components/Notice.svelte';
	import Toggle from '../components/Toggle.svelte';
	import type { EditAction } from './EditSheetHost.svelte';
	import type { SwapTarget } from './session-words';

	interface Props {
		/** The session, by lineage, on the version the screen shows. */
		sessionLineage: string;
		version: number;
		/** The planned exercise, with what it can be swapped for once streamed. */
		exercise: SwapTarget;
		/** The plan changed since the screen loaded: the host says so, and loads the latest. */
		onconflict?: () => void;
	}

	let { sessionLineage, version, exercise, onconflict }: Props = $props();

	const UNREACHABLE = 'Can’t reach the server. Check your connection, then try again.';
	const NOT_SAVED = 'That didn’t save. Try again.';

	// The browser checks with the services' own schema, loaded with the sheet; when it cannot
	// load, the swap is posted anyway and the server checks it.
	const checker = Promise.all([
		import('#lib/domain/training/edits.ts'),
		import('#lib/domain/validation.ts')
	]).then(
		([{ swapSchema }, { validate }]) =>
			(value: unknown) =>
				validate(swapSchema, value)
	);
	checker.catch(() => {});

	const choices = $derived(exercise.choices);
	const options = $derived(
		(choices?.alternatives ?? []).map((a) => ({ value: a.id, label: a.name, hint: a.reason }))
	);
	/** The exercise as a sentence names it: 'bench press'. */
	const lift = $derived(exercise.name.toLowerCase());

	let toExerciseId = $state<string | null>(null);
	let never = $state(false);
	let errors = $state<FieldErrors>({});
	let failure = $state<string | null>(null);
	/** Try again is reading the alternatives again. */
	let rereading = $state(false);
	let fields = $state<HTMLElement>();

	const chosen = $derived(choices?.alternatives.find((a) => a.id === toExerciseId));

	/** The plan changed: the host says so; the choice is cleared, to be made again on the latest. */
	function conflicted() {
		toExerciseId = null;
		onconflict?.();
	}

	/**
	 * Field errors: the pick's under the choices; the session's, the exercise's, a form's or the
	 * reason's (kept by the host's Add a reason, its length capped there) as the red line.
	 */
	function showErrors(found: FieldErrors) {
		errors = found;
		failure =
			found.sessionLineage ?? found.plannedExerciseLineage ?? found.reason ?? found[''] ?? null;
		focusFirstError(fields);
	}

	/** A refused swap: its field errors, a conflict, or a message. */
	function refused(data: Record<string, unknown> | undefined) {
		const found = (data?.errors ?? {}) as FieldErrors;
		if (data?.reason === 'version') conflicted();
		else if (Object.keys(found).length) showErrors(found);
		else failure = typeof data?.message === 'string' ? data.message : NOT_SAVED;
	}

	/** EditSheetHost's button: none while the alternatives stream, or when none fits. */
	export function action(): EditAction | null {
		if (!choices?.alternatives.length) return null;
		return {
			label: chosen ? `Swap for ${chosen.name.toLowerCase()}` : 'Swap',
			variant: 'primary'
		};
	}

	/** EditSheetHost's save: validate, then post the swap with the version shown and its reason. */
	export async function submit(reason: string): Promise<string | null> {
		failure = null;
		const swap = {
			sessionLineage,
			plannedExerciseLineage: exercise.lineage,
			toExerciseId: toExerciseId ?? '',
			scope: never ? 'never_again' : 'once',
			reason: reason || undefined
		};
		const checked = (await checker.catch(() => null))?.(swap);
		if (checked && !checked.ok) {
			showErrors(checked.errors);
			return null;
		}
		errors = {};
		let result: ActionResult;
		try {
			result = await post('?/swap', { ...swap, version });
		} catch {
			failure = UNREACHABLE;
			return null;
		}
		if (result.type === 'success') {
			const { version: next } = result.data as { version: number };
			const name = chosen?.name ?? 'its alternative';
			const scope = never ? 'from now on' : 'this session only';
			return `Swapped for ${name}, ${scope} · version ${next}`;
		}
		if (result.type === 'failure') refused(result.data);
		// A redirect (the session ended) or the server's own error: SvelteKit's to handle.
		else await applyAction(result);
		return null;
	}

	/** Try again: the screen's data again, which streams the alternatives anew. */
	async function reread() {
		if (rereading) return;
		rereading = true;
		try {
			await invalidateAll();
		} catch {
			// Still unread: the red line stays, and Try again with it.
		} finally {
			rereading = false;
		}
	}
</script>

{#if choices === undefined}
	<p class="said" role="status" aria-busy="true" data-testid="swap-loading">
		Finding lifts that do the same job…
	</p>
{:else if choices === null}
	<div class="failed" data-testid="swap-error">
		<Notice tone="danger">Couldn’t find the alternatives.</Notice>
		<!-- The strong text link (an error line's Try again), with a 44 px target. -->
		<button
			type="button"
			class="text-link again"
			data-strong
			aria-busy={rereading || undefined}
			onclick={reread}>Try again</button
		>
	</div>
{:else if !choices.alternatives.length}
	<div class="empty">
		<p class="stuck" data-testid="swap-empty">
			<!-- Why, after a space of its own: ' Needs a barbell.' -->
			No other lift does the job of {lift} with the equipment you have.{#if choices.blocked}<span
					data-testid="swap-blocked">{` ${choices.blocked}.`}</span
				>{/if}
		</p>
		<div class="equipment">
			<ListRow
				title="Update your equipment"
				value="Profile"
				href={resolve('/(app)/profile/[section]', { section: 'equipment' })}
				data-testid="swap-equipment"
			/>
		</div>
	</div>
{:else}
	<div class="swap" bind:this={fields} data-testid="swap-form">
		<p class="lead">Each does the same job. Best fit first.</p>
		<ChoiceGroup
			legend={`Swap ${lift} for`}
			hideLegend
			variant="card"
			{options}
			bind:value={toExerciseId}
			error={errors.toExerciseId}
			data-testid="swap-alternatives"
		/>

		<div class="never">
			<Toggle
				label={`Never give me ${lift} again`}
				description={never
					? 'Saved in Profile → Exercises, and swapped in every session from today.'
					: undefined}
				bind:checked={never}
				data-testid="swap-never"
			/>
		</div>

		{#if failure}
			<div class="failure"><Notice tone="danger" data-testid="swap-failure">{failure}</Notice></div>
		{/if}
	</div>
{/if}

<style>
	.swap,
	.empty,
	.failed {
		display: grid;
		padding-bottom: var(--space-2);
	}

	/* Under the title: what the list is, in one line (Paper, "Swap one lift"). */
	.lead {
		padding: var(--space-1-5) 0 var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* The switch row under the choices; its panel is gone (Paper). */
	.never {
		padding-top: var(--space-4);
	}

	.failure {
		padding-top: var(--space-4);
	}

	/* One secondary line while the alternatives stream. */
	.said {
		padding-bottom: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The red line, then Try again as the strong text link. */
	.failed {
		justify-items: start;
		gap: var(--space-3);
	}

	.again {
		display: inline-flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-button);
	}

	.again[aria-busy='true'] {
		opacity: 0.6;
	}

	.stuck {
		padding-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text);
	}

	/* Update your equipment, a hairline above it (Paper, "Nothing fits"). */
	.equipment {
		border-top: 1px solid var(--color-hairline);
	}
</style>
