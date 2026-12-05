<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		cancelPendingPasskeyRequest,
		passkeySupport,
		PasskeyError,
		signInWithPasskey
	} from '#lib/client/passkeys.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import AuthScreen from './AuthScreen.svelte';
	import {
		deleteKeptLabel,
		keptLede,
		openAddressLabel,
		RECOVERY_ENDED,
		SIGN_IN,
		SIGNED_OUT,
		signInError,
		UNSUPPORTED,
		WAITING,
		WRONG_ADDRESS,
		wrongAddressLede,
		type Line
	} from './auth-words.ts';
	import DeviceWords from './DeviceWords.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** A passkey request is on its way (S2). */
	let busy = $state(false);
	/** The owner pressed Cancel while it was: its ending is not an error. */
	let cancelling = false;
	/** The red line of the last attempt that failed (S3, S4). */
	let failure = $state<Line | null>(null);
	/** This browser has no WebAuthn (S5). */
	let unsupported = $state(false);
	/** Unsynced workout changes a signed-out URL without sign-out's marker kept on this device. */
	let kept = $state(0);
	/** The signed-out clean-up did not run, so the screen does not say nothing is left. */
	let clearFailed = $state(false);
	/** The sign-in button, given the focus back when an attempt ends. */
	let signInButton: HTMLElement | null = null;

	type Screen =
		| 'unavailable'
		| 'unsupported'
		| 'waiting'
		| 'error'
		| 'recovery-ended'
		| 'kept'
		| 'signed-out'
		| 'sign-in';

	/**
	 * The state the screen shows, first match wins: the wrong address (S6), a browser without
	 * passkeys (S5), waiting (S2), a failed attempt (S3, S4), signed out with changes kept (S8),
	 * signed out (S7), sign in (S1).
	 */
	const screen: Screen = $derived(
		data.unavailable
			? 'unavailable'
			: unsupported
				? 'unsupported'
				: busy
					? 'waiting'
					: failure
						? 'error'
						: data.recoveryEnded
							? 'recovery-ended'
							: data.signedOut && kept > 0
								? 'kept'
								: data.signedOut && !clearFailed
									? 'signed-out'
									: 'sign-in'
	);

	const ledeLine: Line = $derived.by(() => {
		switch (screen) {
			case 'unavailable':
				return data.unavailable ? wrongAddressLede(data.unavailable) : SIGN_IN.lede;
			case 'unsupported':
				return UNSUPPORTED.lede;
			case 'waiting':
				return WAITING;
			case 'error':
				return failure ?? SIGN_IN.lede;
			case 'recovery-ended':
				return RECOVERY_ENDED.lede;
			case 'kept':
				return keptLede(kept);
			case 'signed-out':
				return SIGNED_OUT;
			default:
				return SIGN_IN.lede;
		}
	});

	const LEDE_TEST_IDS: Partial<Record<Screen, string>> = {
		error: 'signin-error',
		'recovery-ended': 'recovery-ended',
		kept: 'signed-out-kept',
		'signed-out': 'signed-out-notice'
	};

	async function finish(redirectTo: string) {
		// A same-origin path the server already vetted (safeReturnPath), e.g. /today or ?next=.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(redirectTo, { replaceState: true, invalidateAll: true });
	}

	function explain(err: unknown) {
		if (err instanceof PasskeyError && err.kind === 'unsupported') {
			unsupported = true;
			return;
		}
		failure =
			err instanceof PasskeyError ? signInError(err.kind, err.message) : signInError(null, null);
	}

	async function signIn(event: MouseEvent) {
		if (busy) return;
		signInButton = event.currentTarget as HTMLElement;
		busy = true;
		cancelling = false;
		failure = null;
		try {
			const { redirectTo } = await signInWithPasskey({ next: data.next });
			await finish(redirectTo);
		} catch (err) {
			// Cancelled by the owner: back to the screen as it was, with no red line. Only the abort
			// itself is silent: a Cancel pressed before the browser's prompt existed stops nothing. A
			// failure the server reports after it (a passkey it does not accept, the network) still gets
			// its line. A user verification the browser refuses (NotAllowedError) is kind 'cancelled', so
			// after a Cancel it is silent too; without a Cancel it gets the cancelled line.
			const aborted = cancelling && err instanceof PasskeyError && err.kind === 'cancelled';
			if (!aborted) explain(err);
			busy = false;
			await tick();
			// The button was busy (disabled) and Cancel is gone, which drops keyboard focus: give it
			// back to the button, so the next press tries again.
			const lost = !document.activeElement || document.activeElement === document.body;
			if (lost && signInButton?.isConnected) signInButton.focus();
		}
	}

	/**
	 * Stop the browser's passkey request. Once the server is checking the passkey, the sign-in
	 * may still go through.
	 */
	function cancel() {
		cancelling = true;
		void cancelPendingPasskeyRequest();
	}

	async function deleteKept() {
		const { clearDeviceAccountData } = await import('#lib/client/signout.ts');
		await clearDeviceAccountData();
		kept = 0;
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(location.href);
			toast.show(UNSUPPORTED.copied);
		} catch {
			toast.show(UNSUPPORTED.copyFailed, { tone: 'danger' });
		}
	}

	onMount(() => {
		void (async () => {
			if (data.signedOut) {
				// Also covers a sign-out submitted without JavaScript, which keeps unsynced changes.
				try {
					const { clearAfterSignedOutUrl } = await import('#lib/client/signout.ts');
					kept = (await clearAfterSignedOutUrl()).kept;
				} catch {
					// the chunk did not load: nothing was deleted
					clearFailed = true;
				}
			}
			if (data.unavailable) return;
			// A button only (the owner's decision, v2/04): no passkey field, so no autofill
			// (conditional UI) request. The passkey is asked for when the button is pressed.
			const support = await passkeySupport();
			if (!support.webauthn) unsupported = true;
		})();
		// Leaving the screen stops a request still on its way.
		return () => void cancelPendingPasskeyRequest();
	});
</script>

<svelte:head>
	<title>Sign in · Performance Coach</title>
</svelte:head>

{#snippet say(line: Line)}
	{#if typeof line === 'string'}
		{line}
	{:else}
		<DeviceWords phone={line.phone} desk={line.desk} />
	{/if}
{/snippet}

<AuthScreen
	title={screen === 'unavailable'
		? WRONG_ADDRESS
		: screen === 'unsupported'
			? UNSUPPORTED.title
			: SIGN_IN.title}
	size={screen === 'unavailable' || screen === 'unsupported' ? 'display' : 'question'}
	alert={screen === 'error' || screen === 'recovery-ended'}
	ledeTestId={LEDE_TEST_IDS[screen]}
	data-testid="signin-screen"
>
	{#snippet lede()}{@render say(ledeLine)}{/snippet}

	{#snippet actions()}
		{#if screen === 'unavailable'}
			{#if data.unavailable?.signInUrl}
				<Button size="lg" block href={data.unavailable.signInUrl} data-testid="open-signin-url">
					{openAddressLabel(data.unavailable.signInUrl)}
				</Button>
				<!-- The link's line, kept empty, so the button sits where it does on the other states. -->
				<span class="no-link" aria-hidden="true"></span>
			{/if}
		{:else if screen === 'recovery-ended'}
			<!-- The code is spent: start again with another one, or sign in with a passkey. -->
			<Button size="lg" block href={resolve('/recover')} data-testid="use-recovery-code">
				{RECOVERY_ENDED.useAnother}
			</Button>
			<Button variant="ghost" size="sm" onclick={signIn} data-testid="passkey-signin">
				{SIGN_IN.signIn}
			</Button>
		{:else if screen === 'unsupported'}
			<!-- No dead amber button: the way through is the quiet one. -->
			<Button
				variant="secondary"
				size="lg"
				block
				href={resolve('/recover')}
				data-testid="use-recovery-code"
			>
				{UNSUPPORTED.useCode}
			</Button>
			<Button variant="ghost" size="sm" onclick={copyLink} data-testid="copy-safari-link">
				{UNSUPPORTED.copyLink}
			</Button>
		{:else}
			<Button size="lg" block loading={busy} onclick={signIn} data-testid="passkey-signin">
				{busy ? SIGN_IN.waiting : failure ? SIGN_IN.tryAgain : SIGN_IN.signIn}
			</Button>
			{#if screen === 'waiting'}
				<Button variant="ghost" size="sm" onclick={cancel} data-testid="passkey-cancel">
					{SIGN_IN.cancel}
				</Button>
			{:else if screen === 'kept'}
				<Button variant="ghost" size="sm" onclick={deleteKept} data-testid="delete-kept">
					{deleteKeptLabel(kept)}
				</Button>
			{:else}
				<Button
					variant="ghost"
					size="sm"
					href={resolve('/recover')}
					data-testid="use-recovery-code"
				>
					{failure ? SIGN_IN.useCodeInstead : SIGN_IN.lostPasskey}
				</Button>
			{/if}
		{/if}
	{/snippet}
</AuthScreen>

<style>
	/* S6 keeps the link's 22 px line empty (Paper), so its button does not drop. */
	.no-link {
		display: block;
		height: 1.375rem;
	}
</style>
