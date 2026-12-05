<!--
  @component
  The error page of /setup (Instrument v2, v2/04c, U3). Setup answers 404 for a used, expired,
  unknown or missing link and past the rate limit alike, so the designed 404 says the same to all
  of them: the coach has an owner, and the way on is sign-in. Any other status renders what the
  root error page renders (ErrorView, in `<main id="main">`).
-->
<script lang="ts" module>
	import { browser } from '$app/env';
	import { lazy } from '../error-page.ts';

	// SvelteKit preloads a route's error modules on every visit to it, so ErrorView is not
	// imported statically here (it would be in /setup's start-up JS): it loads when a non-404
	// error renders. The server renders the page whole, so it waits for the view there.
	const errorView = lazy(async () => (await import('../ErrorView.svelte')).default);
	if (!browser) await errorView.load();
</script>

<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '#lib/ui/components/Button.svelte';
	import AuthScreen from '../AuthScreen.svelte';
	import { errorKind } from '../error-copy.ts';
	import { SETUP_CLOSED } from '../auth-words.ts';

	// The fallback's layout and its way back, as the root error page's (inline: no stylesheet).
	const FALLBACK_STYLE =
		'display: grid; place-content: center; gap: var(--space-3); min-height: 100dvh; padding: var(--space-6); text-align: center';
	const RETRY_STYLE =
		'display: inline-flex; align-items: center; justify-content: center; min-height: 44px; color: var(--color-accent); font-weight: var(--weight-semibold)';
</script>

<svelte:head>
	<title>Set up · Performance Coach</title>
</svelte:head>

{#if page.status === 404}
	<AuthScreen title={SETUP_CLOSED.title} size="page" wide snug data-testid="setup-closed">
		{#snippet lede()}{SETUP_CLOSED.lede}{/snippet}

		{#snippet actions()}
			<Button size="lg" block href={resolve('/')} data-testid="setup-go-signin">
				{SETUP_CLOSED.signIn}
			</Button>
		{/snippet}
	</AuthScreen>
{:else}
	<main id="main">
		{#await errorView.current() then ErrorView}
			<ErrorView kind={errorKind(page.status, page.error)} requestId={page.error?.requestId} />
		{:catch}
			<!-- Its code could not be fetched (offline before it loaded): plain words and a way back. -->
			<div style={FALLBACK_STYLE}>
				<h1>{page.error?.offline ? 'You’re offline' : 'Something went wrong'}</h1>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- this screen's own URL -->
				<a href={page.url.pathname + page.url.search} style={RETRY_STYLE}>Try again</a>
			</div>
		{/await}
	</main>
{/if}
