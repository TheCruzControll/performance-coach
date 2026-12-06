import { describe, expect, it } from 'vitest';
import { cleanFloat } from '#lib/domain/units.ts';
import {
	adjustFields,
	adjustRows,
	adjustTitle,
	defaultRow,
	draftFrom,
	draftOrigin,
	leadField,
	saveLabel,
	storedValues,
	type AdjustField
} from './adjust-fields';
import type { AdjustSegment, AdjustSet, AdjustValues } from './session-words';

const set = (over: Partial<AdjustSet> = {}): AdjustSet => ({
	position: 1,
	label: 'Working sets · 4 × 5',
	sets: 4,
	repsMin: 5,
	repsMax: 5,
	targetRpe: 8,
	load: { value: 72.5, unit: 'kg' },
	restSeconds: 180,
	...over
});

const segment = (over: Partial<AdjustSegment> = {}): AdjustSegment => ({
	position: 1,
	label: 'Easy 8 km',
	distanceMetres: 8000,
	durationSeconds: null,
	paceMinSecondsPerKm: 350,
	paceMaxSecondsPerKm: 370,
	targetRpe: 3,
	repeats: null,
	...over
});

const strength = (sets: AdjustSet[]): AdjustValues => ({
	kind: 'strength',
	exercises: { bench: sets }
});
const run = (segments: AdjustSegment[], paceUnit: 'km' | 'mi' = 'km'): AdjustValues => ({
	kind: 'run',
	paceUnit,
	segments
});
const other: AdjustValues = { kind: 'other', durationMinutes: 90, targetRpe: 7 };

/** Each field's row as the sheet draws it: its title and its value's words. */
const rowsOf = (fields: readonly AdjustField[], values: Record<string, number>) =>
	fields.map((f) => [f.title, f.words(values[f.key]!)]);

describe('adjustFields', () => {
	it('lists a strength set as Weight, Sets, Reps, Effort and Rest, each in its row’s words', () => {
		const values = strength([set()]);
		const fields = adjustFields(values, set());
		expect(rowsOf(fields, storedValues(values, set(), fields))).toEqual([
			['Weight', '72.5 kg'],
			['Sets', '4'],
			['Reps', '5'],
			['Effort', 'RPE 8'],
			['Rest', '3 min']
		]);
		// The steppers keep today's names for assistive tech, and their units.
		expect(fields.map((f) => [f.label, f.unit?.(4) ?? null])).toEqual([
			['Load', 'kg'],
			['Sets', 'sets'],
			['Reps', 'reps'],
			['Target RPE', null],
			['Rest', null]
		]);
		expect(fields[1]!.unit?.(1)).toBe('set');
		expect(fields[2]!.unit?.(1)).toBe('rep');
		// Reps held equal post both ends.
		expect(fields[2]!.keys).toEqual(['repsMin', 'repsMax']);
	});

	it('says a relative load as a share of 1RM, a range as at least and at most, and rest as a clock', () => {
		const values = strength([
			set({
				load: { value: 0.75, unit: '%' },
				repsMin: 8,
				repsMax: 12,
				restSeconds: 90
			})
		]);
		const row = adjustRows(values, 'bench')[0];
		const fields = adjustFields(values, row);
		expect(rowsOf(fields, storedValues(values, row, fields))).toEqual([
			['Weight', '75% of 1RM'],
			['Sets', '4'],
			['Reps, at least', '8'],
			['Reps, at most', '12'],
			['Effort', 'RPE 8'],
			['Rest', '1:30']
		]);
		expect(fields[0]!.format?.(0.75)).toBe('75');
		expect(fields[0]!.parse?.('80')).toBe(0.8);
		expect(fields[0]!.unit?.(0.75)).toBe('% of 1RM');
	});

	it('gives only the values a set has a field: no load, RPE or rest, no reps for a held set', () => {
		const values = strength([
			set({ load: null, targetRpe: null, restSeconds: null, repsMin: null, repsMax: null })
		]);
		expect(adjustFields(values, set({ load: null })).map((f) => f.title)).toEqual([
			'Sets',
			'Reps',
			'Effort',
			'Rest'
		]);
		const bare = set({ load: null, targetRpe: null, restSeconds: null, repsMin: null });
		expect(adjustFields(values, bare).map((f) => f.title)).toEqual(['Sets']);
	});

	it('lists a run segment as Repeats, Distance, Time, Fastest and Slowest pace, and Effort', () => {
		const row = segment({ repeats: 6, distanceMetres: 400, durationSeconds: 90 });
		const values = run([row]);
		const fields = adjustFields(values, row);
		expect(rowsOf(fields, storedValues(values, row, fields))).toEqual([
			['Repeats', '6'],
			['Distance', '400 m'],
			['Time', '1:30'],
			['Fastest pace', '5:50 per km'],
			['Slowest pace', '6:10 per km'],
			['Effort', 'RPE 3']
		]);
		expect(fields.map((f) => [f.label, f.unit?.(6) ?? null])).toEqual([
			['Repeats', 'times'],
			['Distance', 'm'],
			['Duration', null],
			['Pace, fastest', '/km'],
			['Pace, slowest', '/km'],
			['Target RPE', null]
		]);
		expect(fields.map((f) => f.question)).toEqual([
			'How many times instead',
			'How far instead',
			'How long instead',
			'How fast instead',
			'How fast instead',
			'How hard instead'
		]);
		// Whole minutes and a kilometre or more read as the page reads them.
		expect(fields[1]!.words(8000)).toBe('8 km');
		expect(fields[2]!.words(600)).toBe('10 min');
	});

	it('shows and reads paces in the owner’s unit, keeping them per km', () => {
		const row = segment();
		const fields = adjustFields(run([row], 'mi'), row);
		const fastest = fields.find((f) => f.key === 'paceMinSecondsPerKm')!;
		expect(fastest.words(350)).toBe('9:23 per mi');
		expect(fastest.unit?.(350)).toBe('/mi');
		expect(fastest.parse?.('9:23')).toBe(350);
		expect(fields.find((f) => f.key === 'distanceMetres')!.words(8000)).toBe('4.97 mi');
	});

	it('steps both paces by 1 s, and Page Up and Page Down by 15 s', () => {
		const row = segment();
		const paces = adjustFields(run([row]), row).filter((f) => f.key.startsWith('pace'));
		expect(paces.map((f) => [f.title, f.step, f.bigStep])).toEqual([
			['Fastest pace', 1, 15],
			['Slowest pace', 1, 15]
		]);
	});

	it('lists a class as Length and Effort, or Length alone with no RPE set', () => {
		const fields = adjustFields(other, undefined);
		expect(rowsOf(fields, storedValues(other, undefined, fields))).toEqual([
			['Length', '90 min'],
			['Effort', 'RPE 7']
		]);
		expect(fields.map((f) => [f.label, f.question])).toEqual([
			['Duration', 'How long instead'],
			['Target RPE', 'How hard instead']
		]);
		const noRpe: AdjustValues = { ...other, targetRpe: null };
		expect(adjustFields(noRpe, undefined).map((f) => f.title)).toEqual(['Length']);
	});

	it('names every field of a row by a key no other field of it has', () => {
		const cases: [AdjustValues, AdjustSet | AdjustSegment | undefined][] = [
			[strength([set()]), set()],
			[strength([set({ repsMax: 8 })]), set({ repsMax: 8 })],
			[run([segment()]), segment({ repeats: 4, durationSeconds: 60 })],
			[other, undefined]
		];
		for (const [values, row] of cases) {
			const keys = adjustFields(values, row).map((f) => f.key);
			expect(new Set(keys).size).toBe(keys.length);
		}
	});
});

describe('the field that leads', () => {
	it('is Weight for a loaded set, else Sets', () => {
		const loaded = strength([set()]);
		expect(leadField(loaded, adjustFields(loaded, set()))?.title).toBe('Weight');
		const bodyweight = strength([set({ load: null })]);
		expect(leadField(bodyweight, adjustFields(bodyweight, set({ load: null })))?.title).toBe(
			'Sets'
		);
	});

	it('is a run’s Distance, else its Time, else its Repeats', () => {
		const lead = (row: AdjustSegment) => leadField(run([row]), adjustFields(run([row]), row));
		expect(lead(segment({ repeats: 6, distanceMetres: 400 }))?.title).toBe('Distance');
		expect(lead(segment({ distanceMetres: null, durationSeconds: 600 }))?.title).toBe('Time');
		expect(lead(segment({ repeats: 6, distanceMetres: null }))?.title).toBe('Repeats');
		expect(lead(segment({ distanceMetres: null, repeats: null }))?.title).toBe('Fastest pace');
	});

	it('is a class’s Length', () => {
		expect(leadField(other, adjustFields(other, undefined))?.title).toBe('Length');
	});
});

describe('the rows Adjust picks from', () => {
	it('are the exercise’s prescriptions, a run’s segments, or none for a class', () => {
		const sets = [set(), set({ position: 2 })];
		expect(adjustRows(strength(sets), 'bench')).toEqual(sets);
		expect(adjustRows(strength(sets), 'another')).toEqual([]);
		expect(adjustRows(run([segment()]), undefined)).toEqual([segment()]);
		expect(adjustRows(other, undefined)).toEqual([]);
	});

	it('start on a run’s first repeated segment, else the first row', () => {
		const warmUp = segment({ position: 1, distanceMetres: null, durationSeconds: 600 });
		const reps = segment({ position: 2, repeats: 6, distanceMetres: 400 });
		expect(defaultRow([warmUp, reps])).toBe(reps);
		expect(defaultRow([warmUp])).toBe(warmUp);
		expect(defaultRow([])).toBeUndefined();
	});
});

describe('storedValues', () => {
	it('gives each field’s payload keys their stored number, and nothing for a value not set', () => {
		const values = strength([set()]);
		const fields = adjustFields(values, set());
		expect(storedValues(values, set(), fields)).toEqual({
			loadValue: 72.5,
			sets: 4,
			repsMin: 5,
			repsMax: 5,
			targetRpe: 8,
			restSeconds: 180
		});
		// A field is never posted as 0 for a value the row does not have.
		const bare = set({ load: null, targetRpe: null, restSeconds: null });
		expect(storedValues(values, bare, adjustFields(values, bare))).toEqual({
			sets: 4,
			repsMin: 5,
			repsMax: 5
		});
		expect(storedValues(other, undefined, adjustFields(other, undefined))).toEqual({
			durationMinutes: 90,
			targetRpe: 7
		});
	});
});

describe('the steps', () => {
	/**
	 * `value` is a whole number of `field`'s steps: its stepper shows it as stored, leaves it so when
	 * it is only looked at, and steps from it by one step.
	 */
	const onStep = (field: AdjustField, value: number) => {
		const steps = value / field.step;
		return Math.abs(steps - Math.round(steps)) < 1e-9;
	};
	const named = (fields: readonly AdjustField[], key: string) => fields.find((f) => f.key === key)!;
	const offStep = (field: AdjustField, values: readonly number[]) =>
		values.filter((value) => !onStep(field, value));

	it('hold every share of a 1RM the planner writes, 2.5 % apart, and every whole percent', () => {
		const row = set({ load: { value: 0.725, unit: '%' } });
		const load = named(adjustFields(strength([row]), row), 'loadValue');
		const planned = Array.from({ length: 29 }, (_, n) => cleanFloat((n + 12) * 0.025));
		const whole = Array.from({ length: 71 }, (_, n) => (n + 30) / 100);
		expect(offStep(load, [...planned, ...whole])).toEqual([]);
		// Shown and read back as stored: 72.5, never rounded to 73.
		expect(load.format?.(0.725)).toBe('72.5');
		expect(load.parse?.('72.5')).toBe(0.725);
	});

	it('hold every whole-second pace, shown and read back the same per km or per mile', () => {
		const seconds = Array.from({ length: 421 }, (_, n) => n + 180);
		for (const unit of ['km', 'mi'] as const) {
			const row = segment();
			const pace = named(adjustFields(run([row], unit), row), 'paceMinSecondsPerKm');
			expect(offStep(pace, seconds), unit).toEqual([]);
			expect(
				seconds.filter((s) => pace.parse?.(pace.format!(s)) !== s),
				unit
			).toEqual([]);
		}
		const row = segment();
		expect(named(adjustFields(run([row]), row), 'paceMinSecondsPerKm').format?.(347)).toBe('5:47');
	});

	it('hold a run’s time as the planner sets it, a deload’s 30 s cut too, and its distance', () => {
		const field = (key: string, over: Partial<AdjustSegment>) => {
			const row = segment({ distanceMetres: null, ...over });
			return named(adjustFields(run([row]), row), key);
		};
		for (const seconds of [600, 630, 1050, 1350, 1890, 3600]) {
			expect(
				onStep(field('durationSeconds', { durationSeconds: seconds }), seconds),
				`${seconds}`
			).toBe(true);
		}
		for (const seconds of [90, 120, 180, 450, 570]) {
			expect(
				onStep(field('durationSeconds', { durationSeconds: seconds }), seconds),
				`${seconds}`
			).toBe(true);
		}
		for (const metres of [200, 400, 800, 2000, 8000, 14_300]) {
			expect(onStep(field('distanceMetres', { distanceMetres: metres }), metres), `${metres}`).toBe(
				true
			);
		}
	});

	it('hold the rests, efforts, sets and reps the planner writes', () => {
		const rest = named(adjustFields(strength([set()]), set()), 'restSeconds');
		expect(offStep(rest, [0, 60, 75, 90, 120, 150, 180])).toEqual([]);
		const effort = named(adjustFields(strength([set()]), set()), 'targetRpe');
		expect(offStep(effort, [5, 6.5, 7, 7.5, 8, 9.5, 10])).toEqual([]);
		for (const key of ['sets', 'repsMin']) {
			expect(offStep(named(adjustFields(strength([set()]), set()), key), [1, 3, 5, 12])).toEqual(
				[]
			);
		}
	});
});

describe('draftOrigin', () => {
	const stored = { sets: 4, repsMin: 5, repsMax: 5 };

	it('is the same for the same values in new objects, so a reload that changes nothing keeps the steps', () => {
		expect(draftOrigin(2, { ...set() }, { ...stored })).toBe(draftOrigin(2, set(), stored));
	});

	it('changes with the version, the row or a value stored, and starts the draft from what is stored', () => {
		const origin = draftOrigin(2, set(), stored);
		expect(draftOrigin(3, set(), stored)).not.toBe(origin);
		expect(draftOrigin(2, set({ position: 2 }), stored)).not.toBe(origin);
		expect(draftOrigin(2, set(), { ...stored, sets: 3 })).not.toBe(origin);
		expect(draftOrigin(2, undefined, stored)).not.toBe(origin);
		const draft = draftFrom(origin);
		expect(draft).toEqual(stored);
		expect(draft).not.toBe(stored);
	});
});

describe('saveLabel', () => {
	const values = strength([set()]);
	const fields = adjustFields(values, set());
	const stored = storedValues(values, set(), fields);

	it('reads Save with nothing changed, and Save changes with more than one value', () => {
		expect(saveLabel(fields, stored, stored)).toBe('Save');
		expect(saveLabel(fields, { ...stored, sets: 3, targetRpe: 7 }, stored)).toBe('Save changes');
	});

	it('says the one value changed', () => {
		const one = (change: Record<string, number>) =>
			saveLabel(fields, { ...stored, ...change }, stored);
		expect(one({ loadValue: 75 })).toBe('Save 75 kg');
		expect(one({ sets: 3 })).toBe('Save 3 sets');
		expect(one({ sets: 1 })).toBe('Save 1 set');
		expect(one({ repsMin: 6, repsMax: 6 })).toBe('Save 6 reps');
		expect(one({ targetRpe: 8.5 })).toBe('Save RPE 8.5');
		expect(one({ restSeconds: 120 })).toBe('Save 2 min rest');
		const range = adjustFields(values, set({ repsMax: 8 }));
		const ranged = storedValues(values, set({ repsMax: 8 }), range);
		expect(saveLabel(range, { ...ranged, repsMax: 10 }, ranged)).toBe('Save at most 10 reps');
		expect(saveLabel(range, { ...ranged, repsMin: 6 }, ranged)).toBe('Save at least 6 reps');
	});

	it('says a run’s new distance or time as what to run, and anything else as what it saves', () => {
		const row = segment({ repeats: 6, durationSeconds: 600 });
		const ran = adjustFields(run([row]), row);
		const kept = storedValues(run([row]), row, ran);
		const one = (change: Record<string, number>) => saveLabel(ran, { ...kept, ...change }, kept);
		expect(one({ distanceMetres: 6000 })).toBe('Run 6 km instead');
		expect(one({ durationSeconds: 540 })).toBe('Run 9 min instead');
		expect(one({ repeats: 5 })).toBe('Save 5 times');
		expect(one({ paceMinSecondsPerKm: 345 })).toBe('Save 5:45 per km');
		expect(one({ targetRpe: 4 })).toBe('Save RPE 4');
		const length = adjustFields(other, undefined);
		const held = storedValues(other, undefined, length);
		expect(saveLabel(length, { ...held, durationMinutes: 60 }, held)).toBe('Save 60 min');
	});
});

describe('adjustTitle', () => {
	it('is the exercise’s name for strength, and the leading field’s question otherwise', () => {
		expect(adjustTitle(strength([set()]), 'Bench press')).toBe('Bench press');
		expect(adjustTitle(run([segment()]), 'Long run')).toBe('How far instead');
		const intervals = run([
			segment({ position: 1, distanceMetres: null, durationSeconds: 600 }),
			segment({ position: 2, repeats: 6, distanceMetres: 400 })
		]);
		expect(adjustTitle(intervals, 'Intervals')).toBe('How far instead');
		expect(
			adjustTitle(run([segment({ distanceMetres: null, durationSeconds: 1800 })]), 'Easy')
		).toBe('How long instead');
		expect(adjustTitle(other, 'Muay Thai class')).toBe('How long instead');
		expect(adjustTitle(run([]), 'Run')).toBe('Run');
	});
});
