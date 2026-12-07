<!--
  @component
  Modal bottom sheet built on the native <dialog> (showModal): focus is trapped and the page
  behind is inert by the platform itself; Escape and backdrop tap close; focus returns to the
  opener. Drag the handle/header down with a finger or a pen to dismiss (distance or velocity
  threshold). From 1024 px it opens as a 480 px dialog centred in the window, with no handle;
  `wide` makes that dialog wide enough for a table. With `desktop="panel"` it opens instead as a
  full-height 496 px panel at the window's right, over a clear backdrop, so the screen stays in
  view: still a modal dialog (focus trap, Escape, a click beside it closes it, focus returns).
  `hideTitle` keeps the title for assistive tech only, still the dialog's name, where Paper draws
  none (the set's numbers, v2/10c): the × keeps its corner and takes no room, so the body starts
  under the handle.
-->
<script lang="ts">
	import { onDestroy, untrack, type Snippet } from 'svelte';
	import { watchContentSize } from '../content-size.ts';
	import { returnFocus } from '../focus-return.ts';
	import { lockScroll } from '../scroll-lock.ts';
	import IconButton from './IconButton.svelte';

	interface Props {
		open: boolean;
		title: string;
		description?: string;
		/** From 1024 px, a wider dialog: room for a table. */
		wide?: boolean;
		/**
		 * From 1024 px, a centred `dialog` (the default: a decision, a pick-one) or a right-hand
		 * `panel` for a sheet used beside the screen (Change, More). The phone's sheet either way.
		 */
		desktop?: 'dialog' | 'panel';
		/** The title for assistive tech only: it still names the dialog. */
		hideTitle?: boolean;
		/** The owner asked it to close (Escape, the scrim, ×, a swipe); `open` is already false. */
		onclose?: () => void;
		/**
		 * It has closed, by any means, its dialog is gone and focus is back: what must not happen
		 * under a modal sheet (a toast with an action) can happen now.
		 */
		onclosed?: () => void;
		/**
		 * Where focus goes back when it closes, when the opener is not where focus was (a sheet
		 * inside a sheet: Safari gives a tapped button no focus, so focus is on the sheet under it).
		 */
		returnTo?: () => HTMLElement | null | undefined;
		footer?: Snippet;
		'data-testid'?: string;
		children: Snippet;
	}

	let {
		open = $bindable(),
		title,
		description,
		wide = false,
		desktop = 'dialog',
		hideTitle = false,
		onclose,
		onclosed,
		returnTo,
		footer,
		'data-testid': testId,
		children
	}: Props = $props();

	const id = $props.id();
	let dialog: HTMLDialogElement | undefined = $state();
	let sheet: HTMLDivElement | undefined = $state();
	let body: HTMLDivElement | undefined = $state();
	/** The content is taller than the sheet: the body is a tab stop, so a keyboard scrolls it. */
	let scrolls = $state(false);
	let visible = $state(false);
	// Content is mounted only while the sheet is open (or animating out): a closed sheet
	// costs nothing at hydration.
	let mounted = $state(false);
	let dragY = $state(0);
	let dragging = $state(false);
	let opener: HTMLElement | null = null;
	let releaseScroll: (() => void) | null = null;
	/** Torn down: a close the browser reports late must not reach a parent that has moved on. */
	let gone = false;

	$effect(() => {
		if (open) show();
		else void hide();
	});

	// Measured as the window or the content resizes, and as the content's elements change.
	$effect(() => {
		const el = body;
		if (!el || !mounted) return;
		const stop = watchContentSize(el, () => (scrolls = el.scrollHeight > el.clientHeight));
		return () => {
			stop();
			scrolls = false;
		};
	});

	// Teardown while open (e.g. navigating Back with the sheet up): hide() never runs, so
	// release the page scroll lock and close the dialog here.
	onDestroy(() => {
		gone = true;
		releaseScroll?.();
		releaseScroll = null;
		if (dialog?.open) dialog.close();
	});

	function show() {
		if (!dialog || dialog.open) return;
		// Focus goes back where it was; when it was nowhere (the button that asked was disabled
		// while it worked), into the sheet this one opens over.
		const focused = document.activeElement;
		opener =
			returnTo?.() ??
			(focused instanceof HTMLElement && focused !== document.body
				? focused
				: document.querySelector<HTMLElement>('.sheet-dialog[open] > .sheet'));
		dragY = 0;
		mounted = true;
		dialog.showModal();
		// Start focus on the sheet itself (announced via aria-labelledby), not the close button.
		sheet?.focus({ preventScroll: true });
		releaseScroll ??= lockScroll();
		requestAnimationFrame(() => {
			// A sheet closed before its first frame (hide() has closed it at once) stays down.
			if (open) visible = true;
		});
	}

	async function hide() {
		// Held across the wait: a sheet closed as the page navigates (End this plan) can be torn
		// down before its transition ends, which nulls `dialog`; onDestroy has closed it by then.
		const closing = dialog;
		if (!closing) return;
		// A sheet that never drew its first frame (closed at once, or the page's clock is held)
		// has no transition to end: waiting would leave it modal for the 420 ms fallback.
		// Read untracked: hide() runs inside the effect above, which must not re-run as `visible` moves.
		const shown = untrack(() => visible);
		visible = false;
		// Already closed by the browser itself (a second Escape with no user activation between,
		// which Chromium lets no one prevent): no transition to wait for, but the same cleanup.
		if (closing.open) {
			if (shown) await transitionDone();
			if (closing.open) closing.close();
		}
		settle();
	}

	/** Unmount the content, release the page and give the focus back: once per opening, so a
	 * second hide() releases nothing twice and moves no focus. */
	function settle() {
		if (!mounted && !releaseScroll) return;
		mounted = false;
		releaseScroll?.();
		releaseScroll = null;
		dragY = 0;
		const back = opener;
		opener = null;
		// Again on the next frames while WebKit refuses it (focus-return.ts), unless this sheet has
		// opened again or focus is somewhere outside it.
		if (back?.isConnected) {
			returnFocus(back, () => {
				const at = document.activeElement;
				return !dialog?.open && (!at || at === document.body || !!dialog?.contains(at));
			});
		}
		onclosed?.();
	}

	/** The browser closed the dialog itself, not through `open`: tell the parent, which then hides. */
	function closed() {
		if (!gone && open && !dialog?.open) requestClose();
	}

	function transitionDone(): Promise<void> {
		return new Promise((resolve) => {
			const fallback = setTimeout(resolve, 420);
			sheet?.addEventListener(
				'transitionend',
				() => {
					clearTimeout(fallback);
					resolve();
				},
				{ once: true }
			);
		});
	}

	function requestClose() {
		if (!open) return;
		open = false;
		onclose?.();
	}

	// ---- swipe to dismiss ----------------------------------------------------------------
	let startY = 0;
	let startT = 0;

	function onpointerdown(event: PointerEvent) {
		// Only a finger or a pen drags the sheet: a mouse has Escape, the backdrop and Close.
		if (!['touch', 'pen'].includes(event.pointerType) || event.button !== 0) return;
		if ((event.target as HTMLElement).closest('button')) return;
		dragging = true;
		startY = event.clientY;
		startT = event.timeStamp;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
	}

	function onpointermove(event: PointerEvent) {
		if (!dragging) return;
		const dy = event.clientY - startY;
		// Resist upward drags; follow the finger downward.
		dragY = dy < 0 ? dy * 0.15 : dy;
	}

	function onpointerup(event: PointerEvent) {
		if (!dragging) return;
		dragging = false;
		const height = sheet?.offsetHeight ?? 400;
		const velocity = dragY / Math.max(1, event.timeStamp - startT); // px/ms
		if (dragY > height * 0.28 || (dragY > 24 && velocity > 0.55)) requestClose();
		else dragY = 0;
	}
</script>

<dialog
	bind:this={dialog}
	class="sheet-dialog"
	class:visible
	class:wide
	class:panel={desktop === 'panel'}
	class:hide-title={hideTitle}
	aria-labelledby={`${id}-title`}
	aria-describedby={description ? `${id}-desc` : undefined}
	data-testid={testId}
	oncancel={(e) => {
		e.preventDefault();
		requestClose();
	}}
	onclose={closed}
>
	<div class="scrim" aria-hidden="true" onclick={requestClose}></div>
	<div
		bind:this={sheet}
		class="sheet"
		class:dragging
		tabindex="-1"
		style:--drag={`${Math.round(dragY)}px`}
	>
		<div
			class="grab-zone"
			role="presentation"
			{onpointerdown}
			{onpointermove}
			{onpointerup}
			onpointercancel={onpointerup}
		>
			<span class="handle" aria-hidden="true"></span>
			<header class="header">
				<div class="titles">
					<h2 id={`${id}-title`} class="title" class:visually-hidden={hideTitle}>{title}</h2>
					{#if description}<p id={`${id}-desc`} class="description">{description}</p>{/if}
				</div>
				<IconButton icon="close" label="Close" variant="ghost" size="sm" onclick={requestClose} />
			</header>
		</div>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			bind:this={body}
			class="body"
			role={scrolls ? 'region' : undefined}
			aria-labelledby={scrolls ? `${id}-title` : undefined}
			tabindex={scrolls ? 0 : undefined}
		>
			{#if mounted}{@render children()}{/if}
		</div>
		{#if footer && mounted}
			<footer class="footer">{@render footer()}</footer>
		{/if}
	</div>
</dialog>

<style>
	.sheet-dialog {
		position: fixed;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--color-text);
		overflow: hidden;
		z-index: var(--z-sheet);
	}

	.sheet-dialog::backdrop {
		background: transparent;
	}

	/* No backdrop blur: under the fade, a blur of the whole screen behind it is redrawn every frame
	   (10-16 ms a frame in CI's software compositor, against 3-5 without the sheet), and the
	   sheet's motion dropped frames (perf-workout.e2e.ts). */
	.scrim {
		position: absolute;
		inset: 0;
		background: var(--color-overlay);
		opacity: 0;
		transition: opacity var(--duration-slow) var(--ease-standard);
	}

	/* A field inside a sheet sits on surface-3, a step above the sheet's surface-1 (Paper, 9 ·
	   "A lift"): TextField, NumberField and TextArea read it, so no global rule is needed. Tertiary
	   is under AA on surface-3, so a placeholder and a unit there are secondary (--field-quiet). */
	.sheet {
		--field-fill: var(--color-surface-3);
		--field-quiet: var(--color-text-secondary);
		position: absolute;
		left: 50%;
		bottom: 0;
		width: min(100%, var(--content-max));
		max-height: calc(100dvh - var(--safe-top) - var(--space-6));
		display: flex;
		flex-direction: column;
		background: var(--color-surface-1);
		border: 1px solid var(--color-border);
		border-bottom: 0;
		border-radius: var(--radius-xl) var(--radius-xl) 0 0;
		box-shadow: var(--elevation-3);
		transform: translate(-50%, 100%);
		transition: transform var(--duration-slow) var(--ease-out);
		will-change: transform;
	}

	.sheet:focus {
		outline: none;
	}

	.visible .scrim {
		opacity: 1;
	}

	.visible .sheet {
		transform: translate(-50%, var(--drag, 0px));
	}

	.sheet.dragging {
		transition: none;
	}

	.grab-zone {
		flex: none;
		touch-action: none;
		padding: var(--space-3) var(--gutter) 0;
	}

	.handle {
		display: block;
		width: 36px;
		height: 4px;
		margin: 0 auto var(--space-7);
		border-radius: var(--radius-xs);
		background: var(--color-handle);
	}

	.header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.titles {
		display: grid;
		gap: var(--space-1);
		padding-top: var(--space-1);
	}

	.title {
		font: var(--type-sheet-title);
		letter-spacing: var(--tracking-tight);
	}

	.description {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* A word wider than the sheet (a 64-letter passkey name, in the title or the sentence) breaks
	   inside it rather than pushing the sheet's edge and the × off the screen: unlike base.css's
	   `break-word`, `anywhere` lets the titles shrink below that word beside the ×. A word that
	   fits wraps as before. */
	.title,
	.description {
		overflow-wrap: anywhere;
	}

	.body {
		flex: 1;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: var(--space-4) var(--gutter) var(--space-6);
	}

	/* Inside the body: the sheet's edges would clip a ring drawn outside it. */
	.body:focus-visible {
		outline-offset: -2px;
	}

	/* The bottom is the home indicator's inset plus 10 px, at least 16 px (footer) or 24 px (body):
	   an iPhone with an inset (34 px) gets 44 px. */
	.footer {
		flex: none;
		padding: var(--space-3) var(--gutter)
			max(var(--space-4), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	.body:last-child {
		padding-bottom: max(var(--space-6), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	/* No title drawn (Paper, 5 · Workout "S4 Changing a number"): the × keeps the corner beside the
	   handle and takes no room, so the body starts 28 px under the handle. */
	.hide-title .header {
		position: absolute;
		top: var(--space-3);
		right: var(--gutter);
	}

	.hide-title .body {
		padding-top: 0;
	}

	/* A desktop window: a 480 px dialog centred in the window that fades in as it rises 8 px, with
	   no handle; its content scrolls inside. A finger still swipes it down: a wide screen can be a
	   touch screen. Paper, "Security, removing a passkey": surface-1, 28 px corners, 40 px at the sides. */
	@media (width >= 64rem) {
		.sheet {
			inset: 0;
			width: min(100% - 2 * var(--gutter), 30rem);
			height: fit-content;
			max-height: min(85dvh, 48rem);
			margin: auto;
			border-bottom: 1px solid var(--color-border);
			border-radius: var(--radius-xl);
			box-shadow: none;
			opacity: 0;
			transform: translateY(8px);
			transition:
				opacity var(--duration-base) var(--ease-standard),
				transform var(--duration-base) var(--ease-out);
		}

		.visible .sheet {
			opacity: 1;
			transform: translateY(var(--drag, 0px));
		}

		.wide .sheet {
			width: min(100% - 2 * var(--gutter), 56rem);
		}

		.handle {
			display: none;
		}

		/* Paper's room, less 8 px on top so the plate calculator fits a 1024 x 700 window whole: 24 px
		   above the header, 40 at the sides, 16 between the header and the body, 24 under the body.
		   A footer adds 12 above its buttons and keeps 40 under them. */
		.grab-zone {
			padding: var(--space-6) var(--space-10) 0;
		}

		.body {
			padding: var(--space-4) var(--space-10) var(--space-6);
		}

		.footer {
			padding: var(--space-3) var(--space-10) var(--space-10);
		}

		.body:last-child {
			padding-bottom: var(--space-6);
		}

		/* The × where the header puts it; the body 40 px in, as Paper's dialog (13 "Changing a number"). */
		.hide-title .header {
			top: var(--space-6);
			right: var(--space-10);
		}

		.hide-title .body {
			padding-top: var(--space-4);
		}

		/*
		 * The right-hand panel (Paper, "Train change a day"): full height at the window's right, on
		 * the canvas with a hairline at its left, over a clear backdrop, so the screen stays in view
		 * beside it. It slides 24 px in from the right as it fades; a finger still swipes it down.
		 */
		.panel .scrim {
			background: transparent;
		}

		.panel .sheet {
			inset: 0 0 0 auto;
			width: min(31rem, 100% - var(--nav-inset-left));
			height: 100%;
			max-height: none;
			margin: 0;
			border: 0;
			border-left: 1px solid var(--color-hairline);
			border-radius: 0;
			background: var(--color-canvas);
			transform: translateX(var(--space-6));
		}

		.panel.visible .sheet {
			transform: translateY(var(--drag, 0px));
		}

		.panel .grab-zone {
			padding: calc(var(--safe-top) + var(--space-12)) var(--space-14) 0;
		}

		.panel .body,
		.panel .footer {
			padding-inline: var(--space-14);
		}

		.panel .title {
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}
	}
</style>
