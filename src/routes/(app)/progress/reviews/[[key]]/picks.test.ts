/**
 * The ticks a weekly review's next week card keeps while the owner reads one of the review's parts
 * (picks.ts): kept by review, as the boxes were when the card was left.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { forgetPicks, pickKey, recalledPicks, rememberPicks } from './picks.ts';

afterEach(forgetPicks);

describe('the card’s kept ticks', () => {
	it('remembers nothing for a review whose card was not left', () => {
		expect(recalledPicks('review-1')).toBeUndefined();
	});

	it('gives back each box as it was, an unticked change and a half step among them', () => {
		rememberPicks('review-1', [
			[pickKey('item', 'bench'), false],
			[pickKey('item', 'squat'), true],
			[pickKey('choice:squat', 'half_step'), true]
		]);
		expect(recalledPicks('review-1')).toEqual({
			'item=bench': false,
			'item=squat': true,
			'choice:squat=half_step': true
		});
	});

	it('keeps each review its own, and the last remembering is the one that stands', () => {
		rememberPicks('review-1', [[pickKey('item', 'bench'), false]]);
		rememberPicks('review-2', [[pickKey('item', 'bench'), true]]);
		rememberPicks('review-1', [[pickKey('item', 'bench'), true]]);
		expect(recalledPicks('review-1')).toEqual({ 'item=bench': true });
		expect(recalledPicks('review-2')).toEqual({ 'item=bench': true });
		forgetPicks();
		expect(recalledPicks('review-1')).toBeUndefined();
	});
});
