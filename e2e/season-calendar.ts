/**
 * The season story's week arithmetic (e2e/season-story.ts), pure so every weekday can be checked
 * without waiting for it (scripts/season-story.test.ts). Dates are the owner's local days.
 */
import { addDays, daysBetween, mondayOf, type IsoDate } from '../src/lib/domain/calendar';
import { localDay } from '../src/lib/domain/dates';

/**
 * Week 1's Monday for a program built on `today` with the Build's default start, Next Monday:
 * today itself on a Monday (src/lib/server/services/programming/start.ts).
 */
export function firstMonday(today: IsoDate): IsoDate {
	const monday = mondayOf(today);
	return monday === today ? today : addDays(monday, 7);
}

/** Fight night: week 6's Saturday, so the camp plans no light week before fight week. */
export const fightNight = (week1: IsoDate): IsoDate => addDays(week1, 7 * 5 + 5);

/** Whether week 1 is still ahead of `today`, so act 2 moves the world a week into it. */
export const week1Ahead = (week1: IsoDate, today: IsoDate): boolean => week1 > mondayOf(today);

/** The program week `day` falls in, week 1 starting on `week1`. */
export const weekOf = (day: IsoDate, week1: IsoDate): number =>
	Math.floor(daysBetween(week1, day) / 7) + 1;

/**
 * Whether `timeZone`'s midnight falls within `withinMs` after `now`: the day at `now` and the day
 * `withinMs` later differ. Asked of the instant, not of a 24-hour clock, so a day of 23 or 25
 * hours (the last Sundays of March and October) is no different.
 */
export const midnightWithin = (now: Date, withinMs: number, timeZone: string): boolean =>
	localDay(now, timeZone) !== localDay(new Date(now.getTime() + withinMs), timeZone);
