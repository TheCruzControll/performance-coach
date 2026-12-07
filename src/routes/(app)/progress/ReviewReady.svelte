<!--
  @component
  A finished block's review as Progress's whole screen, once (Instrument v2, spec v2/17 10.1, P1):
  the statement ('Base is finished. Your review is ready'), the lead (the block's weeks and sessions
  and what the review holds), and two ways out at the foot, under the room above them: 'Read the
  review' (amber, opens it; opening it, or Later, is what hides this screen on this device, the
  cookie review-seen.ts) and 'Later' (a form: with JavaScript it posts in place, without it the
  action answers with a 303 back to Progress, the home as it was). Route-local to Progress, drawn by
  the page instead of the home's own screen; the tab bar stays.

  - 'Read the review' preloads nothing: opening the review writes the cookie, and a preload runs
    the load that does (reviews/[[key]]/+page.server.ts).
  - Later pending: aria-busy, enabled so it keeps the focus; a second tap posts nothing. If the
    navigation that follows does not land (it was cancelled), Later is free again.
  - Later failed (or the request never answered): the screen stays, with one red line under it.
    Offline: Later is disabled, with no line (a line from before is hidden).
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { ReviewReady } from '#lib/ui/analytics/review-prompt.ts';
	import Button from '#lib/ui/components/Button.svelte';

	interface Props {
		ready: ReviewReady;
		/** The `later` action, on this period's home. */
		action: string;
		offline: boolean;
	}

	let { ready, action, offline }: Props = $props();

	let status = $state<'pending' | 'failed'>();

	/**
	 * Later posted in place, by hand: SvelteKit's `use:enhance` would bring `$app/forms` into the
	 * home's initial JS (the budget, check-budgets.ts). The action answers a redirect to the home as
	 * it was; following it reruns the loads, which no longer hold `ready`. Whatever the navigation
	 * does (it can be cancelled), the button is free again once it has settled.
	 */
	const later = async (event: SubmitEvent) => {
		event.preventDefault();
		if (status === 'pending') return;
		status = 'pending';
		try {
			const response = await fetch(action, {
				method: 'POST',
				body: new FormData(event.currentTarget as HTMLFormElement),
				headers: { accept: 'application/json', 'x-sveltekit-action': 'true' }
			});
			const result = (await response.json()) as { type?: string; location?: string };
			if (result.type === 'redirect' && result.location?.startsWith('/')) {
				// eslint-disable-next-line svelte/no-navigation-without-resolve -- the action's own redirect, built on the server (page.server.ts)
				await goto(result.location, { invalidateAll: true });
				status = undefined;
			} else status = 'failed';
		} catch {
			status = 'failed';
		}
	};
</script>

<section class="ready" data-testid="review-ready">
	<h2 class="statement" data-testid="review-ready-statement">{ready.statement}</h2>
	<p class="lead">{ready.lead}</p>
	<div class="go">
		<Button
			size="lg"
			block
			href={resolve('/(app)/progress/reviews/[[key]]', { key: `c-${ready.id}` })}
			data-sveltekit-preload-data="off"
			data-testid="review-ready-read">Read the review</Button
		>
		<form method="POST" {action} onsubmit={later}>
			<input type="hidden" name="lineage" value={ready.lineage} />
			<Button
				variant="link"
				type="submit"
				busy={status === 'pending'}
				disabled={offline}
				data-testid="review-ready-later">Later</Button
			>
			{#if status === 'failed' && !offline}
				<p class="failure" role="alert" data-testid="review-ready-failure">
					Couldn’t save that. Try again.
				</p>
			{/if}
		</form>
	</div>
</section>

<style>
	/* The foot of the window: the room is above, the statement and its lead 12 apart, then the way out. */
	.ready {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
	}

	.statement,
	.lead {
		margin: 0;
		max-width: 30rem; /* 480, Paper: no token */
		overflow-wrap: anywhere;
	}

	.statement {
		margin-top: auto;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.lead {
		margin-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.go {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-9) 0 var(--space-8);
	}

	form {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
	}

	.failure {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* From 1024 px the column starts where the home's does (48 under the top, then 40). */
	@media (width >= 64rem) {
		.ready {
			padding-top: calc(var(--space-12) + var(--space-10));
		}

		.go {
			width: 16.25rem; /* 260, Paper: no token */
		}
	}
</style>
