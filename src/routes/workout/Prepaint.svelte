<!--
  @component
  The set at hand, painted before the app starts (prepaint.ts): an empty, hidden container and,
  right after it, the inline script that builds the set screen this device kept into it and shows
  it, as the parser reaches it. The Shell renders it in the restoring skeleton's place, which it
  hides; once restored, the strength view's set screen replaces it where it stands.
  - Server-rendered only: hydration keeps the markup as it is (an {@html} block is never checked
    against the client's), and a client render (a later skeleton) gets the empty container alone,
    whose script would never run anyway. The CSP allows the script by its hash (vite.config.ts).
  - Its styles copy SetScreen's (v2/10d) under .prepaint, its buttons as plain boxes of the same
    size, so the set it draws has the hydrated one's boxes: the swap moves nothing
    (workout-prepaint.e2e.ts compares them). Change them together. Only what the set screen draws:
    they count in /workout's route CSS.
  - At a desk the page's rules (workout/+page.svelte) give it the view's 390 px column, centred
    across the window and down the room under the top line (v2/10e), so the swap moves nothing
    there either (workout-prepaint.desktop.e2e.ts, at 1024 to 1920 px).
  - aria-hidden: the restoring status speaks for it; it has no controls, only their look.
  - With a rest shown, nothing is painted (prepaint.ts): the skeleton waits for the resting screen.
-->
<script lang="ts">
	import { PREPAINT_SCRIPT } from '#lib/client/workout/prepaint.ts';

	const container = `<div class="prepaint" hidden aria-hidden="true"></div>`;
	// The script is in the server's build only: the client never runs or needs it. Its closing tag
	// is split, or it would end this block.
	const markup = import.meta.env.SSR
		? `${container}<script>${PREPAINT_SCRIPT}</${'script'}>`
		: container;
</script>

<!-- svelte-ignore hydration_html_changed -->
<!-- eslint-disable-next-line svelte/no-at-html-tags -- constant markup: no data reaches it -->
{@html markup}

<style>
	:global {
		/* The view's column: the set fills it, anchored at the foot (Shell.svelte, focus mode). */
		.prepaint:not([hidden]) {
			display: flex;
			flex: 1;
			flex-direction: column;
		}

		/* SetScreen. */
		.prepaint .set {
			display: flex;
			flex: 1;
			flex-direction: column;
			min-width: 0;
		}

		.prepaint .room {
			flex: 1;
		}

		.prepaint .block {
			--label-overhang: calc((var(--touch-target) - 1.625rem) / 2);
			display: flex;
			flex-direction: column;
			align-items: flex-start;
			padding: 0 max(var(--gutter), var(--safe-right)) var(--space-10)
				max(var(--gutter), var(--safe-left));
			container-type: inline-size;
		}

		.prepaint .name {
			font: var(--type-title);
			letter-spacing: var(--tracking-display);
			overflow-wrap: anywhere;
		}

		.prepaint .label,
		.prepaint span.hint {
			display: flex;
			align-items: center;
			min-height: var(--touch-target);
		}

		.prepaint span.hint {
			margin-block: calc((1lh - var(--touch-target)) / 2);
		}

		.prepaint .label {
			margin-top: calc(-1 * var(--label-overhang));
			font: var(--type-body);
			color: var(--color-text-secondary);
			overflow-wrap: anywhere;
		}

		.prepaint .set[data-first] .label {
			margin-top: calc(var(--space-2) - var(--label-overhang));
		}

		.prepaint .state {
			margin-top: calc(-1 * var(--label-overhang));
			font: var(--type-secondary);
			color: var(--color-text-tertiary);
		}

		.prepaint .dashes {
			display: flex;
			gap: var(--space-1-5);
			min-width: var(--touch-target);
			padding: var(--space-3-5) 0 var(--space-9);
		}

		.prepaint .set[data-first] .dashes {
			padding-top: var(--space-4);
		}

		.prepaint .label + .dashes {
			padding-top: calc(var(--space-3-5) - var(--label-overhang));
		}

		.prepaint .set[data-first] .label + .dashes {
			padding-top: calc(var(--space-4) - var(--label-overhang));
		}

		.prepaint .dash {
			width: 1.75rem;
			height: 3px;
			border-radius: var(--radius-xs);
			background: var(--color-track);
		}

		.prepaint .dash[data-state='done'] {
			background: var(--color-text-tertiary);
		}

		.prepaint .dash[data-state='now'] {
			background: var(--color-text);
		}

		.prepaint .xl,
		.prepaint .m {
			display: flex;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 0 var(--space-2-5);
		}

		.prepaint .xl .numeral {
			font: var(--type-numeral-xl);
			font-size: min(var(--text-7xl), 34cqi);
			letter-spacing: var(--tracking-hero);
			font-variant-numeric: lining-nums tabular-nums;
		}

		.prepaint .xl .numeral:only-child {
			line-height: 1;
		}

		.prepaint .xl .numeral.blank {
			color: var(--color-text-tertiary);
		}

		.prepaint .m {
			padding-top: var(--space-1);
		}

		.prepaint .m .numeral {
			font: var(--type-numeral-m);
			font-size: min(var(--text-5xl), 17cqi);
			letter-spacing: var(--tracking-display-lg);
			font-variant-numeric: lining-nums tabular-nums;
		}

		.prepaint .unit {
			font: var(--type-unit);
			color: var(--color-text-tertiary);
		}

		.prepaint .m.word {
			font: var(--type-body);
			color: var(--color-text-secondary);
		}

		.prepaint .m.word[data-word='load'] {
			padding-block: calc((4.25rem - 1.625rem) / 2);
		}

		.prepaint .m.word[data-word='hold'] {
			padding-top: var(--space-3);
		}

		.prepaint .hints {
			display: grid;
			padding-top: var(--space-5);
		}

		.prepaint .hints > * {
			grid-area: 1 / 1;
		}

		.prepaint .ghost {
			visibility: hidden;
		}

		.prepaint .ghost,
		.prepaint .hint {
			font: var(--type-secondary);
			color: var(--color-text-tertiary);
		}

		.prepaint .hint {
			justify-self: start;
		}

		.prepaint .action {
			display: flex;
			flex-direction: column;
			gap: var(--space-5);
			padding: 0 max(var(--gutter), var(--safe-right))
				max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5)))
				max(var(--gutter), var(--safe-left));
		}

		.prepaint .done {
			display: flex;
			align-items: center;
			justify-content: center;
			min-height: 4.5rem;
			border-radius: var(--radius-action-lg);
			background: var(--color-accent);
			color: var(--color-on-accent);
			font: var(--type-button-lg);
		}

		.prepaint .link {
			display: flex;
			align-items: center;
			align-self: center;
			margin-block: calc((1.375rem - var(--touch-target)) / 2);
			min-height: var(--touch-target);
			padding: 0 var(--space-2);
			color: var(--color-text-secondary);
			font: var(--type-secondary);
		}
	}

	/* The skeleton it replaces. */
	:global(.prepaint:not([hidden]) ~ *) {
		display: none;
	}
</style>
