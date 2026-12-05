<script lang="ts">
	import { onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { createFirstPasskey, PasskeyError, passkeySupport } from '#lib/client/passkeys.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import { copyCodes, downloadCodes } from '#lib/ui/recovery-codes.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import AuthScreen from '../AuthScreen.svelte';
	import DeviceWords from '../DeviceWords.svelte';
	import {
		LEAVE_CODES,
		type Line,
		SETUP,
		SETUP_CODES,
		SIGN_IN,
		SOMETHING_WRONG,
		UNSUPPORTED,
		WRONG_ADDRESS
	} from '../auth-words.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let name = $state('');
	let nameError = $state<string | null>(null);
	let busy = $state(false);
	/** The red line of the last passkey attempt that failed (U2). */
	let error = $state<string | null>(null);
	/** This browser has no WebAuthn (U2). */
	let unsupported = $state(false);
	/** The codes, once the passkey is made. They exist only on this screen (U4). */
	let codes = $state<string[] | null>(null);
	/** "I've saved them": the acknowledgement, which is the button itself. */
	let saved = $state(false);
	/** "Leave anyway": the owner chose to go on without saving them (U5). */
	let leftUnsaved = $state(false);

	onMount(() => {
		void passkeySupport().then((s) => (unsupported = !s.webauthn));
	});

	// The codes are shown once: leaving before they are saved asks first, in a sheet (U5).
	const unsaved = $derived(codes !== null && !saved && !leftUnsaved);

	// The sheet loads on intent, the first time the owner tries to leave with the codes unsaved.
	const leaveSheet = () => import('./LeaveCodesSheet.svelte');
	let sheet = $state<ReturnType<typeof leaveSheet> | null>(null);
	let asking = $state(false);
	/** Where the owner was going when the sheet asked. */
	let leavingTo: URL | null = null;

	function loadSheet() {
		// A chunk that failed to load (offline) is fetched again on the next try.
		sheet ??= leaveSheet().catch((error: unknown) => {
			sheet = null;
			throw error;
		});
		return sheet;
	}

	// A reload or a closed tab keeps the browser's own prompt: a page cannot show a sheet then.
	beforeNavigate(({ cancel, to, willUnload }) => {
		if (!unsaved || willUnload || !to) return;
		cancel();
		void ask(to.url);
	});

	async function ask(url: URL) {
		leavingTo = url;
		try {
			await loadSheet();
			asking = true;
		} catch {
			leavingTo = null;
			toast.show(LEAVE_CODES.openFailed, { tone: 'danger' });
		}
	}

	/** "Leave anyway": the codes are left on purpose, and the navigation the owner asked for goes on. */
	function leaveAnyway() {
		const url = leavingTo;
		leavingTo = null;
		leftUnsaved = true;
		asking = false;
		if (url) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- the URL the owner asked to leave for
			void goto(url);
		}
	}

	async function create() {
		if (busy) return;
		nameError = name.trim() ? null : SETUP.nameMissing;
		if (nameError) return;
		busy = true;
		error = null;
		try {
			const token = page.url.searchParams.get('token') ?? '';
			const result = await createFirstPasskey({ token, name: name.trim() });
			codes = result.recoveryCodes;
		} catch (err) {
			if (err instanceof PasskeyError && err.kind === 'unsupported') unsupported = true;
			error = err instanceof PasskeyError ? err.message : SOMETHING_WRONG;
		} finally {
			busy = false;
		}
	}

	async function copy() {
		if (codes) await copyCodes(codes);
	}

	function download() {
		if (codes) downloadCodes(codes);
	}

	async function done() {
		saved = true;
		await goto(resolve('/(app)/today'), { replaceState: true, invalidateAll: true });
	}

	/** The setup link's address, for Safari (U2). It carries the setup token, as the owner's own link. */
	async function copyLink() {
		try {
			await navigator.clipboard.writeText(location.href);
			toast.show(UNSUPPORTED.copied);
		} catch {
			toast.show(UNSUPPORTED.copyFailed, { tone: 'danger' });
		}
	}

	$effect(() => {
		if (!unsaved) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		addEventListener('beforeunload', warn);
		return () => removeEventListener('beforeunload', warn);
	});
</script>

<svelte:head>
	<title>Set up · Performance Coach</title>
</svelte:head>

{#snippet say(line: Line)}
	{#if typeof line === 'string'}
		{line}
	{:else}
		<DeviceWords phone={line.phone} desk={line.desk} />
	{/if}
{/snippet}

{#if codes}
	{@const shown = codes}
	<!-- U4, the top layout: the question, the codes, the room, then the one button and two quiet ones. -->
	{#snippet codesList()}
		<ol class="codes" aria-label="Recovery codes">
			{#each shown as code (code)}
				{@const cut = Math.ceil(code.length / 2)}
				<li class="code" data-testid="recovery-code">
					<span class="value"
						><span class="half">{code.slice(0, cut)}</span><wbr /><span class="half"
							>{code.slice(cut)}</span
						></span
					>
				</li>
			{/each}
		</ol>
	{/snippet}

	<AuthScreen title={SETUP_CODES.title} size="page" wide list={codesList} data-testid="setup-codes">
		{#snippet lede()}{SETUP_CODES.lede}{/snippet}

		{#snippet actions()}
			<Button size="lg" block onclick={done} data-testid="setup-done">{SETUP_CODES.done}</Button>
			<Button variant="ghost" size="sm" onclick={copy} data-testid="copy-codes">
				{SETUP_CODES.copy}
			</Button>
			<Button variant="ghost" size="sm" onclick={download} data-testid="download-codes">
				{SETUP_CODES.download}
			</Button>
		{/snippet}
	</AuthScreen>
{:else if data.unavailable}
	<!-- U2, a wrong address: the reason, and no field and no button. -->
	<AuthScreen title={WRONG_ADDRESS} size="display" wide data-testid="setup-screen">
		{#snippet lede()}{data.unavailable}{/snippet}
		{#snippet actions()}{/snippet}
	</AuthScreen>
{:else if unsupported}
	<!-- U2, a browser without WebAuthn: no field and no primary, the one quiet button copies the link. -->
	<AuthScreen title={UNSUPPORTED.title} size="display" wide data-testid="setup-screen">
		{#snippet lede()}{SETUP.unsupportedLede}{/snippet}

		{#snippet actions()}
			<Button variant="secondary" size="lg" block onclick={copyLink} data-testid="copy-safari-link">
				{UNSUPPORTED.copyLink}
			</Button>
		{/snippet}
	</AuthScreen>
{:else}
	<!-- U1 and U2: the owner's name, and the one button that makes the passkey. -->
	<form
		onsubmit={(event) => {
			event.preventDefault();
			void create();
		}}
	>
		<AuthScreen
			title={SETUP.title}
			size="page"
			wide
			alert={Boolean(error)}
			ledeTestId={error ? 'setup-error' : undefined}
			data-testid="setup-screen"
		>
			{#snippet lede()}{@render say(error ?? SETUP.lede)}{/snippet}

			{#snippet field()}
				<TextField
					label={SETUP.name}
					placeholder={SETUP.name}
					bind:value={name}
					autocomplete="name"
					autocapitalize="words"
					enterkeyhint="go"
					maxlength={64}
					error={nameError}
					data-testid="owner-name"
				/>
			{/snippet}

			{#snippet actions()}
				<Button type="submit" size="lg" block loading={busy} data-testid="create-passkey">
					{busy ? SIGN_IN.waiting : error ? SIGN_IN.tryAgain : SETUP.create}
				</Button>
			{/snippet}
		</AuthScreen>
	</form>
{/if}

{#if sheet}
	{#await sheet then { default: LeaveCodesSheet }}
		<LeaveCodesSheet bind:open={asking} onleave={leaveAnyway} />
	{/await}
{/if}

<style>
	/* The codes: Mona 17 in the text colour, one to a row. No numbers and no box; the list keeps its
	   order for assistive tech. */
	.codes {
		display: grid;
		gap: var(--space-1-5);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.code {
		font: var(--type-body);
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
	}

	/* A code is one line where it fits. Each half (three groups) is nowrap, so a narrow phone breaks a
	   code only at the <wbr> between the halves, never inside a group. The whole code copies at once. */
	.value {
		display: block;
		user-select: all;
	}

	.half {
		white-space: nowrap;
	}
</style>
