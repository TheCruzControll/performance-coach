/**
 * What a weekly review says about next week besides the decision (next-week-facts.ts, spec v2/17
 * 6.5, 7.3 and 7.5): the 'Next week' row's value for each state, the rows after it, Keep's lead for
 * one, two and three or more changes, and the line under changes some of which have passed.
 */
import { describe, expect, it } from 'vitest';
import type { NextWeekItemView, NextWeekView } from './load.ts';
import { KEEP_DELOAD, keepLead, leftWords, nextWeekFact } from './next-week-facts.ts';

const item = (label: string, parts: Partial<NextWeekItemView> = {}): NextWeekItemView => ({
	id: label,
	label,
	before: '100 kg',
	after: '102.5 kg',
	why: '',
	half: null,
	passed: null,
	...parts
});

const view = (parts: Partial<NextWeekView>): NextWeekView => ({
	state: 'no_ops',
	title: '',
	words: null,
	items: [],
	notProposed: [],
	link: null,
	...parts
});

describe('the Next week row, by state', () => {
	it.each([
		['no_ops', 'Stays as planned'],
		['rejected', 'Kept as planned'],
		['waiting', 'Being applied'],
		['superseded', 'Your plan changed since'],
		['all_past', 'Too late to change'],
		['late', 'Too late to change'],
		['boundary', 'A new block starts'],
		['no_program', 'No program yet'],
		['late_deload', 'Too late to deload'],
		['superseded_deload', 'Out of date']
	] as const)('%s says %s', (state, value) => {
		expect(nextWeekFact(view({ state }))?.value).toBe(value);
	});

	it('applied says its version, or only that it changed', () => {
		expect(nextWeekFact(view({ state: 'applied', version: 4 }))?.value).toBe('Changed, version 4');
		expect(nextWeekFact(view({ state: 'applied', version: null }))?.value).toBe('Changed');
	});

	it('a decision to make is no row: open, partly past and a deload have none', () => {
		for (const state of ['open', 'partly_past', 'deload'] as const)
			expect(nextWeekFact(view({ state, items: [item('Squat')] }))?.value).toBeNull();
	});

	it('a review written before M6 has nothing to say', () => {
		expect(nextWeekFact(null)).toBeNull();
	});
});

describe('the rows after it', () => {
	it('applied opens the version in the plan', () => {
		const fact = nextWeekFact(
			view({
				state: 'applied',
				version: 2,
				link: { href: '/train/history/2', label: 'See version 2 in History' }
			})
		);
		expect(fact?.rows).toEqual([
			{ title: 'See it in your plan', href: '/train/history/2', testId: 'review-next-link' }
		]);
	});

	it('kept says the owner’s reason in their words, and nothing when they gave none', () => {
		expect(nextWeekFact(view({ state: 'rejected', note: 'A race' }))?.rows).toEqual([
			{ line: 'You said: “A race”', testId: 'review-next-words' }
		]);
		expect(nextWeekFact(view({ state: 'rejected', note: null }))?.rows).toEqual([]);
	});

	it('superseded, all past and late say why, in a line', () => {
		expect(nextWeekFact(view({ state: 'superseded' }))?.rows).toEqual([
			{
				line: 'Its changes were for your plan as it was, so none were applied.',
				testId: 'review-next-words'
			}
		]);
		expect(
			nextWeekFact(view({ state: 'all_past', words: 'Every change has passed.' }))?.rows
		).toEqual([{ line: 'Every change has passed.', testId: 'review-next-words' }]);
		expect(nextWeekFact(view({ state: 'late', words: 'It came late.' }))?.rows).toEqual([
			{ line: 'It came late.', testId: 'review-next-words' }
		]);
	});

	it('a new block and no program lead on, and a link into Reviews is never preloaded', () => {
		expect(
			nextWeekFact(
				view({
					state: 'boundary',
					link: { href: '/progress/reviews', label: 'Open your cycle review' }
				})
			)?.rows
		).toEqual([
			{
				title: 'Open your cycle review',
				href: '/progress/reviews',
				preload: 'off',
				testId: 'review-next-link'
			}
		]);
		expect(
			nextWeekFact(
				view({ state: 'no_program', link: { href: '/today', label: 'Build my program' } })
			)?.rows
		).toEqual([{ title: 'Build my program', href: '/today', testId: 'review-next-link' }]);
	});

	it('what the rules found and could not propose follows, one row each, in any state', () => {
		const fact = nextWeekFact(
			view({ state: 'no_ops', notProposed: [{ id: 'a', label: 'Long run', words: 'No room' }] })
		);
		expect(fact?.rows).toEqual([
			{ title: 'Long run', subtitle: 'No room', testId: 'review-next-not-proposed' }
		]);
	});

	it('a stale or late deload has the coach’s row that asks for a new one', () => {
		expect(nextWeekFact(view({ state: 'late_deload' }))?.ask).toEqual({
			title: 'Ask for a new one',
			busy: 'Preparing it again…'
		});
		expect(nextWeekFact(view({ state: 'superseded_deload' }))?.ask).not.toBeNull();
		expect(nextWeekFact(view({ state: 'no_ops' }))?.ask).toBeNull();
	});
});

describe('Keep’s lead', () => {
	it('one change: it is not made, and where the lift stays', () => {
		expect(keepLead([item('Back squat')])).toBe(
			'The change is not made. Back squat stays at 100 kg'
		);
	});

	it('two changes name both', () => {
		expect(keepLead([item('Back squat'), item('Friday run', { before: 'Tempo' })])).toBe(
			'Neither change is made. Back squat stays at 100 kg and Friday run stays at Tempo'
		);
	});

	it('three or more are counted, and a session added is not added', () => {
		expect(keepLead([item('A'), item('B'), item('C'), item('D')])).toBe(
			'None of the four changes is made'
		);
		expect(keepLead([item('Easy run', { before: null })])).toBe(
			'The change is not made. Easy run is not added'
		);
	});

	it('a change whose session has passed is not one of those kept', () => {
		expect(keepLead([item('A', { passed: 'Monday has passed' }), item('B')])).toBe(
			'The change is not made. B stays at 100 kg'
		);
	});

	it('a deload keeps the plan, and says next week is not made easier', () => {
		expect(KEEP_DELOAD).toEqual({ title: 'Keep the plan?', lead: 'Next week is not made easier.' });
		expect(nextWeekFact(view({ state: 'deload' }))?.keep).toEqual(KEEP_DELOAD);
	});

	it('changes to decide carry Keep’s title; nothing else does', () => {
		expect(nextWeekFact(view({ state: 'open', items: [item('Squat')] }))?.keep?.title).toBe(
			'Keep next week as planned?'
		);
		expect(nextWeekFact(view({ state: 'no_ops' }))?.keep).toBeNull();
	});
});

describe('how many are still ahead', () => {
	it('counts the changes whose sessions have not passed', () => {
		const items = [item('A', { passed: 'Monday has passed' }), item('B'), item('C')];
		expect(leftWords(items)).toBe('2 of 3 changes are still ahead');
		expect(nextWeekFact(view({ state: 'partly_past', items }))?.left).toBe(
			'2 of 3 changes are still ahead'
		);
		expect(nextWeekFact(view({ state: 'open', items }))?.left).toBeNull();
	});
});
