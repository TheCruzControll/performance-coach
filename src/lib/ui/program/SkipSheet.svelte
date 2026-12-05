<!--
  @component
  Skip a planned session, inside EditSheetHost, which loads it when the sheet opens and titles it
  ('Skip Saturday’s run'). Instrument v2 (Paper, 4 · Train "Skip it", v2/08b1): one sentence says
  what skipping does before anything is saved (the rest of the week stays as it is, and a skipped
  session can't be moved or changed afterwards), then one optional field takes the reason, which
  its decision keeps. The host's button is a quiet 'Skip it': skipping is allowed, not encouraged.
  Once skipped it stays skipped: there is no undo. A version conflict is the host's to say. Validation
  (zod) loads with the sheet.
-->
<script lang="ts">
	import { applyAction, type ActionResult } from '$app/forms';
	import { focusFirstError, post } from '#lib/client/profile-form.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import Notice from '../components/Notice.svelte';
	import TextField from '../components/TextField.svelte';
	import type { EditAction } from './EditSheetHost.svelte';

	interface Props {
		/** The session, by lineage, on the version the screen shows. */
		lineage: string;
		title: string;
		version: number;
		/** The plan changed since the screen loaded: the host says so, and loads the latest. */
		onconflict?: () => void;
	}

	let { lineage, title, version, onconflict }: Props = $props();

	const UNREACHABLE = 'Can’t reach the server. Check your connection, then try again.';
	const NOT_SAVED = 'That didn’t save. Try again.';

	// The services' own schema, loaded with the sheet; without it the server checks alone.
	const checker = Promise.all([
		import('#lib/domain/training/edits.ts'),
		import('#lib/domain/validation.ts')
	]).then(
		([{ skipSessionSchema }, { validate }]) =>
			(value: unknown) =>
				validate(skipSessionSchema, value)
	);
	checker.catch(() => {});

	let reason = $state('');
	let errors = $state<FieldErrors>({});
	let failure = $state<string | null>(null);
	let fields = $state<HTMLElement>();

	/** EditSheetHost's button: a quiet Skip it (Paper: "Skipping is allowed, not encouraged"). */
	export function action(): EditAction {
		return { label: 'Skip it', variant: 'secondary' };
	}

	/** EditSheetHost's save: validate, then post the skip with the version shown and its own reason. */
	export async function submit(): Promise<string | null> {
		failure = null;
		const skip = { sessionLineage: lineage, reason: reason.trim() || undefined };
		const checked = (await checker.catch(() => null))?.(skip);
		if (checked && !checked.ok) {
			errors = checked.errors;
			focusFirstError(fields);
			return null;
		}
		errors = {};
		let result: ActionResult;
		try {
			result = await post('?/skip', { ...skip, version });
		} catch {
			failure = UNREACHABLE;
			return null;
		}
		if (result.type === 'success') {
			const skipped = result.data as { version: number };
			return `Skipped ${title} · version ${skipped.version}`;
		}
		if (result.type === 'failure') {
			const data = result.data;
			const found = (data?.errors ?? {}) as FieldErrors;
			if (data?.reason === 'version') onconflict?.();
			else if (Object.keys(found).length) {
				errors = found;
				failure = found.sessionLineage ?? found[''] ?? null;
				focusFirstError(fields);
			} else failure = typeof data?.message === 'string' ? data.message : NOT_SAVED;
		} else await applyAction(result);
		return null;
	}
</script>

<div class="skip" bind:this={fields} data-testid="skip-form">
	<p class="lead">
		The rest of the week stays as it is. A skipped session can’t be moved or changed afterwards.
	</p>

	<div class="reason">
		<TextField
			label="Why, if you want to say"
			optional
			bind:value={reason}
			error={errors.reason}
			placeholder="Sick, travelling, too sore"
			maxlength={200}
			data-testid="skip-reason"
		/>
	</div>

	{#if failure}<Notice tone="danger" data-testid="skip-failure">{failure}</Notice>{/if}
</div>

<style>
	.lead {
		padding-bottom: var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.reason {
		padding-bottom: var(--space-7);
	}
</style>
