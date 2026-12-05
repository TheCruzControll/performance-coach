<!--
  @component
  The coach's composer (PRD §12; v2/19c, section 6): the form named 'Message your coach', one pill
  holding a message of up to 4,000 characters that grows to eight lines, and one round control:
  Send, amber while there is something to send, which becomes Stop while an answer runs. It is one
  button whose label changes, so focus stays on it when the answer starts; when it turns into a
  disabled Send (after Stop, or when the answer ends with focus on it) focus moves to the field.
  On a fine pointer Enter sends and Shift+Enter adds a newline; on a phone Return adds a newline
  (composer-keys.ts). Disabled, it keeps its shape and says why in its placeholder. Near the limit
  it shows its count. As `chrome` (the default) it is the screen's fixed chrome on an opaque band
  of the canvas, centred over the content column and clear of the bottom bar or the rail
  (docs/design-system.md, Fixed and sticky chrome); /design shows it in place. No glass.
-->
<script lang="ts">
	import Icon from '../components/Icon.svelte';
	import { COMPOSER_PLACEHOLDER } from './coach-notices.ts';
	import {
		COMPOSER_MAX_CHARS,
		composerCount,
		pointerOf,
		repeatsPress,
		sendsOnKey,
		type ComposerPointer
	} from './composer-keys.ts';

	interface Props {
		value?: string;
		placeholder?: string;
		/**
		 * Nothing can be sent: the coach is switched off or not launched, the conversation is
		 * archived, or its last answer met the daily limit or a rate limit still waiting.
		 */
		disabled?: boolean;
		/** An answer is running: the round control is Stop. */
		running?: boolean;
		/** Fixed screen chrome (the coach screens), or in place (/design). */
		chrome?: boolean;
		onsend?: (text: string) => void;
		onstop?: () => void;
		'data-testid'?: string;
	}

	let {
		value = $bindable(''),
		placeholder = COMPOSER_PLACEHOLDER.ready,
		disabled = false,
		running = false,
		chrome = true,
		onsend,
		onstop,
		'data-testid': testId
	}: Props = $props();

	const id = $props.id();
	// No pointer yet means the composer was reached from a keyboard.
	let pointer: ComposerPointer = 'fine';
	let field = $state<HTMLTextAreaElement>();
	let control = $state<HTMLButtonElement>();

	const count = $derived(composerCount(value));
	const sendable = $derived(!disabled && !running && value.trim().length > 0);

	function send() {
		if (sendable) onsend?.(value.trim());
	}

	/**
	 * Stop, then focus to the field only if the control had it: the control is about to be a Send
	 * that the empty field disables, which would drop its focus to the page. Whether a press focuses
	 * the control is the browser's: a keyboard's does; a tap in Safari does not, so there focus stays
	 * where it was and no keyboard rises; a tap in a browser that focuses buttons moves it to the
	 * field.
	 */
	function stop() {
		const had = document.activeElement === control;
		onstop?.();
		if (had) field?.focus();
	}

	/** Enter or Space held on the control acts once: a Send must not turn into its own Stop. */
	function once(event: KeyboardEvent) {
		if (repeatsPress(event)) event.preventDefault();
	}

	// An answer that ends with focus on Stop: the control turns into a disabled Send, which would
	// drop focus to the page, so it moves to the field first (before the button is disabled).
	let wasRunning = false;
	$effect.pre(() => {
		if (wasRunning && !running && !sendable && document.activeElement === control) field?.focus();
		wasRunning = running;
	});

	function onkeydown(event: KeyboardEvent) {
		if (!sendsOnKey(event, pointer)) return;
		event.preventDefault();
		send();
	}
</script>

<form
	class="composer"
	class:chrome
	class:disabled
	aria-label="Message your coach"
	onpointerdown={(event) => (pointer = pointerOf(event.pointerType))}
	onsubmit={(event) => {
		event.preventDefault();
		send();
	}}
	data-testid={testId}
>
	<div class="pill">
		<label class="visually-hidden" for={id}>Message</label>
		<textarea
			bind:this={field}
			{id}
			class="input"
			rows="1"
			maxlength={COMPOSER_MAX_CHARS}
			{placeholder}
			{disabled}
			autocomplete="off"
			aria-describedby={count ? `${id}-count` : undefined}
			bind:value
			{onkeydown}></textarea>
		{#if count}
			<span class="count" id="{id}-count" data-testid="composer-count">
				<span class="visually-hidden">Characters used:</span>
				{count}
			</span>
		{/if}
		<button
			bind:this={control}
			type={running ? 'button' : 'submit'}
			class="action"
			class:ready={sendable}
			class:stop={running}
			aria-label={running ? 'Stop' : 'Send'}
			disabled={!running && !sendable}
			onclick={running ? stop : undefined}
			onkeydown={once}
		>
			{#if running}
				<span class="square" aria-hidden="true"></span>
			{:else}
				<!-- 16 px, its stroke 1.75 px as Paper draws it: 1.75 × 24 / 16 on the icon's grid. -->
				<Icon name="arrow-up" size={16} strokeWidth={2.625} />
			{/if}
		</button>
	</div>
</form>

<style>
	.composer {
		width: 100%;
	}

	/* The pill (Paper, 8 · Coach, every phone's Composer): 56 px, 28 px round, 22 px in at the left
	   and 8 at the right, on surface-2. No border, shadow or glass. */
	.pill {
		display: flex;
		align-items: flex-end;
		gap: var(--space-2);
		min-height: 3.5rem;
		padding: 0 var(--space-2) 0 1.375rem; /* 22, Paper */
		border-radius: var(--radius-xl);
		background: var(--color-surface-2);
		transition: box-shadow var(--duration-fast) var(--ease-standard);
	}

	/* Screen chrome: centred over the content column, 14 px over the bottom bar, 20 px in from each
	   side on a phone. Its band is opaque canvas with 8 px above the pill, so text scrolling under
	   it never shows around the pill (D11). */
	.chrome {
		position: fixed;
		z-index: var(--z-sticky);
		left: calc(50% + var(--nav-inset-left) / 2);
		transform: translateX(-50%);
		bottom: calc(var(--nav-inset-bottom) + var(--space-3-5));
		width: min(calc(100% - var(--nav-inset-left) - 2 * var(--space-5)), var(--content-column));
		padding-top: var(--space-2);
		background: var(--color-canvas);
	}

	/* A toast rises over the composer at rest (Toaster.svelte): the 56 px pill, the band's 8 px
	   above it and the 14 px under it. */
	:global(:root:has(.composer.chrome)) {
		--toast-lift: calc(3.5rem + var(--space-2) + var(--space-3-5));
	}

	/* From 1024 px (board 14): the column's 560 px of text, 40 px over the window's foot, wherever
	   the column rule puts <main> (tokens.css --column-start); the pill 14 px round, 18 px in. */
	@media (width >= 64rem) {
		.chrome {
			left: calc(var(--column-start) + var(--column-width) / 2);
			bottom: calc(var(--nav-inset-bottom) + var(--space-10));
			width: calc(var(--column-width) - 2 * var(--gutter));
		}

		.pill {
			border-radius: var(--radius-sm);
			padding-left: var(--space-4-5);
		}
	}

	/* The ring is on the pill: the textarea is only its writing surface. */
	.pill:has(.input:focus-visible) {
		box-shadow: 0 0 0 3px var(--color-accent-ring);
	}

	.input {
		flex: 1;
		min-width: 0;
		min-height: var(--touch-target);
		/* One line centred in the 56 px pill; eight lines at most, past them the message scrolls inside. */
		max-height: calc(7lh + 3.5rem);
		padding: calc((3.5rem - 1lh) / 2) 0;
		border: 0;
		background: transparent;
		/* 17/22: at least 16 px, so iOS Safari does not zoom into it on focus. */
		font: var(--type-row);
		color: var(--color-text);
		resize: none;
		field-sizing: content;
		overflow-y: auto;
	}

	.input:focus-visible {
		/* Forced colours drop the pill's ring and draw this outline instead. */
		outline: 2px solid transparent;
	}

	/* The reason the composer cannot send is read here in every state: tertiary (D4). */
	.input::placeholder {
		color: var(--color-text-tertiary);
	}

	.input:disabled {
		cursor: not-allowed;
		opacity: 1;
	}

	.count {
		flex: none;
		align-self: center;
		font: var(--type-caption);
		/* After the shorthand, which resets it. */
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	/* The round control (D5): Send or Stop, one 40 px button, 8 px from the pill's edges at one
	   line and at its foot as the message grows, with a 44 px hit area. */
	.action {
		position: relative;
		display: inline-grid;
		place-items: center;
		flex: none;
		width: 2.5rem;
		height: 2.5rem;
		margin-block: var(--space-2);
		border-radius: var(--radius-full);
		background: var(--color-surface-3);
		color: var(--color-text-secondary);
		transition:
			transform var(--duration-fast) var(--ease-out),
			background-color var(--duration-fast) var(--ease-standard);
	}

	.action::after {
		content: '';
		position: absolute;
		inset: calc((2.5rem - var(--touch-target)) / 2);
	}

	/* Something to send: the screen's one amber control. */
	.action.ready {
		background: var(--color-accent);
		color: var(--color-on-accent);
	}

	.action.stop {
		color: var(--color-text);
	}

	/* Disabled because nothing can be sent at all: the arrow takes the disabled tone. */
	.disabled .action {
		color: var(--color-text-disabled);
	}

	.action:disabled {
		cursor: not-allowed;
	}

	.square {
		width: 0.75rem;
		height: 0.75rem;
		border-radius: 3px;
		background: currentColor;
	}

	.action:active:enabled {
		transform: scale(0.97);
	}

	@media (prefers-reduced-motion: reduce) {
		.action:active:enabled {
			transform: none;
		}
	}

	@media (hover: hover) and (pointer: fine) {
		.action.ready:hover {
			background: var(--color-accent-hover);
		}

		.action.stop:hover {
			background: var(--color-surface-2);
		}
	}
</style>
