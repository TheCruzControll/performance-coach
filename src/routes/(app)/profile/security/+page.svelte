<!--
  Profile → Security (Paper, 9 · Phones › Security; 14 · Profile, security): one short list. The
  passkeys, each a row with when it was last used that opens its sheet (Rename it, Remove it), and
  Add a passkey under them; then Recovery codes, Signed-in devices and Recent activity, each a row
  with its answer that opens a screen of its own (./codes, ./devices, ./activity); then Sign out,
  one red row at the foot. From 1024 px Profile's list sits beside it with Security open, Back is
  hidden and Sign out sits in flow under the rows. A new passkey asks for its name as soon as it
  is added. Once, right after a recovery (`?recovered`), "You’re back in" takes the list's place
  (Paper, 9 · Security 2 › Back in after recovery), and its one button opens the list.
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { SheetRequest } from './SecuritySheets.svelte';
	import { codesValue, devicesValue, passkeySentence, passkeyValue } from './words.ts';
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
	const codes = $derived(codesValue(data.codes));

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
			// Its name, asked at once (Paper, "Rename passkey"); closing keeps the server's.
			open({ kind: 'name', passkey: { id: passkey.id, nickname: passkey.nickname } });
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

	// ---- a passkey's sheet (rename, remove): code-split, fetched on first intent ------------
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

	const detail = (p: Passkey) => ({
		id: p.id,
		nickname: p.nickname,
		sentence: passkeySentence(p, now)
	});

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

	/** The sheet's red row ("Sign out and delete them"), unless more changes arrived since it asked: then it asks again. */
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

	// ---- you're back in (after a recovery, once) ---------------------------------------------
	let reviewing = $state(false);

	/** The list, in this history entry's place: a reload never shows "You’re back in" again. */
	async function review() {
		if (reviewing) return;
		reviewing = true;
		try {
			await goto(resolve('/(app)/profile/security'), { replaceState: true });
		} finally {
			reviewing = false;
		}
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

	{#if data.recovered}
		<!-- You’re back in (Paper, 9 · Security 2 › Back in after recovery): the whole screen, once,
		     at the foot of a phone's window. The new passkey is stored by now and the session is a
		     full one; the one button opens the list. No back link: the list is the way on. -->
		<div class="column back-in" data-testid="recovered-notice">
			<div class="answer">
				<h1 class="statement">You’re back in</h1>
				<p class="sentence">
					Your new passkey is set up. Remove the passkey you lost, and sign out any device you don’t
					recognise.
				</p>
			</div>
			<div class="continue">
				<Button
					size="lg"
					block
					loading={reviewing}
					onclick={review}
					data-testid="recovered-continue"
				>
					Review passkeys and devices
				</Button>
			</div>
		</div>
	{:else}
		<div class="column">
			<a class="back-link" href={resolve('/(app)/profile')} data-testid="back-to-profile">
				<Icon name="chevron-left" size={16} /> Profile
			</a>
			<h1 class="title">Security</h1>

			<section class="group passkeys" aria-labelledby="security-passkeys">
				<h2 class="label" id="security-passkeys">Passkeys</h2>
				<ul class="rows" data-testid="passkeys">
					{#each data.passkeys as passkey (passkey.id)}
						<li data-testid="passkey-row" data-passkey-id={passkey.id}>
							<ListRow
								title={passkey.nickname}
								value={passkeyValue(passkey, now)}
								aria-haspopup="dialog"
								onpointerdown={loadSheets}
								onclick={() => {
									// Not while a passkey is being added: its name is asked next, over nothing else.
									if (!adding)
										open({ kind: 'passkey', passkey: detail(passkey), only: onlyPasskey });
								}}
							/>
						</li>
					{/each}
				</ul>
				<div class="add">
					<!-- The passkey helpers and the sheets (the new passkey's name) load on intent. -->
					<Button
						variant="link"
						loading={adding}
						onpointerdown={() => {
							void passkeys();
							loadSheets();
						}}
						onclick={add}
						data-testid="add-passkey"
					>
						Add a passkey
					</Button>
					{#if addError}
						<Notice tone="danger" data-testid="add-passkey-error">{addError}</Notice>
					{/if}
				</div>
			</section>

			<!-- Recovery codes, Signed-in devices and Recent activity, each a screen of its own. -->
			<section class="group recovery" aria-labelledby="security-recovery">
				<h2 class="label" id="security-recovery">Recovery and devices</h2>
				<ListRow
					title="Recovery codes"
					value={codes.value}
					valueTone={codes.tone}
					href={resolve('/(app)/profile/security/codes')}
					data-testid="codes-link"
				/>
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
			</section>

			<div class="foot">
				<ListRow
					title="Sign out"
					danger
					aria-busy={signingOut}
					onclick={leave}
					data-testid="sign-out"
				/>
			</div>
		</div>
	{/if}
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
	/* The screen's title (as About's): Hubot 40/44, 40 px under the back link. */
	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	/* You’re back in: the statement 32/38 at every width, its sentence 16 px under it. */
	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.sentence {
		margin-top: var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A group's label sits right above its first row (ProfileList's). */
	.group {
		display: grid;
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Passkeys 32 px under the title, Recovery and devices 36 px under Add a passkey. */
	.passkeys {
		padding-top: var(--space-8);
	}

	.recovery {
		padding-top: var(--space-9);
	}

	.rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* A name of 64 letters with no space still wraps inside its row. */
	.rows :global(.title) {
		overflow-wrap: anywhere;
	}

	/* Add a passkey 8 px under the last passkey, its failure one red line under it. */
	.add {
		display: grid;
		justify-items: start;
		padding-top: var(--space-2);
	}

	/* Sign out at least 32 px under the rows. */
	.foot {
		padding-top: var(--space-8);
	}

	.sections {
		display: none;
	}

	/* A phone's foot screen (Today's precedent): Sign out at the foot of the window, above the tab
	   bar, 40 px over it with the shell's own 32. */
	@media (width < 64rem) {
		.column {
			display: flex;
			flex-direction: column;
			min-height: calc(100svh - var(--safe-top) - var(--nav-inset-bottom) - var(--space-8));
		}

		.back-link {
			align-self: flex-start;
		}

		.foot {
			margin-top: auto;
			padding-bottom: var(--space-2);
		}

		/* You’re back in at the foot too: 36 px over its button, the button 44 px over the tab
		   bar with the shell's own 32. */
		.back-in .answer {
			margin-top: auto;
			padding-bottom: var(--space-9);
		}

		.continue {
			padding-bottom: var(--space-3);
		}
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

		/* Paper, 14 · Profile, security: the title 32/38 with 24 px under it, Add a passkey 12 px
		   under the rows, Recovery and devices 32 px under it, and Sign out in flow 32 px under the
		   last row. */
		.title {
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}

		.passkeys {
			padding-top: var(--space-6);
		}

		.add {
			padding-top: var(--space-3);
		}

		.recovery {
			padding-top: var(--space-8);
		}

		/* Each value 16 px before its chevron, in tertiary; a warning stays one. Through .group, so
		   these beat ListRow's own rules whatever order the stylesheets load in. */
		.column .group :global(.row) {
			gap: var(--space-4);
		}

		.column .group :global(.row .value) {
			color: var(--color-text-tertiary);
		}

		.column .group :global(.row .value[data-tone='warning']) {
			color: var(--color-warning);
		}

		/* You’re back in in flow: the statement where Security's title sits, its button 260 px
		   wide and 40 px under the sentence (as the new codes' I’ve saved them). */
		.back-in .answer {
			padding-top: var(--space-10);
		}

		.continue {
			width: 16.25rem;
			padding-top: var(--space-10);
		}
	}
</style>
