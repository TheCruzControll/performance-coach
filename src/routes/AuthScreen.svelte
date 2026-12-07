<!--
  @component
  Frame for the screens outside the app shell, Instrument v2 (Paper, 1 · Get in and board 12).
  One question per screen: an empty room above, then the title and its lede, then the one button
  and at most one quiet link under it, in the thumb zone on a phone. From 1024 px one 480 px
  column, centred in the window, with a 72/76 title and a 260 px button. No brand, watermark,
  eyebrow, card or footer. The lede becomes the error's one red line (`alert`), a new element so
  it is announced once.

  Sign-in uses it (v2/04a), and so do the recovery screens (v2/04b): their back link row (`top`,
  at the window's top left from 1024 px), their one field (`field`), a page-size title and a second
  paragraph (`note`). Setup (v2/04c) adds its lede at 440 px from 1024 px (`wide`), its recovery
  codes between the question and the room (`list`, the top layout: the question 40 px under the
  top, the codes, then an empty room above the one button), and its one button with no field, 32 px
  under the question (`snug`, the designed 404 and the page with no form).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/**
		 * `question`: the sign-in question, Mona Sans 56/60. `display`: the display line, Hubot Sans
		 * 56/60. Both are 72/76 from 1024 px. `page`: a page's title, Hubot Sans 40/44 at every width.
		 */
		size?: 'question' | 'display' | 'page';
		/** The lede's words. */
		lede: Snippet;
		/** The lede is the error's red line (`role="alert"`). */
		alert?: boolean;
		/** The lede's test id. */
		ledeTestId?: string;
		/** The lede is 440 px wide from 1024 px, not 420 (setup and its codes, Paper's 27.5 rem). */
		wide?: boolean;
		/** A second paragraph under the lede, 20 px below it. */
		note?: Snippet;
		/** The back link row, above the room; first in the tab order. */
		top?: Snippet;
		/** One field (a TextField), 32 px under the question. */
		field?: Snippet;
		/**
		 * The recovery codes (the top layout): between the question and the room, 28 px under the
		 * lede (32 from 1024 px), with the room between them and the one button.
		 */
		list?: Snippet;
		/** The actions 32 px under the question, with no field (the designed 404's one button). */
		snug?: boolean;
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
		wide = false,
		note,
		top,
		field,
		list,
		snug = false,
		actions,
		'data-testid': testId
	}: Props = $props();
</script>

<div class="screen" data-testid={testId}>
	<main id="main" tabindex="-1" class:has-list={Boolean(list)}>
		{#if top}<div class="top">{@render top()}</div>{/if}
		<div class="question">
			<h1 class="title" class:display={size === 'display'} class:page={size === 'page'}>
				{title}
			</h1>
			{#if alert}
				<p class="lede error" class:wide role="alert" data-testid={ledeTestId}>{@render lede()}</p>
			{:else}
				<p class="lede" class:wide data-testid={ledeTestId}>{@render lede()}</p>
			{/if}
			{#if note}<p class="lede note">{@render note()}</p>{/if}
		</div>
		{#if list}
			<div class="list">{@render list()}</div>
			<!-- The empty room between the codes and the one button (Paper's top layout). -->
			<div class="room" aria-hidden="true"></div>
		{/if}
		{#if field}<div class="field">{@render field()}</div>{/if}
		<div
			class="actions"
			class:after-field={Boolean(field)}
			class:after-list={Boolean(list)}
			class:snug
		>
			{@render actions()}
		</div>
	</main>
</div>

<style>
	.screen {
		position: relative;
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

	/* The top layout (the codes): the question 40 px under the top, not at the foot, and the room
	   between the codes and the one button takes the height left. */
	main.has-list .question {
		margin-top: var(--space-10);
	}

	.list {
		margin-top: var(--space-7);
	}

	.room {
		flex: 1;
	}

	/* The question is Mona Sans, as drawn: the screen's largest text paints with the one
	   preloaded font. */
	.title {
		font: var(--weight-semibold) var(--text-5xl) / 1.0714 var(--font-sans);
		letter-spacing: var(--tracking-display-lg);
		color: var(--color-text);
		/* Paper breaks a title where its line ends, not into balanced halves (base.css balances). */
		text-wrap: wrap;
	}

	.title.display {
		font: var(--type-display);
	}

	.title.page {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.lede {
		margin-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A page's title sits 8 px above its lede, not 12. */
	.title.page + .lede {
		margin-top: var(--space-2);
	}

	/* The second paragraph: 8 px more than a lede's 12 px (20 px under the first). */
	.lede.note {
		margin-top: calc(var(--space-2) + var(--space-3));
	}

	.lede.error {
		color: var(--color-danger);
	}

	/* The one field: 32 px under the question. */
	.field {
		margin-top: var(--space-8);
	}

	/* The back link: the global `.back-link` row, 44 px tall, first in the room. */
	.top {
		display: flex;
	}

	/* The block button fills the column; the link under it is as wide as its words, centred. */
	.actions {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding-top: var(--space-10);
	}

	/* 24 px under a field (Paper), not 40. */
	.actions.after-field {
		padding-top: var(--space-6);
	}

	/* 40 px under the codes at every width (the desk's lede-to-button 36 px does not apply). */
	.actions.after-list {
		padding-top: var(--space-10);
	}

	/* 32 px under the question when there is no field (the designed 404's one button). */
	.actions.snug {
		padding-top: var(--space-8);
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

		/*
		 * The back link sits at the window's top left: 48 px in, 40 px down, outside the column. Its
		 * words are Paper's 22 px line, their top at 40 px; its 44 px hit area is the ::after (Paper,
		 * "Recovery code": the text is centred at 52 px, not 62). The column is centred in the window
		 * as it stands, with nothing added under it: the title does not move between sign-in and here.
		 */
		.top {
			position: absolute;
			top: calc(var(--safe-top) + var(--space-10));
			left: max(var(--space-12), var(--safe-left));
		}

		.top :global(.back-link) {
			position: relative;
			min-height: 1.375rem;
			margin-top: 0;
		}

		.top :global(.back-link)::after {
			content: '';
			position: absolute;
			inset: calc((1.375rem - var(--touch-target)) / 2) 0;
		}

		.question,
		main.has-list .question {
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

		/* Setup and its codes: a 440 px lede (Paper's 27.5 rem). */
		.lede.wide {
			max-width: 27.5rem;
		}

		/* The codes sit 32 px under the lede (28 on a phone). */
		.list {
			margin-top: var(--space-8);
		}

		/* A 260 px group: the button fills it, the link is centred under it. */
		.actions {
			width: 16.25rem;
			padding-top: var(--space-9);
		}

		/* 28 px under a field (board 12), not 36. */
		.actions.after-field {
			padding-top: var(--space-7);
		}
	}
</style>
