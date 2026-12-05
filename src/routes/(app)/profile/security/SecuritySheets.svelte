<!--
  @component
  The Security screens' sheets — a passkey's (what it is, Rename it, Remove it), naming or removing
  it (naming also right after Add a passkey), make new recovery codes (the codes are handed to the
  screen that shows them once, never kept here), sign another device out (Devices), and confirm
  it's the owner with a passkey when the server asks for it (step-up) before retrying the action.
  One sheet at a time: a passkey's sheet closes as Rename or Remove opens, and the step-up alone
  opens over the sheet the server refused.
  Interaction-only UI: each screen imports this on first intent (pointerdown) or tap, so it never
  weighs on its initial JavaScript. Every form posts to Security's own actions, whichever screen
  it is open on.
-->
<script lang="ts" module>
	export interface PasskeyTarget {
		id: string;
		nickname: string;
	}

	/** A passkey on Security's list, with its sheet's sentence (./words.ts, passkeySentence). */
	export interface PasskeyDetail extends PasskeyTarget {
		sentence: string;
	}

	/** Another signed-in device (Devices), with its sheet's sentence (./words.ts). */
	export interface DeviceTarget {
		id: string;
		/** "Safari on Mac": the sheet's title and the toast's words. */
		device: string;
		sentence: string;
	}

	export type SheetRequest =
		/** A passkey's own sheet; `only` while it is the account's one passkey, which stays. */
		| { kind: 'passkey'; passkey: PasskeyDetail; only: boolean }
		| { kind: 'rename'; passkey: PasskeyTarget }
		/**
		 * The same sheet, right after Add a passkey: closing it keeps the name the server gave, and
		 * the focus goes back to Add a passkey, which opened it.
		 */
		| { kind: 'name'; passkey: PasskeyTarget }
		| { kind: 'remove'; passkey: PasskeyTarget }
		/**
		 * New codes replace the old set; `onCodes` takes the new codes, once, and keeps none.
		 * `onSending` says when a request for them is on its way and when its answer is in, so the
		 * screen can tell an owner who leaves meanwhile that a new set may have been made.
		 */
		| {
				kind: 'regenerate';
				onCodes: (codes: string[]) => void;
				onSending: (sending: boolean) => void;
		  }
		| { kind: 'device'; session: DeviceTarget }
		/** The server answered `reauth_required`: confirm with a passkey, then `retry`. */
		| { kind: 'reauth'; retry: () => void };
</script>

<script lang="ts">
	import { tick } from 'svelte';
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
	let detail = $state<PasskeyDetail | null>(null);
	let only = $state(false);
	let passkeyOpen = $state(false);
	let nickname = $state('');
	let renameOpen = $state(false);
	/** The name's sheet is a new passkey's, opened by Add a passkey (kind `name`). */
	let naming = false;
	let removeOpen = $state(false);
	let removeForm = $state<HTMLFormElement>();
	let regenerateOpen = $state(false);
	let regenerateForm = $state<HTMLFormElement>();
	/** Where the new codes go when the server makes them: the screen that shows them, once. */
	let regenerateTo: ((codes: string[]) => void) | null = null;
	/** Tells the screen that asked when a request for new codes is on its way, and when it is back. */
	let regenerateSending: ((sending: boolean) => void) | null = null;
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
		if (
			next.kind === 'passkey' ||
			next.kind === 'rename' ||
			next.kind === 'name' ||
			next.kind === 'remove'
		) {
			target = { id: next.passkey.id, nickname: next.passkey.nickname };
			naming = next.kind === 'name';
		}
		if (next.kind === 'passkey') {
			detail = next.passkey;
			only = next.only;
			passkeyOpen = true;
		} else if (next.kind === 'rename' || next.kind === 'name') {
			nickname = next.passkey.nickname;
			renameOpen = true;
		} else if (next.kind === 'remove') removeOpen = true;
		else if (next.kind === 'regenerate') {
			regenerateTo = next.onCodes;
			regenerateSending = next.onSending;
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

	/** The focus is nowhere the owner put it: on the page's body, or in a sheet that is closing. */
	function nowhere() {
		const at = document.activeElement;
		return !at || at === document.body || !!at.closest('dialog');
	}

	/**
	 * Naming and removing a passkey open from its sheet, which has closed by then, so their opener
	 * is gone: once they close, the focus lands on the passkey's row in Security's list, or on Add
	 * a passkey when that passkey has just been removed. A new passkey's name was asked by Add a
	 * passkey, so the focus goes back there (its button was busy as it opened, so the sheet holds
	 * no opener to return to).
	 */
	function landOnPasskey() {
		const id = naming ? undefined : target?.id;
		void tick().then(() => {
			const row = id
				? document.querySelector<HTMLElement>(`[data-passkey-id="${CSS.escape(id)}"] .row`)
				: null;
			const to = row ?? document.querySelector<HTMLElement>('[data-testid="add-passkey"]');
			if (to && nowhere()) returnFocus(to, nowhere);
		});
	}

	/**
	 * Shared `use:enhance` handler for a passkey's name and its removal: toast the outcome, refresh
	 * the screen, close the sheet, and then land the focus (landOnPasskey).
	 */
	function submit(message: string, close: () => void): SubmitFunction {
		return ({ formElement }) => {
			pending = true;
			return async ({ result, update }) => {
				pending = false;
				const done = result.type === 'success';
				if (done) {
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
				// After the refresh: a removed passkey's row has gone by then.
				if (done) landOnPasskey();
			};
		};
	}

	// ---- a passkey's sheet: Rename it and Remove it each hand over to a sheet of their own ----
	function renameIt() {
		if (!target) return;
		passkeyOpen = false;
		request = { kind: 'rename', passkey: { id: target.id, nickname: target.nickname } };
	}

	function removeIt() {
		if (!target) return;
		passkeyOpen = false;
		request = { kind: 'remove', passkey: { id: target.id, nickname: target.nickname } };
	}

	/** Naming or removing closed without a change (Escape, the scrim, Close, Keep it). */
	function passkeyClosed() {
		closed();
		landOnPasskey();
	}

	/** The row is a button (ListRow), so it submits the form itself, once. */
	function removePasskey() {
		if (!pending) removeForm?.requestSubmit();
	}

	function keepPasskey() {
		removeOpen = false;
		passkeyClosed();
	}

	/**
	 * Make new codes. The new set goes to the screen that shows it, once, and nowhere else: not
	 * through `update()`, which would leave it in SvelteKit's page form data, so the screen's count
	 * is refreshed by `invalidateAll()` alone. A refusal asks for a passkey first, as everywhere,
	 * unless the owner has backed out of the sheet (or left the screen) while the request was on its
	 * way: then the form that sent it is gone, so nothing is asked over it and the owner is told
	 * nothing was made. If the sheet has been opened again meanwhile, it stays open and usable, and
	 * keeps where its codes go; the screen forgets that only once no sheet is open to use it.
	 */
	const regenerate: SubmitFunction = ({ formElement }) => {
		pending = true;
		// The screen that asked hears when this request is back, whatever has opened since.
		const sending = regenerateSending;
		sending?.(true);
		return async ({ result, update }) => {
			pending = false;
			if (result.type === 'success' && Array.isArray(result.data?.codes)) {
				const onCodes = regenerateTo;
				regenerateTo = null;
				regenerateOpen = false;
				closed();
				onCodes?.(result.data.codes as string[]);
				sending?.(false);
				await invalidateAll();
				return;
			}
			sending?.(false);
			// The form that sent this is still open: a sheet opened again since holds a new form.
			const asking = regenerateOpen && formElement.isConnected;
			// A sheet opened again since this was sent has set where its own codes go: keep that.
			if (!regenerateOpen) regenerateTo = null;
			if (needsPasskey(result)) {
				if (asking) confirm(() => formElement.requestSubmit());
				else toast.show('Nothing was changed.', { tone: 'neutral' });
			} else toast.show('Couldn’t make new codes. Try again.', { tone: 'danger' });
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

<!-- A row with no chevron that is not red: an empty trailing snippet (DiscardSheet's trick). -->
{#snippet plain()}{/snippet}

<!-- A passkey (Paper, "A passkey"): what it is and when it was used, then what can be done with
     it. The only passkey has no Remove, and says why; the server refuses its removal anyway. -->
<BottomSheet
	bind:open={passkeyOpen}
	title={detail?.nickname ?? ''}
	description={detail?.sentence}
	onclose={closed}
	data-testid="passkey-sheet"
>
	<ListRow
		title="Rename it"
		aria-haspopup="dialog"
		onclick={renameIt}
		data-testid="rename-passkey"
	/>
	{#if only}
		<p class="only" data-testid="only-passkey">
			Your only passkey can’t be removed. Add another first, so losing one device never locks you
			out.
		</p>
	{:else}
		<ListRow
			title="Remove it"
			danger
			aria-haspopup="dialog"
			onclick={removeIt}
			data-testid="remove-passkey"
		/>
	{/if}
</BottomSheet>

<!-- Name this passkey (Paper, "Rename passkey"): the title asks, so the field's label is for
     assistive tech only; one filled button. -->
<BottomSheet
	bind:open={renameOpen}
	title="Name this passkey"
	onclose={passkeyClosed}
	data-testid="rename-sheet"
>
	<form
		method="POST"
		action="{resolve('/(app)/profile/security')}?/rename"
		class="name-form"
		use:enhance={submit('Passkey renamed', () => {
			renameOpen = false;
			closed();
		})}
	>
		<input type="hidden" name="id" value={target?.id ?? ''} />
		<TextField
			label="Name"
			hideLabel
			name="nickname"
			bind:value={nickname}
			maxlength={64}
			required
			hint="Something you’ll recognise, like the device it lives on."
			data-testid="passkey-nickname"
		/>
		<Button type="submit" size="lg" block loading={pending} data-testid="save-nickname">
			Save
		</Button>
	</form>
</BottomSheet>

<!-- Remove {name}? (Paper, "Remove passkey"): the red row removes it, the plain one keeps it. -->
<BottomSheet
	bind:open={removeOpen}
	title="Remove {target?.nickname ?? 'passkey'}?"
	description="You won’t be able to sign in with it any more. Devices that signed in with it are signed out."
	onclose={passkeyClosed}
	data-testid="remove-sheet"
>
	<form
		method="POST"
		action="{resolve('/(app)/profile/security')}?/remove"
		bind:this={removeForm}
		use:enhance={submit('Passkey removed', () => {
			removeOpen = false;
			closed();
		})}
	>
		<input type="hidden" name="id" value={target?.id ?? ''} />
		<ListRow
			title="Remove passkey"
			danger
			aria-busy={pending}
			onclick={removePasskey}
			data-testid="confirm-remove"
		/>
		<ListRow title="Keep it" trailing={plain} onclick={keepPasskey} data-testid="keep-passkey" />
	</form>
</BottomSheet>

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
	/* Make new codes? Its two rows touch, a hairline between them, as Remove's and a device's do. */
	.sheet-form {
		display: grid;
		padding-bottom: var(--space-2);
	}

	/* Why the only passkey has no Remove, 12 px under Rename it. */
	.only {
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* The name's field, its hint 8 px under it (TextField's), and Save 28 px under the hint. */
	.name-form {
		display: grid;
		gap: var(--space-7);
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
