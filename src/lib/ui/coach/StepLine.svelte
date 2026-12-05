<!--
  @component
  One quiet line under the owner's question while the coach works (v2/19c, section 5.2): 'Thinking…'
  until the first step, then the newest step as activityLabel words it, and nothing once the
  answer's words arrive. It changes in place, at once, with no dots, spinner or fade at any motion
  setting. After the turn a step that failed stays as a line of its own (step-line.ts).
  The line is not a live region, so a screen reader is not read every step: a separate, visually
  hidden status says 'Thinking…' once a turn, then empties. When the answer starts again
  (answer_reset: its words clear while the turn runs), the line says 'Thinking…' again until a
  newer step.
-->
<script lang="ts">
	import { THINKING, failedSteps, stepLine, type Step } from './step-line.ts';

	interface Props {
		/** The turn is still running. */
		running: boolean;
		/** Its steps, oldest first (the turn's chips). */
		steps: readonly Step[];
		/** Some of the answer's words are on screen: a block still arriving or a finished one. */
		answering: boolean;
	}

	let { running, steps, answering }: Props = $props();

	/** The steps there were when the answer last started again: newer ones show. */
	let since = $state(0);
	let began = false;
	$effect.pre(() => {
		if (answering) began = true;
		else if (began && running) {
			began = false;
			since = steps.length;
		}
	});

	const line = $derived(stepLine({ running, steps, answering, since }));
	const failed = $derived(failedSteps({ running, steps, answering, since }));

	/** 'Thinking…' is said once a turn: once the line moves on, the status stays empty. */
	let said = $state(false);
	$effect.pre(() => {
		if (line?.kind !== 'thinking') said = true;
	});
</script>

{#if line}
	<p
		class="line"
		data-testid={line.kind === 'thinking' ? 'thinking' : 'activity'}
		data-state={line.kind === 'step' ? line.step.state : undefined}
	>
		{line.kind === 'thinking' ? THINKING : line.step.label}
	</p>
{/if}
{#each failed as step (step.id)}
	<p class="line" data-testid="activity-failed">{step.label}</p>
{/each}
<p class="visually-hidden" role="status">{!said && line?.kind === 'thinking' ? THINKING : ''}</p>

<style>
	/* Mona 15/22, tertiary (Paper, 8 · Coach, "Thinking"): it marks the wait without shouting. */
	.line {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}
</style>
