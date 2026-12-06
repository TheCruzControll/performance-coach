/**
 * past-days.ts repeats calendar.ts's week maths without importing it (so the History screen's
 * script adds no group of shared modules to the precached tabs'). This holds the copy to the
 * original over two years of days, every weekday and month end, against every weekday as today.
 */
import { describe, expect, it } from 'vitest';
import { addDays, mondayOf, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import { dayLead, durationWords, groupOf } from './past-days.ts';

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** Every day from `from` for `count` days. */
const days = (from: IsoDate, count: number) =>
	Array.from({ length: count }, (_, n) => addDays(from, n));

/** What calendar.ts says a day's group is: the rule of spec v2/16 4.3, spelt out once. */
function expected(day: IsoDate, today: IsoDate) {
	const monday = mondayOf(today);
	if (day >= monday) return { key: 'this-week', label: 'This week' };
	if (day >= addDays(monday, -7)) return { key: 'last-week', label: 'Last week' };
	const name = MONTHS[Number(day.slice(5, 7)) - 1]!;
	return {
		key: day.slice(0, 7),
		label: day.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${day.slice(0, 4)}`
	};
}

describe('past-days against calendar.ts', () => {
	// Seven consecutive days as today: each weekday, and across a year's turn and a leap day.
	const todays = [...days('2026-11-09', 7), '2027-01-01', '2027-03-01', '2028-02-29'];
	const range = days('2025-10-01', 800);

	it('groups every day as the calendar does', () => {
		for (const today of todays) {
			for (const day of range) {
				expect(groupOf(day, today), `${day} on ${today}`).toEqual(expected(day, today));
			}
		}
	});

	it('says every day word as the calendar does', () => {
		for (const today of todays) {
			for (const day of range) {
				const group = groupOf(day, today).key;
				const weekday = WEEKDAY_INFO[weekdayOf(day)].short;
				const word =
					day === today
						? 'Today'
						: group === 'this-week' || group === 'last-week'
							? weekday
							: `${weekday} ${Number(day.slice(8, 10))}`;
				expect(dayLead(day, today, group), `${day} on ${today}`).toBe(word);
			}
		}
	});
});

describe('durationWords', () => {
	it('says a length in minutes, then hours with two-digit minutes', () => {
		expect(
			[0, 59.5 * 60, 58 * 60, 3600, 61 * 60, 90 * 60, 125 * 60].map((s) => durationWords(s))
		).toEqual(['0 min', '1 h', '58 min', '1 h', '1 h 01', '1 h 30', '2 h 05']);
	});
});
