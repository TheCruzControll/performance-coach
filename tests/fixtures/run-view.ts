/**
 * A run as the workout projects it, for the run screens' render tests (v2/13c): the Intervals kit
 * (warm-up, six 400 m intervals each with a 1:30 recovery, cool-down) started at STARTED, with
 * the segments `logged` at their positions and the device as `device` says. Built by the real
 * domain builders, so a test says what the app would.
 */
import type { RunSegment } from '#lib/domain/training/types.ts';
import type { DeviceState, RunKit, WorkoutView } from '#lib/domain/workout/index.ts';
import { createMutation } from '#lib/domain/workout/mutations.ts';
import { project } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import { expandSegments } from '#lib/domain/workout/run.ts';
import { workoutDayKits } from './workout-day';

export const RUN_KIT: RunKit = workoutDayKits({ date: '2026-11-06' }).run;
export const RUN_ID = '00000000-0000-4000-8000-0000000000d1';
export const RUN_STARTED = Date.parse('2026-11-06T07:00:00.000Z');

const at = (ms: number) => new Date(ms).toISOString();
let ids = 0;
const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

export const seg = (kind: RunSegment['kind'], values: Partial<RunSegment> = {}): RunSegment => ({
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

export const kitOf = (title: string, segments: RunSegment[], base: RunKit = RUN_KIT): RunKit => ({
	...base,
	title,
	run: { segments }
});

/** What is logged at a position: its distance and its time, either of which may be missing. */
export type Logged = [
	position: number,
	distanceMetres: number | null,
	durationSeconds: number | null
];

export function runViewOf(
	logged: readonly Logged[] = [],
	device: Partial<DeviceState> = {},
	kit: RunKit = RUN_KIT
): WorkoutView {
	const start = createMutation(
		'workout.start',
		{
			workoutId: RUN_ID,
			entityId: RUN_ID,
			at: at(RUN_STARTED),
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
	const planned = expandSegments(kit.run.segments);
	const segments = logged.map(([position, distanceMetres, durationSeconds]) =>
		createMutation(
			'run.segment',
			{
				workoutId: RUN_ID,
				at: at(RUN_STARTED + 1000),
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
		workoutId: RUN_ID,
		kit,
		canonical: null,
		pending: [start, ...segments],
		device: { ...initialDevice(), ...device }
	})!;
}

/** The planned run's first `upTo` segments logged: 10:00, then 400 m in 1:30 and 1:30 recoveries. */
export const throughPosition = (upTo: number): Logged[] =>
	Array.from({ length: upTo }, (_, i): Logged => {
		const position = i + 1;
		if (position === 1) return [1, null, 600];
		return position % 2 === 0 ? [position, 400, 90] : [position, null, 90];
	});
