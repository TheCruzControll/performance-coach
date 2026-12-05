/**
 * What the one quiet line under the owner's question says while the coach works (v2/19c, section
 * 5.2), in place of a list of steps: 'Thinking…' before any step or words, then the newest step in
 * activityLabel's words, and nothing once the answer's words arrive (they are the progress). A
 * step that failed stays afterwards as a line of its own, so an answer that missed a read says so;
 * a step that finished leaves nothing. StepLine.svelte draws it.
 */
import type { ActivityState } from '#lib/domain/coach/index.ts';

/** One step of a turn, as the stream names it (an `activity` event). */
export interface Step {
	id: string;
	state: ActivityState;
	label: string;
}

/** The line's first words, before any step or words arrive. */
export const THINKING = 'Thinking…';

export interface StepTurn {
	/** The turn is still running. */
	running: boolean;
	/** Its steps, oldest first. */
	steps: readonly Step[];
	/** Some of the answer's words are on screen: a block still arriving or a finished one. */
	answering: boolean;
	/**
	 * How many steps there were when the answer last started again (answer_reset): the line says
	 * 'Thinking…' again until a newer step arrives. 0 when it never did.
	 */
	since?: number;
}

export type StepLineState = { kind: 'thinking' } | { kind: 'step'; step: Step } | null;

/** What the line says now: 'Thinking…', the newest step, or nothing. */
export function stepLine({ running, steps, answering, since = 0 }: StepTurn): StepLineState {
	if (!running || answering) return null;
	const step = steps.length > since ? steps.at(-1) : undefined;
	return step ? { kind: 'step', step } : { kind: 'thinking' };
}

/** The steps that failed, each a line of its own once the line has gone (D8). */
export function failedSteps(turn: StepTurn): Step[] {
	if (stepLine(turn)) return [];
	return turn.steps.filter((step) => step.state === 'failed');
}
