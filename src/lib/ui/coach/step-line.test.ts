/**
 * The one quiet line while the coach works (v2/19c, section 5.2): 'Thinking…', then the newest step,
 * then nothing once the words arrive; a failed step stays as a line of its own afterwards, a
 * finished one leaves nothing; after an answer_reset it says 'Thinking…' until a newer step.
 */
import { describe, expect, it } from 'vitest';
import { failedSteps, stepLine, THINKING, type Step } from './step-line.ts';

const running = (label: string, id = label): Step => ({ id, state: 'running', label });
const done = (label: string, id = label): Step => ({ id, state: 'done', label });
const failed = (label: string, id = label): Step => ({ id, state: 'failed', label });

describe('stepLine', () => {
	it('says Thinking… before any step or words', () => {
		expect(stepLine({ running: true, steps: [], answering: false })).toEqual({ kind: 'thinking' });
		expect(THINKING).toBe('Thinking…');
	});

	it('says the newest step while steps run, in whatever state it is', () => {
		const look = running('Looking at your last 6 bench sessions…', 'a');
		expect(stepLine({ running: true, steps: [look], answering: false })).toEqual({
			kind: 'step',
			step: look
		});
		const steps = [done('Looked at your last 6 bench sessions', 'a'), failed('Couldn’t read', 'b')];
		expect(stepLine({ running: true, steps, answering: false })).toEqual({
			kind: 'step',
			step: steps[1]
		});
	});

	it('goes once the answer’s words arrive, and when the turn ends', () => {
		const steps = [done('Looked')];
		expect(stepLine({ running: true, steps, answering: true })).toBeNull();
		expect(stepLine({ running: false, steps, answering: false })).toBeNull();
		expect(stepLine({ running: false, steps: [], answering: false })).toBeNull();
	});

	it('says Thinking… again after the answer starts again, until a newer step', () => {
		const steps = [done('Looked', 'a')];
		expect(stepLine({ running: true, steps, answering: false, since: 1 })).toEqual({
			kind: 'thinking'
		});
		const newer = [...steps, running('Looking again…', 'b')];
		expect(stepLine({ running: true, steps: newer, answering: false, since: 1 })).toEqual({
			kind: 'step',
			step: newer[1]
		});
	});
});

describe('failedSteps', () => {
	const steps = [
		done('Looked at your last 6 bench sessions', 'a'),
		failed('Couldn’t read your workouts', 'b'),
		failed('Couldn’t summarise our earlier messages', 'c')
	];

	it('keeps each failed step, and no finished one, once the line has gone', () => {
		expect(failedSteps({ running: false, steps, answering: true })).toEqual([steps[1], steps[2]]);
		expect(failedSteps({ running: true, steps, answering: true })).toEqual([steps[1], steps[2]]);
	});

	it('shows none while the line still speaks: the newest step is in it', () => {
		expect(failedSteps({ running: true, steps, answering: false })).toEqual([]);
	});
});
