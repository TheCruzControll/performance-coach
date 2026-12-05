<!--
  @component
  The Security screens' sheets — rename or remove a passkey, make new recovery codes (the codes
  are handed to the screen that shows them once, never kept here), sign another device out
  (Devices), and confirm it's the owner with a passkey when the server asks for it (step-up)
  before retrying the action. Interaction-only UI: each screen imports this on first intent
  (pointerdown) or tap, so it never weighs on its initial JavaScript. Every form posts to
  Security's own actions, whichever screen it is open on.
-->
<script lang="ts" module>
	export interface PasskeyTarget {
		id: string;
		nickname: string;
	}

	/** Another signed-in device (Devices), with its sheet's sentence (./words.ts). */
	export interface DeviceTarget {
		id: string;
		/** "Safari on Mac": the sheet's title and the toast's words. */
		device: string;
		sentence: string;
	}

	export type SheetRequest =
		| { kind: 'rename'; passkey: PasskeyTarget }
		| { kind: 'remove'; passkey: PasskeyTarget }
		/** New codes replace the old set; `onCodes` takes the new codes, once, and keeps none. */
		| { kind: 'regenerate'; onCodes: (codes: string[]) => void }
		| { kind: 'device'; session: DeviceTarget }
		/** The server answered `reauth_required`: confirm with a passkey, then `retry`. */
		| { kind: 'reauth'; retry: () => void };
</script>

<script lang="ts">
	import { enhance, type ActionResult, type SubmitFunction } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';

	interface Props {
		/** The sheet to show; set to null when it closes. */
		request: SheetRequest | null;
	}

	let { request = $bindable() }: Props = $props();

	// Each sheet keeps its target while it animates out after `request` is cleared.
	let target = $state<PasskeyTarget | null>(null);
	let nickname = $state('');
	let renameOpen = $state(false);
	let removeOpen = $state(false);
	let regenerateOpen = $state(false);
	let regenerateForm = $state<HTMLFormElement>();
	/** Where the new codes go when the server makes them: the screen that shows them, once. */
	let regenerateTo: ((codes: string[]) => void) | null = null;
	let pending = $state(false);
	let device = $state<DeviceTarget | null>(null);
	let deviceOpen = $state(false);
	let deviceForm = $state<HTMLFormElement>();
	let reauthOpen = $state(false);
	let reauthError = $state<string | null>(null);
	let verifying = $state(false);
	let retry: (() => void) | null = null;

	$effect(() => {
		const next = request;
		if (!next) return;
		if (next.kind === 'rename' || next.kind === 'remove') target = next.passkey;
		if (next.kind === 'rename') {
			nickname = next.passkey.nickname;
			renameOpen = true;
		} else if (next.kind === 'remove') removeOpen = true;
		else if (next.kind === 'regenerate') {
			regenerateTo = next.onCodes;
			regenerateOpen = true;
		} else if (next.kind === 'device') {
			device = next.session;
			deviceOpen = true;
		} else confirm(next.retry);
	});

	function closed() {
		request = null;
	}

	// ---- step-up: over the sheet that asked (or on its own), then retry the action ----------
	function confirm(action: () => void) {
		retry = action;
		reauthError = null;
		reauthOpen = true;
	}

	function reauthClosed() {
		// Dismissed (Cancel, Escape, swipe) before confirming: the refused action never ran.
		if (retry) toast.show('Nothing was changed.', { tone: 'neutral' });
		retry = null;
		if (request?.kind === 'reauth') closed();
	}

	async function verify() {
		verifying = true;
		reauthError = null;
		try {
			const { reauthenticate, PasskeyError } = await import('#lib/client/passkeys.ts');
			try {
				await reauthenticate();
			} catch (err) {
				reauthError =
					err instanceof PasskeyError ? err.message : 'Something went wrong. Try again.';
				return;
			}
			const action = retry;
			retry = null;
			reauthOpen = false;
			reauthClosed();
			action?.();
		} finally {
			verifying = false;
		}
	}

	const needsPasskey = (result: ActionResult) =>
		result.type === 'failure' && result.data?.code === 'reauth_required';

	/** Shared `use:enhance` handler: toast the outcome, refresh the screen, close the sheet. */
	function submit(message: string, close: () => void): SubmitFunction {
		return ({ formElement }) => {
			pending = true;
			return async ({ result, update }) => {
				pending = false;
				if (result.type === 'success') {
					toast.show(message, { tone: 'positive' });
					close();
				} else if (needsPasskey(result)) {
					confirm(() => formElement.requestSubmit());
				} else if (result.type === 'failure') {
					toast.show(String(result.data?.error ?? 'That didn’t work. Try again.'), {
						tone: 'danger'
					});
				}
				await update({ reset: false });
			};
		};
	}

	/**
	 * Make new codes. The new set goes to the screen that shows it, once, and nowhere else: not
	 * through `update()`, which would leave it in SvelteKit's page form data, so the screen's count
	 * is refreshed by `invalidateAll()` alone. A refusal asks for a passkey first, as everywhere.
	 */
	const regenerate: SubmitFunction = ({ formElement }) => {
		pending = true;
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'success' && Array.isArray(result.data?.codes)) {
				const onCodes = regenerateTo;
				regenerateTo = null;
				regenerateOpen = false;
				closed();
				onCodes?.(result.data.codes as string[]);
				await invalidateAll();
				return;
			}
			if (needsPasskey(result)) confirm(() => formElement.requestSubmit());
			else toast.show('Couldn’t make new codes. Try again.', { tone: 'danger' });
			// A failure's result names the action's own page; stay on the screen that asked.
			await update({ reset: false, navigate: false });
		};
	};

	/** The row is a button (ListRow), so it submits the form itself, once. */
	function makeNewCodes() {
		if (!pending) regenerateForm?.requestSubmit();
	}

	// ---- another device (Devices): its sheet's one red row signs it out ---------------------
	/** The row is a button (ListRow), so it submits the form itself, once. */
	function signItOut() {
		if (!pending) deviceForm?.requestSubmit();
	}

	/**
	 * A device signed out takes its row, the sheet's opener, with it: the focus lands on Devices'
	 * title instead (as a removed class's lands on Add a class, ScheduleEditor), once the sheet
	 * has closed, and only while it is nowhere else (the page's body, or a sheet closing).
	 */
	function landOnDevices() {
		const title = document.querySelector<HTMLElement>('[data-devices-title]');
		const nowhere = () => {
			const at = document.activeElement;
			return !at || at === document.body || !!at.closest('dialog');
		};
		if (title && nowhere()) returnFocus(title, nowhere);
	}

	const revoke: SubmitFunction = ({ formElement }) => {
		pending = true;
		const name = device?.device ?? 'that device';
		return async ({ result, update }) => {
			pending = false;
			// Already ended elsewhere: its row goes with the refresh, so its sheet goes too.
			const ended = result.type === 'failure' && result.data?.code === 'not_found';
			const gone = result.type === 'success' || ended;
			if (gone) {
				deviceOpen = false;
				closed();
			}
			if (result.type === 'success') {
				toast.show(`Signed out ${name}`, { tone: 'positive' });
			} else if (needsPasskey(result)) {
				confirm(() => formElement.requestSubmit());
			} else if (result.type === 'failure') {
				toast.show(String(result.data?.error ?? 'That didn’t work. Try again.'), {
					tone: 'danger'
				});
			}
			// The action is Security's: stay on Devices and refresh it, never go to Security.
			// An ended session's row goes too: a failure does not refresh by default, so ask for it.
			await update({ reset: false, navigate: false, refreshAll: gone });
			if (gone) landOnDevices();
		};
	};

	/** "Keep the ones I have": nothing changes, the sheet just goes. */
	function keepCodes() {
		regenerateOpen = false;
		closed();
	}
</script>

<BottomSheet
	bind:open={renameOpen}
	title="Rename passkey"
	onclose={closed}
	data-testid="rename-sheet"
>
	<form
		method="POST"
		action="?/rename"
		class="sheet-form"
		use:enhance={submit('Passkey renamed', () => {
			renameOpen = false;
			closed();
		})}
	>
		<input type="hidden" name="id" value={target?.id ?? ''} />
		<TextField
			label="Name"
			name="nickname"
			bind:value={nickname}
			maxlength={64}
			required
			hint="For example “iPhone 15 Pro” or “YubiKey”."
			data-testid="passkey-nickname"
		/>
		<Button type="submit" block loading={pending} data-testid="save-nickname">Save</Button>
	</form>
</BottomSheet>

<BottomSheet
	bind:open={removeOpen}
	title="Remove {target?.nickname ?? 'passkey'}?"
	description="You won’t be able to sign in with it any more. Devices that signed in with it are signed out."
	onclose={closed}
	data-testid="remove-sheet"
>
	<form
		method="POST"
		action="?/remove"
		class="sheet-form"
		use:enhance={submit('Passkey removed', () => {
			removeOpen = false;
			closed();
		})}
	>
		<input type="hidden" name="id" value={target?.id ?? ''} />
		<Button
			type="submit"
			variant="danger"
			block
			icon="trash"
			loading={pending}
			data-testid="confirm-remove"
		>
			Remove passkey
		</Button>
		<Button
			variant="ghost"
			block
			onclick={() => {
				removeOpen = false;
				closed();
			}}
		>
			Keep it
		</Button>
	</form>
</BottomSheet>

<!-- A row with no chevron that is not red: an empty trailing snippet (DiscardSheet's trick). -->
{#snippet plain()}{/snippet}

<BottomSheet
	bind:open={regenerateOpen}
	title="Make new codes?"
	description="Your current codes stop working straight away. You’ll see the new ones once."
	onclose={() => {
		// A request already sent still replaces the codes, so its answer must still reach the screen.
		if (!pending) regenerateTo = null;
		closed();
	}}
	data-testid="regenerate-sheet"
>
	<form
		method="POST"
		action="{resolve('/(app)/profile/security')}?/regenerate"
		class="sheet-form"
		bind:this={regenerateForm}
		use:enhance={regenerate}
	>
		<ListRow
			title="Make new codes"
			trailing={plain}
			aria-busy={pending}
			onclick={makeNewCodes}
			data-testid="confirm-regenerate"
		/>
		<ListRow
			title="Keep the ones I have"
			muted
			trailing={plain}
			onclick={keepCodes}
			data-testid="keep-codes"
		/>
	</form>
</BottomSheet>

<BottomSheet
	bind:open={deviceOpen}
	title={device?.device ?? ''}
	description={device?.sentence}
	onclose={closed}
	data-testid="device-sheet"
>
	<form
		method="POST"
		action="{resolve('/(app)/profile/security')}?/revoke"
		bind:this={deviceForm}
		use:enhance={revoke}
	>
		<input type="hidden" name="id" value={device?.id ?? ''} />
		<ListRow
			title="Sign it out"
			danger
			aria-busy={pending}
			onclick={signItOut}
			data-testid="revoke-session"
		/>
	</form>
</BottomSheet>

<!-- Asked once, over the sheet the server refused (or on its own): one filled button. -->
<BottomSheet
	bind:open={reauthOpen}
	title="Confirm it’s you"
	description="Changes to passkeys, codes and devices need one of your passkeys. I won’t ask again for 5 minutes."
	onclose={reauthClosed}
	data-testid="reauth-sheet"
>
	<div class="reauth">
		{#if reauthError}
			<!-- One red line: what happened, then why. -->
			<Notice tone="danger" data-testid="reauth-error">Nothing was changed. {reauthError}</Notice>
		{/if}
		<Button size="lg" block loading={verifying} onclick={verify} data-testid="reauth-continue">
			Continue with passkey
		</Button>
		<div class="cancel">
			<Button
				variant="ghost"
				onclick={() => {
					reauthOpen = false;
					reauthClosed();
				}}
			>
				Cancel
			</Button>
		</div>
	</div>
</BottomSheet>

<style>
	.sheet-form {
		display: grid;
		gap: var(--space-3);
		padding-bottom: var(--space-2);
	}

	/* The red line 12 px over Continue; Cancel centred 20 px under it (Paper, "Confirm it's you"). */
	.reauth {
		display: grid;
		gap: var(--space-3);
	}

	.cancel {
		display: flex;
		justify-content: center;
		margin-top: var(--space-2);
	}
</style>
