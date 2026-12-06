/**
 * One lift's page words (lift-page.ts, spec v2/15 9.1, 10): which screen `?show=` names, the address
 * of each, where each way back goes, the query the period links keep, and the title of every screen
 * (including the lift that did not load, titled by the h1 it has).
 */
import { describe, expect, it } from 'vitest';
import {
	followsPeriod,
	liftBack,
	liftHref,
	liftKeep,
	liftTitle,
	LIFT_SHOWS,
	parseFrom,
	parseShow,
	type LiftAt
} from './lift-page.ts';

const at = (over: Partial<LiftAt> = {}): LiftAt => ({
	id: 'squat-id',
	period: '12w',
	from: null,
	...over
});

describe('which screen ?show= names', () => {
	it('is each sub-screen by its word, and the main screen for anything else', () => {
		for (const show of LIFT_SHOWS) expect(parseShow(show)).toBe(show);
		for (const other of [null, '', 'Records', 'toString', '__proto__', 'how ', 'all'])
			expect(parseShow(other)).toBeNull();
	});

	it('reads ?from=lifts alone as All lifts', () => {
		expect(parseFrom('lifts')).toBe('lifts');
		for (const other of [null, '', 'Lifts', 'strength', 'toString'])
			expect(parseFrom(other)).toBeNull();
	});
});

describe('the lift’s addresses', () => {
	it('is the lift’s own path with nothing to say at 12 weeks from Strength', () => {
		expect(liftHref(at())).toBe('/progress/exercises/squat-id');
	});

	it('names the period when it is not 12 weeks, the list it came from, and the screen, in that order', () => {
		expect(liftHref(at({ period: '4w' }))).toBe('/progress/exercises/squat-id?period=4w');
		expect(liftHref(at({ period: 'all' }), 'how')).toBe(
			'/progress/exercises/squat-id?period=all&show=how'
		);
		expect(liftHref(at({ from: 'lifts' }), 'records')).toBe(
			'/progress/exercises/squat-id?from=lifts&show=records'
		);
		expect(liftHref(at({ from: 'lifts', period: '26w' }), 'numbers')).toBe(
			'/progress/exercises/squat-id?from=lifts&period=26w&show=numbers'
		);
	});

	it('encodes an id that is not a plain word', () => {
		expect(liftHref(at({ id: 'a/b c' }))).toBe('/progress/exercises/a%2Fb%20c');
	});

	it('keeps the list and the screen before the period link’s own period', () => {
		expect(liftKeep(null, null)).toBe('');
		expect(liftKeep('lifts', null)).toBe('from=lifts&');
		expect(liftKeep(null, 'how')).toBe('show=how&');
		expect(liftKeep('lifts', 'numbers')).toBe('from=lifts&show=numbers&');
	});
});

describe('the way back', () => {
	it('goes from the main screen to Strength over the period, or to All lifts when opened from it', () => {
		expect(liftBack(at(), null, 'Back squat', true)).toEqual({
			href: '/progress?view=strength',
			label: 'Strength'
		});
		expect(liftBack(at({ period: '4w' }), null, 'Back squat', true)).toEqual({
			href: '/progress?view=strength&period=4w',
			label: 'Strength'
		});
		expect(liftBack(at({ from: 'lifts', period: '4w' }), null, 'Back squat', true)).toEqual({
			href: '/progress/strength/lifts?period=4w',
			label: 'Lifts'
		});
		expect(liftBack(at({ from: 'lifts' }), null, 'Back squat', true)).toEqual({
			href: '/progress/strength/lifts',
			label: 'Lifts'
		});
	});

	it('goes from How and Records to the lift, from Week by week to How, from Sessions to Records', () => {
		const here = at({ from: 'lifts', period: '4w' });
		const lift = '/progress/exercises/squat-id?from=lifts&period=4w';
		expect(liftBack(here, 'how', 'Back squat', true)).toEqual({ href: lift, label: 'Back squat' });
		expect(liftBack(here, 'records', 'Back squat', true)).toEqual({
			href: lift,
			label: 'Back squat'
		});
		expect(liftBack(here, 'numbers', 'Back squat', true)).toEqual({
			href: `${lift}&show=how`,
			label: 'How it’s worked out'
		});
		expect(liftBack(here, 'sessions', 'Back squat', true)).toEqual({
			href: `${lift}&show=records`,
			label: 'Records'
		});
	});

	it('goes from Sessions to the lift when the lift has no record, as Records says only that', () => {
		const here = at({ from: 'lifts', period: '4w' });
		expect(liftBack(here, 'sessions', 'Plank', false)).toEqual({
			href: '/progress/exercises/squat-id?from=lifts&period=4w',
			label: 'Plank'
		});
		// A lift with no record changes no other screen's way back.
		expect(liftBack(here, 'how', 'Plank', false)).toEqual(liftBack(here, 'how', 'Plank', true));
		expect(liftBack(here, null, 'Plank', false)).toEqual(liftBack(here, null, 'Plank', true));
	});
});

describe('the period line', () => {
	it('is drawn on the screens whose numbers follow the period, not on all-time Records and Sessions', () => {
		expect(LIFT_SHOWS.filter(followsPeriod)).toEqual(['how', 'numbers']);
		expect(followsPeriod(null)).toBe(true);
		expect(followsPeriod('records')).toBe(false);
		expect(followsPeriod('sessions')).toBe(false);
	});
});

describe('every screen’s title', () => {
	const lift = { name: 'Back squat', numbers: { title: 'Week by week' as const } };

	it('is its own, with the lift’s name after the sub-screen', () => {
		expect(liftTitle(lift, null)).toBe('Back squat · Progress');
		expect(liftTitle(lift, 'records')).toBe('Records · Back squat · Progress');
		expect(liftTitle(lift, 'sessions')).toBe('Sessions · Back squat · Progress');
		expect(liftTitle(lift, 'how')).toBe('How it’s worked out · Back squat · Progress');
		expect(liftTitle(lift, 'numbers')).toBe('Week by week · Back squat · Progress');
	});

	it('says months when the lift’s numbers are by month', () => {
		expect(liftTitle({ ...lift, numbers: { title: 'Month by month' } }, 'numbers')).toBe(
			'Month by month · Back squat · Progress'
		);
	});

	it('is Exercise for a lift that did not load, as its h1', () => {
		expect(liftTitle(null, null)).toBe('Exercise · Progress');
		expect(liftTitle(null, 'records')).toBe('Exercise · Progress');
	});
});
