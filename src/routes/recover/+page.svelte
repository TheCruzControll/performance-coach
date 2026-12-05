<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import AuthScreen from '../AuthScreen.svelte';
	import DeviceWords from '../DeviceWords.svelte';
	import { type Line, NO_CODES, RECOVER } from '../auth-words.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let code = $state('');
	let busy = $state(false);
</script>

<svelte:head>
	<title>{data.noCodes ? NO_CODES.title : 'Recovery'} · Performance Coach</title>
</svelte:head>

{#snippet say(line: Line)}
	{#if typeof line === 'string'}
		{line}
	{:else}
		<DeviceWords phone={line.phone} desk={line.desk} />
	{/if}
{/snippet}

{#if data.noCodes}
	<!-- R3: nothing on this device can sign in, so there is no form, only the way back. -->
	<AuthScreen title={NO_CODES.title} size="page" data-testid="no-codes-screen">
		{#snippet top()}
			<a class="back-link" href={resolve('/recover')} data-testid="back-to-recover">
				<Icon name="chevron-left" size={16} />{NO_CODES.back}
			</a>
		{/snippet}

		{#snippet lede()}{@render say(NO_CODES.lede)}{/snippet}

		{#snippet note()}{NO_CODES.kept}{/snippet}

		{#snippet actions()}
			<!-- The empty room under the words (Paper: 102 px to the foot, the 40 px above it included). -->
			<span class="room" aria-hidden="true"></span>
		{/snippet}
	</AuthScreen>
{:else}
	<!-- R1 and R2: the form wraps the frame, so the field and its button share one form. -->
	<form
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		<AuthScreen title={RECOVER.title} size="page" data-testid="recover-screen">
			{#snippet top()}
				<a class="back-link" href={resolve('/')} data-testid="back-to-signin">
					<Icon name="chevron-left" size={16} />{RECOVER.back}
				</a>
			{/snippet}

			{#snippet lede()}{@render say(RECOVER.lede)}{/snippet}

			{#snippet field()}
				<TextField
					label={RECOVER.code}
					name="code"
					bind:value={code}
					mono
					placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
					autocomplete="one-time-code"
					autocapitalize="characters"
					spellcheck={false}
					enterkeyhint="go"
					maxlength={40}
					required
					error={form?.error ?? null}
					data-testid="recovery-code-input"
				/>
			{/snippet}

			{#snippet actions()}
				<Button type="submit" size="lg" block loading={busy} data-testid="recovery-submit">
					{RECOVER.submit}
				</Button>
				<Button
					variant="ghost"
					size="sm"
					href={`${resolve('/recover')}?no-codes`}
					data-testid="no-codes-link"
				>
					{RECOVER.noCodes}
				</Button>
			{/snippet}
		</AuthScreen>
	</form>
{/if}

<style>
	/* R3: 102 px from the words to the foot, the actions' 40 px above it included. */
	.room {
		display: block;
		height: 3.875rem;
	}
</style>
