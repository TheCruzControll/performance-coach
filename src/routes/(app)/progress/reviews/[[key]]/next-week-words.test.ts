/**
 * A change's words (next-week-words.ts, spec v2/17 7.1 and 7.2): the row's value for each choice
 * and the sheet's options, with the units the change's own rows carry.
 */
import { describe, expect, it } from 'vitest';
import { choiceOptions, choicesFrom, choiceValue, picksOf } from './next-week-words.ts';
import { forgetPicks, recalledPicks, rememberPicks } from './picks.ts';
import type { NextWeekItemView } from './load.ts';

const BENCH = { before: '85 kg', after: '87.5 kg', half: '86.25 kg' };
const ADDED = { before: null, after: 'Tempo run', half: null };
const REMOVED = { before: 'Long run', after: null, half: null };

describe('the row says the choice made', () => {
	it('taken: before to after; at its half step: the half; left out: as it is', () => {
		expect(choiceValue(BENCH, 'proposed')).toBe('85 kg to 87.5 kg');
		expect(choiceValue(BENCH, 'half_step')).toBe('Half step, 86.25 kg');
		expect(choiceValue(BENCH, 'leave')).toBe('Left as it is');
	});

	it('a session added or removed says so, and has no half step to take', () => {
		expect(choiceValue(ADDED, 'proposed')).toBe('Add it');
		expect(choiceValue(REMOVED, 'proposed')).toBe('Remove it');
		expect(choiceValue(ADDED, 'half_step')).toBe('Add it');
		expect(choiceValue(ADDED, 'leave')).toBe('Left as it is');
	});
});

describe('the sheet offers the choices in order', () => {
	it('go to the new value, half a step when there is one, leave it at the old', () => {
		expect(choiceOptions(BENCH)).toEqual([
			{ value: 'proposed', label: 'Go to 87.5 kg' },
			{ value: 'half_step', label: 'Half step, 86.25 kg' },
			{ value: 'leave', label: 'Leave it at 85 kg' }
		]);
		expect(choiceOptions({ ...BENCH, half: null }).map((o) => o.value)).toEqual([
			'proposed',
			'leave'
		]);
	});

	it('an added session is Add it or Leave it out, a removed one Remove it or Keep it', () => {
		expect(choiceOptions(ADDED).map((o) => o.label)).toEqual(['Add it', 'Leave it out']);
		expect(choiceOptions(REMOVED).map((o) => o.label)).toEqual(['Remove it', 'Keep it']);
	});
});

describe('the choices kept across a part of the review', () => {
	const item = (id: string, parts: Partial<NextWeekItemView> = {}): NextWeekItemView => ({
		id,
		label: id,
		why: '',
		before: '85 kg',
		after: '87.5 kg',
		half: null,
		passed: null,
		...parts
	});
	const items = [
		item('bench', { half: '86.25 kg' }),
		item('squat'),
		item('row', { passed: 'Monday has passed' })
	];

	it('nothing kept: every change ahead is taken as proposed, a passed one decides nothing', () => {
		expect(choicesFrom(items, undefined)).toEqual({ bench: 'proposed', squat: 'proposed' });
	});

	it('a change left out stays out, and one at its half step stays so', () => {
		expect(
			choicesFrom(items, {
				'item=bench': true,
				'choice:bench=half_step': true,
				'item=squat': false
			})
		).toEqual({ bench: 'half_step', squat: 'leave' });
	});

	it('a half step kept for a change that has none is not taken', () => {
		expect(choicesFrom(items, { 'choice:squat=half_step': true }).squat).toBe('proposed');
	});

	it('round trip: the picks made are the picks that come back', () => {
		const made = { bench: 'half_step', squat: 'leave' } as const;
		rememberPicks('review-1', picksOf(items, made));
		expect(choicesFrom(items, recalledPicks('review-1'))).toEqual(made);
		forgetPicks();
	});
});
