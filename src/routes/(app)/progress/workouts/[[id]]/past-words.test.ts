/**
 * The words a past session and the History list are drawn from (past-words.ts): one literal case
 * per row of the spec's tables (v2/16: 4.2, 4.3, 5.2, 6.2 and 7.2), each clause of each sentence,
 * singular and plural, and the edges where a value is not known.
 */
import { describe, expect, it } from 'vitest';
import type { LoadedSet, WordedSet } from './past-words.ts';
import * as w from './past-words.ts';

describe('durationWords', () => {
	it.each([
		[0, '0 min'],
		[58 * 60, '58 min'],
		[59 * 60, '59 min'],
		[59.5 * 60, '1 h'],
		[60 * 60, '1 h'],
		[61 * 60, '1 h 01'],
		[62 * 60, '1 h 02'],
		[90 * 60, '1 h 30'],
		[125 * 60, '2 h 05'],
		[120 * 60, '2 h'],
		[3_117, '52 min']
	])('%i seconds read %s', (seconds, words) => {
		expect(w.durationWords(seconds)).toBe(words);
	});
});

// Wednesday 11 November 2026: this week began on Monday the 9th, the one before on the 2nd.
const TODAY = '2026-11-11';

describe('groupOf', () => {
	it.each([
		['2026-11-11', 'this-week', 'This week'],
		['2026-11-10', 'this-week', 'This week'],
		['2026-11-09', 'this-week', 'This week'],
		['2026-11-15', 'this-week', 'This week'],
		['2026-11-08', 'last-week', 'Last week'],
		['2026-11-02', 'last-week', 'Last week'],
		['2026-11-01', '2026-11', 'November'],
		['2026-10-31', '2026-10', 'October'],
		['2026-01-01', '2026-01', 'January'],
		['2025-12-31', '2025-12', 'December 2025'],
		['2025-10-04', '2025-10', 'October 2025']
	])('%s is in %s, labelled %s', (day, key, label) => {
		expect(w.groupOf(day, TODAY)).toEqual({ key, label });
	});

	it('starts the week on Monday, with a Sunday as today', () => {
		// Sunday 15 November: Monday the 9th is still this week, Sunday the 8th the week before.
		expect(w.groupOf('2026-11-09', '2026-11-15').key).toBe('this-week');
		expect(w.groupOf('2026-11-08', '2026-11-15').key).toBe('last-week');
		// Monday 16 November: the 15th is last week now, the 9th the week before that.
		expect(w.groupOf('2026-11-15', '2026-11-16').key).toBe('last-week');
		expect(w.groupOf('2026-11-09', '2026-11-16').key).toBe('last-week');
		expect(w.groupOf('2026-11-08', '2026-11-16').key).toBe('2026-11');
	});

	it('crosses a year: the first week of January looks back to December', () => {
		// Monday 4 January 2027: last week is 28 December to 3 January.
		expect(w.groupOf('2026-12-30', '2027-01-04')).toEqual({ key: 'last-week', label: 'Last week' });
		expect(w.groupOf('2026-12-27', '2027-01-04')).toEqual({
			key: '2026-12',
			label: 'December 2026'
		});
	});
});

describe('dayLead', () => {
	it('says Today for the day itself, in whichever group', () => {
		expect(w.dayLead(TODAY, TODAY, 'this-week')).toBe('Today');
	});
	it('says the short weekday in this week and last week', () => {
		expect(w.dayLead('2026-11-10', TODAY, 'this-week')).toBe('Tue');
		expect(w.dayLead('2026-11-04', TODAY, 'last-week')).toBe('Wed');
		expect(w.dayLead('2026-11-08', TODAY, 'last-week')).toBe('Sun');
	});
	it('says the short weekday and the date in a month group', () => {
		expect(w.dayLead('2026-11-01', TODAY, '2026-11')).toBe('Sun 1');
		expect(w.dayLead('2025-10-04', TODAY, '2025-10')).toBe('Sat 4');
		expect(w.dayLead('2025-10-13', TODAY, '2025-10')).toBe('Mon 13');
	});
});

const set = (fields: Partial<WordedSet & LoadedSet> = {}): WordedSet & LoadedSet => ({
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	isWarmup: false,
	isSkipped: false,
	...fields
});

describe('setsWords', () => {
	it('counts the working sets by their amount', () => {
		expect(w.setsWords([set(), set(), set(), set()], 'reps')).toBe('4 × 5');
		expect(w.setsWords([set()], 'reps')).toBe('1 × 5');
	});
	it('gives a range, least to most, when the sets differ', () => {
		expect(w.setsWords([set({ reps: 8 }), set({ reps: 5 })], 'reps')).toBe('2 × 5–8');
		expect(w.setsWords([set({ reps: 5 }), set({ reps: 4 }), set({ reps: 5 })], 'reps')).toBe(
			'3 × 4–5'
		);
	});
	it('says a time as a duration and a distance in metres', () => {
		const held = (seconds: number) => set({ reps: null, seconds });
		expect(w.setsWords([held(45), held(45)], 'time')).toBe('2 × 0:45');
		expect(w.setsWords([held(30), held(45)], 'time')).toBe('2 × 0:30–0:45');
		expect(w.setsWords([held(75)], 'time')).toBe('1 × 1:15');
		const carry = (metres: number) => set({ reps: null, metres });
		expect(w.setsWords([carry(400), carry(400)], 'distance')).toBe('2 × 400 m');
		expect(w.setsWords([carry(400), carry(800)], 'distance')).toBe('2 × 400–800 m');
	});
	it('leaves out warm-ups and skipped sets', () => {
		const sets = [set({ isWarmup: true, reps: 10 }), set({ reps: 5 }), set({ isSkipped: true })];
		expect(w.setsWords(sets, 'reps')).toBe('1 × 5');
	});
	it('says Not done when every set was skipped', () => {
		expect(w.setsWords([set({ isSkipped: true }), set({ isSkipped: true })], 'reps')).toBe(
			'Not done'
		);
		expect(w.setsWords([set({ isWarmup: true, isSkipped: true })], 'reps')).toBe('Not done');
	});
	it('says Warm-up only when only a warm-up was done, whatever else was skipped', () => {
		expect(w.setsWords([set({ isWarmup: true })], 'reps')).toBe('Warm-up only');
		expect(w.setsWords([set({ isWarmup: true }), set({ isSkipped: true })], 'reps')).toBe(
			'Warm-up only'
		);
	});
	it('counts the sets when none states its amount', () => {
		expect(w.setsWords([set({ reps: null }), set({ reps: null })], 'reps')).toBe('2 sets');
	});
});

describe('loadWords', () => {
	const external = { load: 'weight' } as const;
	const added = { load: 'added' } as const;
	const assisted = { load: 'assistance' } as const;

	it('gives the heaviest working set in its unit', () => {
		expect(w.loadWords([set({ weight: 100 }), set({ weight: 102.5 })], external)).toBe('102.5 kg');
		expect(w.loadWords([set({ weight: 100 })], external)).toBe('100 kg');
		expect(w.loadWords([set({ weight: 225, unit: 'lb' })], external)).toBe('225 lb');
	});
	it('does not count a warm-up or a skipped set', () => {
		const sets = [
			set({ weight: 140, isWarmup: true }),
			set({ weight: 100 }),
			set({ weight: 200, isSkipped: true })
		];
		expect(w.loadWords(sets, external)).toBe('100 kg');
	});
	it('compares loads across units by their weight', () => {
		const sets = [set({ weight: 100, unit: 'kg' }), set({ weight: 225, unit: 'lb' })];
		expect(w.loadWords(sets, external)).toBe('225 lb');
	});
	it('signs an added weight with a plus', () => {
		expect(w.loadWords([set({ weight: 10, reps: 6 }), set({ weight: 5 })], added)).toBe('+10 kg');
	});
	it('is empty for a bodyweight set with nothing added', () => {
		expect(w.loadWords([set({ weight: null, reps: 6 })], added)).toBe('');
		expect(w.loadWords([set({ weight: 0, reps: 6 })], added)).toBe('');
	});
	it('signs the least help of an assistance with a true minus', () => {
		const sets = [set({ weight: null, assistance: 30 }), set({ weight: null, assistance: 20 })];
		expect(w.loadWords(sets, assisted)).toBe('−20 kg');
	});
	it('is empty for an assisted set with no help, and an exercise with no load', () => {
		expect(w.loadWords([set({ weight: null, assistance: null })], assisted)).toBe('');
		expect(w.loadWords([set({ weight: null })], { load: null })).toBe('');
	});
	it('is empty when every set is skipped', () => {
		expect(w.loadWords([set({ isSkipped: true })], external)).toBe('');
	});
});

describe('whenWords', () => {
	const DAY = '2026-11-18';
	it('says a strength session’s day and length', () => {
		expect(w.whenWords(DAY, { kind: 'strength', seconds: 58 * 60 })).toBe(
			'Wednesday 18 November · 58 min'
		);
		expect(w.whenWords(DAY, { kind: 'strength', seconds: 3_900 })).toBe(
			'Wednesday 18 November · 1 h 05'
		);
	});
	it('says the day alone when no length is known', () => {
		expect(w.whenWords(DAY, { kind: 'strength', seconds: null })).toBe('Wednesday 18 November');
	});
	it('says a run’s distance in its time', () => {
		expect(w.whenWords('2026-11-17', { kind: 'run', distance: '7.3 km', seconds: 38 * 60 })).toBe(
			'Tuesday 17 November · 7.3 km in 38 min'
		);
	});
	it('says a run without a distance, or without a time, or neither', () => {
		expect(w.whenWords('2026-11-17', { kind: 'run', distance: null, seconds: 38 * 60 })).toBe(
			'Tuesday 17 November · 38 min'
		);
		expect(w.whenWords('2026-11-17', { kind: 'run', distance: '7.3 km', seconds: null })).toBe(
			'Tuesday 17 November · 7.3 km'
		);
		expect(w.whenWords('2026-11-17', { kind: 'run', distance: null, seconds: null })).toBe(
			'Tuesday 17 November'
		);
	});
	it('says a class’s length and kind in lower case', () => {
		const said = (minutes: number, session: Parameters<typeof w.otherKindWords>[0]) =>
			w.whenWords('2026-11-12', { kind: 'other', minutes, session });
		expect(said(90, 'class')).toBe('Thursday 12 November · 1 h 30 class');
		expect(said(45, 'pad_work')).toBe('Thursday 12 November · 45 min pad work');
		expect(said(30, 'sparring')).toBe('Thursday 12 November · 30 min sparring');
		expect(said(30, 'technical')).toBe('Thursday 12 November · 30 min technical');
		expect(said(30, 'conditioning')).toBe('Thursday 12 November · 30 min conditioning');
		expect(said(20, 'mobility')).toBe('Thursday 12 November · 20 min mobility');
		expect(said(60, 'strength_conditioning')).toBe('Thursday 12 November · 1 h S&C');
		expect(said(60, 'custom')).toBe('Thursday 12 November · 1 h session');
	});
});

describe('countWords and inSentence', () => {
	it('writes one to ten in words and digits from 11', () => {
		expect(w.countWords(1)).toBe('one');
		expect(w.countWords(10)).toBe('ten');
		expect(w.countWords(11)).toBe('11');
		expect(w.countWords(3, true)).toBe('Three');
		expect(w.countWords(12, true)).toBe('12');
	});
	it('lowers a name’s first letter unless the second is a capital', () => {
		expect(w.inSentence('Back squat')).toBe('back squat');
		expect(w.inSentence('RDL')).toBe('RDL');
		expect(w.inSentence('Pull-up')).toBe('pull-up');
	});
});

const plank = { name: 'Plank', working: 3, done: 2, missed: false };
const squat = { name: 'Back squat', working: 4, done: 4, missed: false };
const press = { name: 'Bench press', working: 3, done: 3, missed: false };

describe('strengthClause and strengthSentence', () => {
	it('counts the working sets of a session off the plan', () => {
		expect(w.strengthClause({ plan: null, working: 3 })).toBe('Three working sets, off the plan');
		expect(w.strengthClause({ plan: null, working: 1 })).toBe('One working set, off the plan');
		expect(w.strengthClause({ plan: null, working: 12 })).toBe('12 working sets, off the plan');
	});
	it('has no clause for a session off the plan with no working set', () => {
		expect(w.strengthClause({ plan: null, working: 0 })).toBeNull();
	});
	it('says Every set done when every planned exercise was done in full', () => {
		expect(w.strengthClause({ plan: [squat, press], working: 7 })).toBe('Every set done');
	});
	it('does not call a set beyond the plan short', () => {
		expect(w.strengthClause({ plan: [{ ...squat, done: 6 }], working: 6 })).toBe('Every set done');
	});
	it('names the exercise that is short, in its singular and plural', () => {
		expect(w.strengthClause({ plan: [squat, plank], working: 6 })).toBe('One plank set short');
		expect(w.strengthClause({ plan: [{ ...squat, done: 2 }, press], working: 5 })).toBe(
			'Two back squat sets short'
		);
	});
	it('keeps a capitalised name whole', () => {
		const rdl = { name: 'RDL', working: 3, done: 1, missed: false };
		expect(w.strengthClause({ plan: [rdl], working: 1 })).toBe('Two RDL sets short');
	});
	it('counts every set of a missed exercise as short', () => {
		const missed = { ...plank, done: 0, missed: true };
		expect(w.strengthClause({ plan: [squat, missed], working: 4 })).toBe('Three plank sets short');
	});
	it('adds up the sets short when two or more exercises are', () => {
		expect(w.strengthClause({ plan: [{ ...squat, done: 3 }, plank], working: 5 })).toBe(
			'Two sets short of the plan'
		);
		const missed = { ...plank, done: 0, missed: true };
		expect(w.strengthClause({ plan: [{ ...squat, done: 2 }, missed], working: 2 })).toBe(
			'Five sets short of the plan'
		);
	});

	it('follows the clause with how it felt', () => {
		expect(w.strengthSentence({ plan: [squat, plank], working: 6, sessionRpe: 7 })).toBe(
			'One plank set short. You said it felt like 7 of 10.'
		);
		expect(w.strengthSentence({ plan: [squat], working: 4, sessionRpe: 7.5 })).toBe(
			'Every set done. You said it felt like 7.5 of 10.'
		);
		expect(w.strengthSentence({ plan: null, working: 3, sessionRpe: 8 })).toBe(
			'Three working sets, off the plan. You said it felt like 8 of 10.'
		);
	});
	it('says one clause alone, or none', () => {
		expect(w.strengthSentence({ plan: [squat], working: 4, sessionRpe: null })).toBe(
			'Every set done.'
		);
		expect(w.strengthSentence({ plan: null, working: 0, sessionRpe: 6 })).toBe(
			'You said it felt like 6 of 10.'
		);
		expect(w.strengthSentence({ plan: null, working: 0, sessionRpe: null })).toBeNull();
	});
});

describe('runSentence', () => {
	const run = (fields: Partial<Parameters<typeof w.runSentence>[0]> = {}) =>
		w.runSentence({ logged: 5, planned: 5, avgHr: 168, rpe: 8, ...fields });

	it('says as planned, heart rate and how it felt', () => {
		expect(run()).toBe('As planned. Heart rate averaged 168 and you said it felt like 8 of 10.');
	});
	it('counts the segments against the plan when they differ', () => {
		expect(run({ logged: 3 })).toMatch(/^3 of 5 planned segments\. /);
		expect(run({ logged: 6 })).toMatch(/^6 segments, 5 planned\. /);
		expect(run({ logged: 1, planned: 6 })).toMatch(/^1 of 6 planned segments\. /);
	});
	it('has no plan clause for a run off the plan', () => {
		expect(run({ planned: null })).toBe(
			'Heart rate averaged 168 and you said it felt like 8 of 10.'
		);
	});
	it('says the heart rate alone, or how it felt alone', () => {
		expect(run({ rpe: null, planned: null })).toBe('Heart rate averaged 168.');
		expect(run({ avgHr: null, planned: null })).toBe('You said it felt like 8 of 10.');
		expect(run({ rpe: 7.5, avgHr: null, planned: null })).toBe('You said it felt like 7.5 of 10.');
	});
	it('says the plan alone when neither is known, and nothing off the plan', () => {
		expect(run({ avgHr: null, rpe: null })).toBe('As planned.');
		expect(run({ avgHr: null, rpe: null, planned: null })).toBeNull();
	});
});

describe('happenedRows', () => {
	const none: Parameters<typeof w.happenedRows>[0] = {
		unit: 'kg',
		records: [],
		swaps: [],
		pain: [],
		plan: null
	};

	it('has no row when nothing happened', () => {
		expect(w.happenedRows(none)).toEqual([]);
	});

	it('says a rep max, an estimate and most reps', () => {
		const record = (r: Parameters<typeof w.happenedRows>[0]['records'][number]) =>
			w.happenedRows({ ...none, records: [r] })[0];
		expect(record({ kind: 'rep_max', name: 'Bench press', value: 72.5, reps: 8 })).toEqual({
			key: 'record',
			name: 'Record',
			value: 'Bench press 72.5 kg × 8'
		});
		expect(record({ kind: 'e1rm', name: 'Back squat', value: 123.4, reps: null })?.value).toBe(
			'Back squat, estimated 123.5 kg'
		);
		expect(record({ kind: 'most_reps', name: 'Pull-up', value: 12, reps: null })?.value).toBe(
			'Pull-up 12 reps'
		);
		expect(record({ kind: 'most_reps', name: 'Pull-up', value: 1, reps: null })?.value).toBe(
			'Pull-up 1 rep'
		);
	});
	it('rounds an estimate in pounds to the pound', () => {
		const rows = w.happenedRows({
			...none,
			unit: 'lb',
			records: [{ kind: 'e1rm', name: 'Back squat', value: 272.4, reps: null }]
		});
		expect(rows[0]!.value).toBe('Back squat, estimated 272 lb');
	});
	it('counts the records beyond the first', () => {
		const record = { kind: 'rep_max', name: 'Bench press', value: 72.5, reps: 8 } as const;
		const rows = w.happenedRows({ ...none, records: [record, record, record] });
		expect(rows[0]!.value).toBe('Bench press 72.5 kg × 8, and 2 more');
	});

	it('says a swap as the exercise done for the one planned', () => {
		const rows = w.happenedRows({
			...none,
			swaps: [{ performed: 'Pull-up', planned: 'Lat pulldown' }]
		});
		expect(rows).toEqual([{ key: 'swap', name: 'Swapped', value: 'Pull-up for lat pulldown' }]);
		const two = w.happenedRows({
			...none,
			swaps: [
				{ performed: 'Pull-up', planned: 'Lat pulldown' },
				{ performed: 'Hack squat', planned: 'Leg press' }
			]
		});
		expect(two[0]!.value).toBe('Pull-up for lat pulldown, and 1 more');
	});

	it('says pain as its area and severity', () => {
		const pain = (p: Parameters<typeof w.happenedRows>[0]['pain'][number]) =>
			w.happenedRows({ ...none, pain: [p] })[0]!;
		expect(pain({ exercise: 'Back squat', area: 'knee', severity: 'mild' })).toEqual({
			key: 'pain',
			name: 'Pain',
			value: 'Knee, mild'
		});
		expect(pain({ exercise: 'Back squat', area: null, severity: 'moderate' }).value).toBe(
			'Back squat, moderate'
		);
		expect(pain({ exercise: 'Back squat', area: 'lower_back', severity: null }).value).toBe(
			'Lower back'
		);
		expect(pain({ exercise: null, area: null, severity: null }).value).toBe('Reported');
		const three = w.happenedRows({
			...none,
			pain: Array.from({ length: 3 }, () => ({ exercise: null, area: 'hip', severity: 'severe' }))
		});
		expect(three[0]!.value).toBe('Hip, severe, and 2 more');
	});

	it('says the plan, and puts the four rows in order', () => {
		const rows = w.happenedRows({
			unit: 'kg',
			records: [{ kind: 'most_reps', name: 'Pull-up', value: 12, reps: null }],
			swaps: [{ performed: 'Pull-up', planned: 'Lat pulldown' }],
			pain: [{ exercise: null, area: 'knee', severity: 'mild' }],
			plan: 'One plank set short'
		});
		expect(rows.map((r) => [r.key, r.name])).toEqual([
			['record', 'Record'],
			['swap', 'Swapped'],
			['pain', 'Pain'],
			['plan', 'Against the plan']
		]);
		expect(rows[3]!.value).toBe('One plank set short');
	});
});

describe('plannedOtherWords and classRows', () => {
	const planned = { label: 'Class', minutes: 90, kind: 'class' } as const;

	it('says a class done as planned when the minutes are within five', () => {
		expect(w.plannedOtherWords(planned, { kind: 'class', minutes: 90 })).toBe(
			'Class, done as planned'
		);
		expect(w.plannedOtherWords(planned, { kind: 'class', minutes: 85 })).toBe(
			'Class, done as planned'
		);
		expect(w.plannedOtherWords(planned, { kind: 'class', minutes: 95 })).toBe(
			'Class, done as planned'
		);
	});
	it('says the minutes planned when they differ by more', () => {
		expect(w.plannedOtherWords(planned, { kind: 'class', minutes: 84 })).toBe(
			'Class, 90 min planned'
		);
		expect(w.plannedOtherWords(planned, { kind: 'class', minutes: 120 })).toBe(
			'Class, 90 min planned'
		);
	});
	it('says another kind as what it was done as', () => {
		expect(w.plannedOtherWords(planned, { kind: 'pad_work', minutes: 90 })).toBe(
			'Class, done as pad work'
		);
		expect(w.plannedOtherWords(planned, { kind: 'strength_conditioning', minutes: 90 })).toBe(
			'Class, done as S&C'
		);
		expect(
			w.plannedOtherWords(
				{ label: 'Run', minutes: null, kind: null },
				{ kind: 'class', minutes: 60 }
			)
		).toBe('Run, done as class');
	});

	it('lists how it felt, each metric as recorded, and the plan, in that order', () => {
		const rows = w.classRows({
			rpe: 7,
			metrics: [
				{ key: 'rounds', label: 'Rounds', value: 6, unit: null },
				{ key: 'round-length', label: 'Round length', value: 3, unit: 'min' },
				{ key: 'sparred', label: 'Sparred', value: true, unit: null },
				{ key: 'clinch', label: 'Clinch', value: false, unit: null },
				{ key: 'focus', label: 'Focus', value: 'Teeps', unit: null }
			],
			planned: 'Class, done as planned'
		});
		expect(rows.map((r) => [r.name, r.value])).toEqual([
			['Felt like', '7 of 10'],
			['Rounds', '6'],
			['Round length', '3 min'],
			['Sparred', 'Yes'],
			['Clinch', 'No'],
			['Focus', 'Teeps'],
			['Planned', 'Class, done as planned']
		]);
		expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
	});
	it('has no row for what is not known', () => {
		expect(w.classRows({ rpe: null, metrics: [], planned: null })).toEqual([]);
		expect(w.classRows({ rpe: 7.5, metrics: [], planned: null })).toEqual([
			{ key: 'felt', name: 'Felt like', value: '7.5 of 10' }
		]);
	});
});
