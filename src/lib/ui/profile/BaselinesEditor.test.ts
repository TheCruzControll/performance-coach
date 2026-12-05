/**
 * Strength as the server renders it. On Profile the lifts entered, "Add a lift" as a link and "I
 * don't know my numbers" as a row, which turns the section into one statement. In onboarding
 * (`setup`) the four main lifts are rows whether entered or not, each its answer or "Add", then any
 * other lift, then "Add another lift"; the step's skip link is "I don't know my numbers", so neither
 * the row nor the statement is shown.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import BaselinesEditor from './BaselinesEditor.svelte';
import type { SectionContext } from './editors';
import { newLift, type BaselinesDraft, type LiftDraft } from './strength';

const context: SectionContext = {
	disciplines: ['strength'],
	units: { weight: 'kg', distance: 'km' }
};

/** The page without the sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

/** The words a reader meets, in order, without the markup. */
const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

/** Each element with `testId`, in order: its words. */
const rows = (html: string, testId: string) =>
	[
		...page(html).matchAll(
			new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>([\\s\\S]*?)</button>`, 'g')
		)
	].map(([, inner]) => text(inner!));

const draw = (value: BaselinesDraft, setup: boolean, errors = {}) =>
	render(BaselinesEditor, { props: { value, context, errors, setup } }).body;

const benchSet: LiftDraft = {
	...newLift('bench_press', 'kg'),
	source: 'set',
	setWeight: 100,
	setReps: 5
};
const frontSquat: LiftDraft = { ...newLift('front_squat', 'kg'), source: 'tested', value: 110 };

describe('BaselinesEditor in onboarding (setup)', () => {
	it('lists the four main lifts with none entered, each saying Add, then Add another lift', () => {
		const html = draw({ unknown: false, lifts: [] }, true);
		expect(rows(html, 'baseline-lift')).toEqual([
			'Back squat Add',
			'Bench press Add',
			'Deadlift Add',
			'Overhead press Add'
		]);
		expect(rows(html, 'add-lift')).toEqual(['Add another lift']);
		// The way to add one is a line of the list, in secondary, with no chevron.
		expect(page(html)).toMatch(/<button[^>]*data-muted=""[^>]*data-testid="add-lift"/);
		expect(page(html).split('data-testid="add-lift"')[1]).not.toContain('chevron-right');
		// "I don't know my numbers" is the step's skip link, not a row.
		expect(html).not.toContain('baselines-unknown');
		expect(html).not.toContain('I don’t know my numbers');
	});

	it('says each main lift’s answer in its place, and lists every other lift after the four', () => {
		const html = draw({ unknown: false, lifts: [frontSquat, benchSet] }, true);
		expect(rows(html, 'baseline-lift')).toEqual([
			'Back squat Add',
			'Bench press 100 kg × 5',
			'Deadlift Add',
			'Overhead press Add',
			'Front squat 110 kg'
		]);
	});

	it('puts a save’s errors on the rows they were for, whatever order the rows are drawn in', () => {
		// The draft's second lift is the back squat, drawn first: its error is on its row.
		const squat = newLift('back_squat', 'kg');
		const html = draw({ unknown: false, lifts: [frontSquat, squat] }, true, {
			'lifts.1.source': 'How do you know this number?',
			lifts: 'Each lift once'
		});
		const invalid = [
			...page(html).matchAll(/<button[^>]*aria-invalid="true"[^>]*>([\s\S]*?)<\/button>/g)
		].map(([, inner]) => text(inner!));
		expect(invalid).toEqual(['Back squat Add']);
		expect(text(page(html))).toContain('How do you know this number?');
		expect(page(html)).toMatch(/role="alert"[^>]*>Each lift once</);
	});

	it('shows the lifts, not the statement, with “I don’t know” saved: the step’s lede says it', () => {
		const html = draw({ unknown: true, lifts: [] }, true);
		expect(html).not.toContain('baselines-explainer');
		expect(html).not.toContain('Week one finds your numbers');
		expect(rows(html, 'baseline-lift')).toHaveLength(4);
	});
});

describe('BaselinesEditor on Profile', () => {
	it('lists only the lifts entered, with Add a lift as a link and I don’t know my numbers', () => {
		const html = draw({ unknown: false, lifts: [benchSet] }, false);
		expect(rows(html, 'baseline-lift')).toEqual(['Bench press 100 kg × 5']);
		expect(rows(html, 'add-lift')).toEqual(['Add a lift']);
		expect(rows(html, 'baselines-unknown')[0]).toBe('I don’t know my numbers');
		expect(draw({ unknown: false, lifts: [newLift('deadlift', 'kg')] }, false)).toContain(
			'>Choose<'
		);
	});

	it('is one statement with “I don’t know” chosen', () => {
		const html = draw({ unknown: true, lifts: [] }, false);
		expect(html).toContain('data-testid="baselines-explainer"');
		expect(html).toContain('Week one finds your numbers');
		expect(rows(html, 'baseline-lift')).toEqual([]);
	});
});
