<!--
  Profile → COROS (plan/coros-fitness-sync.md): connect the owner's COROS account so the coach
  reads their fitness and runs, see when it last synced, sync now, or disconnect. The data itself
  is the coach's; this screen shows none of it. Plain forms: every action works without JS.
-->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { relativeTime, shortDate } from '#lib/ui/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);

	const RESULT_WORDS: Record<NonNullable<typeof data.result> | 'already_running', string> = {
		connected: 'COROS is connected.',
		expired: 'That sign-in took too long. Connect again.',
		state_mismatch: 'That sign-in link wasn’t this one. Connect again.',
		denied: 'COROS didn’t allow access. Connect again to retry.',
		coros_failed: 'COROS didn’t answer. Try again in a minute.',
		off: 'COROS is switched off on this server.',
		already_running: 'A sync is already running. It finishes in a minute.'
	};

	const SYNC_WORDS = {
		ok: 'Synced',
		partial: 'Synced, with some figures missing',
		failed: 'Last sync failed',
		reauth_needed: 'COROS signed you out. Reconnect COROS.'
	} as const;

	const when = (at: Date) => relativeTime(at, data.now) ?? shortDate(at, data.now);
	const status = $derived(data.status);
	const failed = $derived(form?.reason ? RESULT_WORDS[form.reason] : null);
	const outcome = $derived(data.result ? RESULT_WORDS[data.result] : null);
	const submit = () => {
		busy = true;
		return async ({ update }: { update: () => Promise<void> }) => {
			await update();
			busy = false;
		};
	};
</script>

<svelte:head>
	<title>COROS · Performance Coach</title>
</svelte:head>

<div class="column" data-measure="profile">
	<a class="back-link" href={resolve('/(app)/profile')} data-testid="back-to-profile">
		<Icon name="chevron-left" size={16} /> Profile
	</a>
	<h1 class="title">COROS</h1>
	<p class="lede">
		Your COROS watch’s fitness, recovery and sleep, and your runs, for the coach. Runs go into your
		training log.
	</p>

	<div class="body" data-testid="coros-status" data-state={status.state}>
		{#if outcome}
			<Notice tone={data.result === 'connected' ? 'positive' : 'danger'} data-testid="coros-result">
				{outcome}
			</Notice>
		{/if}
		{#if failed}
			<Notice tone="danger" data-testid="coros-failed">{failed}</Notice>
		{/if}

		{#if status.state === 'off'}
			<p>COROS is switched off on this server.</p>
		{:else if status.state === 'unavailable'}
			<Notice tone="warning">COROS isn’t set up on this server: {status.problem}.</Notice>
		{:else if status.state === 'disconnected'}
			<p>Not connected.{status.mock ? ' (Test data: no real COROS here.)' : ''}</p>
			<form method="POST" action="?/connect" use:enhance={submit}>
				<Button type="submit" variant="primary" loading={busy} data-testid="coros-connect">
					Connect COROS
				</Button>
			</form>
		{:else}
			<p data-testid="coros-connected">
				Connected {when(status.connectedAt)}.{status.mock ? ' (Test data.)' : ''}
			</p>
			<p data-testid="coros-last-sync">
				{#if status.syncing}
					Syncing now…
				{:else if status.lastSyncAt && status.lastSyncStatus}
					{SYNC_WORDS[status.lastSyncStatus]}{status.lastSyncStatus === 'reauth_needed'
						? ''
						: ` ${when(status.lastSyncAt)}`}.
				{:else}
					Not synced yet.
				{/if}
			</p>
			<div class="actions">
				{#if status.lastSyncStatus === 'reauth_needed'}
					<form method="POST" action="?/connect" use:enhance={submit}>
						<Button type="submit" variant="primary" loading={busy}>Reconnect COROS</Button>
					</form>
				{/if}
				{#if status.lastSyncStatus !== 'reauth_needed'}
					<form method="POST" action="?/sync" use:enhance={submit}>
						<Button
							type="submit"
							variant="primary"
							loading={busy}
							disabled={status.syncing}
							data-testid="coros-sync"
						>
							Sync now
						</Button>
					</form>
				{/if}
				<form method="POST" action="?/disconnect" use:enhance={submit}>
					<Button type="submit" variant="secondary" disabled={busy} data-testid="coros-disconnect">
						Disconnect
					</Button>
				</form>
			</div>
		{/if}
	</div>
</div>

<style>
	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.lede {
		padding-top: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.body {
		display: grid;
		gap: var(--space-4);
		padding-top: var(--space-7);
		font: var(--type-body);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
</style>
