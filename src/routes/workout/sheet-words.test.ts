import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import { createMutation, type LoggedSet, type Mutation } from '#lib/domain/workout/index.ts';
import { project } from '#lib/domain/workout/project.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import {
	alternativeLine,
	clockLine,
	conflictWords,
	exerciseRowWords,
	exercisesLine,
	finishEarlyWords,
	openPlanned,
	platesLabel,
	restRowWords,
	sessionMenuRows,
	signedOutWords,
	startedWords
} from './sheet-words.ts';
import type { ExerciseItem } from './sheet-rows.ts';

describe('clockLine (A9: the line under the clock sheet’s title)', () => {
	it('says the time and that everything is saved once synced', () => {
		expect(clockLine('12:40', false, { state: 'synced' })).toBe(
			'12:40 on the clock · everything saved'
		);
	});

	it('says paused after the time', () => {
		expect(clockLine('0:42', true, { state: 'offline', pending: 2 })).toBe(
			'0:42 on the clock, paused · saved on this device'
		);
	});

	it('words each sync state that is not the quiet one', () => {
		const states: [OutboxStatus, string][] = [
			[{ state: 'attention', count: 1 }, 'a change needs a look'],
			[{ state: 'signed-out', waiting: 3 }, 'sign in to sync'],
			[{ state: 'passkey', waiting: 1 }, 'finish adding your passkey'],
			[{ state: 'saving', pending: 1 }, 'saved on this device'],
			[{ state: 'offline', pending: 1 }, 'saved on this device'],
			[{ state: 'unreachable', waiting: 1 }, 'saved on this device'],
			[{ state: 'retrying', seconds: 4, pending: 1 }, 'saved on this device']
		];
		for (const [status, words] of states) {
			expect(clockLine('1:05', false, status)).toBe(`1:05 on the clock · ${words}`);
		}
	});

	it('leaves the saved part out while the sync status has not loaded', () => {
		expect(clockLine('0:00', false, null)).toBe('0:00 on the clock');
		expect(clockLine('3:10', true, undefined)).toBe('3:10 on the clock, paused');
	});
});

describe('restRowWords (A9’s rest rows)', () => {
	it('says the rest on strength and the recovery on a run', () => {
		expect(restRowWords('strength')).toEqual({
			pause: 'Pause the rest',
			resume: 'Resume the rest',
			again: 'Start the rest again'
		});
		expect(restRowWords('run')).toEqual({
			pause: 'Pause the recovery',
			resume: 'Resume the recovery',
			again: 'Start the recovery again'
		});
	});
});

describe('sessionMenuRows (the class’s rows in the × menu)', () => {
	const ask = '/coach?q=workout';

	it('is Swap to a lighter session, then Ask the coach as a link, where a lighter format exists', () => {
		expect(sessionMenuRows({ onswap: () => {}, askHref: ask })).toEqual([
			{ id: 'menu-swap', label: 'Swap to a lighter session' },
			{ id: 'menu-ask-coach', label: 'Ask the coach', href: ask }
		]);
	});

	it('is Ask the coach alone when no lighter format exists', () => {
		expect(sessionMenuRows({ onswap: null, askHref: ask })).toEqual([
			{ id: 'menu-ask-coach', label: 'Ask the coach', href: ask }
		]);
	});
});

describe('openPlanned (S9: the planned sets "Finish here" would leave as not done)', () => {
	const KIT = workoutDayKits({ date: '2026-11-06' }).strength;
	const W = '00000000-0000-4000-8000-0000000000f1';
	const T0 = Date.parse('2026-11-06T18:00:00.000Z');
	let ids = 0;
	const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
	const at = (minutes = 0) => new Date(T0 + minutes * 60_000).toISOString();
	const planned = KIT.exercises.reduce((n, e) => n + e.sets.length, 0);

	const start = createMutation(
		'workout.start',
		{
			workoutId: W,
			at: at(),
			payload: {
				kind: 'strength',
				title: KIT.title,
				sessionType: KIT.sessionType,
				discipline: KIT.discipline,
				plannedSessionId: KIT.plannedSessionId,
				plannedLineage: KIT.plannedLineage,
				programId: KIT.programId
			}
		},
		fresh
	);
	const NONE: LoggedSet = {
		reps: null,
		seconds: null,
		metres: null,
		weight: null,
		assistance: null,
		unit: 'kg',
		rpe: null,
		missedReps: 0,
		isWarmup: false,
		isExtra: false
	};
	const log = (position: number, setIndex: number, values: Partial<LoggedSet> = {}) =>
		createMutation(
			'set.log',
			{
				workoutId: W,
				at: at(setIndex),
				payload: {
					position,
					plannedLineage: KIT.exercises[position - 1]!.plannedLineage,
					setIndex,
					exerciseId: KIT.exercises[position - 1]!.exercise.id,
					...NONE,
					reps: 5,
					weight: 100,
					...values
				}
			},
			fresh
		);
	const skip = (position: number, setIndex: number) =>
		createMutation(
			'set.skip',
			{
				workoutId: W,
				at: at(20 + setIndex),
				payload: {
					position,
					plannedLineage: KIT.exercises[position - 1]!.plannedLineage,
					setIndex,
					exerciseId: KIT.exercises[position - 1]!.exercise.id,
					unit: 'kg'
				}
			},
			fresh
		);
	const viewOf = (pending: Mutation[]) =>
		project(strengthTable, {
			workoutId: W,
			kit: KIT,
			canonical: null,
			pending: [start, ...pending]
		})!;

	it('is the whole plan with nothing logged', () => {
		expect(planned).toBe(16);
		expect(openPlanned(viewOf([]))).toBe(16);
	});

	it('takes off each set done and each set skipped', () => {
		expect(openPlanned(viewOf([log(1, 1)]))).toBe(15);
		expect(openPlanned(viewOf([log(1, 1), skip(1, 2), skip(1, 3)]))).toBe(13);
	});

	it('does not count an extra set against the plan', () => {
		const extra = log(1, 9, { isExtra: true });
		expect(openPlanned(viewOf([log(1, 1), extra]))).toBe(15);
	});
});

describe('finishEarlyWords (S9: what finishing here keeps and leaves)', () => {
	it('keeps what is logged and leaves the rest as not done', () => {
		expect(finishEarlyWords({ open: 16, logged: 1 })).toBe(
			'Sixteen sets are still open. I’ll keep the one you logged and leave the rest as not done.'
		);
		expect(finishEarlyWords({ open: 15, logged: 1 })).toBe(
			'Fifteen sets are still open. I’ll keep the one you logged and leave the rest as not done.'
		);
		expect(finishEarlyWords({ open: 25, logged: 2 })).toBe(
			'25 sets are still open. I’ll keep the two you logged and leave the rest as not done.'
		);
	});

	it('says one set in the singular, and leaves it', () => {
		expect(finishEarlyWords({ open: 1, logged: 5 })).toBe(
			'One set is still open. I’ll keep the five you logged and leave it as not done.'
		);
	});

	it('with nothing logged, finishes with nothing done', () => {
		expect(finishEarlyWords({ open: 3, logged: 0 })).toBe(
			'Three sets are still open. Nothing is logged yet, so it finishes with nothing done.'
		);
		expect(finishEarlyWords({ open: 16, logged: 0 })).toBe(
			'Sixteen sets are still open. Nothing is logged yet, so it finishes with nothing done.'
		);
	});
});

describe('exercisesLine (D1: the line under All exercises’ title)', () => {
	it('counts the planned sets done, and the time after a dot', () => {
		expect(exercisesLine({ done: 1, planned: 17, extra: 0 }, '12:40')).toBe('1 of 17 sets · 12:40');
		expect(exercisesLine({ done: 0, planned: 16, extra: 0 }, '0:00')).toBe('0 of 16 sets · 0:00');
	});

	it('leaves the extra sets out of the count and names them after it', () => {
		expect(exercisesLine({ done: 5, planned: 4, extra: 2 }, '31:05')).toBe(
			'3 of 4 sets, 2 extra · 31:05'
		);
	});
});

describe('exerciseRowWords (D1: what a row says at its end)', () => {
	const item = (over: Partial<ExerciseItem> = {}): ExerciseItem => ({
		position: 1,
		label: null,
		name: 'Back squat',
		done: 0,
		total: 3,
		state: 'planned',
		scheme: '3 × 10',
		added: false,
		...over
	});

	it('says the set at hand on the current exercise only', () => {
		const here = item({ set: 'Set 1 of 4' });
		expect(exerciseRowWords(here, true)).toBe('Set 1 of 4');
		expect(exerciseRowWords(here, false)).toBe('3 × 10');
	});

	it('says Skipped and Stopped before anything else, even when sets are logged', () => {
		expect(exerciseRowWords(item({ state: 'skipped', done: 3 }), false)).toBe('Skipped');
		expect(exerciseRowWords(item({ state: 'stopped', done: 1 }), false)).toBe('Stopped');
	});

	it('says Done once every planned set is logged or skipped', () => {
		expect(exerciseRowWords(item({ done: 3 }), false)).toBe('Done');
		expect(exerciseRowWords(item({ done: 3, state: 'swapped' }), false)).toBe('Done');
	});

	it('says a swap while nothing is logged, and the sets once some are', () => {
		expect(exerciseRowWords(item({ state: 'swapped' }), false)).toBe('Swapped for today');
		expect(exerciseRowWords(item({ state: 'wont_prescribe' }), false)).toBe('Swapped for good');
		expect(exerciseRowWords(item({ state: 'swapped', done: 1 }), false)).toBe('1 of 3 sets');
	});

	it('says the sets logged, else the plan’s scheme', () => {
		expect(exerciseRowWords(item({ done: 1 }), false)).toBe('1 of 3 sets');
		expect(exerciseRowWords(item({ scheme: '3 × 6–10' }), false)).toBe('3 × 6–10');
		expect(exerciseRowWords(item({ scheme: '3 × 0:45' }), false)).toBe('3 × 0:45');
	});

	it('says Added for an exercise with no plan and nothing logged, and has no Done for one', () => {
		const added = item({ added: true, state: 'added', total: 0, scheme: '' });
		expect(exerciseRowWords(added, false)).toBe('Added');
		expect(exerciseRowWords({ ...added, done: 2, total: 2 }, false)).toBe('2 of 2 sets');
	});
});

describe('startedWords (A2: when the workout in progress was started)', () => {
	// Local days, as the owner reads them: Monday 9 Nov 2026 at 9:30.
	const now = new Date(2026, 10, 9, 9, 30);
	const at = (day: number, hour = 7, minute = 12) => new Date(2026, 10, day, hour, minute);

	it('says today for the same local day, even a minute ago or hours ahead', () => {
		expect(startedWords(at(9), now, '7:12 AM')).toBe('today at 7:12 AM');
		expect(startedWords(at(9, 0, 5), now, '12:05 AM')).toBe('today at 12:05 AM');
		expect(startedWords(at(9, 23, 59), now, '11:59 PM')).toBe('today at 11:59 PM');
	});

	it('says yesterday for the day before, however late the night', () => {
		expect(startedWords(at(8, 23, 59), now, '11:59 PM')).toBe('yesterday at 11:59 PM');
		expect(startedWords(at(8), new Date(2026, 10, 9, 0, 1), '7:12')).toBe('yesterday at 7:12');
	});

	it('names the weekday two to six days back', () => {
		expect(startedWords(at(7), now, '7:12')).toBe('on Saturday at 7:12');
		expect(startedWords(at(6), now, '7:12')).toBe('on Friday at 7:12');
		expect(startedWords(at(3), now, '7:12')).toBe('on Tuesday at 7:12');
	});

	it('gives the date from a week back', () => {
		expect(startedWords(at(2), now, '7:12')).toBe('on 2 Nov at 7:12');
		expect(startedWords(new Date(2025, 11, 25, 18, 0), now, '6:00 PM')).toBe(
			'on 25 Dec at 6:00 PM'
		);
	});

	it('counts calendar days across a month end', () => {
		const second = new Date(2026, 10, 2, 9, 30);
		expect(startedWords(new Date(2026, 9, 31, 8, 0), second, '8:00')).toBe('on Saturday at 8:00');
		expect(startedWords(new Date(2026, 9, 31, 8, 0), now, '8:00')).toBe('on 31 Oct at 8:00');
	});
});

describe('conflictWords (A2: when it was started, and what Discard does)', () => {
	const now = new Date(2026, 10, 9, 9, 30);
	const started = new Date(2026, 10, 9, 7, 12).toISOString();

	it('says when it was started, then that Discard keeps it as abandoned', () => {
		expect(conflictWords({ startedAt: started, startParked: null }, now, '7:12 AM')).toBe(
			'You started it today at 7:12 AM. Discarding keeps it in your history as abandoned, with what you logged.'
		);
		// A start still waiting to sync, or stuck, is kept the same way: only a refused one is deleted.
		expect(conflictWords({ startedAt: started, startParked: 'stuck' }, now, '7:12 AM')).toBe(
			'You started it today at 7:12 AM. Discarding keeps it in your history as abandoned, with what you logged.'
		);
	});

	it('a start the server refused says Discard deletes it from this device', () => {
		expect(conflictWords({ startedAt: started, startParked: 'refused' }, now, '7:12 AM')).toBe(
			'You started it today at 7:12 AM. The server refused it, so discarding deletes it from this device, with what you logged.'
		);
	});

	it('with no start time that reads, the sentence is Discard’s alone', () => {
		expect(conflictWords({ startedAt: '', startParked: null }, now, 'Invalid Date')).toBe(
			'Discarding keeps it in your history as abandoned, with what you logged.'
		);
		expect(conflictWords({ startedAt: 'not a time', startParked: 'refused' }, now, '')).toBe(
			'The server refused it, so discarding deletes it from this device, with what you logged.'
		);
	});
});

describe('signedOutWords (A4: what waits on this device, and the way back)', () => {
	it('says only the way back with nothing waiting', () => {
		expect(signedOutWords(0)).toBe('Sign in and your workout comes back.');
	});

	it('says one change in the singular', () => {
		expect(signedOutWords(1)).toBe(
			'One change is waiting here. Sign in and it sends, then your workout comes back.'
		);
	});

	it('says the count in words to twenty, digits above', () => {
		expect(signedOutWords(2)).toBe(
			'Two changes are waiting here. Sign in and they send, then your workout comes back.'
		);
		expect(signedOutWords(3)).toContain('Three changes are waiting here.');
		expect(signedOutWords(20)).toContain('Twenty changes are waiting here.');
		expect(signedOutWords(25)).toBe(
			'25 changes are waiting here. Sign in and they send, then your workout comes back.'
		);
	});
});

describe('alternativeLine (C6: the line under an alternative’s name)', () => {
	it('joins the parts that exist with a middle dot, the first with a capital', () => {
		expect(
			alternativeLine({
				reason: 'same movement',
				needs: 'Needs a dumbbell',
				last: 'last time 80 kg × 5 reps'
			})
		).toBe('Same movement · needs a dumbbell · last time 80 kg × 5 reps');
		expect(alternativeLine({ reason: 'Same movement', last: 'last time 80 kg × 5 reps' })).toBe(
			'Same movement · last time 80 kg × 5 reps'
		);
		expect(alternativeLine({ reason: 'Same movement', needs: 'Needs a dumbbell' })).toBe(
			'Same movement · needs a dumbbell'
		);
	});

	it('capitalises a lone part and leaves an empty one out', () => {
		expect(alternativeLine({ needs: 'Needs the leg press' })).toBe('Needs the leg press');
		expect(alternativeLine({ reason: null, needs: '', last: 'last time 8 reps' })).toBe(
			'Last time 8 reps'
		);
	});

	it('has no line when nothing is said', () => {
		expect(alternativeLine({})).toBeUndefined();
		expect(alternativeLine({ reason: '', needs: null, last: undefined })).toBeUndefined();
	});
});

describe('platesLabel (C5: the plates row)', () => {
	it('names the set’s weight in its unit', () => {
		expect(platesLabel(100, 'kg')).toBe('Plates for 100 kg');
		expect(platesLabel(97.5, 'kg')).toBe('Plates for 97.5 kg');
		expect(platesLabel(225, 'lb')).toBe('Plates for 225 lb');
	});

	it('says this bar while the set has no weight', () => {
		expect(platesLabel(undefined, 'kg')).toBe('Plates for this bar');
		expect(platesLabel(null, 'lb')).toBe('Plates for this bar');
		expect(platesLabel(0, 'kg')).toBe('Plates for this bar');
	});
});
