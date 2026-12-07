/**
 * What a run says, one segment to a screen (Instrument v2, Paper 5 · Workout "Run" and "Runs and
 * classes"; v2/13), pure and Intl-free like set-screen-words.ts, and loaded with the run's own
 * chunk and Done's:
 * - the kept time: the run's stopwatch less what is logged, so a segment's time needs no timer of
 *   its own (no new state; the correction of a logged time moves the difference into the segment
 *   at hand, known-issues)
 * - the segment screen's label, dashes, big number, pace and hint (segmentScreen)
 * - the recovery screen's label, hint, Last and Next rows and its button (recoveryWords)
 * - the entry sheet's pace line and its Use button, What happened?'s skip words, and Segments' rows
 * Every distance and pace is in the owner's unit. Change the words here; run-screen.test.ts says
 * each one.
 */
import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
import type { RunSegment } from '#lib/domain/training/types.ts';
import type { RunSegmentKind } from '#lib/domain/training/vocabulary.ts';
import { convertPace, formatDuration } from '#lib/domain/units.ts';
import type { StopwatchState, WorkoutView } from '#lib/domain/workout/index.ts';
import { expandSegments, segmentPace } from '#lib/domain/workout/run.ts';
import type { SegmentTarget } from '#lib/domain/workout/run.ts';
import { startStopwatch, stopwatchElapsed } from '#lib/domain/workout/timers.ts';
import type { RestReading } from '#lib/ui/workout/rest-words.ts';
import { restHint } from '#lib/ui/workout/set-screen-words.ts';
import {
	distanceText,
	freeItem,
	minutesToRun,
	normalized,
	prefillOf,
	SEGMENT_WORDS,
	segmentTitle,
	type SegmentItem,
	type SegmentValues
} from './run-log.ts';

/** The hint of a segment that is not planned: the entry asks for the distance. */
export const FREE_HINT = 'Done asks for the distance.';
/** The hint of a segment already logged. */
export const LOGGED_HINT = 'Logged. Tap a number to change it.';
/** The one red line when this device could not save a segment. */
export const NOT_SAVED_SEGMENT = 'This device couldn’t save the segment.';

// ---- The kept time ---------------------------------------------------------------------------

/** The run's stopwatch: the device's, or one running since the workout started (a run stored before the stopwatch). */
export const runStopwatch = (view: WorkoutView): StopwatchState =>
	view.device.stopwatch.startedAt === null
		? startStopwatch(Date.parse(view.workout.startedAt))
		: view.device.stopwatch;

/** A segment's longest time: M3's RECORD_LIMITS.seconds, which a unit test holds this to (the schemas stay lazy). */
export const KEPT_MAX_SECONDS = 86_400;

/**
 * The seconds this segment has run: the run's time, pauses left out, less every logged segment's,
 * never more than a day (what a segment may be logged with). A run's clock has no Reset (the
 * clock's sheet leaves it out: a reset would zero this until the run passed what is logged).
 */
export function keptSeconds(view: WorkoutView, now: number): number {
	const logged = (view.run?.segments ?? []).reduce((sum, s) => sum + (s.durationSeconds ?? 0), 0);
	const kept = Math.floor((stopwatchElapsed(runStopwatch(view), now) - logged * 1000) / 1000);
	return Math.min(KEPT_MAX_SECONDS, Math.max(0, kept));
}

// ---- Targets and paces -----------------------------------------------------------------------

/** A number and, where it has one, its unit: the screen draws the two apart. */
export interface Figure {
	value: string;
	unit: string | null;
}

const clock = (seconds: number): Figure => ({ value: formatDuration(seconds), unit: null });

/** '400 m' as '400' and 'm'; '0.25 mi' as '0.25' and 'mi'. */
function distanceFigure(metres: number, unit: ProfileDistanceUnit): Figure {
	const [value = '', words = null] = distanceText(metres, unit).split(' ');
	return { value, unit: words };
}

const paceClock = (perKm: number, unit: ProfileDistanceUnit) =>
	formatDuration(convertPace(perKm, 'km', unit));

/** '3:45 per km', '6:02 per mi': a pace given in seconds per km, in the owner's unit. */
export const paceWords = (perKm: number, unit: ProfileDistanceUnit): string =>
	`${paceClock(perKm, unit)} per ${unit}`;

/**
 * A target's pace: '3:45 to 4:00' with its unit 'per km' (fastest end first), one end alone as
 * '4:00'; null with neither end.
 */
export function paceRangeWords(target: SegmentTarget, unit: ProfileDistanceUnit): Figure | null {
	const fast = target.paceMinSecondsPerKm;
	const slow = target.paceMaxSecondsPerKm;
	const ends = [fast, slow].filter((p): p is number => p !== null).map((p) => paceClock(p, unit));
	if (ends.length === 0) return null;
	const [first, last = first] = ends;
	return { value: first === last ? first! : `${first} to ${last}`, unit: `per ${unit}` };
}

/** 'Zone 4 · effort 8', 'Zone 2', or '' with neither. */
export function intensityWords(target: SegmentTarget | null): string {
	return [
		target?.hrZone != null && `Zone ${target.hrZone}`,
		target?.targetRpe != null && `effort ${target.targetRpe}`
	]
		.filter(Boolean)
		.join(' · ');
}

/** What a target asks for in a row: '400 m', '1.6 km', '10 min', '1:30'; 'As you feel' with none. */
export function targetShort(target: SegmentTarget, unit: ProfileDistanceUnit): string {
	const { distanceMetres: metres, durationSeconds: seconds } = target;
	if (metres !== null) return distanceText(metres, unit);
	if (seconds === null) return 'As you feel';
	return seconds > 0 && seconds % 60 === 0 ? `${seconds / 60} min` : formatDuration(seconds);
}

/** The entry sheet's button: 'Use 400 m in 1:41', 'Use 1:41', 'Use 400 m', or 'Use' with neither. */
export function useWords(
	values: Partial<Pick<SegmentValues, 'distanceMetres' | 'durationSeconds'>>,
	unit: ProfileDistanceUnit
): string {
	const { distanceMetres, durationSeconds } = normalized({
		distanceMetres: null,
		durationSeconds: null,
		avgHr: null,
		...values
	});
	const distance = distanceMetres === null ? null : distanceText(distanceMetres, unit);
	const time = durationSeconds === null ? null : formatDuration(durationSeconds);
	if (distance && time) return `Use ${distance} in ${time}`;
	return distance || time ? `Use ${distance ?? time}` : 'Use';
}

/** What What happened? calls skipping the segment at hand. */
export function skipWords(kind: RunSegmentKind): string {
	if (kind === 'interval') return 'Skip this interval';
	if (kind === 'warm_up') return 'Skip the warm-up';
	if (kind === 'cool_down') return 'Skip the cool-down';
	if (kind === 'recovery') return 'Skip this recovery';
	return 'Skip this part';
}

// ---- The segment screen ----------------------------------------------------------------------

export type DashState = 'done' | 'current' | 'todo';

/** The segment screen's words (4.3), for the segment at the device's position. */
export interface SegmentScreenWords {
	/** The visually hidden heading. */
	name: string;
	/** The label line. */
	label: string;
	/** One dash per work segment of the repeat group, or null outside one. */
	dashes: DashState[] | null;
	/** The dashes' hidden name: '2 of 6 done, all segments'. */
	dashesName: string | null;
	/** The big number: a distance, a time, or the kept time. */
	xl: Figure;
	/** The pace row, or a time target under a distance; none otherwise. */
	m: Figure | null;
	hint: string;
	/** Which field its number opens the entry sheet on. */
	editable: 'distance' | 'time';
}

/** Whether `next` is the following segment of `last`'s repeat group (its rounds only count up). */
const continues = (last: SegmentItem, next: SegmentItem) =>
	last.repeat !== null &&
	next.repeat !== null &&
	last.repeats === next.repeats &&
	next.repeat >= last.repeat;

/** The dashes of `item`'s repeat group: its work segments, which is `item`'s if it is one. */
function dashesOf(items: readonly SegmentItem[], item: SegmentItem) {
	const at = items.findIndex((i) => i.position === item.position);
	if (at < 0 || item.repeat === null || item.kind === 'recovery') return null;
	let from = at;
	let to = at;
	while (from > 0 && continues(items[from - 1]!, items[from]!)) from--;
	while (to < items.length - 1 && continues(items[to]!, items[to + 1]!)) to++;
	const work = items.slice(from, to + 1).filter((i) => i.kind !== 'recovery');
	const done = work.filter((i) => i.logged !== null).length;
	return {
		dashes: work.map((i): DashState =>
			i.position === item.position ? 'current' : i.logged ? 'done' : 'todo'
		),
		dashesName: `${done} of ${work.length} done, all segments`
	};
}

/**
 * The segment screen for `item`, a segment of `items` at the device's position, `kept` seconds
 * into it (keptSeconds): its label, dashes, big number, pace and hint, by whether it is planned,
 * free or logged. A free segment's number is the kept time and Done asks for the distance.
 */
export function segmentScreen(
	view: WorkoutView,
	items: readonly SegmentItem[],
	item: SegmentItem,
	unit: ProfileDistanceUnit,
	kept: number
): SegmentScreenWords {
	const { target, logged } = item;
	const only = target !== null && items.filter((i) => i.target !== null).length === 1;
	const label = only ? view.workout.title : segmentTitle(item);
	const base = {
		name: label,
		label,
		...(dashesOf(items, item) ?? { dashes: null, dashesName: null })
	};

	if (logged) {
		const perKm = segmentPace(logged, 'km');
		return {
			...base,
			xl:
				logged.distanceMetres !== null
					? distanceFigure(logged.distanceMetres, unit)
					: clock(logged.durationSeconds ?? 0),
			m: perKm === null ? null : { value: paceClock(perKm, unit), unit: `per ${unit}` },
			hint: LOGGED_HINT,
			editable: logged.distanceMetres !== null ? 'distance' : 'time'
		};
	}
	if (!target) {
		return { ...base, xl: clock(kept), m: null, hint: FREE_HINT, editable: 'distance' };
	}

	const intensity = intensityWords(target);
	const sofar = `${formatDuration(kept)} so far`;
	const hint = only ? intensity : [intensity, sofar].filter(Boolean).join(' · ');
	if (target.distanceMetres !== null) {
		return {
			...base,
			xl: distanceFigure(target.distanceMetres, unit),
			m:
				paceRangeWords(target, unit) ??
				(target.durationSeconds !== null ? clock(target.durationSeconds) : null),
			hint,
			editable: 'distance'
		};
	}
	if (target.durationSeconds !== null) {
		return {
			...base,
			xl: clock(target.durationSeconds),
			m: paceRangeWords(target, unit),
			hint,
			editable: 'time'
		};
	}
	return { ...base, xl: clock(kept), m: null, hint: intensity, editable: 'time' };
}

// ---- The recovery screen ---------------------------------------------------------------------

export interface RecoveryWords {
	/** 'Recovery, walk or jog', 'Paused' or 'Recovery over'. */
	label: string;
	/** Under the bar: restHint's words. */
	hint: string;
	/** The time button's name: 'Recovery left, 1:12. Add 30 seconds'. */
	timeName: string;
	/** '400 m in 1:33', '1:30' or '400 m' for the last segment logged; null when none was. */
	last: string | null;
	/** The next segment's value and trailing words; null when the recovery is the last. */
	next: { value: string; trailing: string } | null;
	/** 'Start interval 3', 'Start the cool-down', or 'Done' with no next. */
	button: string;
}

/** The last segment logged before position `position`, for the recovery's Last row. */
export const lastLogged = (items: readonly SegmentItem[], position: number): SegmentItem | null =>
	items.filter((i) => i.position < position && i.logged !== null).at(-1) ?? null;

function startWords({ kind, repeat }: SegmentItem): string {
	if (kind === 'interval')
		return repeat !== null ? `Start interval ${repeat}` : 'Start the interval';
	return kind === 'cool_down' ? 'Start the cool-down' : 'Start the next segment';
}

/** The recovery screen's words for a rest read at `reading`, after `last`, before `next`. */
export function recoveryWords(
	reading: Pick<RestReading, 'phase' | 'time'>,
	last: Pick<SegmentValues, 'distanceMetres' | 'durationSeconds'> | null,
	next: SegmentItem | null,
	unit: ProfileDistanceUnit
): RecoveryWords {
	const { phase, time } = reading;
	const distance = last?.distanceMetres != null ? distanceText(last.distanceMetres, unit) : null;
	const took = last?.durationSeconds != null ? formatDuration(last.durationSeconds) : null;
	return {
		label:
			phase === 'over' ? 'Recovery over' : phase === 'paused' ? 'Paused' : 'Recovery, walk or jog',
		hint: restHint(phase),
		timeName:
			phase === 'over'
				? `Recovery over ${time} ago. Add 30 seconds`
				: `Recovery left, ${time}. Add 30 seconds`,
		last: distance && took ? `${distance} in ${took}` : (took ?? distance),
		next: next && {
			value: next.target ? targetShort(next.target, unit) : SEGMENT_WORDS[next.kind],
			trailing: segmentTitle(next)
		},
		button: next ? startWords(next) : 'Done'
	};
}

// ---- Segments --------------------------------------------------------------------------------

export interface SegmentsRow {
	/** 'Interval 3', 'Intervals 4 to 6'. */
	name: string;
	/** The time, 'Now', or what a to-do segment asks for. */
	trailing: string;
	state: DashState;
	/** The segment it goes to (the first, of a folded row). */
	position: number;
}

export interface SegmentsWords {
	title: string;
	/** '2 of 6 done'; the screen adds the run's time. */
	subline: string;
	rows: SegmentsRow[];
}

/** 'Interval 3 of 6' as 'Interval 3'. */
export const withoutOf = (title: string) => title.replace(/ of \d+$/, '');

const plural = (word: string) => (word.endsWith('y') ? word : `${word}s`);

/**
 * Segments (7.1): a row per segment run or still to run, recoveries left out until one is logged,
 * the to-do rounds of a repeat group folded into one. The segment at `position` is Now unless it
 * is logged; one of your own there (a free segment, which `items` hold only once logged) is a Now
 * row of its `freeKind`. The subline counts the planned segments that are not recoveries (a repeat
 * group's work segments, when there is one), and, in a run with no plan, those logged.
 */
export function segmentsRows(
	view: WorkoutView,
	items: readonly SegmentItem[],
	position: number,
	unit: ProfileDistanceUnit,
	freeKind: RunSegmentKind = 'easy'
): SegmentsWords {
	const counted = items.some((i) => i.repeat !== null)
		? items.filter((i) => i.repeat !== null && i.kind !== 'recovery')
		: items.filter((i) => i.target !== null && i.kind !== 'recovery');
	const done = (of: readonly SegmentItem[]) => of.filter((i) => i.logged !== null).length;
	const subline =
		counted.length > 0
			? `${done(counted)} of ${counted.length} done`
			: `${done(items.filter((i) => i.kind !== 'recovery'))} done`;

	type Row = SegmentsRow & { item: SegmentItem; rounds: number };
	const rows: Row[] = [];
	const shown = items.some((i) => i.position === position)
		? items
		: [...items, freeItem(position, freeKind)];
	for (const item of shown) {
		if (item.logged === null && item.kind === 'recovery') continue;
		const state: DashState =
			item.logged !== null ? 'done' : item.position === position ? 'current' : 'todo';
		const { logged, target } = item;
		const asked = target ? targetShort(target, unit) : '';
		const trailing = logged
			? logged.durationSeconds !== null
				? formatDuration(logged.durationSeconds)
				: logged.distanceMetres !== null
					? distanceText(logged.distanceMetres, unit)
					: ''
			: state === 'current'
				? 'Now'
				: asked;
		const before = rows.at(-1);
		if (
			state === 'todo' &&
			before?.state === 'todo' &&
			before.trailing === trailing &&
			before.item.kind === item.kind &&
			before.item.repeats === item.repeats &&
			item.repeat !== null &&
			before.item.repeat !== null &&
			item.repeat === before.item.repeat + before.rounds
		) {
			before.rounds++;
			continue;
		}
		rows.push({
			name: withoutOf(segmentTitle(item)),
			trailing,
			state,
			position: item.position,
			item,
			rounds: 1
		});
	}

	return {
		title: view.workout.title,
		subline,
		rows: rows.map(({ item, rounds, ...row }) =>
			rounds > 1
				? {
						...row,
						name: `${plural(SEGMENT_WORDS[item.kind])} ${item.repeat} to ${item.repeat! + rounds - 1}`,
						trailing: `${row.trailing} each`
					}
				: row
		)
	};
}

// ---- Before you start ------------------------------------------------------------------------

/** One line of Before you start: what the segments are, and what each asks for. */
export interface BeforeLine {
	title: string;
	/** '' when the plan asks nothing more; the screen then draws the title alone. */
	detail: string;
}

/** '3:45 to 4:00 per km', or ''. */
function paceTargetWords(target: SegmentTarget, unit: ProfileDistanceUnit): string {
	const pace = paceRangeWords(target, unit);
	return pace ? `${pace.value} ${pace.unit}` : '';
}

const joined = (parts: readonly (string | false | null | undefined)[], by = ', ') =>
	parts.filter(Boolean).join(by);

/**
 * The plan in lines for Before you start (11), `segments` as planned (a repeat group once): the
 * group's work and recovery are one line, '6 × 400 m' with '3:45 to 4:00 per km, 1:30 recovery'
 * (two work segments in a group read '400 m + 200 m', and their paces are left out); any other
 * segment its kind, 'Warm-up' with '10 min, Zone 2'; a run of one segment its size and kind,
 * '14 km easy', with its pace target (else its intensity).
 */
export function beforeLines(
	segments: readonly RunSegment[],
	unit: ProfileDistanceUnit
): BeforeLine[] {
	const lines: BeforeLine[] = [];
	for (let first = 0; first < segments.length;) {
		const head = segments[first]!;
		let end = first + 1;
		while (head.repeatGroup !== null && segments[end]?.repeatGroup === head.repeatGroup) end++;
		const members = segments.slice(first, end);
		first = end;

		if (head.repeatGroup !== null) {
			const work = members.filter((m) => m.kind !== 'recovery');
			const recovery = members.filter((m) => m.kind === 'recovery');
			const [only] = work;
			const rest = recovery.map((m) => joined([targetShort(m, unit), 'recovery'], ' ')).join(' + ');
			lines.push({
				title: `${head.repeats ?? 1} × ${work.map((m) => targetShort(m, unit)).join(' + ')}`,
				detail: joined([
					only && work.length === 1 && (paceTargetWords(only, unit) || intensityWords(only)),
					rest
				])
			});
			continue;
		}
		const size = targetShort(head, unit);
		const intensity = intensityWords(head);
		if (segments.length === 1) {
			lines.push({
				title: joined([size, SEGMENT_WORDS[head.kind].toLowerCase()], ' '),
				detail: paceTargetWords(head, unit) || intensity
			});
		} else {
			lines.push({
				title: SEGMENT_WORDS[head.kind],
				detail: joined([size, paceTargetWords(head, unit), intensity])
			});
		}
	}
	return lines;
}

/** A planned run's segments as the run would log them, none logged yet. */
export const plannedItems = (segments: readonly RunSegment[]): SegmentItem[] =>
	expandSegments(segments).map((p) => ({ ...p, logged: null }));

/**
 * The line under Before you start's title: '14 km · about 82 min' when every segment but a
 * recovery has a distance, else 'About 38 min'. The minutes are minutesToRun's, said only when
 * every segment, recoveries included, has a time to take (its own, or its distance at its pace):
 * else the sum would understate the run. Without minutes the distance stands alone when every part
 * has one, else the line says nothing ('').
 */
export function beforeSubline(items: readonly SegmentItem[], unit: ProfileDistanceUnit): string {
	const worked = items.filter((i) => i.kind !== 'recovery');
	// A recovery counts too: one given as a distance with no pace would add nothing to the sum.
	const timed = worked.length > 0 && items.every((i) => prefillOf(i).durationSeconds !== null);
	const minutes = timed ? minutesToRun(items) : null;
	const distances = worked.map((i) => i.target?.distanceMetres ?? null);
	if (worked.length > 0 && distances.every((d) => d !== null)) {
		const total = distanceText(
			distances.reduce<number>((sum, d) => sum + d!, 0),
			unit
		);
		return minutes === null ? total : `${total} · about ${minutes} min`;
	}
	return minutes === null ? '' : `About ${minutes} min`;
}
