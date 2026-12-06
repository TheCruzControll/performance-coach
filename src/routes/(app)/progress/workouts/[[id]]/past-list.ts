/**
 * What the History list does with its rows in the browser (spec v2/16 4.1 to 4.4): the groups a
 * page of rows falls into, each row as the plain row PastRows draws, and the rows of the workouts
 * waiting on this device, dated on this device's own calendar. Pure and client-safe: it imports
 * only types from the server module, never the module.
 */
import type { WaitingSummary } from '#lib/client/workout/waiting.ts';
import type { IsoDate } from '#lib/domain/calendar.ts';
import type { PastListRow, PastRow } from './history.server';
import { dayLead, durationWords, groupOf } from './past-days.ts';

/** Consecutive rows of one group (a week or a month), under its label. */
export interface PastGroup {
	key: string;
	label: string;
	rows: PastListRow[];
}

/**
 * The rows in order, a new group wherever the key changes from the row before: a group goes on
 * across a page boundary (Show older appends), its label shown once. Never merges groups that are
 * apart, so a key may in principle repeat: key an {#each} over these by index.
 */
export function groupRows(rows: readonly PastListRow[]): PastGroup[] {
	const groups: PastGroup[] = [];
	for (const row of rows) {
		const last = groups.at(-1);
		if (last?.key === row.group.key) last.rows.push(row);
		else groups.push({ ...row.group, rows: [row] });
	}
	return groups;
}

/** What a row needs of the page that its words do not say. */
export interface ListRowState {
	href: string;
	/** The workout shown beside the list. */
	current: boolean;
	/** Its workout is loading. */
	busy: boolean;
}

/** A list row as PastRows draws it: its day, title and length; the figure read out only (4.2). */
export function listRow(row: PastListRow, { href, current, busy }: ListRowState): PastRow {
	return {
		key: row.id,
		lead: row.lead,
		name: row.title,
		cols: row.value === null ? [] : [row.value],
		figure: row.figure ?? undefined,
		href,
		current,
		busy,
		testid: 'workout-row',
		data: { 'sveltekit-reset': 'false' }
	};
}

/** The calendar day `at` falls on in this device's own time zone. */
export function deviceDay(at: Date): IsoDate {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/**
 * The waiting workouts as rows (4.4): not links (the server has no detail for them yet), dated by
 * `dayLead` on this device's calendar, `now` being its today, with their length when it is known.
 */
export function waitingRows(waiting: readonly WaitingSummary[], now: Date): PastRow[] {
	const today = deviceDay(now);
	return waiting.map((workout) => {
		const day = deviceDay(new Date(workout.startedAt));
		return {
			key: workout.workoutId,
			lead: dayLead(day, today, groupOf(day, today).key),
			name: workout.title,
			cols: workout.durationSeconds === null ? [] : [durationWords(workout.durationSeconds)],
			testid: 'workout-waiting'
		};
	});
}
