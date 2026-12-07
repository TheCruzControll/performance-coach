<!--
  @component
  Before you start (Instrument v2, Paper 5 · Workout "S1 Before you start", 13 "Before you start";
  v2/10h, spec 10): the whole session, read once, then Start. A planned strength session read from
  its kit by the start flow (StartFlow.svelte, before the workout is written), so it opens from the
  kit saved on this device with no signal, and opening it starts nothing: Start does, one write.
  - Back, top left, goes back where the owner came from in the app (`inApp`, the empty page's
    rule), else to Today; Change, top right, is the session's page, where swapping, skipping and
    moving live (it needs the network: offline, the app's offline page).
  - The title, a line under it (`Five exercises · about 60 min`), then one 60 px row per exercise:
    its name, its sets and its load, in the words of the session page (overviewWords).
  - A planned run (v2/13g, Paper R1 and F1) is the same screen with the run's lines in place of the
    rows: a repeat group of work and recovery is one line (`6 × 400 m`, its pace and recovery
    under it), the other segments one line each, and the title's line is its distance and time
    (run-screen.ts's beforeLines and beforeSubline). Its words are the run's: the owner's unit
    from the kit.
  - The heading takes the focus as the overview replaces the skeleton, which a screen reader reads
    out; while Start writes, Back and Change are inert, as Start is.
  - Start, the one filled button, stands at the foot of the window on a phone, Paper's 60 px; at a
    desk the overview is the readable column with no rail (D15), Start 260 px wide under the rows.
  - The Shell's top line has no place here: this screen draws its own (Back and Change), so while
    it shows the Shell's header is hidden and its body and foot pad nothing, as the set screen's
    view does. The rules are here, in the start flow's chunk, not in the Shell's stylesheet, which
    every workout page inlines and precaches. The chunk is kept out of the server build
    (+page.svelte), so its stylesheet is precached once, as its file, and not inlined into the
    prerendered page too.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import type { RunKit, StrengthKit } from '#lib/domain/workout/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { overviewWords } from '#lib/ui/workout/set-screen-words.ts';
	import { beforeLines, beforeSubline, plannedItems } from './run/run-screen.ts';

	interface Props {
		kit: StrengthKit | RunKit;
		/** Start is writing the workout: the button is busy and disabled. */
		busy?: boolean;
		/** Arrived from another page of the app: Back goes back there. */
		inApp?: boolean;
		onstart: () => void;
	}

	let { kit, busy = false, inApp = false, onstart }: Props = $props();

	const strength = $derived(kit.kind === 'strength' ? overviewWords(kit) : null);
	const run = $derived(
		kit.kind === 'run'
			? {
					subline: beforeSubline(plannedItems(kit.run.segments), kit.units.distance),
					lines: beforeLines(kit.run.segments, kit.units.distance)
				}
			: null
	);
	const subline = $derived(strength?.subline ?? run?.subline ?? '');

	let heading: HTMLElement;
	onMount(() => heading.focus({ preventScroll: true }));

	function back(event: MouseEvent) {
		if (!inApp || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		history.back();
	}
</script>

<div class="before-start" data-sveltekit-reload="off" data-testid="before-start">
	<div class="top" inert={busy}>
		<a
			class="back-link"
			href={resolve('/(app)/today')}
			onclick={back}
			data-testid="before-start-back"><Icon name="chevron-left" size={16} /> Today</a
		>
		{#if kit.plannedLineage}
			<a
				href={resolve('/(app)/train/session/[key]', { key: kit.plannedLineage })}
				data-testid="change-session">Change</a
			>
		{/if}
	</div>
	<h1 tabindex="-1" bind:this={heading}>{kit.title}</h1>
	{#if subline}<p>{subline}</p>{/if}
	{#if run}
		<ol class="lines" role="list">
			{#each run.lines as line, i (i)}
				<li>
					<span class="line-title">{line.title}</span>
					{#if line.detail}<span class="line-detail">{line.detail}</span>{/if}
				</li>
			{/each}
		</ol>
	{:else if strength}
		<ol role="list">
			{#each strength.rows as row, i (i)}
				<li>
					<ListRow
						static
						title={row.label ? `${row.label} ${row.name}` : row.name}
						value={row.sets}
					>
						{#snippet trailing()}<span class="load" class:quiet={row.quiet}>{row.load}</span
							>{/snippet}
					</ListRow>
				</li>
			{/each}
		</ol>
	{/if}
	<div class="room"></div>
	<div class="action">
		<Button size="lg" block loading={busy} onclick={onstart} data-testid="start-workout"
			>Start</Button
		>
	</div>
</div>

<style>
	:global {
		/* The window, under no top line of the Shell's: this screen's own column, each block
		   padding itself by the gutter (the set screen's way), the room pushing Start to the foot.
		   Here, not in the Shell's stylesheet, which every workout page inlines and precaches. */
		main.workout:has(.before-start) {
			grid-template-rows: 1fr auto;
		}

		main.workout:has(.before-start) > header {
			display: none;
		}

		main.workout:has(.before-start) > .body {
			padding: 0;
		}

		main.workout:has(.before-start) > .foot {
			padding-bottom: 0;
		}

		.before-start {
			display: flex;
			flex: 1;
			flex-direction: column;
			padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
		}

		/* Paper "Top": 44 tall, 12 under the status bar; Back and Change, 44 px targets. */
		.before-start .top {
			display: flex;
			align-items: center;
			justify-content: space-between;
			min-height: var(--touch-target);
			margin-top: calc(var(--safe-top) + var(--space-3));
		}

		.before-start .back-link {
			margin-top: 0;
		}

		.before-start .top > a:last-child {
			padding-block: var(--space-3);
			font: var(--type-secondary);
			color: var(--color-text-secondary);
		}

		.before-start h1 {
			padding-top: var(--space-10);
			font: var(--type-title);
			letter-spacing: var(--tracking-display);
			outline: none;
		}

		.before-start p {
			margin-top: var(--space-2);
			font: var(--type-body);
			color: var(--color-text-secondary);
		}

		/* 60 px rows (ListRow, static): the name, then its sets and its load in two fixed columns
		   at the end. */
		.before-start ol {
			padding: var(--space-9) 0 0;
			list-style: none;
		}

		/* A run's lines (Paper R1): 84 px, the title and what it asks for stacked and centred in the
		   height, a hairline under each but the last. */
		.before-start .lines li {
			display: flex;
			flex-direction: column;
			justify-content: center;
			gap: var(--space-1);
			min-height: 5.25rem; /* 84 */
		}

		.before-start .lines li:not(:last-child) {
			border-bottom: 1px solid var(--color-hairline);
		}

		.before-start .line-title {
			font: var(--type-row);
			line-height: 1.4118; /* 17/24 */
			font-variant-numeric: tabular-nums;
			color: var(--color-text);
		}

		.before-start .line-detail {
			font: var(--type-secondary);
			font-variant-numeric: tabular-nums;
			color: var(--color-text-secondary);
		}

		.before-start .value {
			min-width: 4rem; /* 64, Paper's phone */
			text-align: end;
		}

		.before-start .load {
			min-width: 4.75rem; /* 76, Paper's phone */
			font: var(--type-secondary);
			line-height: 1.2; /* 15/18 */
			font-variant-numeric: tabular-nums;
			color: var(--color-text-secondary);
			text-align: end;
			white-space: nowrap;
		}

		/* 'find it': a load not yet known. */
		.before-start .quiet {
			color: var(--color-text-tertiary);
		}

		.before-start .room {
			flex: 1;
		}

		/* Paper: 44 under Start, more with the home indicator. */
		.before-start .action {
			padding-block: var(--space-6)
				max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
		}

		/* At a desk: the readable column with no rail and board 13's 260 px Start at the start,
		   under the rows (its columns, 72 and 80 px, stay the phone's 64 and 76). */
		@media (width >= 64rem) {
			.before-start .top {
				margin-top: calc(var(--safe-top) + var(--space-10));
			}

			.before-start .room {
				flex: none;
				height: var(--space-10);
			}

			.before-start .action {
				padding-block: 0 var(--space-10);
			}

			.before-start .btn {
				max-width: 16.25rem; /* 260, Paper */
			}
		}
	}
</style>
