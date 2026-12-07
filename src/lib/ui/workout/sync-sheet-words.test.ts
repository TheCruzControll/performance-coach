import { describe, expect, it } from 'vitest';
import { queued } from '#lib/client/workout/outbox-rules.ts';
import type { OutboxEntry, OutboxStatus, Parked } from '#lib/client/workout/outbox-rules.ts';
import { changeRow, problemSentence } from '#lib/domain/workout/describe.ts';
import type { DescribeContext } from '#lib/domain/workout/describe.ts';
import { createMutation } from '#lib/domain/workout/index.ts';
import type { MutationPayloads } from '#lib/domain/workout/index.ts';
import { abandonWords, discardOffer } from '../../../routes/workout/fix/workout.ts';
import {
	attentionLine,
	attentionNote,
	attentionTitle,
	beforeOf,
	confirmLine,
	confirmRows,
	confirmTitle,
	discardCount,
	keptLine,
	sheetKind,
	saveToast,
	SHEET_WORDS,
	signedOutLine
} from './sync-sheet-words';

const W = '00000000-0000-4000-8000-0000000000c1';
const SQUAT = '00000000-0000-4000-8000-0000000000e1';
const SET_A = '00000000-0000-4000-8000-0000000000f1';
const SET_B = '00000000-0000-4000-8000-0000000000f2';
const SET_C = '00000000-0000-4000-8000-0000000000f3';
const at = '2026-11-07T08:00:00.000Z';

const done = {
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
} as const satisfies MutationPayloads['set.edit'];

const logSet = (seq: number, setId: string, setIndex: number) =>
	queued(
		seq,
		createMutation('set.log', {
			workoutId: W,
			entityId: setId,
			at,
			payload: { position: 1, plannedLineage: null, setIndex, exerciseId: SQUAT, ...done }
		})
	);
const editSet = (seq: number, setId: string, payload: Partial<MutationPayloads['set.edit']> = {}) =>
	queued(
		seq,
		createMutation('set.edit', {
			workoutId: W,
			entityId: setId,
			at,
			payload: { ...done, ...payload }
		})
	);
const start = (seq: number) =>
	queued(
		seq,
		createMutation('workout.start', {
			workoutId: W,
			at,
			payload: {
				kind: 'strength',
				title: 'Full body',
				sessionType: 'strength',
				discipline: 'strength',
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		})
	);
const park = (entry: OutboxEntry, reason: Parked['reason'] = 'refused'): OutboxEntry => ({
	...entry,
	parked: { reason, errors: {}, message: 'A value is not valid' }
});

const known: DescribeContext = {
	exerciseName: (id) => (id === SQUAT ? 'Back squat' : undefined),
	set: () => undefined
};

describe('sheetKind', () => {
	const waiting = [logSet(1, SET_A, 1)];
	const parked = [park(logSet(1, SET_A, 1))];

	it('is the session first, then a parked change, then any change, else saved', () => {
		const signedOut: OutboxStatus = { state: 'signed-out', waiting: 1 };
		const passkey: OutboxStatus = { state: 'passkey', waiting: 1 };
		expect(sheetKind(signedOut, parked)).toBe('signed-out');
		expect(sheetKind(passkey, parked)).toBe('passkey');
		expect(sheetKind({ state: 'attention', count: 1 }, parked)).toBe('attention');
		expect(sheetKind({ state: 'offline', pending: 1 }, parked)).toBe('attention');
		expect(sheetKind({ state: 'offline', pending: 1 }, waiting)).toBe('kept');
		expect(sheetKind({ state: 'saving', pending: 1 }, waiting)).toBe('kept');
		expect(sheetKind({ state: 'synced' }, [])).toBe('saved');
	});

	it('follows the outbox when the status is not read yet or is stale', () => {
		expect(sheetKind(null, [])).toBe('saved');
		expect(sheetKind(null, waiting)).toBe('kept');
		expect(sheetKind(null, parked)).toBe('attention');
		expect(sheetKind({ state: 'synced' }, waiting)).toBe('kept');
	});
});

describe('attentionTitle', () => {
	it('counts the changes that did not save', () => {
		expect(attentionTitle(1)).toBe('A change didn’t save');
		expect(attentionTitle(2)).toBe('2 changes didn’t save');
		expect(attentionTitle(12)).toBe('12 changes didn’t save');
	});
});

describe('attentionLine', () => {
	it('says the change, its values and why, as one sentence', () => {
		expect(
			attentionLine({ label: 'Back squat, set 2', value: '1,001 kg × 5' }, 'Weight: Up to 1000 kg.')
		).toBe('Back squat, set 2 · 1,001 kg × 5. Weight: Up to 1000 kg.');
		expect(
			attentionLine(
				{ label: 'Full body started', value: null },
				'Planned session: No such planned session.'
			)
		).toBe('Full body started. Planned session: No such planned session.');
	});

	it('reads a real refused set from its row and its problem', () => {
		const entries = [
			logSet(1, SET_A, 1),
			{
				...logSet(2, SET_B, 2),
				parked: {
					reason: 'refused' as const,
					errors: { 'payload.weight': 'Up to 1000 kg' },
					message: 'A value is not valid'
				}
			}
		];
		const entry = entries[1]!;
		const row = changeRow(entry.envelope, known, beforeOf(entries, entry.seq));
		expect(attentionLine(row, problemSentence(entry.parked!, 0))).toBe(
			'Back squat, set 2 · 100 kg × 5. Weight: Up to 1000 kg.'
		);
	});
});

describe('attentionNote', () => {
	it('is null when nothing else is on the device', () => {
		expect(attentionNote([park(logSet(1, SET_A, 1))], 1)).toBeNull();
	});

	it('counts the other parked changes', () => {
		const two = [park(logSet(1, SET_A, 1)), park(logSet(2, SET_B, 2))];
		expect(attentionNote(two, 1)).toBe('1 more needs a look after this one.');
		const three = [...two, park(logSet(3, SET_C, 3))];
		expect(attentionNote(three, 1)).toBe('2 more need a look after this one.');
	});

	it('counts the waiting changes that send by themselves', () => {
		const one = [park(logSet(1, SET_A, 1)), logSet(2, SET_B, 2)];
		expect(attentionNote(one, 1)).toBe('1 more is waiting and sends by itself.');
		const two = [...one, logSet(3, SET_C, 3)];
		expect(attentionNote(two, 1)).toBe('2 more are waiting and send by themselves.');
	});

	it('counts the waiting changes held behind the parked one', () => {
		const one = [park(logSet(1, SET_A, 1)), editSet(2, SET_A)];
		expect(attentionNote(one, 1)).toBe('1 waits for this one.');
		const two = [...one, editSet(3, SET_A, { reps: 6 })];
		expect(attentionNote(two, 1)).toBe('2 wait for this one.');
	});

	it('holds a change behind its workout’s start', () => {
		const entries = [park(start(1)), logSet(2, SET_A, 1)];
		expect(attentionNote(entries, 1)).toBe('1 waits for this one.');
	});

	it('says the held ones wait for all of them when several are parked', () => {
		const entries = [park(logSet(1, SET_A, 1)), park(logSet(2, SET_B, 2)), editSet(3, SET_B)];
		expect(attentionNote(entries, 1)).toBe(
			'1 more needs a look after this one. 1 waits until these are sorted.'
		);
		const more = [...entries, editSet(4, SET_A)];
		expect(attentionNote(more, 1)).toBe(
			'1 more needs a look after this one. 2 wait until these are sorted.'
		);
	});

	it('joins all three parts, in order', () => {
		const entries = [
			park(logSet(1, SET_A, 1)),
			park(logSet(2, SET_B, 2)),
			logSet(3, SET_C, 3),
			editSet(4, SET_A)
		];
		expect(attentionNote(entries, 2)).toBe(
			'1 more needs a look after this one. 1 more is waiting and sends by itself. 1 waits until these are sorted.'
		);
	});
});

describe('the confirmation', () => {
	it('titles one change or the count', () => {
		expect(confirmTitle(1)).toBe('Discard this change?');
		expect(confirmTitle(3)).toBe('Discard 3 changes?');
	});

	it('names the rows for one change or several', () => {
		expect(confirmRows(1)).toEqual({ discard: 'Discard it', keep: 'Keep it' });
		expect(confirmRows(2)).toEqual({ discard: 'Discard them', keep: 'Keep them' });
		expect(confirmRows(3)).toEqual({ discard: 'Discard them', keep: 'Keep them' });
	});

	it('says what Discard removes, from the real offer for each size', () => {
		const words = 'Discard removes the set.';
		const entries = [park(logSet(1, SET_A, 1)), editSet(2, SET_A), editSet(3, SET_A, { reps: 6 })];
		const none = new Set<number>();
		expect(confirmLine(discardOffer(entries.slice(0, 1), 1, none), words)).toBe(
			'Discard removes the set. There’s no undo.'
		);
		expect(confirmLine(discardOffer(entries.slice(0, 1), 1, none), undefined)).toBe(
			'There’s no undo.'
		);
		expect(confirmLine(discardOffer(entries.slice(0, 2), 1, none), words)).toBe(
			'This one and 1 made after it that depends on it. Discard removes the set. There’s no undo.'
		);
		expect(confirmLine(discardOffer(entries, 1, none), words)).toBe(
			'This one and 2 made after it that depend on it. Discard removes the set. There’s no undo.'
		);
	});

	it('says an abandon’s own words, then that there is no undo', () => {
		const entries = [park(start(1), 'stuck'), logSet(2, SET_A, 1), logSet(3, SET_B, 2)];
		const offer = discardOffer(entries, 1, new Set());
		expect(offer).toEqual({ kind: 'abandon', n: 2, words: abandonWords(2) });
		expect(confirmLine(offer, 'unused')).toBe(
			'Discard ends this workout as abandoned and removes the 2 changes logged in it. There’s no undo.'
		);
	});

	it('asks an abandon as one change, however many it removes with it (v2/12c)', () => {
		const entries = [park(start(1), 'stuck'), logSet(2, SET_A, 1), logSet(3, SET_B, 2)];
		const abandon = discardOffer(entries, 1, new Set());
		expect(abandon).toMatchObject({ kind: 'abandon', n: 2 });
		const n = discardCount(abandon);
		expect(n).toBe(1);
		expect(confirmTitle(n)).toBe('Discard this change?');
		expect(confirmRows(n)).toEqual({ discard: 'Discard it', keep: 'Keep it' });
		// A discard asks about this one and what depends on it.
		const dependants = [
			park(logSet(1, SET_A, 1)),
			editSet(2, SET_A),
			editSet(3, SET_A, { reps: 6 })
		];
		expect(discardCount(discardOffer(dependants, 1, new Set()))).toBe(3);
		expect(discardCount(discardOffer(dependants.slice(0, 1), 1, new Set()))).toBe(1);
	});

	it('gives a held end’s words alone, which no Discard asks about', () => {
		const offer = discardOffer([park(logSet(1, SET_A, 1))], 1, new Set([1]));
		expect(offer.kind).toBe('held');
		expect(confirmLine(offer, undefined)).toMatch(/^The server still has this workout/);
	});
});

describe('keptLine', () => {
	it.each([
		[
			{ state: 'offline', pending: 1 },
			'A change is waiting. It sends by itself when you’re back online.',
			'4 changes are waiting. They send by themselves when you’re back online.'
		],
		[
			{ state: 'unreachable', waiting: 1 },
			'A change is waiting. The server isn’t answering yet, so it sends by itself once it does.',
			'4 changes are waiting. The server isn’t answering yet, so they send by themselves once it does.'
		],
		[
			{ state: 'retrying', seconds: 4, pending: 1 },
			'A change is waiting. The server didn’t answer, so it goes again in a moment.',
			'4 changes are waiting. The server didn’t answer, so they go again in a moment.'
		],
		[
			{ state: 'saving', pending: 1 },
			'A change is on its way to the server.',
			'4 changes are on their way to the server.'
		],
		[
			{ state: 'synced' },
			'A change is on its way to the server.',
			'4 changes are on their way to the server.'
		],
		[null, 'A change is on its way to the server.', '4 changes are on their way to the server.']
	] as [OutboxStatus | null, string, string][])(
		'says %j for one change and four',
		(status, one, four) => {
			expect(keptLine(status, 1)).toBe(one);
			expect(keptLine(status, 4)).toBe(four);
		}
	);
});

describe('signedOutLine', () => {
	it('says what is kept without naming a change', () => {
		expect(signedOutLine(0)).toBe('You’re signed out on this device. Nothing is waiting to sync.');
		expect(signedOutLine(1)).toBe(
			'You’re signed out on this device. A change is kept here and sends when you sign in.'
		);
		expect(signedOutLine(2)).toBe(
			'You’re signed out on this device. 2 changes are kept here and send when you sign in.'
		);
	});
});

describe('beforeOf', () => {
	const log = logSet(1, SET_A, 1);
	const otherSet = logSet(2, SET_B, 2);
	const edit = editSet(3, SET_A, { rpe: 9 });
	const again = editSet(4, SET_A, { rpe: 6, reps: 4 });
	const entries = [log, otherSet, edit, again];

	it('is the latest earlier log or edit of the same set', () => {
		expect(beforeOf(entries, 3)).toMatchObject(done);
		expect(beforeOf(entries, 4)).toMatchObject({ ...done, rpe: 9 });
	});

	it('is null for the first change of a set, another set’s, and a seq not in the outbox', () => {
		expect(beforeOf(entries, 1)).toBeNull();
		expect(beforeOf(entries, 2)).toBeNull();
		expect(beforeOf(entries, 99)).toBeNull();
	});

	it('looks past changes that are not a log or an edit of the set', () => {
		const deleted = queued(
			3,
			createMutation('set.delete', { workoutId: W, entityId: SET_A, at, payload: {} })
		);
		expect(beforeOf([log, deleted, editSet(4, SET_A)], 4)).toMatchObject(done);
		expect(beforeOf([start(1), editSet(2, SET_A)], 2)).toBeNull();
	});

	it('lets the row say an effort-only edit by its effort', () => {
		const context: DescribeContext = {
			exerciseName: () => 'Back squat',
			set: () => ({ setIndex: 1, exerciseId: SQUAT })
		};
		expect(changeRow(edit.envelope, context, beforeOf(entries, 3)).value).toBe('Effort 9');
		expect(changeRow(again.envelope, context, beforeOf(entries, 4)).value).toBe(
			'Changed to 100 kg × 4'
		);
	});
});

describe('SHEET_WORDS', () => {
	it('holds the sheet’s fixed words', () => {
		expect(SHEET_WORDS).toMatchObject({
			fix: 'Fix it',
			tryAgain: 'Try again',
			discard: 'Discard it',
			kept: 'Kept on this device',
			saved: 'Saved',
			savedLine: 'Everything on this device is saved.',
			signIn: { title: 'Sign in to sync', action: 'Sign in' },
			passkey: {
				title: 'Add a passkey to sync',
				line: 'You signed in with a recovery code. Until you add a passkey, everything stays on this device.',
				action: 'Add a passkey'
			}
		});
		expect(SHEET_WORDS.stillInvalid('Weight: Up to 1000 kg.')).toBe(
			'Still not valid. Weight: Up to 1000 kg.'
		);
	});
});

describe('saveToast', () => {
	const base = { answer: 'done', lost: false, wrote: false, totalsLost: false } as const;

	it('says nothing when the Save went through, or a second press waits for the first', () => {
		expect(saveToast({ ...base, wrote: true })).toBeNull();
		expect(saveToast({ ...base, answer: 'busy' })).toBeNull();
	});

	it('says the fix was not saved when it never reached the store', () => {
		expect(saveToast({ ...base, lost: true })).toBe(SHEET_WORDS.notSaved);
		expect(saveToast({ ...base, answer: 'gone' })).toBe(SHEET_WORDS.notSaved);
		expect(saveToast({ ...base, answer: 'failed' })).toBe(SHEET_WORDS.notSaved);
	});

	it('says the totals were not saved when the fix was but the totals it brings were not', () => {
		expect(saveToast({ ...base, answer: 'failed', wrote: true, totalsLost: true })).toBe(
			'The fix was saved, but its new totals weren’t.'
		);
	});
});
