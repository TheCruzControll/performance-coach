/**
 * The season story's pure parts (e2e/season-story.ts): the known-defect marker, both ways and
 * past a broken check or a selector's timeout, and the week arithmetic on all seven weekdays, as the table at the top of the story states it.
 */
import { errors } from '@playwright/test';
import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, mondayOf } from '../src/lib/domain/calendar.ts';
import { knownDefect } from '../e2e/known-defect.ts';
import {
	fightNight,
	firstMonday,
	midnightWithin,
	week1Ahead,
	weekOf
} from '../e2e/season-calendar.ts';

describe('knownDefect', () => {
	it('passes while the right behaviour’s assertion fails', async () => {
		await expect(
			knownDefect('S9', 'two is three', () => expect(2).toBe(3))
		).resolves.toBeUndefined();
		await expect(
			knownDefect('S9', 'an awaited check fails', async () => {
				await Promise.resolve();
				throw new Error('not yet');
			})
		).resolves.toBeUndefined();
	});

	it('fails, naming the defect, once the right behaviour’s assertion passes', async () => {
		await expect(knownDefect('S9', 'two is two', () => expect(2).toBe(2))).rejects.toThrow(
			'defect S9 looks fixed: remove this marker (two is two)'
		);
	});

	it('throws a broken check’s own error rather than count it as the defect', async () => {
		await expect(
			knownDefect('S9', 'a typo', () => (undefined as unknown as { x: () => void }).x())
		).rejects.toThrow(TypeError);
	});

	it('throws a Playwright timeout rather than count a control that never showed as the defect', async () => {
		await expect(
			knownDefect('S9', 'a control that never shows', async () => {
				await Promise.resolve();
				throw new errors.TimeoutError('locator.click: Timeout 20000ms exceeded.');
			})
		).rejects.toThrow(errors.TimeoutError);
	});
});

/**
 * The story's weekday table: week 1's Monday, whether act 2 travels, how many of week 1's days
 * are behind today once week 1 is this week, and fight night from today in act 7 (week 6).
 */
const WEEKDAYS = [
	{ today: '2026-12-07', day: 'Mon', week1: '2026-12-07', travels: false, behind: 0, fightIn: 5 },
	{ today: '2026-12-08', day: 'Tue', week1: '2026-12-14', travels: true, behind: 1, fightIn: 4 },
	{ today: '2026-12-09', day: 'Wed', week1: '2026-12-14', travels: true, behind: 2, fightIn: 3 },
	{ today: '2026-12-10', day: 'Thu', week1: '2026-12-14', travels: true, behind: 3, fightIn: 2 },
	{ today: '2026-12-11', day: 'Fri', week1: '2026-12-14', travels: true, behind: 4, fightIn: 1 },
	{ today: '2026-12-12', day: 'Sat', week1: '2026-12-14', travels: true, behind: 5, fightIn: 0 },
	{ today: '2026-12-13', day: 'Sun', week1: '2026-12-14', travels: true, behind: 6, fightIn: -1 }
] as const;

describe('the season’s weeks on every weekday', () => {
	it.each(WEEKDAYS)(
		'$day: week 1 from $week1, act 2 travels $travels, $behind days behind, fight in $fightIn',
		({ today, week1, travels, behind, fightIn }) => {
			expect(firstMonday(today)).toBe(week1);
			expect(week1Ahead(week1, today)).toBe(travels);
			// Act 2: week 1 is this week, after a week's travel or none.
			const moved = travels ? addDays(week1, -7) : week1;
			expect(week1Ahead(moved, today)).toBe(false);
			expect(moved).toBe(mondayOf(today));
			expect(weekOf(today, moved)).toBe(1);
			expect(daysBetween(moved, today)).toBe(behind);
			// Every later week is one travel(7) on: in act 7, today is in week 6.
			const act7 = addDays(moved, -7 * 5);
			expect(weekOf(today, act7)).toBe(6);
			expect(daysBetween(today, fightNight(act7))).toBe(fightIn);
		}
	);

	it('counts a week’s Sunday in that week and the next Monday in the next', () => {
		expect(weekOf('2026-12-20', '2026-12-14')).toBe(1);
		expect(weekOf('2026-12-21', '2026-12-14')).toBe(2);
		expect(weekOf('2027-01-23', '2026-12-14')).toBe(6);
	});
});

describe('midnightWithin, the season’s start guard', () => {
	const LONDON = 'Europe/London';
	const MINUTE = 60_000;
	const WINDOW = 14 * MINUTE;

	it('is true up to the window before London’s midnight, and false before that', () => {
		// 2026-12-07 is winter time: London is UTC.
		expect(midnightWithin(new Date('2026-12-07T23:46:00Z'), WINDOW, LONDON)).toBe(true);
		expect(midnightWithin(new Date('2026-12-07T23:59:00Z'), WINDOW, LONDON)).toBe(true);
		expect(midnightWithin(new Date('2026-12-07T23:45:00Z'), WINDOW, LONDON)).toBe(false);
		expect(midnightWithin(new Date('2026-12-07T23:30:00Z'), WINDOW, LONDON)).toBe(false);
		expect(midnightWithin(new Date('2026-12-07T12:00:00Z'), WINDOW, LONDON)).toBe(false);
	});

	it('is false just after midnight: the day has begun', () => {
		expect(midnightWithin(new Date('2026-12-08T00:00:00Z'), WINDOW, LONDON)).toBe(false);
		expect(midnightWithin(new Date('2026-12-08T00:05:00Z'), WINDOW, LONDON)).toBe(false);
	});

	it('reads London’s midnight, not UTC’s, in summer time', () => {
		// 2026-07-01 23:50 in London is 22:50 UTC.
		expect(midnightWithin(new Date('2026-07-01T22:50:00Z'), WINDOW, LONDON)).toBe(true);
		expect(midnightWithin(new Date('2026-07-01T23:50:00Z'), WINDOW, LONDON)).toBe(false);
	});

	it('holds on a day of 23 or 25 hours', () => {
		// The clocks go forward on 2026-03-29 (23 hours) and back on 2026-10-25 (25 hours).
		expect(midnightWithin(new Date('2026-03-29T22:50:00Z'), WINDOW, LONDON)).toBe(true);
		expect(midnightWithin(new Date('2026-03-29T22:30:00Z'), WINDOW, LONDON)).toBe(false);
		expect(midnightWithin(new Date('2026-10-25T23:50:00Z'), WINDOW, LONDON)).toBe(true);
		expect(midnightWithin(new Date('2026-10-25T23:30:00Z'), WINDOW, LONDON)).toBe(false);
	});
});
