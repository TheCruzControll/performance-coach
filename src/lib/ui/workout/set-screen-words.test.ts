import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../../tests/fixtures/workout-day';
import type { KitExercise, KitSet } from '#lib/domain/workout/types.ts';
import {
	blankLoadHint,
	dashesName,
	dashesOf,
	doneWord,
	EFFORT_CLEAR,
	EFFORT_ENDS,
	EFFORT_LEGEND,
	EFFORT_SCALE,
	EFFORT_SCALE_TEN,
	exerciseStateWords,
	fewerLabel,
	findWeightHint,
	FINISHED_WORDS,
	historyWords,
	HOLD_NAME,
	HOLD_REACHED,
	holdHint,
	holdReading,
	inSentence,
	lastSetWords,
	lastTimeWord,
	minutesLabel,
	notSavedLine,
	numberWord,
	numeralsOf,
	ofPlanned,
	openSetsLine,
	overviewWords,
	previousDetail,
	restButton,
	restHint,
	restNext,
	restTimeName,
	SAVED_HERE,
	setHint,
	setLabel,
	slotStateLine,
	targetWords,
	upperFirst,
	useLabel,
	weightText,
	type NumeralInput,
	type PreviousSet,
	type TargetInput
} from './set-screen-words.ts';

const reps = (
	weight: number | null,
	count: number | null,
	extra: Partial<NumeralInput['values']> = {}
): NumeralInput['values'] => ({
	reps: count,
	seconds: null,
	metres: null,
	weight,
	assistance: null,
	...extra
});

describe('setLabel (4.4)', () => {
	it('names the set among the working sets of its exercise', () => {
		expect(setLabel({ name: 'Back squat', label: null, kind: 'working', set: 2, of: 4 })).toBe(
			'Back squat · set 2 of 4'
		);
	});

	it('starts a superset member with its label', () => {
		expect(setLabel({ name: 'Pull-up', label: 'A1', kind: 'working', set: 1, of: 3 })).toBe(
			'A1 Pull-up · set 1 of 3'
		);
	});

	it('reads a warm-up and an extra set as such, with the label first in a superset', () => {
		expect(setLabel({ name: 'Back squat', label: null, kind: 'warm-up', set: 1, of: 4 })).toBe(
			'Back squat · warm-up'
		);
		expect(setLabel({ name: 'Pull-up', label: 'A1', kind: 'extra', set: 4, of: 3 })).toBe(
			'A1 Pull-up · extra set'
		);
	});

	it('counts the exercises on the first set of an exercise, its name being the heading', () => {
		expect(
			setLabel({
				name: 'Plank',
				label: 'A2',
				kind: 'working',
				set: 1,
				of: 3,
				first: { exercise: 2, exercises: 5 }
			})
		).toBe('Exercise 2 of 5 · set 1 of 3');
	});

	it('counts no plan for an exercise added to the session: set 3, never set 3 of 0', () => {
		expect(setLabel({ name: 'Dip', label: null, kind: 'working', set: 3, of: null })).toBe(
			'Dip · set 3'
		);
		expect(
			setLabel({
				name: 'Dip',
				label: null,
				kind: 'working',
				set: 1,
				of: null,
				first: { exercise: 6, exercises: 6 }
			})
		).toBe('Exercise 6 of 6 · set 1');
	});
});

describe('slotStateLine (4.4)', () => {
	it('says a swapped exercise instead of the planned one', () => {
		expect(slotStateLine('swapped', 'Leg press')).toBe(
			'Swapped for this session, instead of Leg press'
		);
	});

	it('says an exercise that will not be prescribed again, instead of the planned one', () => {
		expect(slotStateLine('wont_prescribe', 'Romanian deadlift')).toBe(
			"Won't be prescribed again, instead of Romanian deadlift"
		);
	});

	it('says an added exercise, and says nothing for a planned, skipped or stopped one', () => {
		expect(slotStateLine('added', 'Ignored')).toBe('Added');
		expect(slotStateLine('planned', 'Ignored')).toBeNull();
		expect(slotStateLine('skipped', 'Ignored')).toBeNull();
		expect(slotStateLine('stopped', 'Ignored')).toBeNull();
	});
});

describe('dashes (4.5)', () => {
	it('marks the first open set as the one at hand and the rest as to do', () => {
		expect(dashesOf(['done', 'open', 'open', 'open'])).toEqual(['done', 'now', 'todo', 'todo']);
	});

	it('keeps a skipped set skipped, and passes over it for the set at hand', () => {
		expect(dashesOf(['done', 'skipped', 'open'])).toEqual(['done', 'skipped', 'now']);
	});

	it('has no set at hand once every set is done, and none with no sets', () => {
		expect(dashesOf(['done', 'done'])).toEqual(['done', 'done']);
		expect(dashesOf([])).toEqual([]);
	});

	it('names the dashes in words, the button’s name', () => {
		expect(dashesName(['done', 'now', 'todo', 'todo'])).toBe(
			'Sets so far: 1 done, set 2 now, 2 to do'
		);
		expect(dashesName(['skipped', 'now', 'todo'])).toBe(
			'Sets so far: 1 skipped, set 2 now, 1 to do'
		);
		expect(dashesName(['done', 'done'])).toBe('Sets so far: 2 done');
		expect(dashesName(['now'])).toBe('Sets so far: set 1 now');
		expect(dashesName([])).toBe('Sets so far: none');
	});
});

describe('weightText (4.3)', () => {
	it('prints a weight to its increment’s decimals, never padded', () => {
		expect(weightText(102.5, 2.5)).toBe('102.5');
		expect(weightText(100, 2.5)).toBe('100');
		expect(weightText(45, 5)).toBe('45');
		expect(weightText(102.49999999999999, 2.5)).toBe('102.5');
	});
});

describe('numeralsOf (4.3)', () => {
	const weighted = (weight: number | null, count: number | null = 5, unit = 'kg' as const) =>
		numeralsOf({
			amount: 'reps',
			load: 'weight',
			unit,
			increment: 2.5,
			values: reps(weight, count)
		});

	it('shows a weighted set as its weight and its reps', () => {
		expect(weighted(100)).toEqual({
			xl: { value: '100', unit: 'kg' },
			m: { value: '× 5', unit: 'reps' }
		});
		expect(weighted(102.5)).toEqual({
			xl: { value: '102.5', unit: 'kg' },
			m: { value: '× 5', unit: 'reps' }
		});
	});

	it('shows a weight in pounds in pounds', () => {
		expect(
			numeralsOf({
				amount: 'reps',
				load: 'weight',
				unit: 'lb',
				increment: 5,
				values: reps(45, 8)
			})
		).toEqual({ xl: { value: '45', unit: 'lb' }, m: { value: '× 8', unit: 'reps' } });
	});

	it('shows a dash for a weight not yet known, zero or blank', () => {
		const dash = { value: '—', unit: 'kg', dash: true };
		expect(weighted(null).xl).toEqual(dash);
		expect(weighted(0).xl).toEqual(dash);
		expect(weighted(0).m).toEqual({ value: '× 5', unit: 'reps' });
	});

	it('shows an em dash for reps not yet known', () => {
		expect(weighted(100, null).m).toEqual({ value: '× —', unit: 'reps' });
	});

	it('shows a bodyweight set with nothing added as its reps, and Bodyweight', () => {
		expect(
			numeralsOf({ amount: 'reps', load: 'added', unit: 'kg', increment: 2.5, values: reps(0, 6) })
		).toEqual({ xl: { value: '6', unit: 'reps' }, m: { value: 'Bodyweight', unit: null } });
		expect(
			numeralsOf({
				amount: 'reps',
				load: 'added',
				unit: 'kg',
				increment: 2.5,
				values: reps(null, 6)
			}).m
		).toEqual({ value: 'Bodyweight', unit: null });
	});

	it('shows a bodyweight set with weight added as the added weight, and its reps', () => {
		expect(
			numeralsOf({ amount: 'reps', load: 'added', unit: 'kg', increment: 2.5, values: reps(10, 5) })
		).toEqual({ xl: { value: '+10', unit: 'kg' }, m: { value: '× 5', unit: 'reps' } });
	});

	it('shows an assisted set with no help as its reps, and No help', () => {
		const values = reps(null, 8, { assistance: 0 });
		expect(
			numeralsOf({ amount: 'reps', load: 'assistance', unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '8', unit: 'reps' }, m: { value: 'No help', unit: null } });
	});

	it('shows an assisted set with help as the help with a true minus, and its reps', () => {
		const values = reps(null, 8, { assistance: 20 });
		expect(
			numeralsOf({ amount: 'reps', load: 'assistance', unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '−20', unit: 'kg' }, m: { value: '× 8', unit: 'reps' } });
	});

	it('shows an unloaded set as its reps alone', () => {
		expect(
			numeralsOf({ amount: 'reps', load: null, unit: 'kg', increment: 2.5, values: reps(null, 12) })
		).toEqual({ xl: { value: '12', unit: 'reps' }, m: null });
	});

	it('shows a timed set as its duration, and Hold', () => {
		const values = reps(null, null, { seconds: 45 });
		expect(
			numeralsOf({ amount: 'seconds', load: null, unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '0:45', unit: null }, m: { value: 'Hold', unit: null } });
	});

	it('shows a timed set with an added weight as Hold with the weight', () => {
		const values = reps(10, null, { seconds: 45 });
		expect(
			numeralsOf({ amount: 'seconds', load: 'added', unit: 'kg', increment: 2.5, values })
		).toEqual({
			xl: { value: '0:45', unit: null },
			m: { value: 'Hold · +10 kg', unit: null }
		});
	});

	it('shows a distance with no load as its metres', () => {
		const values = reps(null, null, { metres: 400 });
		expect(
			numeralsOf({ amount: 'metres', load: null, unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '400', unit: 'm' }, m: null });
	});

	it('shows a distance with a load as the weight, and its metres', () => {
		const values = reps(24, null, { metres: 40 });
		expect(
			numeralsOf({ amount: 'metres', load: 'weight', unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '24', unit: 'kg' }, m: { value: '× 40', unit: 'm' } });
	});

	it('shows a dash for the weight of a distance with a load not yet known', () => {
		const values = reps(null, null, { metres: 40 });
		expect(
			numeralsOf({ amount: 'metres', load: 'weight', unit: 'kg', increment: 2.5, values })
		).toEqual({
			xl: { value: '—', unit: 'kg', dash: true },
			m: { value: '× 40', unit: 'm' }
		});
	});
});

describe('lastTimeWord (Q13)', () => {
	it('is Earlier today on the same day, Yesterday on the day before', () => {
		expect(lastTimeWord('2026-12-01', '2026-12-01')).toBe('Earlier today');
		expect(lastTimeWord('2026-11-30', '2026-12-01')).toBe('Yesterday');
	});

	it('is Last week for 6 to 13 days', () => {
		expect(lastTimeWord('2026-11-25', '2026-12-01')).toBe('Last week');
		expect(lastTimeWord('2026-11-18', '2026-12-01')).toBe('Last week');
	});

	it('is Last time from 14 days, and with no workout date', () => {
		expect(lastTimeWord('2026-11-17', '2026-12-01')).toBe('Last time');
		expect(lastTimeWord('2026-11-30', null)).toBe('Last time');
	});
});

describe('historyWords (13)', () => {
	it('says the previous session’s set with its day', () => {
		expect(
			historyWords({
				kind: 'previous',
				date: '2026-11-25',
				workoutDate: '2026-12-01',
				detail: '100 kg × 5'
			})
		).toBe('Last week 100 kg × 5');
	});

	it('says where a load came from when it came from this device', () => {
		expect(historyWords({ kind: 'source', from: 'top_set_today' })).toBe('From today’s top set');
		expect(historyWords({ kind: 'source', from: 'previous_set' })).toBe('Same as your last set');
		expect(historyWords({ kind: 'source', from: 'last_top_set' })).toBe('From its last top set');
	});

	it('says the last time is being checked, or that there is none', () => {
		expect(historyWords({ kind: 'checking' })).toBe('Checking last time…');
		expect(historyWords({ kind: 'none', blankWeight: false })).toBe('No earlier sets');
		expect(historyWords({ kind: 'none', blankWeight: true })).toBe(
			'No earlier sets. Tap the weight to set yours.'
		);
		expect(historyWords({ kind: 'device' })).toBe('No earlier sets on this device');
	});
});

describe('blankLoadHint (12)', () => {
	it('leaves bodyweight alone for an added weight above 0, and says nothing at 0', () => {
		expect(blankLoadHint('added', 10)).toBe('Leave it at nothing for bodyweight only');
		expect(blankLoadHint('added', 0)).toBeNull();
	});

	it('says No help at 0 of assistance, and Less help is harder with some', () => {
		expect(blankLoadHint('assistance', 0)).toBe('No help');
		expect(blankLoadHint('assistance', 20)).toBe('Less help is harder');
	});
});

describe('setHint (13)', () => {
	const none = { rpe: null, reps: null };

	it('says only that a warm-up does not count', () => {
		expect(
			setHint({ warmUp: true, estimated: true, target: { rpe: 8, reps: null }, history: 'x' })
		).toBe('Warm-ups don’t count toward records');
	});

	it('says the estimate first, then the effort, then the history, in that order', () => {
		expect(
			setHint({
				warmUp: false,
				estimated: true,
				target: { rpe: 8, reps: null },
				history: 'Last week 100 kg × 5'
			})
		).toBe('About right, from your estimated max · effort 8 · last week 100 kg × 5');
	});

	it('reads a working set with a target and a last time as Effort 8 · last week 100 kg × 5', () => {
		expect(
			setHint({
				warmUp: false,
				estimated: false,
				target: { rpe: 8, reps: null },
				history: 'Last week 100 kg × 5'
			})
		).toBe('Effort 8 · last week 100 kg × 5');
	});

	it('gives a range of reps in place of the effort, and keeps the history after it', () => {
		expect(
			setHint({
				warmUp: false,
				estimated: false,
				target: { rpe: 8, reps: { min: 6, max: 10 } },
				history: 'From today’s top set'
			})
		).toBe('6–10 reps · from today’s top set');
	});

	it('shows a half effort as it is', () => {
		expect(
			setHint({ warmUp: false, estimated: false, target: { rpe: 8.5, reps: null }, history: null })
		).toBe('Effort 8.5');
	});

	it('shows the history alone, capitalised, when nothing else applies', () => {
		expect(
			setHint({ warmUp: false, estimated: false, target: none, history: 'no earlier sets' })
		).toBe('No earlier sets');
	});

	it('is empty with no part to say', () => {
		expect(setHint({ warmUp: false, estimated: false, target: none, history: null })).toBe('');
	});
});

describe('findWeightHint (12, W5)', () => {
	it('asks for a weight that feels like the target, and says where to set it', () => {
		expect(findWeightHint(7)).toBe('Find a weight that feels like 7 of 10. Tap it to set it.');
	});
});

describe('previousDetail (13)', () => {
	const set = (
		weight: number | null,
		count: number | null,
		extra: Partial<PreviousSet> = {}
	): PreviousSet => ({
		reps: count,
		seconds: null,
		metres: null,
		weight,
		assistance: null,
		unit: 'kg',
		isWarmup: false,
		...extra
	});
	const weighted = { amount: 'reps', load: 'weight', increment: 2.5 } as const;

	it('says the working set at the same place, as the Next row says a target', () => {
		const sets = [set(60, 5, { isWarmup: true }), set(100, 5), set(85, 5), set(85, 4)];
		expect(previousDetail(sets, 1, weighted)).toBe('100 kg × 5');
		expect(previousDetail(sets, 3, weighted)).toBe('85 kg × 4');
	});

	it('says the last working set past the end of what was done', () => {
		expect(previousDetail([set(100, 5), set(102.5, 3)], 4, weighted)).toBe('102.5 kg × 3');
	});

	it('lists every working set of an exercise done with no load', () => {
		const bodyweight = { amount: 'reps', load: 'added', increment: 2.5 } as const;
		expect(previousDetail([set(null, 6), set(0, 6), set(null, 5)], 2, bodyweight)).toBe('6, 6, 5');
		const hold = { amount: 'seconds', load: null, increment: 2.5 } as const;
		const held = (s: number) => set(null, null, { seconds: s });
		expect(previousDetail([held(45), held(45), held(38)], 1, hold)).toBe('0:45, 0:45, 0:38');
	});

	it('says an added weight and an assistance with their signs', () => {
		const added = { amount: 'reps', load: 'added', increment: 2.5 } as const;
		expect(previousDetail([set(10, 5)], 1, added)).toBe('+10 kg × 5');
		const assisted = { amount: 'reps', load: 'assistance', increment: 2.5 } as const;
		expect(previousDetail([set(null, 8, { assistance: 20 })], 1, assisted)).toBe('−20 kg × 8');
	});

	it('is null with no working set', () => {
		expect(previousDetail([], 1, weighted)).toBeNull();
		expect(previousDetail([set(60, 5, { isWarmup: true })], 1, weighted)).toBeNull();
	});
});

describe('notSavedLine (12, W8)', () => {
	it('says the device is out of space, or that it could not save the set', () => {
		expect(notSavedLine('quota')).toBe('This device is out of space, so that set wasn’t saved.');
		expect(notSavedLine('other')).toBe('This device couldn’t save that set.');
	});
});

describe('numeralsOf: a timed set with a load (F1)', () => {
	it('shows a timed set with a weight as Hold with the weight, never Hold alone (F1)', () => {
		const values = reps(12, null, { seconds: 45 });
		expect(
			numeralsOf({ amount: 'seconds', load: 'weight', unit: 'kg', increment: 2.5, values })
		).toEqual({ xl: { value: '0:45', unit: null }, m: { value: 'Hold · 12 kg', unit: null } });
	});
});

describe('targetWords (6.3)', () => {
	it('says a weighted target as its weight, unit and reps', () => {
		expect(
			targetWords({
				amount: 'reps',
				load: 'weight',
				unit: 'kg',
				increment: 2.5,
				values: reps(102.5, 5)
			})
		).toBe('102.5 kg × 5');
	});

	it('says a target with no weight as its reps alone, and a bodyweight one with its added weight', () => {
		expect(
			targetWords({
				amount: 'reps',
				load: 'weight',
				unit: 'kg',
				increment: 2.5,
				values: reps(null, 5)
			})
		).toBe('× 5');
		expect(
			targetWords({ amount: 'reps', load: 'added', unit: 'kg', increment: 2.5, values: reps(0, 6) })
		).toBe('× 6');
		expect(
			targetWords({
				amount: 'reps',
				load: 'added',
				unit: 'kg',
				increment: 2.5,
				values: reps(10, 6)
			})
		).toBe('+10 kg × 6');
	});

	it('says a timed target as its duration and a distance as its metres', () => {
		expect(
			targetWords({
				amount: 'seconds',
				load: null,
				unit: 'kg',
				increment: 2.5,
				values: reps(null, null, { seconds: 45 })
			})
		).toBe('0:45');
		expect(
			targetWords({
				amount: 'metres',
				load: null,
				unit: 'kg',
				increment: 2.5,
				values: reps(null, null, { metres: 400 })
			})
		).toBe('400 m');
	});

	// F2: the Next row reads what the next set's own screen shows (numeralsOf's XL and M).
	it('says an assisted target with its help as the screen does: −20 kg × 8, and × 8 with none', () => {
		expect(
			targetWords({
				amount: 'reps',
				load: 'assistance',
				unit: 'kg',
				increment: 2.5,
				values: reps(null, 8, { assistance: 20 })
			})
		).toBe('−20 kg × 8');
		expect(
			targetWords({
				amount: 'reps',
				load: 'assistance',
				unit: 'kg',
				increment: 2.5,
				values: reps(null, 8, { assistance: 0 })
			})
		).toBe('× 8');
	});

	it('says a distance with a load as the screen does: 24 kg × 40 m', () => {
		expect(
			targetWords({
				amount: 'metres',
				load: 'weight',
				unit: 'kg',
				increment: 2.5,
				values: reps(24, null, { metres: 40 })
			})
		).toBe('24 kg × 40 m');
	});

	// F1: a timed set with a load keeps it, and F2: with an added weight, its plus sign. The Next
	// row also says how long to hold: on the resting screen the large numeral is the rest's time,
	// so the hold's 0:45 is said nowhere else (6.3 names the time for a timed set).
	it('says a timed target with a weight as its load and how long to hold: 12 kg × 0:45, and +10 kg × 0:45 added', () => {
		expect(
			targetWords({
				amount: 'seconds',
				load: 'weight',
				unit: 'kg',
				increment: 2.5,
				values: reps(12, null, { seconds: 45 })
			})
		).toBe('12 kg × 0:45');
		expect(
			targetWords({
				amount: 'seconds',
				load: 'added',
				unit: 'kg',
				increment: 2.5,
				values: reps(10, null, { seconds: 45 })
			})
		).toBe('+10 kg × 0:45');
	});
});

describe('the filled button (4.2) and the hold (8)', () => {
	it('is Done for a set, Try again for one not saved, and Start, then Stop, for a timed set', () => {
		const plain = { unsaved: false, timed: false, holding: false };
		expect(doneWord(plain)).toBe('Done');
		expect(doneWord({ ...plain, unsaved: true })).toBe('Try again');
		expect(doneWord({ ...plain, timed: true })).toBe('Start');
		expect(doneWord({ ...plain, timed: true, holding: true })).toBe('Stop');
		// A timed set this device could not save is written by Try again alone (W8).
		expect(doneWord({ unsaved: true, timed: true, holding: false })).toBe('Try again');
	});

	it('names the hold’s time Held, says Time at the target, and says what it is held against', () => {
		expect(HOLD_NAME).toBe('Held');
		expect(HOLD_REACHED).toBe('Time');
		expect(holdHint(45)).toBe('of 0:45');
		expect(holdHint(90)).toBe('of 1:30');
	});

	it('counts the hold up from 0:00 in whole seconds, the bar filling to the target', () => {
		const start = 1_000_000;
		expect(holdReading(start, 45, start)).toEqual({ time: '0:00', progress: 0, reached: false });
		// 28.9 seconds in: 0:28, never rounded up to a second not yet held.
		expect(holdReading(start, 45, start + 28_900)).toEqual({
			time: '0:28',
			progress: 28 / 45,
			reached: false
		});
		expect(holdReading(start, 45, start + 45_000)).toEqual({
			time: '0:45',
			progress: 1,
			reached: true
		});
	});

	it('keeps counting past the target with the bar full, and never reads below 0:00', () => {
		const start = 1_000_000;
		expect(holdReading(start, 45, start + 72_400)).toEqual({
			time: '1:12',
			progress: 1,
			reached: true
		});
		// A start this device's clock puts ahead of now (it was set back meanwhile).
		expect(holdReading(start, 45, start - 3_000)).toEqual({
			time: '0:00',
			progress: 0,
			reached: false
		});
	});
});

describe('the set’s sheets (5.1, 5.2)', () => {
	const input = (
		amount: TargetInput['amount'],
		load: TargetInput['load'],
		values: TargetInput['values']
	): TargetInput => ({ amount, load, unit: 'kg', increment: 2.5, values });

	it('says the numbers N1 keeps for the set, with no unit on the load', () => {
		expect(useLabel(input('reps', 'weight', reps(102.5, 5)))).toBe('Use 102.5 × 5');
		expect(useLabel(input('reps', null, reps(null, 6)))).toBe('Use 6');
		expect(useLabel(input('reps', 'added', reps(10, 5)))).toBe('Use +10 × 5');
		expect(useLabel(input('reps', 'assistance', reps(null, 8, { assistance: 20 })))).toBe(
			'Use −20 × 8'
		);
		expect(useLabel(input('metres', null, reps(null, null, { metres: 400 })))).toBe('Use 400 m');
		expect(useLabel(input('metres', 'weight', reps(24, null, { metres: 40 })))).toBe(
			'Use 24 × 40 m'
		);
	});

	it('leaves out an optional load left at nothing, and says a weight not set yet as its 0', () => {
		expect(useLabel(input('reps', 'added', reps(0, 5)))).toBe('Use 5');
		expect(useLabel(input('reps', 'assistance', reps(null, 8)))).toBe('Use 8');
		expect(useLabel(input('reps', 'weight', reps(null, 5)))).toBe('Use 0 × 5');
	});

	it('says a timed set’s button as Log, since it logs the time typed', () => {
		const hold = input('seconds', 'added', reps(null, null, { seconds: 40 }));
		expect(useLabel(hold, 'Log')).toBe('Log 0:40');
		expect(useLabel({ ...hold, values: { ...hold.values, weight: 10 } }, 'Log')).toBe(
			'Log +10 × 0:40'
		);
	});

	it('says N2’s button and the line under its stepper', () => {
		expect(fewerLabel(input('reps', 'weight', reps(100, 3)))).toBe('Log 100 × 3');
		expect(fewerLabel(input('reps', null, reps(null, 3)))).toBe('Log 3');
		expect(ofPlanned(5, input('reps', 'weight', reps(100, 3)))).toBe('Of 5 planned at 100 kg');
		expect(ofPlanned(8, input('reps', 'added', reps(10, 6)))).toBe('Of 8 planned at +10 kg');
		expect(ofPlanned(5, input('reps', null, reps(null, 3)))).toBe('Of 5 planned');
		expect(ofPlanned(5, input('reps', 'added', reps(0, 3)))).toBe('Of 5 planned');
		expect(ofPlanned(5, input('reps', 'weight', reps(null, 3)))).toBe('Of 5 planned');
	});
});

describe('the resting screen (6.3)', () => {
	it('gives the Next row no count for an added exercise, which has no plan', () => {
		expect(
			restNext({
				name: 'Plank',
				label: null,
				sameExercise: true,
				setNumber: 2,
				of: null,
				target: '0:45'
			})
		).toEqual({ value: '0:45', trailing: 'Set 2' });
	});

	it('gives the Next row the set at hand, with its set number, for the same exercise', () => {
		expect(
			restNext({
				name: 'Back squat',
				label: null,
				sameExercise: true,
				setNumber: 3,
				of: 4,
				target: '102.5 kg × 5'
			})
		).toEqual({ value: '102.5 kg × 5', trailing: 'Set 3 of 4' });
	});

	it('gives the Next row another exercise by name, with its superset label, and its target', () => {
		expect(
			restNext({
				name: 'Bench press',
				label: 'A2',
				sameExercise: false,
				setNumber: 1,
				of: 3,
				target: '70 kg × 8'
			})
		).toEqual({ value: 'A2 Bench press', trailing: '70 kg × 8' });
		expect(
			restNext({
				name: 'Bench press',
				label: null,
				sameExercise: false,
				setNumber: 1,
				of: 3,
				target: '70 kg × 8'
			}).value
		).toBe('Bench press');
	});

	it('hints the time by its phase', () => {
		expect(restHint('running')).toBe('Tap the time to add 30 seconds');
		expect(restHint('paused')).toBe('Paused. Tap the time to add 30 seconds');
		expect(restHint('over')).toBe('Time since it ended. Tap it to add 30 seconds');
	});

	it('says Start next set while the rest runs or is paused', () => {
		const next = { name: 'Back squat', sameExercise: true, setNumber: 3 };
		expect(restButton('running', next)).toBe('Start next set');
		expect(restButton('paused', next)).toBe('Start next set');
	});

	it('says Start set 3 once it is over for the same exercise, and the name for another', () => {
		expect(restButton('over', { name: 'Back squat', sameExercise: true, setNumber: 3 })).toBe(
			'Start set 3'
		);
		expect(restButton('over', { name: 'Bench press', sameExercise: false, setNumber: 1 })).toBe(
			'Start Bench press'
		);
	});

	it('names the time left, or the time since it ended', () => {
		expect(restTimeName({ phase: 'running', time: '2:14' })).toBe(
			'Rest left, 2:14. Add 30 seconds'
		);
		expect(restTimeName({ phase: 'paused', time: '1:20' })).toBe('Rest left, 1:20. Add 30 seconds');
		expect(restTimeName({ phase: 'over', time: '0:42' })).toBe(
			'Rest over 0:42 ago. Add 30 seconds'
		);
	});
});

describe('the effort scale (6.4)', () => {
	it('is whole numbers 6 to 10, under the legend and the two ends', () => {
		expect(EFFORT_SCALE).toEqual([6, 7, 8, 9, 10]);
		expect(EFFORT_LEGEND).toBe('How hard was that set?');
		expect(EFFORT_ENDS).toEqual(['Easy', 'All out']);
	});

	it('is 1 to 10 for a run and a class (v2/13, Q1), which can be left out', () => {
		expect(EFFORT_SCALE_TEN).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
		expect(EFFORT_CLEAR).toBe('Leave it out');
	});
});

describe('the last set’s count (9.1)', () => {
	it('says the sets when all are done', () => {
		expect(lastSetWords({ planned: 16, done: 16, skipped: 0, extra: 0 })).toBe(
			'Sixteen of sixteen sets.'
		);
	});

	it('says how many were skipped', () => {
		expect(lastSetWords({ planned: 16, done: 14, skipped: 2, extra: 0 })).toBe(
			'Fourteen of sixteen sets, two skipped.'
		);
	});

	it('says how many more than planned, with skips after', () => {
		expect(lastSetWords({ planned: 16, done: 17, skipped: 0, extra: 1 })).toBe(
			'Seventeen sets, one more than planned.'
		);
		expect(lastSetWords({ planned: 16, done: 15, skipped: 2, extra: 1 })).toBe(
			'Fifteen sets, one more than planned, two skipped.'
		);
	});

	it('spells numbers to twenty and writes larger ones in digits', () => {
		expect(numberWord(0)).toBe('zero');
		expect(numberWord(1)).toBe('one');
		expect(numberWord(16)).toBe('sixteen');
		expect(numberWord(20)).toBe('twenty');
		expect(numberWord(21)).toBe('21');
		expect(lastSetWords({ planned: 21, done: 21, skipped: 0, extra: 0 })).toBe('21 of 21 sets.');
	});
});

describe('an exercise with no set at hand (12)', () => {
	it('says it ended, and how many of its sets were done', () => {
		expect(exerciseStateWords({ state: 'skipped', done: 0, planned: 3 })).toEqual({
			title: 'Skipped',
			count: '0 of 3 sets done.'
		});
		expect(exerciseStateWords({ state: 'stopped', done: 2, planned: 4 })).toEqual({
			title: 'Stopped',
			count: '2 of 4 sets done.'
		});
	});

	it('says every set is done, in one line', () => {
		expect(exerciseStateWords({ state: 'planned', done: 4, planned: 4 })).toEqual({
			title: 'All 4 sets done',
			count: null
		});
		expect(exerciseStateWords({ state: 'swapped', done: 1, planned: 1 }).title).toBe(
			'All 1 set done'
		);
	});
});

describe('Done and Finished (9.2, 9.3)', () => {
	it('says how many planned sets Finish leaves open, keeping today’s words', () => {
		expect(openSetsLine(3)).toBe('3 planned sets are still open. Finishing leaves them not done.');
		expect(openSetsLine(1)).toBe('1 planned set is still open. Finishing leaves it not done.');
	});

	it('offers the minutes as a button’s words', () => {
		expect(minutesLabel(55)).toBe('Use 55 min');
	});

	it('says where a finished workout is, as E10 draws it, with "device"', () => {
		expect(SAVED_HERE).toBe('saved on this device');
		expect(FINISHED_WORDS).toEqual({
			syncing: 'It’s on its way to your history.',
			offline: 'It’ll reach your history when you’re back online.',
			attention: 'A change needs a look before it syncs.',
			notSaved: 'This device couldn’t save the finish.',
			changeNotSaved: 'This device couldn’t save a change.'
		});
	});
});

describe('overviewWords (10, Before you start)', () => {
	const { strength } = workoutDayKits({ date: '2026-11-06' });
	const set = (over: Partial<KitSet>): KitSet => ({
		...strength.exercises[1]!.sets[0]!,
		repsMin: 5,
		repsMax: 5,
		targetRpe: null,
		line: '3 × 5',
		...over
	});
	const exercise = (position: number, sets: KitSet[], over: Partial<KitExercise> = {}) => ({
		...strength.exercises[1]!,
		position,
		sets,
		...over
	});

	it('says the fixture’s session: a baseline top set to find, a pair, a hold', () => {
		expect(overviewWords({ ...strength, estMinutes: 60 })).toEqual({
			subline: 'Five exercises · about 60 min',
			rows: [
				{ label: null, name: 'Back squat', sets: '1 × 5', load: 'find it', quiet: true },
				{ label: null, name: 'Leg press', sets: '3 × 10', load: '', quiet: false },
				{ label: null, name: 'Romanian deadlift', sets: '3 × 8', load: '', quiet: false },
				{ label: 'A1', name: 'Pull-up', sets: '3 × 6–10', load: '', quiet: false },
				{ label: 'A2', name: 'Plank', sets: '3 × 0:45', load: '', quiet: false }
			]
		});
	});

	it('leaves the minutes out when the kit carries none, as a kit saved before it had them', () => {
		expect(overviewWords(strength).subline).toBe('Five exercises');
		expect(overviewWords({ ...strength, estMinutes: 0 }).subline).toBe('Five exercises');
	});

	it('counts in words to twenty, in digits above, and one exercise is singular', () => {
		const lines = (n: number) =>
			overviewWords({
				estMinutes: 45,
				exercises: Array.from({ length: n }, (_, i) => exercise(i + 1, [set({})]))
			}).subline;
		expect(lines(1)).toBe('One exercise · about 45 min');
		expect(lines(12)).toBe('Twelve exercises · about 45 min');
		expect(lines(21)).toBe('21 exercises · about 45 min');
	});

	it('says the prescribed weight in the kit’s unit, and the sets like the first working one', () => {
		const heavy = set({
			role: 'working',
			line: '3 × 5',
			prescribedWeight: { value: 72.5, unit: 'kg', basis: 'absolute' }
		});
		const lighter = set({
			...heavy,
			line: '2 × 5',
			prescribedWeight: { value: 60, unit: 'kg', basis: 'absolute' }
		});
		const lb = set({
			...heavy,
			prescribedWeight: { value: 1234.5, unit: 'lb', basis: 'absolute' }
		});
		const rows = overviewWords({
			exercises: [exercise(1, [heavy, heavy, heavy, lighter, lighter]), exercise(2, [lb, lb, lb])]
		}).rows;
		expect(rows.map((r) => [r.sets, r.load, r.quiet])).toEqual([
			['3 × 5', '72.5 kg', false],
			['3 × 5', '1,234.5 lb', false]
		]);
	});

	it('takes the first working or top set over a warm-up, else the first', () => {
		const warm = set({ role: 'warm_up', line: '2 × 8', repsMin: 8, repsMax: 8 });
		const work = set({ role: 'working', line: '4 × 5', repsMin: 5, repsMax: 5 });
		const rows = overviewWords({
			exercises: [exercise(1, [warm, warm, work, work, work, work]), exercise(2, [warm, warm])]
		}).rows;
		expect(rows.map((r) => r.sets)).toEqual(['4 × 5', '2 × 8']);
	});

	it('says a distance, a range, and a baseline set by its instruction, quiet', () => {
		const rows = overviewWords({
			exercises: [
				exercise(1, [
					set({ repsMin: null, repsMax: null, metres: 400, line: '2 × 400 m' }),
					set({ repsMin: null, repsMax: null, metres: 400, line: '2 × 400 m' })
				]),
				exercise(2, [set({ repsMin: 8, repsMax: 12 })]),
				exercise(3, [set({ role: 'top', instruction: 'Record it' })]),
				exercise(4, [
					set({ role: 'top', seconds: 30, repsMin: null, repsMax: null, instruction: 'Record it' })
				])
			]
		}).rows;
		expect(rows.map((r) => [r.sets, r.load, r.quiet])).toEqual([
			['2 × 400 m', '', false],
			['1 × 8–12', '', false],
			['1 × 5', 'find it', true],
			['1 × 0:30', '', false]
		]);
	});

	it('keeps an exercise with no sets as a bare row, so the overview never fails a start', () => {
		expect(overviewWords({ exercises: [exercise(1, [])] }).rows).toEqual([
			{ label: null, name: 'Leg press', sets: '', load: '', quiet: false }
		]);
	});

	it('labels each member of a superset in order, A1 A2 then B1 B2', () => {
		const rows = overviewWords({
			exercises: [
				exercise(1, [set({})], { superset: 1 }),
				exercise(2, [set({})], { superset: 1 }),
				exercise(3, [set({})], { superset: null }),
				exercise(4, [set({})], { superset: 2 }),
				exercise(5, [set({})], { superset: 2 })
			]
		}).rows;
		expect(rows.map((r) => r.label)).toEqual(['A1', 'A2', null, 'B1', 'B2']);
	});
});

describe('a name inside a sentence (v2/11b: moved from finish.ts)', () => {
	it('lowers a capital before a lower-case letter, and keeps initialisms and proper names', () => {
		expect(inSentence('Back squat')).toBe('back squat');
		expect(inSentence('Lower body & pull')).toBe('lower body & pull');
		expect(inSentence('Full body')).toBe('full body');
		expect(inSentence('RDL')).toBe('RDL');
		expect(inSentence('Romanian deadlift')).toBe('Romanian deadlift');
		expect(inSentence('Bulgarian split squat')).toBe('Bulgarian split squat');
		// A session's title: Muay Thai keeps its capitals, 'A note on Muay Thai' and 'Leave Muay Thai?'.
		expect(inSentence('Muay Thai')).toBe('Muay Thai');
		expect(inSentence('Muay Thai pad work')).toBe('Muay Thai pad work');
		expect(inSentence('Pad work')).toBe('pad work');
		expect(inSentence('SkiErg')).toBe('SkiErg');
		expect(inSentence('')).toBe('');
	});

	it('capitalises the first letter of a sentence', () => {
		expect(upperFirst('sixteen sets')).toBe('Sixteen sets');
		expect(upperFirst('')).toBe('');
	});
});
