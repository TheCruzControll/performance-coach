/**
 * Goals as the server renders them. On Profile, with no goal yet, the empty state asks "What are
 * you training for?" under its own heading and offers an event or a general goal. In onboarding the
 * step's title asks it and its lede says how goals rank, so the body is only the two ways in, and
 * then the goals as lines, "First" and "Then", with "Add another goal" under them.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Goal } from '#lib/domain/profile/types.ts';
import type { SectionContext } from './editors';
import GoalsEditor from './GoalsEditor.svelte';

const QUESTION = 'What are you training for?';
const context: SectionContext = {
	disciplines: [],
	units: { weight: 'kg', distance: 'km' }
};

const headings = (html: string) =>
	[...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/g)].map(([, inner]) =>
		inner!.replace(/<!--[\s\S]*?-->/g, '').trim()
	);

/** The words a reader meets, in order, without the markup. */
const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const profile = (heading?: string) =>
	render(GoalsEditor, { props: { value: [], context, manage: true, heading } }).body;
const onboarding = (value: Goal[] = []) =>
	render(GoalsEditor, { props: { value, context, heading: QUESTION } }).body;
/** The page without the sheets, which are closed: what is read before them. */
const page = (html: string) => html.split('<dialog')[0]!;

/** An open goal as the services return it. */
const goal = (id: string, title: string, priority: number): Goal => ({
	id,
	kind: 'general',
	title,
	disciplines: ['strength'],
	customDiscipline: null,
	status: 'active',
	priority,
	eventType: null,
	eventDate: null,
	weightClass: null,
	targetPerformance: null,
	requirements: null,
	focus: 'Squat and deadlift',
	measure: 'Top sets at RPE 8',
	targetDate: null,
	notes: null,
	createdAt: new Date('2026-11-01T08:00:00Z'),
	updatedAt: new Date('2026-11-01T08:00:00Z')
});

describe('the goals editor with no goal yet', () => {
	it('asks what you are training for under its own heading on Profile', () => {
		const html = profile();
		expect(html).toContain('data-testid="goals-empty"');
		expect(headings(html)).toEqual([QUESTION]);
		expect(html).toContain('Add a goal and the coach plans your training around it.');
	});

	it('keeps its heading on Profile under a different title', () => {
		expect(headings(profile('Your goals'))).toEqual([QUESTION]);
	});

	it('offers an event or a general goal on Profile, where goals are added one by one', () => {
		const html = profile();
		expect(html).toContain('data-testid="goal-path-event"');
		expect(html).toContain('data-testid="goal-path-general"');
		expect(text(html)).toContain('A specific event Race, fight, meet');
		expect(text(html)).toContain('A general goal Stronger, faster, fitter');
		expect(html).not.toContain('data-testid="goal-path-several"');
		expect(html).not.toContain('data-testid="past-goals"');
	});

	it('is the two ways in alone in onboarding, under the step’s question and lede', () => {
		const html = onboarding();
		expect(headings(page(html))).toEqual([]);
		expect(html).not.toContain(QUESTION);
		expect(html).not.toContain('Add a goal and the coach plans your training around it.');
		expect(html).not.toContain('data-testid="goals-empty"');
		// Paper, "Goals empty": two lines to start from; several at once is "Add another goal".
		expect(text(page(html))).toBe(
			'An event with a date Race, meet, fight Something to improve Stronger, faster'
		);
		expect(html).toContain('data-testid="goal-path-event"');
		expect(html).toContain('data-testid="goal-path-general"');
		expect(html).not.toContain('data-testid="goal-path-several"');
		// The kind sheet ("Add another goal") is closed: its rows are not on the page twice.
		expect(html).toContain('data-testid="goal-kinds"');
		expect(html.match(/data-testid="goal-path-event"/g)).toHaveLength(1);
	});
});

describe('onboarding’s goals in order', () => {
	it('leads the first goal with First and every other with Then, then Add another goal', () => {
		const html = onboarding([
			goal('b5c7e0a2-7d61-4c9e-9a51-0f3b2c4d6e71', 'Half marathon under 1:50', 2),
			goal('3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13', 'Squat 120 kg', 1),
			goal('0e9d8c7b-6a5f-4e3d-8c2b-1a0f9e8d7c6b', 'Keep my strength', 3)
		]);
		expect(text(page(html))).toBe(
			[
				'First Squat 120 kg Priority 1 of 3',
				'Then Half marathon under 1:50 Priority 2 of 3',
				'Then Keep my strength Priority 3 of 3',
				'Add another goal'
			].join(' ')
		);
		expect(html.match(/data-testid="goal-row"/g)).toHaveLength(3);
		expect(html).toContain('data-testid="add-goal"');
		// No arrows, no drag handle and no date in onboarding (spec Q5): a line opens its actions.
		expect(html).not.toContain('data-testid="goal-up"');
		expect(html).not.toContain('data-testid="goal-handle"');
		expect(html).not.toContain('class="when');
	});

	it('names each line’s place in the order for assistive tech', () => {
		const html = onboarding([
			goal('3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13', 'Squat 120 kg', 1),
			goal('b5c7e0a2-7d61-4c9e-9a51-0f3b2c4d6e71', 'Half marathon', 2)
		]);
		const described = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map(([, ref]) => ref!);
		expect(described).toHaveLength(2);
		for (const [i, ref] of described.entries()) {
			expect(html).toMatch(new RegExp(`id="${ref}"[^>]*>Priority ${i + 1} of 2<`));
		}
	});

	it('shows two goals of the same name as two lines', () => {
		const html = onboarding([
			goal('3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13', 'Get stronger', 1),
			goal('b5c7e0a2-7d61-4c9e-9a51-0f3b2c4d6e71', 'Get stronger', 2)
		]);
		expect(html.match(/data-testid="goal-row"/g)).toHaveLength(2);
		expect(html.match(/data-goal="[^"]+"/g)).toEqual([
			'data-goal="3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13"',
			'data-goal="b5c7e0a2-7d61-4c9e-9a51-0f3b2c4d6e71"'
		]);
	});
});

describe('the re-plan notice', () => {
	it('is on Profile, and never on onboarding, which has no program to re-plan', () => {
		expect(profile()).toContain('data-testid="replan-notice"');
		expect(onboarding()).not.toContain('data-testid="replan-notice"');
	});
});
