/**
 * All lifts' search (lifts-search.ts, spec v2/15 8): a name is found by a part of it, whatever its
 * case and accents, the count says how many are left, and a search that finds nothing says what it
 * looked for and over which weeks.
 */
import { describe, expect, it } from 'vitest';
import { PERIODS } from '#lib/domain/analytics/period-names.ts';
import { filterLifts, liftCount, noLiftCalled, searchKey } from './lifts-search.ts';

const LIFTS = [
	'Back squat',
	'Front squat',
	'Bench press',
	'Romanian deadlift',
	'Pull-up',
	'Développé couché',
	'Dumbbell curl'
].map((name) => ({ name }));

const names = (query: string) => filterLifts(LIFTS, query).map((lift) => lift.name);

describe('the search key', () => {
	it('drops case and accents, and nothing else', () => {
		expect(searchKey('Développé COUCHÉ')).toBe('developpe couche');
		expect(searchKey('Pull-up')).toBe('pull-up');
		expect(searchKey('Ñandú')).toBe('nandu');
		expect(searchKey('')).toBe('');
	});
});

describe('the lifts a search leaves', () => {
	it('keeps every lift, in its order, for an empty search or one of spaces', () => {
		expect(names('')).toEqual(LIFTS.map((l) => l.name));
		expect(names('   ')).toEqual(LIFTS.map((l) => l.name));
		// A new list, so the page never changes the server's.
		expect(filterLifts(LIFTS, '')).not.toBe(LIFTS);
	});

	it('finds a part of a name anywhere in it, whatever its case', () => {
		expect(names('squ')).toEqual(['Back squat', 'Front squat']);
		expect(names('SQUAT')).toEqual(['Back squat', 'Front squat']);
		expect(names('lift')).toEqual(['Romanian deadlift']);
		expect(names('up')).toEqual(['Pull-up']);
		expect(names('l-u')).toEqual(['Pull-up']);
	});

	it('finds a name with accents by the word without them, and the other way round', () => {
		expect(names('developpe')).toEqual(['Développé couché']);
		expect(names('couché')).toEqual(['Développé couché']);
		expect(names('DÉVELOPPÉ')).toEqual(['Développé couché']);
	});

	it('trims the search, but keeps a space inside it', () => {
		expect(names('  bench  ')).toEqual(['Bench press']);
		expect(names('front s')).toEqual(['Front squat']);
		expect(names('benchpress')).toEqual([]);
	});

	it('finds nothing for a word no lift has, and treats characters of a pattern as characters', () => {
		expect(names('zzz')).toEqual([]);
		expect(names('squt')).toEqual([]);
		expect(names('.*')).toEqual([]);
		expect(names('(')).toEqual([]);
	});
});

describe('what the search says', () => {
	it('counts the lifts left, in the singular for one and as none for none', () => {
		expect(liftCount(7)).toBe('7 lifts');
		expect(liftCount(1)).toBe('1 lift');
		expect(liftCount(0)).toBe('No lifts');
	});

	it('says what it found nothing for, over the weeks the page shows', () => {
		expect(noLiftCalled('squt', '12w')).toBe('No lift called “squt” in the last 12 weeks');
		expect(noLiftCalled('squt', '4w')).toBe('No lift called “squt” in the last 4 weeks');
		expect(noLiftCalled('squt', '26w')).toBe('No lift called “squt” in the last 6 months');
		expect(noLiftCalled('squt', 'all')).toBe('No lift called “squt” in everything you’ve logged');
		expect(noLiftCalled('  squt ', '12w')).toBe('No lift called “squt” in the last 12 weeks');
	});

	it('has words for every period', () => {
		for (const period of PERIODS)
			expect(noLiftCalled('x', period)).toMatch(/^No lift called “x” in /);
	});
});
