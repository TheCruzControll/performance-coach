/**
 * The words of a day and a length that the History list says in the browser as well as on the
 * server (spec v2/16 4.2, 4.3 and 13.2): a length ('58 min', '1 h 02'), the week or month a day
 * belongs to, and its day word. Kept apart from past-words.ts, which the server's builders use
 * for every other word, and importing nothing at runtime: the waiting rows (past-list.ts) need
 * only these, and the History screen's script must not pull the domain's calendar and weekday
 * modules, which the precached tabs share, into a new group of its own (docs/performance.md, the
 * precache). The week maths is calendar.ts's (Monday first, UTC arithmetic on calendar days),
 * repeated here in three lines; past-words.test.ts holds them to its cases.
 */
import type { IsoDate } from '#lib/domain/calendar.ts';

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
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_MS = 86_400_000;

/** UTC midnight of a calendar day, in milliseconds. */
const ms = (day: IsoDate) => {
	const [year, month, date] = day.split('-').map(Number) as [number, number, number];
	return Date.UTC(year, month - 1, date);
};
/** Days since Monday (Monday 0, Sunday 6): 1 January 1970 was a Thursday. */
const sinceMonday = (at: number) => (((Math.floor(at / DAY_MS) + 3) % 7) + 7) % 7;

/**
 * A length of time: '58 min', '1 h', '1 h 02', '1 h 30', '2 h 05'. Minutes are rounded; the
 * minutes after an hour are two digits; the spaces are plain.
 */
export function durationWords(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min`;
	const rest = minutes % 60;
	return rest === 0
		? `${minutes / 60} h`
		: `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}`;
}

export interface WorkoutGroup {
	/** 'this-week', 'last-week', '2026-11', '2025-10'. */
	key: string;
	/** 'This week', 'Last week', 'November', 'October 2025'. */
	label: string;
}

/**
 * The group a workout's day belongs to, weeks starting Monday: this week, the week before, then
 * its month (named alone in today's year, with its year in another). `day` and `today` are the
 * owner's calendar days.
 */
export function groupOf(day: IsoDate, today: IsoDate): WorkoutGroup {
	const monday = ms(today) - sinceMonday(ms(today)) * DAY_MS;
	if (ms(day) >= monday) return { key: 'this-week', label: 'This week' };
	if (ms(day) >= monday - 7 * DAY_MS) return { key: 'last-week', label: 'Last week' };
	const [year, month] = day.split('-').map(Number) as [number, number];
	const name = MONTHS[month - 1]!;
	return {
		key: day.slice(0, 7),
		label: year === Number(today.slice(0, 4)) ? name : `${name} ${year}`
	};
}

/**
 * The day column of a row: 'Today'; in 'This week' and 'Last week' the short weekday ('Wed'); in
 * a month group the short weekday and the date ('Sat 3').
 */
export function dayLead(day: IsoDate, today: IsoDate, groupKey: string): string {
	if (day === today) return 'Today';
	const weekday = WEEKDAYS[sinceMonday(ms(day))]!;
	return groupKey === 'this-week' || groupKey === 'last-week'
		? weekday
		: `${weekday} ${Number(day.slice(8, 10))}`;
}
