<!--
  Profile → Security. Signed-in devices and Recent activity are screens of their own (./devices,
  ./activity), one row each here; the passkeys and recovery codes are still this screen's own
  sections until their rows land (v2/23b, v2/23c). From 1024 px Profile's list sits beside it
  with Security open, and Back is hidden.
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Badge from '#lib/ui/components/Badge.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import IconButton from '#lib/ui/components/IconButton.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import PageHeader from '#lib/ui/components/PageHeader.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import Surface from '#lib/ui/components/Surface.svelte';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { shortDate } from '#lib/ui/time.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { SheetRequest } from './SecuritySheets.svelte';
	import { devicesValue } from './words.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Passkey = (typeof data.passkeys)[number];

	// Appearance's answer is this device's theme: known once the page has mounted.
	let mounted = $state(false);
	onMount(() => {
		preferences.load();
		mounted = true;
	});

	// The list's answers stream from the Profile layout's load, as on Appearance.
	let answers = $state<ProfileAnswers | null>(null);
	$effect(() => {
		const sent = data.answers;
		void sent.then((a) => {
			if (data.answers === sent) answers = a;
		});
	});

	const now = $derived(new Date(data.now));
	const onlyPasskey = $derived(data.passkeys.length <= 1);
	const devices = $derived(devicesValue(data.devices));

	// ---- add ------------------------------------------------------------------------------
	// The passkey and sign-out helpers are fetched on intent too: this screen's initial JS
	// stays within budget, and the WebAuthn library itself only ever loads on demand.
	const passkeys = () => import('#lib/client/passkeys.ts');
	let adding = $state(false);
	let addError = $state<string | null>(null);

	async function add() {
		if (adding) return;
		adding = true;
		addError = null;
		const { addPasskey, PasskeyError } = await passkeys();
		try {
			const { passkey } = await addPasskey();
			toast.show(`Passkey added: ${passkey.nickname}`, { tone: 'positive' });
			await invalidateAll();
		} catch (err) {
			// Step-up: the sheets confirm with an existing passkey, then add again.
			if (err instanceof PasskeyError && err.kind === 'reauth')
				open({ kind: 'reauth', retry: add });
			else
				addError = err instanceof PasskeyError ? err.message : 'Something went wrong. Try again.';
		} finally {
			adding = false;
		}
	}

	// ---- sheets (rename, remove, new codes): code-split, fetched on first intent -----------
	let sheets = $state<Promise<{ default: Component<{ request: SheetRequest | null }> }> | null>(
		null
	);
	let request = $state<SheetRequest | null>(null);

	function loadSheets() {
		sheets ??= import('./SecuritySheets.svelte');
	}

	function open(next: SheetRequest) {
		loadSheets();
		request = next;
	}

	const target = (p: Passkey) => ({ id: p.id, nickname: p.nickname });

	// ---- sign out --------------------------------------------------------------------------
	// Workout changes not synced yet are flushed first, and the owner is asked before signing out
	// deletes what is left (the offline workout sync ADR). The check and its sheet load on intent.
	let signingOut = $state(false);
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
	async function leave() {
		if (signingOut) return;
		signingOut = true;
		try {
			const { signOutIfSynced } = await import('#lib/client/signout.ts');
			const left = await signOutIfSynced();
			if (left > 0) await ask(left);
		} catch {
			failed();
		}
	}

	/** "Sign out and delete", unless more changes arrived since it asked: then it asks again. */
	async function deleteAndLeave() {
		if (signingOut) return;
		signingOut = true;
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
		signingOut = false;
	}

	function failed() {
		signingOut = false;
		toast.show('Can’t reach the server to sign out. Try again when you’re online.', {
			tone: 'danger'
		});
	}
</script>

<svelte:head>
	<title>Security · Performance Coach</title>
</svelte:head>

<!-- Split from 1024 px, as Appearance is: Profile's whole list beside this screen. -->
<div class="split" data-layout="split" data-measure="profile">
	<nav class="sections" aria-label="Profile">
		<ProfileList
			{answers}
			theme={mounted ? themeLabel(preferences.theme) : undefined}
			current="security"
		/>
	</nav>

	<div class="column">
		<a class="back-link" href={resolve('/(app)/profile')} data-testid="back-to-profile">
			<Icon name="chevron-left" size={16} /> Profile
		</a>
		<PageHeader title="Security" eyebrow="Passkeys & devices" />

		<div class="stack">
			{#if data.recovered}
				<Notice tone="positive" title="You’re back in" data-testid="recovered-notice">
					Remove the passkey you lost and sign out any device you don’t recognise.
				</Notice>
			{/if}

			<Section title="Passkeys" gap="md">
				{#snippet action()}
					<Button
						size="sm"
						variant="secondary"
						icon="plus"
						loading={adding}
						onpointerdown={() => void passkeys()}
						onclick={add}
						data-testid="add-passkey"
					>
						Add passkey
					</Button>
				{/snippet}
				<Surface padding="none" radius="xl">
					<ul class="rows" data-testid="passkeys">
						{#each data.passkeys as passkey (passkey.id)}
							<li class="row" data-testid="passkey-row" data-passkey-id={passkey.id}>
								<span class="glyph" aria-hidden="true"><Icon name="passkey" size={22} /></span>
								<div class="main">
									<p class="title" data-testid="passkey-name">{passkey.nickname}</p>
									<p class="meta">
										{passkey.provider ?? (passkey.synced ? 'Synced passkey' : 'This device only')}
										· Added {shortDate(passkey.createdAt, now)}
									</p>
									<p class="meta">
										{passkey.lastUsedAt
											? `Last used ${passkey.lastUsedAgo ?? shortDate(passkey.lastUsedAt, now)}`
											: 'Not used to sign in yet'}
									</p>
								</div>
								<div class="actions">
									<IconButton
										icon="pencil"
										label="Rename {passkey.nickname}"
										size="sm"
										onpointerdown={loadSheets}
										onclick={() => open({ kind: 'rename', passkey: target(passkey) })}
										data-testid="rename-passkey"
									/>
									<IconButton
										icon="trash"
										label={onlyPasskey
											? `${passkey.nickname} is your only passkey`
											: `Remove ${passkey.nickname}`}
										size="sm"
										disabled={onlyPasskey}
										onpointerdown={loadSheets}
										onclick={() => open({ kind: 'remove', passkey: target(passkey) })}
										data-testid="remove-passkey"
									/>
								</div>
							</li>
						{/each}
					</ul>
				</Surface>
				{#if addError}
					<Notice tone="danger" data-testid="add-passkey-error">{addError}</Notice>
				{:else if onlyPasskey}
					<p class="note">
						Add a second passkey — on your Mac, or a security key — so losing one device never locks
						you out. Your only passkey can’t be removed.
					</p>
				{/if}
			</Section>

			<Section title="Recovery codes" gap="md">
				<Surface padding="md" radius="xl">
					<div class="codes">
						<div class="codes-head">
							<p class="codes-count" data-testid="codes-remaining">
								<span class="numeric">{data.codes.unused}</span>
								<span class="of">of {data.codes.total} left</span>
							</p>
							{#if data.codes.unused <= 3}
								<Badge tone="warning" icon="alert">Running low</Badge>
							{/if}
						</div>
						<div
							class="meter"
							role="meter"
							aria-label="Recovery codes left"
							aria-valuemin={0}
							aria-valuemax={data.codes.total || 10}
							aria-valuenow={data.codes.unused}
						>
							{#each Array.from({ length: data.codes.total || 10 }, (_, i) => i) as i (i)}
								<span class="pip" class:on={i < data.codes.unused}></span>
							{/each}
						</div>
						<p class="note">
							Each code signs you in once if you lose every passkey. New codes replace all of these.
						</p>
						<Button
							variant="secondary"
							size="sm"
							icon="refresh"
							onpointerdown={loadSheets}
							onclick={() => open({ kind: 'regenerate' })}
							data-testid="regenerate-codes"
						>
							Create new codes
						</Button>
					</div>
				</Surface>
			</Section>

			<!-- Devices and Recent activity, each a screen of its own. -->
			<div class="links" data-testid="devices-and-activity">
				<ListRow
					title="Signed-in devices"
					value={devices.value}
					valueTone={devices.tone}
					href={resolve('/(app)/profile/security/devices')}
					data-testid="devices-link"
				/>
				<ListRow
					title="Recent activity"
					href={resolve('/(app)/profile/security/activity')}
					data-testid="activity-link"
				/>
			</div>

			<Button
				variant="danger"
				block
				icon="sign-out"
				loading={signingOut}
				onclick={leave}
				data-testid="sign-out"
			>
				Sign out of this device
			</Button>
		</div>
	</div>
</div>

{#if sheets}
	{#await sheets then { default: SecuritySheets }}
		<SecuritySheets bind:request />
	{/await}
{/if}

{#if sheet}
	{#await sheet then { default: SignOutPendingSheet }}
		<SignOutPendingSheet bind:open={asking} count={unsynced} onconfirm={deleteAndLeave} />
	{/await}
{/if}

<style>
	.stack {
		display: grid;
		gap: var(--space-6);
	}

	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 4.5rem;
		padding: var(--space-3) var(--space-4);
		border-top: 1px solid var(--color-hairline);
	}

	.row:first-child {
		border-top: 0;
	}

	.glyph {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.5rem;
		height: 2.5rem;
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		border: 1px solid var(--color-border);
		color: var(--color-accent-text);
	}

	.main {
		flex: 1;
		min-width: 0;
		display: grid;
		gap: 2px;
	}

	.title {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--space-2);
		font-weight: var(--weight-semibold);
		overflow-wrap: anywhere;
	}

	.meta {
		font-size: var(--text-xs);
		color: var(--color-text-tertiary);
	}

	.actions {
		display: flex;
		flex: none;
	}

	.note {
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
		color: var(--color-text-secondary);
	}

	.codes {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
	}

	.codes-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
	}

	.codes-count {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}

	.codes-count .numeric {
		font-family: var(--font-display);
		font-size: var(--text-3xl);
		font-weight: var(--weight-black);
		line-height: 1;
	}

	.of {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.meter {
		display: grid;
		grid-template-columns: repeat(10, 1fr);
		gap: 4px;
		width: 100%;
	}

	.pip {
		height: 6px;
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
	}

	.pip.on {
		background: var(--color-accent);
	}

	/* Devices and Recent activity: two plain rows (ListRow), no card. */
	.links {
		display: grid;
	}

	.sections {
		display: none;
	}

	@media (width >= 64rem) {
		.sections {
			display: block;
			/* Level with the open screen's top (Paper, 14: the detail column pads 48 px). */
			padding-top: var(--space-12);
		}

		/* The list says where you are, and the rail is the way out. */
		.back-link {
			display: none;
		}
	}
</style>
