<!--
  @component
  The workout pages after a 401 (the offline workout sync ADR, 'Losing the session'): the engine
  has already deleted what the server holds, so this shows no workout details, only how many
  changes wait on this device and the way back. Signing in returns here, where a new engine sends
  them and the workout is rebuilt from the server.
  Instrument v2 (A4, v2/11i): the statement shape the start flow's states share (StartFlow.svelte
  draws the same in its own chunk): a title and one sentence (signedOutWords) at the foot of the
  window, Sign in the one filled button under them, no top line of its own, no icon. All three
  workout routes show it, the run and class pages too.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import { signedOutWords } from './sheet-words.ts';

	interface Props {
		/** Changes in the outbox. */
		waiting: number;
	}

	let { waiting }: Props = $props();
	// Signing in returns to this page. Shown only in the browser, once loaded on idle.
	const next = encodeURIComponent(location.pathname);
</script>

<section class="statement" data-testid="workout-signed-out">
	<div class="room"></div>
	<div class="words">
		<h1>Signed out on this device</h1>
		<p>{signedOutWords(waiting)}</p>
	</div>
	<div class="action">
		<Button size="lg" block href={`${resolve('/')}?next=${next}`} data-testid="signed-out-sign-in"
			>Sign in</Button
		>
	</div>
</section>

<style>
	/* The statement (StartFlow.svelte's): at the foot of the window, padding itself by the gutter. */
	.statement {
		display: flex;
		flex: 1;
		flex-direction: column;
		padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
	}

	.room {
		flex: 1;
	}

	.words {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-bottom: var(--space-9);
	}

	h1 {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.words p {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.action {
		display: flex;
		flex-direction: column;
		padding-bottom: max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	@media (width >= 64rem) {
		.statement {
			width: min(100%, var(--content-readable));
			margin-inline: auto;
		}

		.room {
			flex: none;
			height: var(--space-12);
		}
	}

	:global {
		/* No padding of the body's or the foot's: the statement pads itself (the start flow's rule).
		   Only this state (by its test id): the empty page's heading is a `.statement` too. */
		main.workout:has(> .body > .statement[data-testid='workout-signed-out']) > .body {
			padding: 0;
		}

		main.workout:has(> .body > .statement[data-testid='workout-signed-out']) > .foot {
			padding-bottom: 0;
		}
	}
</style>
