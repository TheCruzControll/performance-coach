<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { addPasskey, PasskeyError } from '#lib/client/passkeys.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import AuthScreen from '../../AuthScreen.svelte';
	import DeviceWords from '../../DeviceWords.svelte';
	import {
		codesLeftLede,
		type Line,
		NEW_PASSKEY,
		SIGN_IN,
		SOMETHING_WRONG,
		WRONG_ADDRESS
	} from '../../auth-words.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let busy = $state(false);
	/** The red line of the last attempt that failed: the lede becomes it, and the button says Try again. */
	let error = $state<string | null>(null);

	async function create() {
		if (busy) return;
		busy = true;
		error = null;
		try {
			await addPasskey();
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() + a query
			await goto(`${resolve('/(app)/profile/security')}?recovered=1`, {
				replaceState: true,
				invalidateAll: true
			});
		} catch (err) {
			if (err instanceof PasskeyError && err.kind === 'signed-out') {
				// The recovery session ran out while the owner was here: sign-in says so (S9).
				busy = false;
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolve() + a query
				await goto(`${resolve('/')}?recovery=ended`, { replaceState: true });
				return;
			}
			error = err instanceof PasskeyError ? err.message : SOMETHING_WRONG;
			busy = false;
		}
	}

	// Cancel signs out. Workout changes not synced yet are flushed first (this session's sync is
	// refused at once, as it is not a full session) and the owner is asked before signing out
	// deletes them (the offline workout sync ADR). Sign-out, the check and its sheet load on intent.
	let leaving = $state(false);
	const pendingSheet = () => import('#lib/ui/components/SignOutPendingSheet.svelte');
	let sheet = $state<ReturnType<typeof pendingSheet> | null>(null);
	let asking = $state(false);
	let unsynced = $state(0);

	function loadSheet() {
		// A chunk that failed to load (offline) is fetched again on the next try.
		sheet ??= pendingSheet().catch((error: unknown) => {
			sheet = null;
			throw error;
		});
		return sheet;
	}

	// The flow itself (flush, recount, sign out) is signout.ts's; this screen holds the sheet.
	async function cancel() {
		if (leaving) return;
		leaving = true;
		try {
			const { signOutIfSynced } = await import('#lib/client/signout.ts');
			const left = await signOutIfSynced();
			if (left > 0) await ask(left);
		} catch {
			failed();
		}
	}

	/** The sheet's red row ("Sign out and delete them"), unless more changes arrived since it asked: then it asks again. */
	async function deleteAndLeave() {
		if (leaving) return;
		leaving = true;
		try {
			const { signOutDeleting } = await import('#lib/client/signout.ts');
			const more = await signOutDeleting(unsynced, () => (asking = false));
			if (more > 0) await ask(more);
		} catch {
			failed();
		}
	}

	async function ask(count: number) {
		await loadSheet();
		unsynced = count;
		asking = true;
		leaving = false;
	}

	function failed() {
		leaving = false;
		toast.show('Can’t reach the server to sign out.', { tone: 'danger' });
	}

	/** The lede: the wrong address's reason, the red line, or the codes left (P1, P2). */
	const ledeLine: Line = $derived(
		data.unavailable ? data.unavailable : error ? error : codesLeftLede(data.remaining)
	);
</script>

<svelte:head>
	<title>New passkey · Performance Coach</title>
</svelte:head>

{#snippet say(line: Line)}
	{#if typeof line === 'string'}
		{line}
	{:else}
		<DeviceWords phone={line.phone} desk={line.desk} />
	{/if}
{/snippet}

<AuthScreen
	title={data.unavailable ? WRONG_ADDRESS : NEW_PASSKEY.title}
	size={data.unavailable ? 'display' : 'page'}
	alert={Boolean(error) && !data.unavailable}
	ledeTestId={data.unavailable ? undefined : error ? 'recover-error' : 'codes-left'}
	data-testid="recover-passkey-screen"
>
	{#snippet lede()}{@render say(ledeLine)}{/snippet}

	{#snippet actions()}
		{#if !data.unavailable}
			<Button size="lg" block loading={busy} onclick={create} data-testid="create-recovery-passkey">
				{busy ? SIGN_IN.waiting : error ? SIGN_IN.tryAgain : NEW_PASSKEY.create}
			</Button>
		{/if}
		<Button
			variant="ghost"
			size="sm"
			loading={leaving}
			onclick={cancel}
			data-testid="recover-cancel"
		>
			{NEW_PASSKEY.cancel}
		</Button>
	{/snippet}
</AuthScreen>

{#if sheet}
	{#await sheet then { default: SignOutPendingSheet }}
		<SignOutPendingSheet
			bind:open={asking}
			count={unsynced}
			onconfirm={deleteAndLeave}
			stay="Stay and make a passkey"
		/>
	{/await}
{/if}
