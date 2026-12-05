<!--
  @component
  Frame for the screens outside the app shell, Instrument v2 (Paper, 1 · Get in and board 12).
  One question per screen: an empty room above, then the title and its lede, then the one button
  and at most one quiet link under it, in the thumb zone on a phone. From 1024 px one 480 px
  column, centred in the window, with a 72/76 title and a 260 px button. No brand, watermark,
  eyebrow, card or footer. The lede becomes the error's one red line (`alert`), a new element so
  it is announced once.

  Sign-in uses it (v2/04a). Recovery and first-run setup keep AuthScreenLegacy until v2/04b and
  v2/04c, which add the back link row, the field and the page-size title they need.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/**
		 * `question`: the sign-in question, Mona Sans 56/60. `display`: the display line, Hubot Sans
		 * 56/60. Both are 72/76 from 1024 px.
		 */
		size?: 'question' | 'display';
		/** The lede's words. */
		lede: Snippet;
		/** The lede is the error's red line (`role="alert"`). */
		alert?: boolean;
		/** The lede's test id. */
		ledeTestId?: string;
		/** The one button and at most one link under it; nothing when there is nothing to do. */
		actions: Snippet;
		'data-testid'?: string;
	}

	let {
		title,
		size = 'question',
		lede,
		alert = false,
		ledeTestId,
		actions,
		'data-testid': testId
	}: Props = $props();
</script>

<div class="screen" data-testid={testId}>
	<main id="main" tabindex="-1">
		<div class="question">
			<h1 class="title" class:display={size === 'display'}>{title}</h1>
			{#if alert}
				<p class="lede error" role="alert" data-testid={ledeTestId}>{@render lede()}</p>
			{:else}
				<p class="lede" data-testid={ledeTestId}>{@render lede()}</p>
			{/if}
		</div>
		<div class="actions">{@render actions()}</div>
	</main>
</div>

<style>
	.screen {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		max-width: var(--content-max);
		margin: 0 auto;
		padding: var(--safe-top) max(var(--gutter), var(--safe-right)) 0
			max(var(--gutter), var(--safe-left));
		background: var(--color-canvas);
	}

	/* <main> keeps its box: it is the skip link's target. */
	main {
		flex: 1;
		display: flex;
		flex-direction: column;
		/* The sheet rule: the home inset plus 10 px, never under 44 px. */
		padding-bottom: max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
		outline: none;
	}

	/* The empty room above the question takes the height left, so the question, its answer and
	   the button sit in the thumb zone. */
	.question {
		margin-top: auto;
	}

	/* The question is Mona Sans, as drawn: the screen's largest text paints with the one
	   preloaded font. */
	.title {
		font: var(--weight-semibold) var(--text-5xl) / 1.0714 var(--font-sans);
		letter-spacing: var(--tracking-display-lg);
		color: var(--color-text);
	}

	.title.display {
		font: var(--type-display);
	}

	.lede {
		margin-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.lede.error {
		color: var(--color-danger);
	}

	/* The block button fills the column; the link under it is as wide as its words, centred. */
	.actions {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding-top: var(--space-10);
	}

	/* A tablet keeps the phone's one column, at the readable width. */
	@media (width >= 40rem) {
		.screen {
			max-width: var(--content-readable);
		}
	}

	/* A desktop window (board 12): one 480 px column in the middle of the window, text left. */
	@media (width >= 64rem) {
		.screen {
			max-width: none;
			align-items: center;
			justify-content: center;
			padding: calc(var(--safe-top) + var(--space-10)) max(var(--space-12), var(--safe-right))
				calc(var(--safe-bottom) + var(--space-10)) max(var(--space-12), var(--safe-left));
		}

		main {
			flex: none;
			width: 30rem;
			max-width: 100%;
			padding-bottom: 0;
		}

		.question {
			margin-top: 0;
		}

		/* The question and the display line alike (board 12 draws the question). */
		.title,
		.title.display {
			font-size: 4.5rem;
			line-height: 4.75rem;
		}

		.lede {
			max-width: 26.25rem;
		}

		/* A 260 px group: the button fills it, the link is centred under it. */
		.actions {
			width: 16.25rem;
			padding-top: var(--space-9);
		}
	}
</style>
