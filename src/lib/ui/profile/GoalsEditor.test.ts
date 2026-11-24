/**
 * Goals with no goal yet, as the server renders it: the empty state asks "What are you training
 * for?" under its own heading on Profile, and leaves that heading out on onboarding's goals
 * step, whose title already asks it, so the step never shows the question twice. Profile offers
 * two ways in, onboarding three.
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

const empty = (heading?: string) =>
	render(GoalsEditor, { props: { value: [], context, heading } }).body;

describe('the goals editor with no goal yet', () => {
	it('asks what you are training for under its own heading on Profile', () => {
		const html = empty();
		expect(html).toContain('data-testid="goals-empty"');
		expect(headings(html)).toEqual([QUESTION]);
		expect(html).toContain('Add a goal and the coach plans your training around it.');
	});

	it('leaves that heading out under a step title that already asks it', () => {
		const html = empty(QUESTION);
		expect(html).toContain('data-testid="goals-empty"');
		expect(headings(html)).toEqual([]);
		expect(html).not.toContain(QUESTION);
		// The guidance and the three ways in stay.
		expect(html).toContain('Add a goal and the coach plans your training around it.');
		for (const path of ['event', 'general', 'several']) {
			expect(html).toContain(`data-testid="goal-path-${path}"`);
		}
	});

	it('keeps its heading under a different title', () => {
		expect(headings(empty('Your goals'))).toEqual([QUESTION]);
	});

	it('offers an event or a general goal on Profile, where goals are added one by one', () => {
		const html = render(GoalsEditor, { props: { value: [], context, manage: true } }).body;
		expect(html).toContain('data-testid="goal-path-event"');
		expect(html).toContain('data-testid="goal-path-general"');
		// Several at once stays in onboarding until v2/05; with no goal there is no past one.
		expect(html).not.toContain('data-testid="goal-path-several"');
		expect(html).not.toContain('data-testid="past-goals"');
	});
});

describe('the re-plan notice', () => {
	it('is on Profile, and never on onboarding, which has no program to re-plan', () => {
		const profile = render(GoalsEditor, { props: { value: [], context, manage: true } }).body;
		expect(profile).toContain('data-testid="replan-notice"');
		expect(empty()).not.toContain('data-testid="replan-notice"');
	});
});

describe('a ranked goal on Profile', () => {
	const goal: Goal = {
		id: '3f6c1b52-8d0e-4a7b-9c21-5e4d7a9b0c13',
		kind: 'event',
		title: 'First Muay Thai fight',
		disciplines: ['muay_thai'],
		customDiscipline: null,
		status: 'active',
		priority: 1,
		eventType: 'Muay Thai fight',
		eventDate: '2027-03-14',
		weightClass: null,
		targetPerformance: null,
		requirements: null,
		focus: null,
		measure: null,
		targetDate: null,
		notes: null,
		createdAt: new Date('2026-11-01T08:00:00Z'),
		updatedAt: new Date('2026-11-01T08:00:00Z')
	};

	it('is a row, with no status or Delete on the screen: they are on its action sheet', () => {
		const html = render(GoalsEditor, { props: { value: [goal], context, manage: true } }).body;
		expect(html).toContain('data-testid="goal-row"');
		expect(html).toContain('First Muay Thai fight');
		expect(html).not.toContain('goal-status');
		expect(html).not.toContain('data-testid="goal-delete"');
	});
});
