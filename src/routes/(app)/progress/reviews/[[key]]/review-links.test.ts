/**
 * What the owner picked for the next block, in the URL (review-links.ts, spec v2/17 9.8): read only
 * as far as the review offers it, written onto the links between a review and its parts, and
 * toggled by a tap on an exercise or a place for the easier week.
 */
import { describe, expect, it } from 'vitest';
import {
	choicesIn,
	NO_CHOICES,
	pickWords,
	toggledKeep,
	withChoices,
	withDeload,
	type Choices
} from './review-links.ts';

const OFFERED = { keep: ['bench', 'curl'], deload: ['first', 'none'] } as const;
const query = (search: string) => new URLSearchParams(search);

describe('the picks in a URL', () => {
	it('keep is every exercise the review rotates, once, in the order given', () => {
		expect(choicesIn(query('keep=curl&keep=bench&keep=curl'), OFFERED).keep).toEqual([
			'curl',
			'bench'
		]);
	});

	it('an exercise the review does not rotate is dropped, and so is a place the block lacks', () => {
		expect(choicesIn(query('keep=squat&keep=bench&deload=last'), OFFERED)).toEqual({
			keep: ['bench'],
			deload: null
		});
	});

	it('the easier week is moved or skipped; planned, or any other word, is none', () => {
		expect(choicesIn(query('deload=first'), OFFERED).deload).toBe('first');
		expect(choicesIn(query('deload=none'), OFFERED).deload).toBe('none');
		for (const word of ['planned', 'soon', ''])
			expect(choicesIn(query(`deload=${word}`), OFFERED).deload).toBeNull();
	});

	it('nothing in the URL is no pick', () => {
		expect(choicesIn(query('part=effectiveness'), OFFERED)).toEqual(NO_CHOICES);
	});
});

describe('a link that carries the picks', () => {
	const picks: Choices = { keep: ['bench', 'curl'], deload: 'none' };

	it('is as it was with none', () => {
		expect(withChoices('/progress/reviews/c-1', NO_CHOICES)).toBe('/progress/reviews/c-1');
		expect(withChoices('/progress/reviews/c-1?part=next', NO_CHOICES)).toBe(
			'/progress/reviews/c-1?part=next'
		);
	});

	it('adds each exercise kept, then the easier week, after the part', () => {
		expect(withChoices('/progress/reviews/c-1', picks)).toBe(
			'/progress/reviews/c-1?keep=bench&keep=curl&deload=none'
		);
		expect(withChoices('/progress/reviews/c-1?part=detail', picks)).toBe(
			'/progress/reviews/c-1?part=detail&keep=bench&keep=curl&deload=none'
		);
		expect(withChoices('/x?part=next', { keep: [], deload: 'first' })).toBe(
			'/x?part=next&deload=first'
		);
	});

	it('reads back as the picks it was made from', () => {
		const href = withChoices('/progress/reviews/c-1?part=effectiveness', picks);
		expect(choicesIn(new URL(href, 'https://app.test').searchParams, OFFERED)).toEqual({
			keep: ['bench', 'curl'],
			deload: 'none'
		});
	});
});

describe('a tap', () => {
	it('keeps an exercise anyway, and a second tap lets it rotate again, the other picks left as they were', () => {
		const kept = toggledKeep({ keep: ['bench'], deload: 'first' }, 'curl');
		expect(kept).toEqual({ keep: ['bench', 'curl'], deload: 'first' });
		expect(toggledKeep(kept, 'bench')).toEqual({ keep: ['curl'], deload: 'first' });
		expect(toggledKeep(NO_CHOICES, 'curl')).toEqual({ keep: ['curl'], deload: null });
	});

	it('moves the easier week, the exercises kept left as they were', () => {
		expect(withDeload({ keep: ['bench'], deload: null }, 'last')).toEqual({
			keep: ['bench'],
			deload: 'last'
		});
		expect(withDeload({ keep: ['bench'], deload: 'last' }, null).deload).toBeNull();
	});

	it('does not change what it was given', () => {
		const picks: Choices = { keep: ['bench'], deload: null };
		toggledKeep(picks, 'curl');
		withDeload(picks, 'none');
		expect(picks).toEqual({ keep: ['bench'], deload: null });
	});
});

describe('what the picks say above Start', () => {
	it('says each exercise kept, then the easier week', () => {
		expect(pickWords(['Bench press', 'Squat'], 'Skipped')).toBe(
			'Keeping Bench press, Squat · Easier week: Skipped'
		);
		expect(pickWords(['Bench press'], null)).toBe('Keeping Bench press');
		expect(pickWords([], 'Week 1')).toBe('Easier week: Week 1');
	});

	it('says nothing with nothing picked', () => {
		expect(pickWords([], null)).toBeNull();
	});
});
