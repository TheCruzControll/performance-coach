<!--
  Security → Devices (Paper, 9 · Profile, "Security 2 › Devices"): where the owner is signed in
  right now. This device first, "Active now", and no way to sign it out here (Sign out does that);
  then each other device with when it was last active, or "Recovery sign-in" in words, each
  opening its sheet with how it signed in and Sign it out; then one red row for all the others.
  Every action posts to Security's (../+page.server.ts). From 1024 px Profile's list sits beside
  it with Security open, and Back is hidden.
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { enhance, type SubmitFunction } from '$app/forms';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { SheetRequest } from '../SecuritySheets.svelte';
	import { deviceSentence, deviceValue, signedOutOthers, signOutOthersLabel } from '../words.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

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
	const others = $derived(data.sessions.filter((s) => !s.current).length);

	// ---- a device's sheet (and the passkey check): code-split, fetched on first intent -------
	let sheets = $state<Promise<{ default: Component<{ request: SheetRequest | null }> }> | null>(
		null
	);
	let request = $state<SheetRequest | null>(null);

	function loadSheets() {
		sheets ??= import('../SecuritySheets.svelte');
	}

	function open(next: SheetRequest) {
		loadSheets();
		request = next;
	}

	// ---- every other device: one red row, a form posting to Security's action -------------
	let othersForm = $state<HTMLFormElement>();
	let signingOutOthers = $state(false);

	/** The row is a button (ListRow), so it submits the form itself, once. */
	function signOutOthers() {
		if (!signingOutOthers) othersForm?.requestSubmit();
	}

	const revokeOthers: SubmitFunction = ({ formElement }) => {
		signingOutOthers = true;
		return async ({ result, update }) => {
			signingOutOthers = false;
			if (result.type === 'success') {
				toast.show(signedOutOthers(Number(result.data?.count ?? 0)), { tone: 'positive' });
			} else if (result.type === 'failure' && result.data?.code === 'reauth_required') {
				open({ kind: 'reauth', retry: () => formElement.requestSubmit() });
			} else if (result.type === 'failure') {
				toast.show(String(result.data?.error ?? 'That didn’t work. Try again.'), {
					tone: 'danger'
				});
			}
			// The action is Security's: stay here and refresh, never go to Security.
			await update({ reset: false, navigate: false });
		};
	};
</script>

<svelte:head>
	<title>Devices · Performance Coach</title>
</svelte:head>

<!-- No chevron on this device's row: an empty slot as wide as one, so the values line up. -->
{#snippet slot()}<span class="slot" aria-hidden="true"></span>{/snippet}

<div class="split" data-layout="split" data-measure="profile">
	<nav class="sections" aria-label="Profile">
		<ProfileList
			{answers}
			theme={mounted ? themeLabel(preferences.theme) : undefined}
			current="security"
		/>
	</nav>

	<div class="column">
		<a class="back-link" href={resolve('/(app)/profile/security')} data-testid="back-to-security">
			<Icon name="chevron-left" size={16} /> Security
		</a>
		<!-- Focusable from script only: where the focus lands once a device signed out has taken its
		     row away (SecuritySheets). -->
		<h1 class="title" tabindex="-1" data-devices-title>Devices</h1>
		<p class="lede">Where you’re signed in right now.</p>

		<!-- This device first, then recovery sign-ins, then the rest by last activity (listSessions). -->
		<ul class="sessions" data-testid="sessions">
			{#each data.sessions as s (s.id)}
				<li data-testid="session-row" data-session-id={s.id} data-current={s.current}>
					{#if s.current}
						<ListRow title="This device" value="Active now" static trailing={slot} />
					{:else}
						<ListRow
							title={s.device}
							value={deviceValue(s, now)}
							aria-haspopup="dialog"
							onpointerdown={loadSheets}
							onclick={() =>
								open({
									kind: 'device',
									session: {
										id: s.id,
										device: s.device,
										sentence: deviceSentence(s, data.passkeys, now)
									}
								})}
							data-testid="open-session"
						/>
					{/if}
				</li>
			{/each}
		</ul>

		{#if others > 0}
			<form
				class="others"
				method="POST"
				action="{resolve('/(app)/profile/security')}?/revokeOthers"
				bind:this={othersForm}
				use:enhance={revokeOthers}
			>
				<ListRow
					title={signOutOthersLabel(others)}
					danger
					aria-busy={signingOutOthers}
					onpointerdown={loadSheets}
					onclick={signOutOthers}
					data-testid="revoke-others"
				/>
			</form>
		{/if}
	</div>
</div>

{#if sheets}
	{#await sheets then { default: SecuritySheets }}
		<SecuritySheets bind:request />
	{/await}
{/if}

<style>
	/* The screen's title (as Speed's): Hubot 40/44, 40 px under the back link. */
	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	/* Its lede, 8 px under the title. */
	.lede {
		margin-top: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The rows 20 px under the lede. */
	.sessions {
		margin: 0;
		padding: var(--space-5) 0 0;
		list-style: none;
	}

	/* This device says so in its weight (Paper: "This iPhone" in 600), not in a badge. */
	li[data-current='true'] :global(.title) {
		font-weight: var(--weight-semibold);
	}

	/* The chevron's width (14 px), so this device's value lines up with the others'. */
	.slot {
		flex: none;
		width: var(--space-3-5);
	}

	/* Every other device's red row, 28 px under the list. */
	.others {
		padding-top: var(--space-7);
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

		/* 32/38 at a desk, as a section's title. */
		.title {
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}
	}
</style>
