<!--
  Security → Recent activity (Paper, 9 · Profile, "Security 2 › Recent activity"): the latest
  sign-ins and changes to passkeys, one plain row each, what happened then where and when. No
  coloured dots: only a warning is red, and its words say what happened ("3 failed sign-ins").
  Nothing to do here, so it never loads the sheets or the passkey helpers. From 1024 px Profile's
  list sits beside it with Security open, and Back is hidden.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { activityValue } from '../words.ts';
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
</script>

<svelte:head>
	<title>Recent activity · Performance Coach</title>
</svelte:head>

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
		<h1 class="title">Recent activity</h1>

		<div class="events">
			{#if data.activity.length}
				<ul data-testid="activity">
					{#each data.activity as event (event.id)}
						<li data-tone={event.tone}>
							<!-- A warning's title in red (a static row has no chevron to drop). -->
							<ListRow
								title={event.label}
								value={activityValue(event, now)}
								static
								danger={event.tone === 'warning'}
							/>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty" data-testid="activity-empty">
					Nothing yet. Sign-ins and changes to your passkeys show here.
				</p>
			{/if}
		</div>
	</div>
</div>

<style>
	/* The screen's title (as Speed's): Hubot 40/44, 40 px under the back link. */
	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	/* The rows 20 px under the title. */
	.events {
		padding-top: var(--space-5);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* A long label beside its device and time wraps rather than widening the screen. */
	li :global(.title) {
		overflow-wrap: anywhere;
	}

	.empty {
		font: var(--type-body);
		color: var(--color-text-secondary);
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
