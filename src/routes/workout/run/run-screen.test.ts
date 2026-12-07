import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../../tests/fixtures/workout-day';
import { RECORD_LIMITS } from '#lib/domain/training/schemas.ts';
import type { RunSegment } from '#lib/domain/training/types.ts';
import type { DeviceState, RunKit, WorkoutView } from '#lib/domain/workout/index.ts';
import { createMutation } from '#lib/domain/workout/mutations.ts';
import { project } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import { freeItem, segmentItems, type SegmentItem } from './run-log.ts';
import {
	beforeLines,
	beforeSubline,
	FREE_HINT,
	intensityWords,
	KEPT_MAX_SECONDS,
	keptSeconds,
	lastLogged,
	LOGGED_HINT,
	NOT_SAVED_SEGMENT,
	paceRangeWords,
	paceWords,
	plannedItems,
	recoveryWords,
	runStopwatch,
	segmentScreen,
	segmentsRows,
	skipWords,
	targetShort,
	useWords
} from './run-screen.ts';

const KIT = workoutDayKits({ date: '2026-11-06' }).run;
const W = '00000000-0000-4000-8000-0000000000d1';
const STARTED = Date.parse('2026-11-06T07:00:00.000Z');
const at = (ms: number) => new Date(ms).toISOString();
let ids = 0;
const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

const seg = (kind: RunSegment['kind'], values: Partial<RunSegment> = {}): RunSegment => ({
	kind,
	repeatGroup: null,
	repeats: null,
	distanceMetres: null,
	durationSeconds: null,
	paceMinSecondsPerKm: null,
	paceMaxSecondsPerKm: null,
	hrZone: null,
	targetRpe: null,
	...values
});
const kitOf = (title: string, segments: RunSegment[]): RunKit => ({
	...KIT,
	title,
	run: { segments }
});

/** What is logged at a position: its distance and its time, either of which may be missing. */
type Logged = [position: number, distanceMetres: number | null, durationSeconds: number | null];

/** The run started at STARTED, with `logged` segments logged and the device as `device` says. */
function viewOf(
	logged: readonly Logged[] = [],
	device: Partial<DeviceState> = {},
	kit: RunKit = KIT
): WorkoutView {
	const start = createMutation(
		'workout.start',
		{
			workoutId: W,
			entityId: W,
			at: at(STARTED),
			payload: {
				kind: 'run',
				title: kit.title,
				sessionType: kit.sessionType,
				discipline: kit.discipline,
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		},
		fresh
	);
	const planned = segmentItems(
		project(runTable, { workoutId: W, kit, canonical: null, pending: [start] })!
	);
	const segments = logged.map(([position, distanceMetres, durationSeconds]) =>
		createMutation(
			'run.segment',
			{
				workoutId: W,
				at: at(STARTED + 1000),
				payload: {
					position,
					kind: planned.find((i) => i.position === position)?.kind ?? 'easy',
					distanceMetres,
					durationSeconds,
					avgHr: null,
					rpe: null
				}
			},
			fresh
		)
	);
	return project(runTable, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [start, ...segments],
		device: { ...initialDevice(), ...device }
	})!;
}

/** The planned run's first `upTo` segments logged as run: 10:00, then 400 m in 1:30 and 1:30 recoveries. */
const throughPosition = (upTo: number): Logged[] =>
	Array.from({ length: upTo }, (_, i): Logged => {
		const position = i + 1;
		if (position === 1) return [1, null, 600];
		return position % 2 === 0 ? [position, 400, 90] : [position, null, 90];
	});

const itemAt = (view: WorkoutView, position: number) =>
	segmentItems(view).find((i) => i.position === position)!;

describe('the kept time', () => {
	const running = (since: number) => ({ startedAt: since, accumulatedMs: 0, runningSince: since });

	it('is the run’s time since it started when no segment is logged and the device has no stopwatch', () => {
		const view = viewOf();
		expect(runStopwatch(view)).toEqual({
			startedAt: STARTED,
			accumulatedMs: 0,
			runningSince: STARTED
		});
		expect(keptSeconds(view, STARTED + 120_000)).toBe(120);
		expect(keptSeconds(view, STARTED + 120_999)).toBe(120);
	});

	it('is the device’s stopwatch when it has one', () => {
		const view = viewOf([], { stopwatch: running(STARTED + 5000) });
		expect(keptSeconds(view, STARTED + 125_000)).toBe(120);
	});

	it('leaves out every segment logged', () => {
		const view = viewOf(
			[
				[1, null, 600],
				[2, 400, 90]
			],
			{ stopwatch: running(STARTED) }
		);
		expect(keptSeconds(view, STARTED + 750_000)).toBe(60);
	});

	it('stops with the stopwatch: a pause keeps it where it was', () => {
		const paused = { startedAt: STARTED, accumulatedMs: 100_000, runningSince: null };
		const view = viewOf([], { stopwatch: paused });
		expect(keptSeconds(view, STARTED + 100_000)).toBe(100);
		expect(keptSeconds(view, STARTED + 900_000)).toBe(100);
	});

	it('is 0, never negative, when a correction makes the segments longer than the run', () => {
		const view = viewOf([[1, null, 600]], { stopwatch: running(STARTED) });
		expect(keptSeconds(view, STARTED + 120_000)).toBe(0);
	});

	it('is never more than a day, what a segment may be logged with', () => {
		const view = viewOf([], { stopwatch: running(STARTED) });
		expect(keptSeconds(view, STARTED + 86_400_000)).toBe(86_400);
		expect(keptSeconds(view, STARTED + 90_000_000)).toBe(86_400);
		expect(KEPT_MAX_SECONDS).toBe(RECORD_LIMITS.seconds[1]);
	});
});

describe('paces and targets', () => {
	const warmUp = KIT.run.segments[0]!;
	const target = KIT.run.segments[1]!;

	it('says a pace in the owner’s unit', () => {
		expect(paceWords(225, 'km')).toBe('3:45 per km');
		expect(paceWords(225, 'mi')).toBe('6:02 per mi');
		expect(paceWords(342.9, 'km')).toBe('5:43 per km');
	});

	it('says a target pace as two ends or one, with its unit apart', () => {
		expect(paceRangeWords(target, 'km')).toEqual({ value: '3:45 to 4:00', unit: 'per km' });
		expect(paceRangeWords(target, 'mi')).toEqual({ value: '6:02 to 6:26', unit: 'per mi' });
		expect(paceRangeWords({ ...target, paceMinSecondsPerKm: null }, 'km')).toEqual({
			value: '4:00',
			unit: 'per km'
		});
		expect(paceRangeWords({ ...target, paceMaxSecondsPerKm: null }, 'km')).toEqual({
			value: '3:45',
			unit: 'per km'
		});
		expect(paceRangeWords({ ...target, paceMaxSecondsPerKm: 225 }, 'km')).toEqual({
			value: '3:45',
			unit: 'per km'
		});
		expect(
			paceRangeWords({ ...target, paceMinSecondsPerKm: null, paceMaxSecondsPerKm: null }, 'km')
		).toBeNull();
	});

	it('says a target’s intensity', () => {
		const asks = (hrZone: 1 | 2 | 3 | 4 | 5 | null, targetRpe: number | null) => ({
			...seg('interval'),
			hrZone,
			targetRpe
		});
		expect(intensityWords(asks(4, 8))).toBe('Zone 4 · effort 8');
		expect(intensityWords(asks(2, null))).toBe('Zone 2');
		expect(intensityWords(asks(null, 7))).toBe('effort 7');
		expect(intensityWords(asks(null, null))).toBe('');
		expect(intensityWords(null)).toBe('');
		expect(warmUp.hrZone).toBe(2);
	});

	it('shortens a target for a row: a distance, whole minutes, or m:ss', () => {
		expect(targetShort(seg('interval', { distanceMetres: 400 }), 'km')).toBe('400 m');
		expect(targetShort(seg('interval', { distanceMetres: 1600 }), 'km')).toBe('1.6 km');
		expect(targetShort(seg('interval', { distanceMetres: 402.336 }), 'mi')).toBe('0.25 mi');
		expect(targetShort(seg('warm_up', { durationSeconds: 600 }), 'km')).toBe('10 min');
		expect(targetShort(seg('recovery', { durationSeconds: 90 }), 'km')).toBe('1:30');
		expect(targetShort(seg('easy'), 'km')).toBe('As you feel');
	});

	it('words the entry’s button by what it holds', () => {
		expect(useWords({ distanceMetres: 400, durationSeconds: 101 }, 'km')).toBe('Use 400 m in 1:41');
		expect(useWords({ distanceMetres: 14_200, durationSeconds: 4872 }, 'km')).toBe(
			'Use 14.2 km in 1:21:12'
		);
		expect(useWords({ distanceMetres: 402.336, durationSeconds: 93 }, 'mi')).toBe(
			'Use 0.25 mi in 1:33'
		);
		expect(useWords({ distanceMetres: null, durationSeconds: 101 }, 'km')).toBe('Use 1:41');
		expect(useWords({ distanceMetres: 400, durationSeconds: 0 }, 'km')).toBe('Use 400 m');
		expect(useWords({ distanceMetres: 0, durationSeconds: null }, 'km')).toBe('Use');
		expect(useWords({}, 'km')).toBe('Use');
	});

	it('words What happened?’s skip by the segment at hand', () => {
		expect(skipWords('interval')).toBe('Skip this interval');
		expect(skipWords('warm_up')).toBe('Skip the warm-up');
		expect(skipWords('cool_down')).toBe('Skip the cool-down');
		expect(skipWords('recovery')).toBe('Skip this recovery');
		for (const kind of ['easy', 'steady', 'tempo', 'long'] as const) {
			expect(skipWords(kind)).toBe('Skip this part');
		}
	});

	it('keeps its fixed sentences', () => {
		expect(FREE_HINT).toBe('Done asks for the distance.');
		expect(LOGGED_HINT).toBe('Logged. Tap a number to change it.');
		expect(NOT_SAVED_SEGMENT).toBe('This device couldn’t save the segment.');
	});
});

describe('the segment screen', () => {
	it('shows a timed warm-up as its time, with its zone and the kept time', () => {
		const view = viewOf();
		expect(segmentScreen(view, segmentItems(view), itemAt(view, 1), 'km', 120)).toEqual({
			name: 'Warm-up',
			label: 'Warm-up',
			dashes: null,
			dashesName: null,
			xl: { value: '10:00', unit: null },
			m: null,
			hint: 'Zone 2 · 2:00 so far',
			editable: 'time'
		});
	});

	it('shows interval 2 of 6 as 400 m at its pace, six dashes and the kept time', () => {
		const view = viewOf(throughPosition(3), { position: 4 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 4), 'km', 48);
		expect(screen).toEqual({
			name: 'Interval 2 of 6',
			label: 'Interval 2 of 6',
			dashes: ['done', 'current', 'todo', 'todo', 'todo', 'todo'],
			dashesName: '1 of 6 done, all segments',
			xl: { value: '400', unit: 'm' },
			m: { value: '3:45 to 4:00', unit: 'per km' },
			hint: '0:48 so far',
			editable: 'distance'
		});
	});

	it('shows the same interval in miles', () => {
		const view = viewOf(throughPosition(3), { position: 4 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 4), 'mi', 48);
		expect(screen.xl).toEqual({ value: '0.25', unit: 'mi' });
		expect(screen.m).toEqual({ value: '6:02 to 6:26', unit: 'per mi' });
	});

	it('shows a recovery with a time as its time, with no dashes', () => {
		const view = viewOf(throughPosition(2), { position: 3 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 3), 'km', 10);
		expect(screen).toMatchObject({
			label: 'Recovery 1 of 6',
			dashes: null,
			xl: { value: '1:30', unit: null },
			m: null,
			hint: '0:10 so far',
			editable: 'time'
		});
	});

	it('titles the run’s only planned segment by the workout, with its intensity and no kept time', () => {
		const kit = kitOf('Long run', [
			seg('long', { distanceMetres: 14_000, hrZone: 2, targetRpe: 4 })
		]);
		const view = viewOf([], {}, kit);
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 1), 'km', 75);
		expect(screen).toMatchObject({
			name: 'Long run',
			label: 'Long run',
			dashes: null,
			xl: { value: '14', unit: 'km' },
			m: null,
			hint: 'Zone 2 · effort 4'
		});
	});

	it('shows a target with a distance and a time but no pace as its distance over its time', () => {
		const kit = kitOf('Tempo', [
			seg('warm_up', { durationSeconds: 300 }),
			seg('tempo', { distanceMetres: 3000, durationSeconds: 720, hrZone: 4 })
		]);
		const view = viewOf([], { position: 2 }, kit);
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 2), 'km', 5);
		expect(screen).toMatchObject({
			label: 'Tempo',
			xl: { value: '3', unit: 'km' },
			m: { value: '12:00', unit: null },
			hint: 'Zone 4 · 0:05 so far'
		});
	});

	it('shows a segment with no target as the kept time, ticking, and no kept hint', () => {
		const kit = kitOf('Run', [seg('easy', { hrZone: 2 }), seg('steady')]);
		const view = viewOf([], {}, kit);
		const first = segmentScreen(view, segmentItems(view), itemAt(view, 1), 'km', 75);
		expect(first).toMatchObject({
			xl: { value: '1:15', unit: null },
			m: null,
			hint: 'Zone 2',
			editable: 'time'
		});
		const second = segmentScreen(view, segmentItems(view), itemAt(view, 2), 'km', 75);
		expect(second.hint).toBe('');
	});

	it('shows a free segment as its kind, the kept time, and says Done asks for the distance', () => {
		const view = viewOf([], {}, kitOf('Run', []));
		const free = freeItem(1, 'easy');
		expect(segmentScreen(view, segmentItems(view), free, 'km', 65)).toEqual({
			name: 'Easy',
			label: 'Easy',
			dashes: null,
			dashesName: null,
			xl: { value: '1:05', unit: null },
			m: null,
			hint: FREE_HINT,
			editable: 'distance'
		});
	});

	it('shows a logged segment as what was run, its pace, and how to change it', () => {
		const view = viewOf(throughPosition(2), { position: 2 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 2), 'km', 0);
		expect(screen).toMatchObject({
			label: 'Interval 1 of 6',
			dashes: ['current', 'todo', 'todo', 'todo', 'todo', 'todo'],
			dashesName: '1 of 6 done, all segments',
			xl: { value: '400', unit: 'm' },
			m: { value: '3:45', unit: 'per km' },
			hint: LOGGED_HINT,
			editable: 'distance'
		});
		const warm = segmentScreen(view, segmentItems(view), itemAt(view, 1), 'km', 0);
		expect(warm).toMatchObject({
			xl: { value: '10:00', unit: null },
			m: null,
			hint: LOGGED_HINT,
			editable: 'time'
		});
	});

	it('rounds a logged pace as the run’s numbers do: 400 m in 1:33 is 3:53', () => {
		const view = viewOf([[2, 400, 93]], { position: 2 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 2), 'km', 0);
		expect(screen.m).toEqual({ value: '3:53', unit: 'per km' });
	});

	it('counts the dashes of a group through its recoveries, and of the last one', () => {
		const view = viewOf(throughPosition(11), { position: 12 });
		const screen = segmentScreen(view, segmentItems(view), itemAt(view, 12), 'km', 0);
		expect(screen.dashes).toEqual(['done', 'done', 'done', 'done', 'done', 'current']);
		expect(screen.dashesName).toBe('5 of 6 done, all segments');
	});

	it('keeps two adjacent groups’ dashes apart', () => {
		const kit = kitOf('Sets', [
			seg('interval', { repeatGroup: 1, repeats: 2, distanceMetres: 400 }),
			seg('recovery', { repeatGroup: 1, repeats: 2, durationSeconds: 60 }),
			seg('tempo', { repeatGroup: 2, repeats: 3, distanceMetres: 1000 })
		]);
		const view = viewOf([], { position: 5 }, kit);
		const items = segmentItems(view);
		expect(items.map((i) => [i.kind, i.repeat, i.repeats])).toEqual([
			['interval', 1, 2],
			['recovery', 1, 2],
			['interval', 2, 2],
			['recovery', 2, 2],
			['tempo', 1, 3],
			['tempo', 2, 3],
			['tempo', 3, 3]
		]);
		expect(segmentScreen(view, items, itemAt(view, 5), 'km', 0).dashes).toEqual([
			'current',
			'todo',
			'todo'
		]);
		expect(segmentScreen(view, items, itemAt(view, 3), 'km', 0).dashes).toEqual([
			'todo',
			'current'
		]);
	});
});

describe('the recovery screen', () => {
	const view = viewOf(throughPosition(2), { position: 3 });
	const items = segmentItems(view);
	const last = lastLogged(items, 3);
	const next = items.find((i) => i.position > 3 && !i.logged) ?? null;

	it('finds the last segment logged before it', () => {
		expect(last?.position).toBe(2);
		expect(lastLogged(items, 1)).toBeNull();
	});

	it('says the running recovery, its Last and Next rows, and Start interval 2', () => {
		expect(recoveryWords({ phase: 'running', time: '1:12' }, last!.logged, next, 'km')).toEqual({
			label: 'Recovery, walk or jog',
			hint: 'Tap the time to add 30 seconds',
			timeName: 'Recovery left, 1:12. Add 30 seconds',
			last: '400 m in 1:30',
			next: { value: '400 m', trailing: 'Interval 2 of 6' },
			button: 'Start interval 2'
		});
	});

	it('says a paused recovery', () => {
		expect(recoveryWords({ phase: 'paused', time: '1:12' }, null, next, 'km')).toMatchObject({
			label: 'Paused',
			hint: 'Paused. Tap the time to add 30 seconds',
			timeName: 'Recovery left, 1:12. Add 30 seconds',
			last: null
		});
	});

	it('says a recovery that is over, and the time since', () => {
		expect(recoveryWords({ phase: 'over', time: '0:42' }, null, next, 'km')).toMatchObject({
			label: 'Recovery over',
			hint: 'Time since it ended. Tap it to add 30 seconds',
			timeName: 'Recovery over 0:42 ago. Add 30 seconds'
		});
	});

	it('says what was last run by its distance and time, or by whichever it has', () => {
		const words = (l: Parameters<typeof recoveryWords>[1]) =>
			recoveryWords({ phase: 'running', time: '1:00' }, l, next, 'km').last;
		expect(words({ distanceMetres: 400, durationSeconds: 93 })).toBe('400 m in 1:33');
		expect(words({ distanceMetres: null, durationSeconds: 90 })).toBe('1:30');
		expect(words({ distanceMetres: 1600, durationSeconds: null })).toBe('1.6 km');
		expect(words(null)).toBeNull();
	});

	it('starts the next segment by its kind', () => {
		const word = (position: number) =>
			recoveryWords({ phase: 'running', time: '1:00' }, null, itemAt(viewOf(), position), 'km')
				.button;
		expect(word(14)).toBe('Start the cool-down');
		expect(word(12)).toBe('Start interval 6');
		expect(word(1)).toBe('Start the next segment');
		const single: SegmentItem = { ...itemAt(viewOf(), 2), repeat: null, repeats: null };
		expect(recoveryWords({ phase: 'running', time: '1:00' }, null, single, 'km').button).toBe(
			'Start the interval'
		);
	});

	it('names the next row by its target, a time as minutes, and has none at the end', () => {
		const cool = recoveryWords(
			{ phase: 'running', time: '1:00' },
			null,
			itemAt(viewOf(), 14),
			'km'
		);
		expect(cool.next).toEqual({ value: '10 min', trailing: 'Cool-down' });
		const end = recoveryWords({ phase: 'over', time: '0:03' }, null, null, 'km');
		expect(end.next).toBeNull();
		expect(end.button).toBe('Done');
	});
});

describe('Segments', () => {
	it('is eight rows for two intervals of six done: recoveries stay out until logged', () => {
		const view = viewOf(throughPosition(5), { position: 6 });
		const { title, subline, rows } = segmentsRows(view, segmentItems(view), 6, 'km');
		expect(title).toBe('Intervals');
		expect(subline).toBe('2 of 6 done');
		expect(rows.map((r) => [r.name, r.trailing, r.state])).toEqual([
			['Warm-up', '10:00', 'done'],
			['Interval 1', '1:30', 'done'],
			['Recovery 1', '1:30', 'done'],
			['Interval 2', '1:30', 'done'],
			['Recovery 2', '1:30', 'done'],
			['Interval 3', 'Now', 'current'],
			['Intervals 4 to 6', '400 m each', 'todo'],
			['Cool-down', '10 min', 'todo']
		]);
		expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6, 8, 14]);
	});

	it('lists the first segment and everything to do before any is logged', () => {
		const view = viewOf();
		const { subline, rows } = segmentsRows(view, segmentItems(view), 1, 'km');
		expect(subline).toBe('0 of 6 done');
		expect(rows.map((r) => [r.name, r.trailing, r.state])).toEqual([
			['Warm-up', 'Now', 'current'],
			['Intervals 1 to 6', '400 m each', 'todo'],
			['Cool-down', '10 min', 'todo']
		]);
	});

	it('shows the last round alone, by its own words and target', () => {
		const view = viewOf(throughPosition(9), { position: 10 });
		const { rows } = segmentsRows(view, segmentItems(view), 10, 'km');
		expect(rows.slice(-4).map((r) => [r.name, r.trailing, r.state])).toEqual([
			['Recovery 4', '1:30', 'done'],
			['Interval 5', 'Now', 'current'],
			['Interval 6', '400 m', 'todo'],
			['Cool-down', '10 min', 'todo']
		]);
	});

	it('counts the planned segments that are not recoveries when the plan has no group, and shows distances in miles', () => {
		const kit = kitOf('Steady', [
			seg('warm_up', { durationSeconds: 600 }),
			seg('steady', { distanceMetres: 8046.72 }),
			seg('cool_down', { durationSeconds: 300 })
		]);
		const view = viewOf([[1, null, 600]], { position: 2 }, kit);
		const { subline, rows } = segmentsRows(view, segmentItems(view), 2, 'mi');
		expect(subline).toBe('1 of 3 done');
		expect(rows.map((r) => [r.name, r.trailing])).toEqual([
			['Warm-up', '10:00'],
			['Steady', 'Now'],
			['Cool-down', '5 min']
		]);
		expect(segmentsRows(view, segmentItems(view), 3, 'mi').rows[1]).toMatchObject({
			trailing: '5 mi',
			state: 'todo'
		});
	});

	it('names a free segment by its kind, with its distance when it has no time', () => {
		const view = viewOf(
			[
				[1, 5000, 1650],
				[2, 1000, null]
			],
			{ position: 3 },
			kitOf('Run', [])
		);
		const { subline, rows } = segmentsRows(view, segmentItems(view), 3, 'km');
		expect(subline).toBe('2 done');
		expect(rows.map((r) => [r.name, r.trailing, r.state, r.position])).toEqual([
			['Easy', '27:30', 'done', 1],
			['Easy', '1 km', 'done', 2],
			['Easy', 'Now', 'current', 3]
		]);
	});

	it('shows the free segment at hand as a Now row of its kind, once, and counts only the plan', () => {
		const view = viewOf(
			[
				[1, null, 600],
				[2, 5000, 1650]
			],
			{ position: 3 },
			kitOf('Steady', [
				seg('warm_up', { durationSeconds: 600 }),
				seg('steady', { distanceMetres: 5000 })
			])
		);
		const items = segmentItems(view);
		const { subline, rows } = segmentsRows(view, items, 3, 'km', 'tempo');
		expect(subline).toBe('2 of 2 done');
		expect(rows.map((r) => [r.name, r.trailing, r.state])).toEqual([
			['Warm-up', '10:00', 'done'],
			['Steady', '27:30', 'done'],
			['Tempo', 'Now', 'current']
		]);
		// A planned segment at hand gets no extra row.
		expect(segmentsRows(viewOf(), segmentItems(viewOf()), 1, 'km', 'tempo').rows).toHaveLength(3);
		// A logged free segment is a done row, never counted against the plan.
		const logged = viewOf(
			[
				[1, null, 600],
				[2, 5000, 1650],
				[3, 1000, 300]
			],
			{ position: 4 },
			kitOf('Steady', [
				seg('warm_up', { durationSeconds: 600 }),
				seg('steady', { distanceMetres: 5000 })
			])
		);
		expect(segmentsRows(logged, segmentItems(logged), 4, 'km').subline).toBe('2 of 2 done');
	});

	it('does not fold rounds that ask for different things, only the ones that match', () => {
		const kit = kitOf('Sets', [
			seg('interval', { repeatGroup: 1, repeats: 2, distanceMetres: 400 }),
			seg('interval', { repeatGroup: 2, repeats: 2, distanceMetres: 800 })
		]);
		const view = viewOf([], { position: 1 }, kit);
		const { rows } = segmentsRows(view, segmentItems(view), 1, 'km');
		expect(rows.map((r) => [r.name, r.trailing])).toEqual([
			['Interval 1', 'Now'],
			['Interval 2', '400 m'],
			['Intervals 1 to 2', '800 m each']
		]);
	});
});

describe('Before you start', () => {
	const planned = KIT.run.segments;
	const lines = (segments: RunSegment[], unit: 'km' | 'mi' = 'km') => beforeLines(segments, unit);
	const subline = (segments: RunSegment[], unit: 'km' | 'mi' = 'km') =>
		beforeSubline(plannedItems(segments), unit);

	it('says the workout-day run as three lines: the warm-up, the repeat group, the cool-down', () => {
		expect(lines(planned)).toEqual([
			{ title: 'Warm-up', detail: '10 min, Zone 2' },
			{ title: '6 × 400 m', detail: '3:45 to 4:00 per km, 1:30 recovery' },
			{ title: 'Cool-down', detail: '10 min, Zone 2' }
		]);
		expect(subline(planned)).toBe('About 38 min');
	});

	it('reads the pace and the distance in the owner’s unit', () => {
		const [, group] = lines(planned, 'mi');
		expect(group).toEqual({ title: '6 × 0.25 mi', detail: '6:02 to 6:26 per mi, 1:30 recovery' });
	});

	it('says a run of one segment as its size and kind, with its pace target', () => {
		const long = [
			seg('easy', { distanceMetres: 14_000, paceMinSecondsPerKm: 345, paceMaxSecondsPerKm: 357 })
		];
		expect(lines(long)).toEqual([{ title: '14 km easy', detail: '5:45 to 5:57 per km' }]);
		// Every segment has a distance, so the line says it, with the minutes the pace makes.
		expect(subline(long)).toBe('14 km · about 82 min');
	});

	it('falls back to the intensity for a lone segment with no pace', () => {
		expect(lines([seg('steady', { durationSeconds: 1800, hrZone: 3 })])).toEqual([
			{ title: '30 min steady', detail: 'Zone 3' }
		]);
	});

	it('falls back to the work segment’s intensity in a repeat group with no pace', () => {
		const repeat = { repeatGroup: 1, repeats: 6 };
		expect(
			lines([
				seg('interval', { ...repeat, durationSeconds: 120, hrZone: 4 }),
				seg('recovery', { ...repeat, durationSeconds: 60 })
			])
		).toEqual([{ title: '6 × 2 min', detail: 'Zone 4, 1 min recovery' }]);
	});

	it('writes a time that is not whole minutes as m:ss, and a distance in the unit', () => {
		expect(
			lines([seg('warm_up', { durationSeconds: 450 }), seg('steady', { distanceMetres: 1600 })])
		).toEqual([
			{ title: 'Warm-up', detail: '7:30' },
			{ title: 'Steady', detail: '1.6 km' }
		]);
	});

	it('names every other segment by its kind with its size, pace and intensity', () => {
		expect(
			lines([
				seg('warm_up', { durationSeconds: 600, hrZone: 2 }),
				seg('tempo', {
					distanceMetres: 5000,
					paceMinSecondsPerKm: 270,
					paceMaxSecondsPerKm: 285,
					hrZone: 4,
					targetRpe: 8
				})
			])[1]
		).toEqual({ title: 'Tempo', detail: '5 km, 4:30 to 4:45 per km, Zone 4 · effort 8' });
	});

	it('says a repeat group with no recovery by its work alone, and a group of two work segments by both', () => {
		const repeat = { repeatGroup: 1, repeats: 4 };
		expect(
			lines([
				seg('interval', {
					...repeat,
					distanceMetres: 800,
					paceMinSecondsPerKm: 220,
					paceMaxSecondsPerKm: 220
				})
			])
		).toEqual([{ title: '4 × 800 m', detail: '3:40 per km' }]);
		expect(
			lines([
				seg('interval', { ...repeat, distanceMetres: 400, paceMinSecondsPerKm: 220 }),
				seg('interval', { ...repeat, distanceMetres: 200, paceMinSecondsPerKm: 200 }),
				seg('recovery', { ...repeat, durationSeconds: 60 })
			])
		).toEqual([{ title: '4 × 400 m + 200 m', detail: '1 min recovery' }]);
	});

	it('counts the distance only when every segment but a recovery has one', () => {
		const repeat = { repeatGroup: 1, repeats: 6 };
		const track = [
			seg('interval', {
				...repeat,
				distanceMetres: 400,
				paceMinSecondsPerKm: 225,
				paceMaxSecondsPerKm: 240
			}),
			seg('recovery', { ...repeat, durationSeconds: 90 })
		];
		expect(subline(track)).toBe('2.4 km · about 18 min');
		expect(subline([...track, seg('cool_down', { durationSeconds: 600 })])).toBe('About 28 min');
		// No minutes to say (no pace, no time): the distance stands alone.
		expect(subline([seg('long', { distanceMetres: 20_000 })])).toBe('20 km');
	});

	it('says no minutes when a part has a distance but no pace, so the sum would run short', () => {
		const warmUp = seg('warm_up', { durationSeconds: 600 });
		// A time part next to a distance part with no pace: not every part has a time.
		expect(subline([warmUp, seg('steady', { distanceMetres: 5000 })])).toBe('');
		// Every part has a distance, and one of them has no time: the distance stands alone.
		expect(
			subline([
				seg('easy', { distanceMetres: 5000, paceMinSecondsPerKm: 360 }),
				seg('steady', { distanceMetres: 3000 })
			])
		).toBe('8 km');
		// A recovery given as a distance with no pace has no time either: the distance stands alone.
		expect(
			subline([
				seg('easy', { distanceMetres: 5000, paceMinSecondsPerKm: 360 }),
				seg('recovery', { distanceMetres: 200 })
			])
		).toBe('5 km');
	});

	it('says the distance in miles', () => {
		const long = seg('easy', {
			distanceMetres: 16_093,
			paceMinSecondsPerKm: 360,
			paceMaxSecondsPerKm: 360
		});
		expect(subline([long], 'mi')).toBe('10 mi · about 97 min');
	});
});
