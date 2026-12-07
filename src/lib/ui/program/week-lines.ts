/**
 * Train's week as Instrument v2 says it (v2/07): the top line, the title and the line under it,
 * one line per session (a rest day is one line of its own), and the one line about the week that
 * opens its note. Words only, read from calendar strings and composed where the week is read
 * (Train's load, on the server), so the screen's initial JavaScript carries none of them.
 */
import { addDays, daysBetween, mondayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { WEEKDAY_INFO, type Weekday } from '#lib/domain/weekdays.ts';
import type { SessionStatus } from '#lib/domain/training/vocabulary.ts';
import { inWords } from '#lib/ui/count-words.ts';
import { longDate } from './words.ts';

/** 0 to 12 in words, larger as digits: 'four', '14'. Its home is count-words.ts (no imports);
 * re-exported here for the screens that already read it from the week's words. */
export { inWords };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A session as a line reads it: a SessionView fits. */
export interface LineSession {
	lineage: string;
	title: string;
	status: SessionStatus;
	estMinutes: number;
}
/** A day as the lines read it: a DayView fits. */
export interface LineDay {
	date: IsoDate;
	weekday: Weekday;
	sessions: readonly LineSession[];
}

/** One line of the week: a session (a link to it) or a rest day. */
export interface WeekLine {
	date: IsoDate;
	/** 'Mon', or 'Today'; '' on a day's second session, whose day the first line names. */
	day: string;
	/** The session's title, or 'Rest'. */
	title: string;
	/** Before today, today, or after: what colours the line. */
	when: 'past' | 'today' | 'ahead';
	/** A session's lineage (its link) and status; absent on a rest day. */
	session?: { lineage: string; status: SessionStatus };
	/** What ends the line: a tick once done, 'Skipped', the length; nothing on a rest day. */
	end: { done: true } | { text: string } | null;
	/** Its accessible name: the words it shows, in order, then the long date ('Mon, Lower body, done,
	 * Monday 9 November'), so the name holds the visible text (WCAG 2.5.3). */
	name: string;
}

/** Before today, today or after. */
export const lineWhen = (date: IsoDate, today: IsoDate): WeekLine['when'] =>
	date < today ? 'past' : date === today ? 'today' : 'ahead';

/** The week as lines, Monday first: each session on its own line (a day's second session leaves
 * the day blank), and a day with none as one 'Rest' line. */
export function weekLines(days: readonly LineDay[], today: IsoDate): WeekLine[] {
	return days.flatMap((d): WeekLine[] => {
		const label = d.date === today ? 'Today' : WEEKDAY_INFO[d.weekday].short;
		// A name starts with the words its line shows, in order (WCAG 2.5.3), and ends with the date.
		const date = longDate(d.date);
		const base = { date: d.date, when: lineWhen(d.date, today) };
		if (d.sessions.length === 0)
			return [{ ...base, day: label, title: 'Rest', end: null, name: `${label}, rest, ${date}` }];
		return d.sessions.map((s, i) => {
			const end =
				s.status === 'completed'
					? ({ done: true } as const)
					: { text: s.status === 'skipped' ? 'Skipped' : `${s.estMinutes} min` };
			const state =
				s.status === 'completed'
					? 'done'
					: s.status === 'skipped'
						? 'skipped'
						: `${s.estMinutes} min`;
			const day = i === 0 ? label : '';
			return {
				...base,
				day,
				title: s.title,
				session: { lineage: s.lineage, status: s.status },
				end,
				name: [day, s.title, state, date].filter(Boolean).join(', ')
			};
		});
	});
}

/** The week's title: 'This week', 'Last week' or 'Next week' by the calendar around today, else 'Week 9'. */
export function weekTitle(startsOn: IsoDate, today: IsoDate, number: number): string {
	const offset = daysBetween(mondayOf(today), startsOn) / 7;
	if (offset === 0) return 'This week';
	if (offset === -1) return 'Last week';
	if (offset === 1) return 'Next week';
	return `Week ${number}`;
}

/** The line under the title: 'Starts Monday 23 November' for a week still ahead (from `firstDay`
 * when the program starts later that week), else what is done: 'Four of six done', 'All six
 * done', and before any is done this week 'Six sessions this week'. */
export function weekStatus(
	days: readonly LineDay[],
	today: IsoDate,
	firstDay: IsoDate | null = null
): string {
	const startsOn = days[0]!.date;
	if (startsOn > today) {
		const from = firstDay && firstDay > startsOn ? firstDay : startsOn;
		return `Starts ${longDate(from)}`;
	}
	const sessions = days.flatMap((d) => d.sessions);
	const done = sessions.filter((s) => s.status === 'completed').length;
	const total = sessions.length;
	if (total === 0) return 'Nothing planned';
	if (done === total) return total === 1 ? 'Done' : `All ${inWords(total)} done`;
	if (done === 0 && days.at(-1)!.date >= today)
		return `${capital(inWords(total))} ${total === 1 ? 'session' : 'sessions'} this week`;
	return `${capital(inWords(done))} of ${inWords(total)} done`;
}

/** What the week's one line can open: each part present or absent. */
export interface WeekNoteParts {
	/** The findings' line ('2 heads-ups this week', 'No clashes this week'); null when none. */
	summary: string | null;
	/** How many distinct findings it shows (headsUps); 0 says only the summary. */
	findings: number;
	review: boolean;
	/** A light or special week's label: 'Deload week'. */
	kind: string | null;
	baseline: boolean;
	/** An open re-plan the goal priorities asked for. */
	replan: boolean;
	/** Any session's 'why this day'. */
	why: boolean;
}

/** The week's one line and whether it opens the week's note: the findings first, then a review's
 * changes, the week's kind, week 1's brief, a re-plan, and why a day holds its session. A clean
 * summary with nothing else to open is a plain line; with nothing at all, no line. */
export function weekNote(p: WeekNoteParts): { text: string; opens: boolean } | null {
	const opens = p.findings > 0 || p.review || !!p.kind || p.baseline || p.replan || p.why;
	const text =
		(p.findings > 0 && p.summary) ||
		(p.review && 'Updated from your weekly review') ||
		p.kind ||
		(p.baseline && 'What week 1 is for') ||
		(p.replan && 'Your coach suggests a new plan') ||
		p.summary ||
		(p.why && 'Why each day holds its session');
	return text ? { text, opens } : null;
}

/**
 * The distinct findings among the cards' notes, in the week's order. A finding on two cards gives
 * each its own note, worded from where that card sits ('You moved this here'); the week's note
 * lists it once, as its label and headline ('Heads-up · Heavy legs before intervals'), which no
 * longer point at a card.
 */
export function headsUps<T extends { label: string; headline: string; text: string }>(
	notes: Readonly<Record<string, T>>,
	order: readonly string[]
): T[] {
	const seen = new Set<string>();
	return order.flatMap((lineage) => {
		const note = notes[lineage];
		const text = note && `${note.label} · ${note.headline}`;
		if (!note || !text || seen.has(text)) return [];
		seen.add(text);
		return [{ ...note, text }];
	});
}

/** The top line: 'Week 3 of 14 · Build'; 'Week 9 · Peak' for a week not planned yet. */
export function weekPosition(number: number, of: number | null, name: string | null): string {
	return [of ? `Week ${number} of ${of}` : `Week ${number}`, name].filter(Boolean).join(' · ');
}

/** A phase of the whole plan as one line: 'Build', 'Weeks 3 to 8', done or now. */
export interface PhaseLine {
	key: IsoDate;
	name: string;
	weeks: string;
	state: 'done' | 'now' | 'ahead';
}
/** A block as the plan's lines read it: a TimelineBlock fits. */
export interface PhaseBlock {
	key: IsoDate;
	name: string;
	current: boolean;
	weeks: readonly { number: number }[];
}

/** The plan as one line per block: its weeks ('Weeks 3 to 8', 'Week 13'), and the blocks before
 * the one holding today done. Before the plan starts none is done; past its end, all are. */
export function phaseLines(blocks: readonly PhaseBlock[], ended: boolean): PhaseLine[] {
	const now = blocks.findIndex((b) => b.current);
	return blocks.map((b, i) => {
		const first = b.weeks[0]!.number;
		const last = b.weeks.at(-1)!.number;
		return {
			key: b.key,
			name: b.name,
			weeks: first === last ? `Week ${first}` : `Weeks ${first} to ${last}`,
			state: ended || (now >= 0 && i < now) ? 'done' : i === now ? 'now' : 'ahead'
		};
	});
}

/** The plan's line under its title: '14 weeks, ending Sunday 7 February'. */
export function planSpan(weeks: number, endsOn: IsoDate): string {
	return `${weeks} ${weeks === 1 ? 'week' : 'weeks'}, ending ${longDate(endsOn)}`;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** A change's day in the list: 'Today', 'Yesterday', else '12 Nov'. */
export function changeDay(date: IsoDate, today: IsoDate): string {
	if (date === today) return 'Today';
	if (date === addDays(today, -1)) return 'Yesterday';
	const [, month, day] = date.split('-').map(Number) as [number, number, number];
	return `${day} ${MONTHS[month - 1]}`;
}

const MOVED = /^Moved (.+) from (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) to (Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/;
const DAY_NAME = Object.fromEntries(Object.values(WEEKDAY_INFO).map((d) => [d.short, d.label]));

/**
 * A change as its list line says it, short enough to read in full (Paper, 4 · Train: 'Long run
 * moved to Sunday'): a move leads with the session and ends on the new day, which is the word the
 * owner looks for. Any other summary is its own words. The change's page keeps the summary whole.
 */
export function changeLine(summary: string): string {
	const moved = MOVED.exec(summary);
	return moved ? `${moved[1]} moved to ${DAY_NAME[moved[2]!]}` : summary;
}

/** The changes' count under their title: 'Five since the plan began', 'None since the plan began'. */
export const changesCount = (n: number) => `${capital(inWords(n))} since the plan began`;
