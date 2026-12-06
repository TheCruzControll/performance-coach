import { describe, expect, it } from 'vitest';
import { addDays, type IsoDate } from '#lib/domain/calendar.ts';
import { BASELINE_INSTRUCTION, describeSegments } from '#lib/domain/training/describe.ts';
import type { OtherDetails, RunSegment, SetPrescription } from '#lib/domain/training/types.ts';
import type { SessionStatus } from '#lib/domain/training/vocabulary.ts';
import {
	adjustValues,
	BASELINE_CALLOUT,
	changeWords,
	detailsView,
	disciplineWords,
	effortWords,
	exerciseViews,
	exerciseWords,
	metricValue,
	moveOption,
	paceWords,
	sessionDay,
	sessionRows,
	sessionWeek,
	sessionWhen,
	stepsInZones,
	whenText,
	type ExerciseSource,
	type ExerciseWordsOptions,
	type RowsSession,
	type SessionWeekSource,
	type WeekProgram,
	type WhenContext
} from './session-words';
import { weekLines } from './week-lines';

const set = (over: Partial<SetPrescription> = {}): SetPrescription => ({
	role: 'working',
	sets: 3,
	repsMin: 5,
	repsMax: 5,
	seconds: null,
	metres: null,
	targetRpe: 7,
	loadKind: 'rpe_based',
	loadValue: null,
	loadUnit: null,
	loadBasis: null,
	reference1rm: null,
	reference1rmUnit: null,
	restSeconds: 120,
	tempo: null,
	notes: null,
	...over
});

const exercise = (name: string, over: Partial<ExerciseSource> = {}): ExerciseSource => ({
	name,
	superset: null,
	instructions: null,
	notes: null,
	sets: [set()],
	...over
});

const details = (over: Partial<OtherDetails> = {}): OtherDetails => ({
	kind: 'class',
	durationMinutes: 90,
	targetRpe: 7,
	metrics: [],
	notes: null,
	...over
});

describe('disciplineWords', () => {
	it('names the session type, and an other session’s format after it', () => {
		expect(disciplineWords({ kind: 'strength', type: 'strength', customDiscipline: null })).toBe(
			'Strength'
		);
		expect(disciplineWords({ kind: 'run', type: 'interval_run', customDiscipline: null })).toBe(
			'Intervals'
		);
		expect(
			disciplineWords({
				kind: 'other',
				type: 'muay_thai',
				customDiscipline: null,
				details: details({ kind: 'pad_work' })
			})
		).toBe('Muay Thai · Pad work');
	});

	it('never repeats a format the type already names, and a custom session says its own discipline', () => {
		expect(
			disciplineWords({
				kind: 'other',
				type: 'mobility',
				customDiscipline: null,
				details: details({ kind: 'mobility' })
			})
		).toBe('Mobility');
		expect(
			disciplineWords({
				kind: 'other',
				type: 'custom',
				customDiscipline: 'Climbing',
				details: details({ kind: 'custom' })
			})
		).toBe('Climbing');
	});
});

describe('detailsView', () => {
	it('gives a strength or run session its planned minutes, target RPE and intensity', () => {
		expect(
			detailsView({ kind: 'strength', estMinutes: 60, targetRpe: 7.5, intensity: 'moderate' })
		).toEqual({
			facts: [
				{ label: 'Duration', value: '60', unit: 'min', caption: null },
				{ label: 'Target RPE', value: '7.5', unit: null, caption: 'Moderate' }
			],
			metrics: []
		});
	});

	it('reads an other session’s own duration, target RPE and metrics from its details', () => {
		const view = detailsView({
			kind: 'other',
			estMinutes: 60,
			targetRpe: 6,
			intensity: 'hard',
			details: details({
				durationMinutes: 90,
				targetRpe: 7,
				metrics: [
					{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
					{ key: 'round_length', label: 'Round length', unit: 'min', value: 3 }
				]
			})
		});
		expect(view.facts).toEqual([
			{ label: 'Duration', value: '90', unit: 'min', caption: null },
			{ label: 'Target RPE', value: '7', unit: null, caption: 'Hard' }
		]);
		expect(view.metrics).toEqual([
			{ label: 'Rounds', value: '6' },
			{ label: 'Round length', value: '3 min' }
		]);
	});

	it('falls back to the session’s target RPE when the details set none', () => {
		const view = detailsView({
			kind: 'other',
			estMinutes: 45,
			targetRpe: 6,
			intensity: 'easy',
			details: details({ durationMinutes: 45, targetRpe: null })
		});
		expect(view.facts[1]).toEqual({ label: 'Target RPE', value: '6', unit: null, caption: 'Easy' });
	});
});

describe('metricValue', () => {
	it('says a number with its unit, a yes/no in words and a text as written', () => {
		expect(metricValue({ key: 'r', label: 'Rounds', unit: null, value: 6 })).toBe('6');
		expect(metricValue({ key: 'l', label: 'Length', unit: 'min', value: 2.5 })).toBe('2.5 min');
		expect(metricValue({ key: 's', label: 'Sparring', unit: null, value: false })).toBe('No');
		expect(metricValue({ key: 's', label: 'Sparring', unit: null, value: true })).toBe('Yes');
		expect(metricValue({ key: 'f', label: 'Focus', unit: null, value: 'Teeps and checks' })).toBe(
			'Teeps and checks'
		);
	});
});

describe('exerciseViews', () => {
	const kg = { unit: 'kg' as const, oneRepMaxKg: null };

	it('describes each set prescription in the owner’s unit, with what a baseline set records', () => {
		const [squat, bench] = exerciseViews(
			[
				exercise('Back squat', {
					instructions: 'Record weight, reps and RPE for every set.',
					sets: [
						set({ role: 'top', sets: 1, restSeconds: 180 }),
						set({ role: 'back_off', sets: 2, loadKind: 'from_e1rm', loadValue: 0.72 })
					]
				}),
				exercise('Bench press', {
					sets: [
						set({
							loadKind: 'percent_1rm',
							loadValue: 0.7,
							loadBasis: 'measured',
							reference1rm: 100,
							reference1rmUnit: 'kg'
						})
					]
				})
			],
			{ unit: 'lb', oneRepMaxKg: null }
		);
		expect(squat).toMatchObject({
			label: null,
			name: 'Back squat',
			instructions: 'Record weight, reps and RPE for every set.'
		});
		expect(squat!.sets).toEqual([
			{
				headline: 'Work up to a set of 5 @ RPE 7',
				load: null,
				basis: null,
				rest: 'Rest 3:00',
				tempo: null,
				instruction: BASELINE_INSTRUCTION
			},
			{
				headline: '2 × 5 @ RPE 7',
				load: null,
				basis: '72 % of your week-1 estimate',
				rest: 'Rest 2:00',
				tempo: null,
				instruction: null
			}
		]);
		// 70 % of 100 kg in pounds, to the owner's plates.
		expect(bench!.sets[0]).toMatchObject({ load: '155 lb', basis: '70 % of your measured 1RM' });
	});

	it('labels a superset’s exercises A1, A2, B1 in order, and leaves straight sets unlabelled', () => {
		const views = exerciseViews(
			[
				exercise('Squat'),
				exercise('Pull-up', { superset: 4 }),
				exercise('Dip', { superset: 4 }),
				exercise('Curl', { superset: 9 }),
				exercise('Plank'),
				exercise('Triceps', { superset: 9 })
			],
			kg
		);
		expect(views.map((v) => v.label)).toEqual([null, 'A1', 'A2', 'B1', null, 'B2']);
	});
});

describe('BASELINE_CALLOUT', () => {
	it('asks the owner to record what they reach, in the words a baseline set uses', () => {
		expect(BASELINE_CALLOUT.points).toContain(BASELINE_INSTRUCTION);
	});

	it('is the why and its steps alone: the page draws no card, eyebrow or title', () => {
		expect(Object.keys(BASELINE_CALLOUT)).toEqual(['lead', 'points']);
	});
});

describe('moveOption', () => {
	it('names a day as its row and its toast say it, with what is planned there', () => {
		expect(moveOption({ date: '2026-11-11', planned: 'Intervals' })).toEqual({
			date: '2026-11-11',
			label: 'Wed 11 Nov',
			day: 'Wednesday',
			planned: 'Intervals',
			hint: 'with Intervals'
		});
		// Across a month end, and on a Sunday.
		expect(moveOption({ date: '2026-11-29', planned: 'Rest day' })).toMatchObject({
			label: 'Sun 29 Nov',
			day: 'Sunday'
		});
		expect(moveOption({ date: '2026-12-01', planned: 'Rest day' })).toMatchObject({
			label: 'Tue 1 Dec',
			day: 'Tuesday'
		});
	});

	it('keeps the warning a move there would bring, and the day the scheduler would pick', () => {
		const warning = {
			headline: 'Heavy lower body the day before hard Muay Thai',
			why: 'Tired legs.'
		};
		expect(moveOption({ date: '2026-11-11', planned: 'Upper A', warning })).toEqual({
			date: '2026-11-11',
			label: 'Wed 11 Nov',
			day: 'Wednesday',
			planned: 'Upper A',
			warning,
			hint: 'with Upper A · Heavy lower body the day before hard Muay Thai'
		});
		expect(
			moveOption({ date: '2026-11-13', planned: 'Rest day', clears: 'Clears this week’s clash' })
		).toMatchObject({ clears: 'Clears this week’s clash' });
	});

	it('says beside the day what is on it, as a list, then its warning and the clash it clears', () => {
		const hint = (said: Omit<Parameters<typeof moveOption>[0], 'date'>) =>
			moveOption({ date: '2026-11-13', ...said }).hint;
		expect(hint({ planned: 'Rest day' })).toBe('a rest day');
		expect(hint({ planned: 'Upper body' })).toBe('with Upper body');
		// The service joins a day's titles with ' · ': a list in the row.
		expect(hint({ planned: 'Easy run · Muay Thai class' })).toBe(
			'with Easy run and Muay Thai class'
		);
		expect(hint({ planned: 'Mobility · Easy run · Muay Thai class' })).toBe(
			'with Mobility, Easy run and Muay Thai class'
		);
		const warning = { headline: 'Two hard days in a row', why: 'Recovery.' };
		expect(hint({ planned: 'Upper body', warning })).toBe(
			'with Upper body · Two hard days in a row'
		);
		expect(hint({ planned: 'Rest day', clears: 'Clears this week’s clash' })).toBe(
			'a rest day · Clears this week’s clash'
		);
		expect(hint({ planned: 'Rest day', warning, clears: 'Clears this week’s clash' })).toBe(
			'a rest day · Two hard days in a row · Clears this week’s clash'
		);
	});
});

describe('adjustValues', () => {
	const segment = (over: Partial<RunSegment>): RunSegment => ({
		kind: 'easy',
		repeatGroup: null,
		repeats: null,
		distanceMetres: null,
		durationSeconds: null,
		paceMinSecondsPerKm: null,
		paceMaxSecondsPerKm: null,
		hrZone: null,
		targetRpe: null,
		...over
	});

	it('gives each set prescription its position, its words and only the values it has', () => {
		const sets = [
			set({ role: 'top', sets: 1, restSeconds: 180 }),
			set({
				role: 'back_off',
				sets: 2,
				loadKind: 'percent_1rm',
				loadValue: 0.72,
				loadBasis: 'measured',
				reference1rm: 100,
				reference1rmUnit: 'kg'
			}),
			set({
				repsMin: 8,
				repsMax: 10,
				targetRpe: null,
				loadKind: 'absolute',
				loadValue: 60,
				loadUnit: 'lb',
				restSeconds: null
			}),
			set({ repsMin: null, repsMax: null, seconds: 45 })
		];
		const values = adjustValues(
			{ kind: 'strength', exercises: [{ lineage: 'squat', sets }] },
			{ distanceUnit: 'km' }
		);
		expect(values).toEqual({
			kind: 'strength',
			exercises: {
				squat: [
					{
						position: 1,
						label: 'Top set · Work up to a set of 5 @ RPE 7',
						sets: 1,
						repsMin: 5,
						repsMax: 5,
						targetRpe: 7,
						load: null,
						restSeconds: 180
					},
					{
						position: 2,
						label: 'Back-off · 2 × 5 @ RPE 7',
						sets: 2,
						repsMin: 5,
						repsMax: 5,
						targetRpe: 7,
						load: { value: 0.72, unit: '%' },
						restSeconds: 120
					},
					{
						position: 3,
						label: 'Working · 3 × 8–10',
						sets: 3,
						repsMin: 8,
						repsMax: 10,
						targetRpe: null,
						load: { value: 60, unit: 'lb' },
						restSeconds: null
					},
					{
						position: 4,
						label: 'Working · 3 × 0:45 @ RPE 7',
						sets: 3,
						repsMin: null,
						repsMax: null,
						targetRpe: 7,
						load: null,
						restSeconds: 120
					}
				]
			}
		});
	});

	it('names each run segment with its repeats, and keeps paces per km for the owner’s unit', () => {
		const values = adjustValues(
			{
				kind: 'run',
				segments: [
					segment({ kind: 'warm_up', durationSeconds: 600, targetRpe: 3 }),
					segment({
						kind: 'interval',
						repeatGroup: 1,
						repeats: 6,
						distanceMetres: 400,
						paceMinSecondsPerKm: 225,
						paceMaxSecondsPerKm: 240
					})
				]
			},
			{ distanceUnit: 'mi' }
		);
		expect(values).toEqual({
			kind: 'run',
			paceUnit: 'mi',
			segments: [
				{
					position: 1,
					label: 'Warm-up 10:00',
					distanceMetres: null,
					durationSeconds: 600,
					paceMinSecondsPerKm: null,
					paceMaxSecondsPerKm: null,
					targetRpe: 3,
					repeats: null
				},
				{
					position: 2,
					label: '6 × Interval 400 m',
					distanceMetres: 400,
					durationSeconds: null,
					paceMinSecondsPerKm: 225,
					paceMaxSecondsPerKm: 240,
					targetRpe: null,
					repeats: 6
				}
			]
		});
	});

	it('gives another session its own length and RPE', () => {
		expect(
			adjustValues({ kind: 'other', details: details({ targetRpe: null }) }, { distanceUnit: 'km' })
		).toEqual({ kind: 'other', durationMinutes: 90, targetRpe: null });
	});
});

describe('run efforts in heart-rate zones', () => {
	/** Max 190 and resting 50, by heart-rate reserve (as hr-zones.test.ts has them). */
	const ZONES = [
		[120, 134],
		[134, 148],
		[148, 162],
		[162, 176],
		[176, 190]
	] as const;
	const run = (over: Partial<RunSegment>): RunSegment => ({
		kind: 'easy',
		repeatGroup: null,
		repeats: null,
		distanceMetres: null,
		durationSeconds: 600,
		paceMinSecondsPerKm: null,
		paceMaxSecondsPerKm: null,
		hrZone: null,
		targetRpe: null,
		...over
	});

	it('reads a zone in bpm when the owner’s zones are known, and the zone alone otherwise', () => {
		expect(effortWords({ hrZone: 2, targetRpe: null }, ZONES)).toBe('Zone 2 · 134–148 bpm');
		expect(effortWords({ hrZone: 5, targetRpe: 8 }, ZONES)).toBe('Zone 5 · 176–190 bpm · RPE 8');
		expect(effortWords({ hrZone: 2, targetRpe: null }, null)).toBe('Zone 2');
		expect(effortWords({ hrZone: 3, targetRpe: 6 }, null)).toBe('Zone 3 · RPE 6');
	});

	it('keeps an RPE alone as it is, and says nothing with neither', () => {
		expect(effortWords({ hrZone: null, targetRpe: 4 }, ZONES)).toBe('RPE 4');
		expect(effortWords({ hrZone: null, targetRpe: null }, ZONES)).toBeNull();
	});

	it('gives each segment of each step its own effort, repeat groups included', () => {
		const segments = [
			run({ kind: 'warm_up', hrZone: 1 }),
			run({ kind: 'interval', repeatGroup: 1, repeats: 6, distanceMetres: 400, targetRpe: 8 }),
			run({ kind: 'recovery', repeatGroup: 1, repeats: 6, durationSeconds: 90, hrZone: 2 }),
			run({ kind: 'cool_down', hrZone: 2, targetRpe: 3 })
		];
		const steps = stepsInZones(describeSegments(segments, { distanceUnit: 'km' }), segments, ZONES);
		expect(steps.map((s) => [s.headline, s.segments.map((w) => w.target)])).toEqual([
			['Warm-up 10:00', ['Zone 1 · 120–134 bpm']],
			['6 × (Interval 400 m in 10:00 + Recovery 1:30)', ['RPE 8', 'Zone 2 · 134–148 bpm']],
			['Cool-down 10:00', ['Zone 2 · 134–148 bpm · RPE 3']]
		]);
	});
});

// ---- Instrument v2 (v2/08) -------------------------------------------------------------------

/** Wednesday 18 November 2026: its week runs Monday 16 to Sunday 22 November. */
const TODAY = '2026-11-18';

/** A planned strength session of five exercises on Sunday, about 50 min, changed by `over`. */
const planned = (over: Partial<RowsSession> = {}): RowsSession =>
	({
		date: '2026-11-22',
		timeOfDay: null,
		status: 'planned',
		movedFrom: null,
		estMinutes: 50,
		source: 'generator',
		intensity: 'moderate',
		targetRpe: 7,
		kind: 'strength',
		exercises: [1, 2, 3, 4, 5],
		...over
	}) as RowsSession;

const at = (over: Partial<WhenContext> = {}): WhenContext => ({
	today: TODAY,
	baseline: false,
	seconds: null,
	...over
});
const when = (session: RowsSession, context: WhenContext = at()) =>
	whenText(sessionWhen(session, context));

const segment = (over: Partial<RunSegment>): RunSegment => ({
	kind: 'easy',
	repeatGroup: null,
	repeats: null,
	distanceMetres: null,
	durationSeconds: null,
	paceMinSecondsPerKm: null,
	paceMaxSecondsPerKm: null,
	hrZone: null,
	targetRpe: null,
	...over
});
const run = (segments: RunSegment[], over: Partial<RowsSession> = {}): RowsSession =>
	planned({
		kind: 'run',
		intensity: 'hard',
		targetRpe: 8,
		segments,
		...over
	} as Partial<RowsSession>);
const muayThai = (over: Partial<RowsSession> = {}): RowsSession =>
	planned({
		kind: 'other',
		date: '2026-11-19',
		timeOfDay: 'evening',
		estMinutes: 95,
		source: 'commitment',
		intensity: 'hard',
		details: details({
			metrics: [
				{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
				{ key: 'round_length', label: 'Round length', unit: 'min', value: 3 },
				{ key: 'sparring', label: 'Sparring', unit: null, value: false }
			]
		}),
		...over
	} as Partial<RowsSession>);

/** Max 190 and resting 50, by heart-rate reserve. */
const BANDS = [
	[120, 134],
	[134, 148],
	[148, 162],
	[162, 176],
	[176, 190]
] as const;

describe('sessionDay', () => {
	it('says Today, a weekday within today’s Monday-to-Sunday week, and a date beyond it', () => {
		expect(sessionDay(TODAY, TODAY)).toBe('Today');
		expect(sessionDay('2026-11-22', TODAY)).toBe('Sunday');
		expect(sessionDay('2026-11-16', TODAY)).toBe('Monday');
		expect(sessionDay('2026-11-12', TODAY)).toBe('Thursday 12 November');
		expect(sessionDay('2026-11-23', TODAY)).toBe('Monday 23 November');
	});
});

describe('sessionWhen', () => {
	it('a strength session says its day, how many exercises and about how long', () => {
		expect(when(planned())).toBe('Sunday · five exercises · about 50 min');
		expect(when(planned({ exercises: [1] } as Partial<RowsSession>))).toBe(
			'Sunday · one exercise · about 50 min'
		);
		expect(when(planned({ exercises: Array(14).fill(0) } as Partial<RowsSession>))).toBe(
			'Sunday · 14 exercises · about 50 min'
		);
	});

	it('today’s says Today, with its time of day when known and not varying', () => {
		const today = planned({ date: TODAY, timeOfDay: 'morning', estMinutes: 60 });
		expect(when(today)).toBe('Today · Morning · five exercises · about 60 min');
		expect(when(planned({ date: TODAY, timeOfDay: 'varies' }))).toBe(
			'Today · five exercises · about 50 min'
		);
	});

	it('a session of another week says its date, a passed one included', () => {
		expect(when(planned({ date: '2026-11-09', timeOfDay: 'morning', estMinutes: 60 }))).toBe(
			'Monday 9 November · Morning · five exercises · about 60 min'
		);
	});

	it('a baseline week’s strength session says week 1 in place of its exercises', () => {
		expect(when(planned({ date: '2026-11-16', estMinutes: 60 }), at({ baseline: true }))).toBe(
			'Monday · week 1 · about 60 min'
		);
	});

	it('a run says about how long; a class its own length, as set, not the estimate', () => {
		expect(
			when(run([segment({ durationSeconds: 2400 })], { date: '2026-11-17', estMinutes: 40 }))
		).toBe('Tuesday · about 40 min');
		expect(when(muayThai())).toBe('Thursday · Evening · 90 min');
		const padWork = muayThai({ source: 'generator', details: details({ durationMinutes: 60 }) });
		expect(when(padWork)).toBe('Thursday · Evening · about 60 min');
	});

	it('a moved session says from which day, as its status part', () => {
		const moved = planned({
			status: 'moved',
			movedFrom: '2026-11-16',
			date: '2026-11-21',
			timeOfDay: 'morning',
			estMinutes: 60
		});
		expect(sessionWhen(moved, at({ baseline: true }))).toEqual([
			{ text: 'Saturday', status: false },
			{ text: 'Morning', status: false },
			{ text: 'moved from Mon', status: true },
			{ text: 'week 1', status: false },
			{ text: 'about 60 min', status: false }
		]);
		expect(when(planned({ status: 'moved', movedFrom: null }))).toBe(
			'Sunday · moved · five exercises · about 50 min'
		);
	});

	it('a skipped session says its day and skipped, and nothing else', () => {
		const skipped = planned({ status: 'skipped', date: '2026-11-12', timeOfDay: 'morning' });
		expect(sessionWhen(skipped, at())).toEqual([
			{ text: 'Thursday 12 November', status: false },
			{ text: 'skipped', status: true }
		]);
	});

	it('a done session says how long its workout took, or done when that is not known', () => {
		const done = planned({ status: 'completed', date: '2026-11-18' });
		expect(when(done, at({ seconds: 3480 }))).toBe('Today · done in 58 min');
		expect(when({ ...done, date: '2026-11-17' }, at({ seconds: 5310 }))).toBe(
			'Tuesday · done in 1 h 29 min'
		);
		expect(when({ ...done, timeOfDay: 'evening' }, at({ seconds: 3480 }))).toBe(
			'Today · Evening · done in 58 min'
		);
		expect(sessionWhen(done, at())).toEqual([
			{ text: 'Today', status: false },
			{ text: 'done', status: true }
		]);
	});
});

describe('exerciseWords', () => {
	const kg: ExerciseWordsOptions = { unit: 'kg', oneRepMaxKg: null, baseline: false };
	const lb: ExerciseWordsOptions = { ...kg, unit: 'lb' };
	const words = (sets: SetPrescription[], options = kg) =>
		exerciseWords({ sets, instructions: null, notes: null }, options);

	it('an absolute load reads in the owner’s unit, to their plates', () => {
		const bench = [set({ sets: 4, loadKind: 'absolute', loadValue: 72.5, loadUnit: 'kg' })];
		expect(words(bench)).toMatchObject({
			line: { sets: '4 × 5', load: '72.5 kg', loadQuiet: false },
			summary: '4 sets of 5 at 72.5 kg, RPE 7'
		});
		// 72.5 kg in pounds, to the nearest 5 lb.
		expect(words(bench, lb).line.load).toBe('160 lb');
		expect(words(bench, lb).summary).toBe('4 sets of 5 at 160 lb, RPE 7');
	});

	it('a fraction of a known 1RM reads as its load; with no 1RM yet, as its fraction', () => {
		const ofMeasured = set({
			loadKind: 'percent_1rm',
			loadValue: 0.7,
			loadBasis: 'measured',
			reference1rm: 100,
			reference1rmUnit: 'kg'
		});
		expect(words([ofMeasured]).line).toEqual({ sets: '3 × 5', load: '70 kg', loadQuiet: false });
		expect(words([ofMeasured], lb).line.load).toBe('155 lb');
		const unknown = set({ loadKind: 'percent_1rm', loadValue: 0.725, loadBasis: 'estimated' });
		expect(words([unknown]).line.load).toBe('72.5%');
		expect(words([unknown]).summary).toBe('3 sets of 5, RPE 7');
	});

	it('a load from the week-1 estimate reads as a load once there is one, else as its fraction', () => {
		const backOff = [set({ loadKind: 'from_e1rm', loadValue: 0.72 })];
		expect(words(backOff).line.load).toBe('72%');
		// 72 % of 140 kg is 100.8 kg, to the nearest 2.5 kg.
		expect(words(backOff, { ...kg, oneRepMaxKg: 140 })).toMatchObject({
			line: { load: '100 kg' },
			summary: '3 sets of 5 at 100 kg, RPE 7'
		});
	});

	it('a load set by feel reads as its RPE; with no RPE, the column is empty', () => {
		expect(words([set({ targetRpe: 8 })]).line).toEqual({
			sets: '3 × 5',
			load: 'RPE 8',
			loadQuiet: false
		});
		const bodyweight = set({ loadKind: 'absolute', loadValue: null, targetRpe: null });
		expect(words([bodyweight]).line.load).toBeNull();
	});

	it('in a baseline week a load not yet known is found, quietly; a known one still reads', () => {
		const baseline = { ...kg, baseline: true };
		expect(words([set({ role: 'top', sets: 1 })], baseline).line).toEqual({
			sets: '1 × 5',
			load: 'find it',
			loadQuiet: true
		});
		expect(words([set({ loadKind: 'from_e1rm', loadValue: 0.72 })], baseline).line.load).toBe(
			'find it'
		);
		const bench = set({
			loadKind: 'percent_1rm',
			loadValue: 0.7,
			loadBasis: 'measured',
			reference1rm: 100,
			reference1rmUnit: 'kg'
		});
		expect(words([bench], baseline).line.load).toBe('70 kg');
	});

	it('in a baseline week a timed or distance set has no load to find, so it reads its RPE', () => {
		const baseline = { ...kg, baseline: true };
		const plank = set({ repsMin: null, repsMax: null, seconds: 45, targetRpe: 7 });
		expect(words([plank], baseline).line).toEqual({
			sets: '3 × 0:45',
			load: 'RPE 7',
			loadQuiet: false
		});
		const carry = set({ sets: 2, repsMin: null, repsMax: null, metres: 400, targetRpe: 6 });
		expect(words([carry], baseline).line).toEqual({
			sets: '2 × 400 m',
			load: 'RPE 6',
			loadQuiet: false
		});
		const unrated = set({ repsMin: null, repsMax: null, seconds: 45, targetRpe: null });
		expect(words([unrated], baseline).line.load).toBeNull();
	});

	it('another set with no load to show says its basis and rest, as the main set does', () => {
		const squat = exerciseWords(
			{
				instructions: null,
				notes: null,
				sets: [
					set({ role: 'working', sets: 1, restSeconds: null }),
					set({ role: 'back_off', sets: 2, loadKind: 'from_e1rm', loadValue: 0.72 })
				]
			},
			kg
		);
		expect(squat.detail).toEqual([
			'Back-off · 2 × 5 @ RPE 7 · 72 % of your week-1 estimate · Rest 2:00'
		]);
	});

	it('a tempo on another set ends its detail line, after its rest', () => {
		const squat = exerciseWords(
			{
				instructions: null,
				notes: null,
				sets: [
					set({ role: 'top', sets: 1, restSeconds: 180 }),
					set({ role: 'back_off', tempo: '3010' })
				]
			},
			kg
		);
		// Its line ends in its tempo, after its rest; the main set's own lines follow the others.
		expect(squat.detail[0]).toBe('Back-off · 3 × 5 @ RPE 7 · Rest 2:00 · Tempo 3010');
	});

	it('counts a held time, a distance and a range, one set or several', () => {
		const plank = set({ repsMin: null, repsMax: null, seconds: 45 });
		expect(words([plank])).toMatchObject({
			line: { sets: '3 × 0:45' },
			summary: '3 sets of 0:45, RPE 7'
		});
		const carry = set({ sets: 2, repsMin: null, repsMax: null, metres: 400, targetRpe: null });
		expect(words([carry])).toMatchObject({
			line: { sets: '2 × 400 m' },
			summary: '2 sets of 400 m'
		});
		const curl = set({ sets: 1, repsMin: 8, repsMax: 12, targetRpe: null });
		expect(words([curl])).toMatchObject({ line: { sets: '1 × 8–12' }, summary: '1 set of 8–12' });
	});

	it('shows the first working or top set; the others, its rest and the coach’s words are the detail', () => {
		const squat = exerciseWords(
			{
				instructions: 'Record weight, reps and RPE for every set.',
				notes: 'Belt on the top set.',
				sets: [
					set({ role: 'warm_up', sets: 2, targetRpe: null, restSeconds: 60 }),
					set({ role: 'top', sets: 1, restSeconds: 180, tempo: '3010' }),
					set({
						role: 'back_off',
						sets: 2,
						loadKind: 'percent_1rm',
						loadValue: 0.72,
						loadBasis: 'measured',
						reference1rm: 150,
						reference1rmUnit: 'kg'
					})
				]
			},
			kg
		);
		expect(squat).toEqual({
			line: { sets: '1 × 5', load: 'RPE 7', loadQuiet: false },
			summary: '1 set of 5, RPE 7',
			detail: [
				'Warm-up · 2 × 5 · Rest 1:00',
				// 72 % of 150 kg is 108 kg, to the nearest 2.5 kg.
				'Back-off · 2 × 5 @ RPE 7 · 107.5 kg · Rest 2:00',
				'Rest 3:00',
				'Tempo 3010',
				BASELINE_INSTRUCTION,
				'Record weight, reps and RPE for every set.',
				'Belt on the top set.'
			]
		});
		// No working or top set: the first is the row's.
		expect(words([set({ role: 'back_off', sets: 2 }), set({ role: 'warm_up' })]).line.sets).toBe(
			'2 × 5'
		);
	});

	it('the main set’s basis is in the detail, after the other sets', () => {
		const bench = exerciseWords(
			{
				instructions: null,
				notes: null,
				sets: [
					set({
						loadKind: 'percent_1rm',
						loadValue: 0.7,
						loadBasis: 'measured',
						reference1rm: 100,
						reference1rmUnit: 'kg',
						restSeconds: null
					})
				]
			},
			kg
		);
		expect(bench.detail).toEqual(['70 % of your measured 1RM']);
	});
});

describe('sessionRows', () => {
	const km = { baseline: false, distanceUnit: 'km' as const, zones: BANDS };

	it('a run of one part is its distance, time, pace and effort, each when it has one', () => {
		const long = run([
			segment({
				kind: 'long',
				distanceMetres: 8000,
				paceMinSecondsPerKm: 350,
				paceMaxSecondsPerKm: 370,
				hrZone: 2,
				targetRpe: 3
			})
		]);
		expect(sessionRows(long, km)).toEqual([
			{ label: 'Distance', value: '8 km', strong: false, detail: null },
			{ label: 'Pace', value: '5:50 to 6:10 per km', strong: false, detail: null },
			{ label: 'Effort', value: 'Zone 2 · 134–148 bpm · RPE 3', strong: false, detail: null }
		]);
		// In miles, with no heart rates told.
		expect(
			sessionRows(long, { ...km, distanceUnit: 'mi', zones: null }).map((r) => r.value)
		).toEqual(['4.97 mi', '9:23 to 9:55 per mi', 'Zone 2 · RPE 3']);
	});

	it('a run by time says its minutes, one pace as one, and its intensity with no effort set', () => {
		const easy = run(
			[segment({ durationSeconds: 1800, paceMinSecondsPerKm: 330, paceMaxSecondsPerKm: 330 })],
			{
				intensity: 'easy'
			}
		);
		expect(sessionRows(easy, km).map((r) => [r.label, r.value])).toEqual([
			['Time', '30 min'],
			['Pace', '5:30 per km'],
			['Effort', 'Easy']
		]);
		const both = run([segment({ kind: 'tempo', distanceMetres: 5000, durationSeconds: 1350 })]);
		expect(sessionRows(both, km).map((r) => [r.label, r.value])).toEqual([
			['Distance', '5 km'],
			['Time', '22:30'],
			['Effort', 'Hard']
		]);
	});

	it('a run in parts is a row per part, a repeat group as its repeats then Between, and its effort', () => {
		const repeat = { repeatGroup: 1, repeats: 6 };
		const intervals = run([
			segment({ kind: 'warm_up', durationSeconds: 600, targetRpe: 3 }),
			segment({
				kind: 'interval',
				...repeat,
				distanceMetres: 400,
				paceMinSecondsPerKm: 225,
				paceMaxSecondsPerKm: 240,
				hrZone: 4
			}),
			segment({ kind: 'recovery', ...repeat, distanceMetres: 200 }),
			segment({ kind: 'tempo', distanceMetres: 5000, durationSeconds: 1350 }),
			segment({ kind: 'cool_down', durationSeconds: 630 })
		]);
		expect(sessionRows(intervals, km)).toEqual([
			{ label: 'Warm-up', value: '10 min', strong: false, detail: 'RPE 3' },
			{
				label: 'Interval',
				value: '6 × 400 m',
				strong: true,
				detail: '3:45 to 4:00 per km · Zone 4 · 162–176 bpm'
			},
			{ label: 'Between', value: '200 m', strong: false, detail: null },
			{ label: 'Tempo', value: '5 km in 22:30', strong: false, detail: null },
			{ label: 'Cool-down', value: '10:30', strong: false, detail: null },
			{ label: 'Effort', value: 'Hard · RPE 8', strong: false, detail: null }
		]);
		// One part repeated is a repeat group too.
		const strides = run([
			segment({ kind: 'interval', repeatGroup: 1, repeats: 8, durationSeconds: 20 })
		]);
		expect(sessionRows(strides, km)[0]).toEqual({
			label: 'Interval',
			value: '8 × 0:20',
			strong: true,
			detail: null
		});
	});

	it('a class is its effort, then a row per metric', () => {
		expect(sessionRows(muayThai(), km)).toEqual([
			{ label: 'Effort', value: 'Hard · RPE 7', strong: false, detail: null },
			{ label: 'Rounds', value: '6', strong: false, detail: null },
			{ label: 'Round length', value: '3 min', strong: false, detail: null },
			{ label: 'Sparring', value: 'No', strong: false, detail: null }
		]);
		// The session's RPE when the class sets none.
		const open = muayThai({ targetRpe: 6, details: details({ targetRpe: null }) });
		expect(sessionRows(open, km)[0]!.value).toBe('Hard · RPE 6');
	});

	it('a strength session has none: its exercises are its rows', () => {
		expect(sessionRows(planned(), km)).toEqual([]);
	});

	it('a skipped session has one row, what it was, after its day', () => {
		const was = (session: RowsSession, baseline = false) =>
			sessionRows({ ...session, status: 'skipped' } as RowsSession, { ...km, baseline });
		expect(was(planned())).toEqual([
			{ label: 'It was', value: 'five exercises · about 50 min', strong: false, detail: null }
		]);
		expect(was(planned({ timeOfDay: 'morning', estMinutes: 60 }), true)[0]!.value).toBe(
			'Morning · week 1 · about 60 min'
		);
		expect(was(run([segment({ durationSeconds: 2400 })], { estMinutes: 40 }))[0]!.value).toBe(
			'about 40 min'
		);
		expect(was(muayThai())[0]!.value).toBe('Evening · 90 min');
	});
});

describe('paceWords', () => {
	it('says a pace range fastest first, one pace alone, or none', () => {
		const pace = (min: number | null, max: number | null) =>
			paceWords(segment({ paceMinSecondsPerKm: min, paceMaxSecondsPerKm: max }), 'km');
		expect(pace(350, 370)).toBe('5:50 to 6:10 per km');
		expect(pace(330, null)).toBe('5:30 per km');
		expect(pace(null, 330)).toBe('5:30 per km');
		expect(pace(null, null)).toBeNull();
	});
});

describe('changeWords', () => {
	it('names a run, a class or a session by its day, today’s or the weekday’s', () => {
		const longRun = { date: '2026-11-21', title: 'Long run', kind: 'run' } as const;
		expect(changeWords(longRun, TODAY)).toEqual({
			title: 'Change Saturday’s run',
			noun: 'run',
			moveTitle: 'Move the run to',
			skipTitle: 'Skip Saturday’s run',
			noDayLeft:
				'The other days have passed or are full. If you can’t run on Saturday, skip it instead.',
			askHref: '/coach?ask=Can%20we%20change%20Saturday%E2%80%99s%20Long%20run%3F'
		});
		const thai = {
			date: TODAY,
			title: 'Muay Thai class',
			kind: 'other',
			details: { kind: 'class' }
		} as const;
		expect(changeWords(thai, TODAY)).toMatchObject({
			title: 'Change today’s class',
			moveTitle: 'Move the class to',
			skipTitle: 'Skip today’s class'
		});
		const pads = { ...thai, title: 'Pad work', details: { kind: 'pad_work' } } as const;
		expect(changeWords(pads, TODAY)).toMatchObject({
			title: 'Change today’s session',
			noun: 'session'
		});
		const upper = { date: '2026-11-22', title: 'Upper body', kind: 'strength' } as const;
		expect(changeWords(upper, TODAY)).toMatchObject({
			title: 'Change Sunday’s session',
			moveTitle: 'Move the session to',
			skipTitle: 'Skip Sunday’s session'
		});
	});

	it('says what to do with no day left: a run you can’t run, anything else you can’t train', () => {
		const left = (session: Parameters<typeof changeWords>[0]) =>
			changeWords(session, TODAY).noDayLeft;
		const run = { date: TODAY, title: 'Easy run', kind: 'run' } as const;
		expect(left(run)).toBe(
			'The other days have passed or are full. If you can’t run today, skip it instead.'
		);
		const thai = { date: '2026-11-19', title: 'Muay Thai class', kind: 'other' } as const;
		expect(left({ ...thai, details: { kind: 'class' } })).toBe(
			'The other days have passed or are full. If you can’t train on Thursday, skip it instead.'
		);
		expect(left({ date: TODAY, title: 'Upper body', kind: 'strength' })).toBe(
			'The other days have passed or are full. If you can’t train today, skip it instead.'
		);
	});

	it('asks the coach in the owner’s words, encoded whole', () => {
		const odd = { date: TODAY, title: 'Hills & strides #2', kind: 'run' } as const;
		const { askHref } = changeWords(odd, TODAY);
		expect(askHref).toBe(
			'/coach?ask=Can%20we%20change%20today%E2%80%99s%20Hills%20%26%20strides%20%232%3F'
		);
		expect(new URL(askHref, 'https://coach.example.test').searchParams.get('ask')).toBe(
			'Can we change today’s Hills & strides #2?'
		);
	});
});

describe('sessionWeek', () => {
	/** Paper's plan: 14 weeks from Monday 2 November 2026, Base (2), Build (7) and Peak (5). */
	const PLAN: WeekProgram = {
		startsOn: '2026-11-02',
		firstPlannedDay: '2026-11-02',
		blocks: [{ endsOn: '2026-11-15' }, { endsOn: '2027-01-03' }, { endsOn: '2027-02-07' }]
	};
	const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
	const line = (title: string, status: SessionStatus = 'planned', estMinutes = 60) => ({
		lineage: title.toLowerCase().replace(/ /g, '-'),
		title,
		status,
		estMinutes
	});
	/** A planned week from `monday` in `blockName`: each day's sessions, Monday first. */
	const weekOf = (
		monday: IsoDate,
		blockName: string,
		...days: ReturnType<typeof line>[][]
	): SessionWeekSource => ({
		startsOn: monday,
		blockName,
		days: WEEKDAYS.map((weekday, i) => ({
			date: addDays(monday, i),
			weekday,
			sessions: days[i] ?? []
		}))
	});
	/** Paper's week 3 (11 · Desktop "Train"): six sessions, each's status by its place. */
	const paper = (status: (n: number) => SessionStatus) =>
		weekOf(
			'2026-11-16',
			'Build',
			[line('Lower body', status(0))],
			[line('Intervals', status(1))],
			[line('Full body', status(2))],
			[line('Muay Thai class', status(3), 90)],
			[],
			[line('Long run', status(4), 45)],
			[line('Upper body', status(5), 50)]
		);
	/** The first `n` done, the rest planned. */
	const done =
		(n: number) =>
		(i: number): SessionStatus =>
			i < n ? 'completed' : 'planned';
	const SATURDAY = '2026-11-21';
	/** The week's title and the line under it. */
	const said = (week: SessionWeekSource, today: IsoDate, plan = PLAN) => {
		const { title, status } = sessionWeek(plan, week, today);
		return [title, status];
	};

	it('says Paper’s week as Train does: its place, title, what is done, its lines and its arrows', () => {
		const week = paper(done(4));
		const view = sessionWeek(PLAN, week, SATURDAY);
		expect(view).toEqual({
			position: 'Week 3 of 14 · Build',
			title: 'This week',
			status: 'Four of six done',
			lines: weekLines(week.days, SATURDAY),
			previous: '/train?week=2',
			next: '/train?week=4'
		});
		expect(view.lines.map((l) => [l.day, l.title])).toEqual([
			['Mon', 'Lower body'],
			['Tue', 'Intervals'],
			['Wed', 'Full body'],
			['Thu', 'Muay Thai class'],
			['Fri', 'Rest'],
			['Today', 'Long run'],
			['Sun', 'Upper body']
		]);
	});

	it('says what is done in every state: none, some, all, a skip, last week, one, and still to start', () => {
		expect(said(paper(done(0)), '2026-11-16')).toEqual(['This week', 'Six sessions this week']);
		expect(said(paper(done(4)), SATURDAY)).toEqual(['This week', 'Four of six done']);
		expect(said(paper(done(6)), '2026-11-22')).toEqual(['This week', 'All six done']);
		// A skipped session counts among the week's sessions, never as done.
		const skipped = paper((i) => (i === 0 ? 'skipped' : done(3)(i)));
		expect(said(skipped, SATURDAY)).toEqual(['This week', 'Two of six done']);
		expect(said(paper(done(2)), '2026-11-25')).toEqual(['Last week', 'Two of six done']);
		expect(
			said(weekOf('2026-11-16', 'Build', [line('Lower body', 'completed')]), SATURDAY)
		).toEqual(['This week', 'Done']);
		expect(said(paper(done(0)), '2026-11-12')).toEqual(['Next week', 'Starts Monday 16 November']);
		// A program that starts later in its first week starts on its first planned day.
		const late = { ...PLAN, firstPlannedDay: '2026-11-04' };
		const first = weekOf('2026-11-02', 'Base', [], [], [line('Easy run')]);
		expect(said(first, '2026-10-30', late)).toEqual(['Next week', 'Starts Wednesday 4 November']);
	});

	it('has no way back from week 1, and none on from the program’s last week', () => {
		const first = weekOf('2026-11-02', 'Base', [line('Full body')]);
		expect(sessionWeek(PLAN, first, '2026-11-02')).toMatchObject({
			position: 'Week 1 of 14 · Base',
			title: 'This week',
			previous: null,
			next: '/train?week=2'
		});
		const last = weekOf('2027-02-01', 'Peak', [line('Test day')]);
		expect(sessionWeek(PLAN, last, '2027-02-01')).toMatchObject({
			position: 'Week 14 of 14 · Peak',
			previous: '/train?week=13',
			next: null
		});
	});

	it('says a week of another block by its number and that block’s name, from today', () => {
		const peak = weekOf('2027-01-04', 'Peak', [line('Heavy singles')]);
		expect(sessionWeek(PLAN, peak, SATURDAY)).toMatchObject({
			position: 'Week 10 of 14 · Peak',
			title: 'Week 10',
			status: 'Starts Monday 4 January',
			previous: '/train?week=9',
			next: '/train?week=11'
		});
		const base = weekOf('2026-11-09', 'Base', [line('Full body', 'completed')]);
		expect(sessionWeek(PLAN, base, SATURDAY)).toMatchObject({
			position: 'Week 2 of 14 · Base',
			title: 'Last week',
			status: 'Done'
		});
	});

	it('counts the program to its last block’s end, whichever block that is', () => {
		const outline = { ...PLAN, blocks: [{ endsOn: '2027-02-28' }, ...PLAN.blocks] };
		expect(sessionWeek(outline, paper(done(4)), SATURDAY)).toMatchObject({
			position: 'Week 3 of 17 · Build',
			next: '/train?week=4'
		});
	});
});
