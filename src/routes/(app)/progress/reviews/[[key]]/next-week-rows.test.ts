/**
 * What a change's row and sheet say when its words come the way they do in the app: the diff's own
 * rows (diff.ts describeProposal, from a bench line like review-aged's: 3 × 5 at 85 kg, RPE 8,
 * 2:30 rest), cut to what changes (load.ts changedWords) by nextWeekView, and worded by
 * next-week-words. Paper's rows read '85 kg to 87.5 kg' and 'Leave it at 85 kg', not the whole set.
 */
import * as z from 'zod/mini';
import { describe, expect, it } from 'vitest';
import { describeProposal, type DiffContext, type DiffSession } from '#lib/domain/coach/diff.ts';
import { proposalSchema, type ProgramOp } from '#lib/domain/coach/proposals.ts';
import type { SetPrescription } from '#lib/domain/training/types.ts';
import type { NextWeekOffer, WeeklyReviewView } from '#lib/server/services/reviews/index.ts';
import { PLANNED, SESSION } from '../../../../../../tests/fixtures/coach-proposals.ts';
import { changedWords, nextWeekView } from './load.ts';
import { choiceOptions, choiceValue } from './next-week-words.ts';
import { keepLead } from './next-week-facts.ts';

const BENCH = 'a1b2c3d4-0000-4000-8000-0000000000b1';
const MONDAY = '2026-11-16';

const WORKING: SetPrescription = {
	role: 'working',
	sets: 3,
	repsMin: 5,
	repsMax: 5,
	seconds: null,
	metres: null,
	targetRpe: 8,
	loadKind: 'absolute',
	loadValue: 85,
	loadUnit: 'kg',
	loadBasis: null,
	reference1rm: null,
	reference1rmUnit: null,
	restSeconds: 150,
	tempo: null,
	notes: null
};

const SESSION_PLAN = {
	lineage: SESSION,
	kind: 'strength',
	type: 'strength',
	date: MONDAY,
	timeOfDay: 'morning',
	title: 'Strength A',
	estMinutes: 40,
	estLoad: 320,
	targetRpe: 8,
	orderInDay: 1,
	discipline: 'strength',
	customDiscipline: null,
	intensity: 'moderate',
	source: 'generator',
	commitmentRef: null,
	instructions: null,
	notes: null,
	exercises: [
		{
			lineage: PLANNED,
			exercise: { key: 'bench_press' },
			baselineLift: 'bench_press',
			superset: null,
			substitutedFrom: null,
			substitutionReason: null,
			instructions: null,
			notes: null,
			sets: [WORKING]
		}
	]
} as unknown as DiffSession;

const CONTEXT: DiffContext = {
	today: '2026-11-12',
	unit: 'kg',
	distanceUnit: 'km',
	weeks: [
		{
			kind: 'build',
			startsOn: MONDAY,
			endsOn: '2026-11-22',
			targets: { rpeCap: 9, volumeFactor: 1, loadStep: 0.025, runVolumeFactor: 1 },
			sessions: [SESSION_PLAN]
		}
	],
	exercises: [
		{
			id: BENCH,
			key: 'bench_press',
			name: 'Bench press',
			baselineLift: 'bench_press',
			primaryMuscles: ['chest'],
			secondaryMuscles: []
		}
	],
	estimateMinutes: () => 40,
	goals: [],
	blocks: [],
	program: { title: 'Strength' }
};

/** The change rows diff.ts words for `op`, as the review's proposal stores them. */
function rowOf(op: object) {
	const proposal = z.parse(proposalSchema, {
		kind: 'program_adjustment',
		title: 'A change',
		rationale: 'Because.',
		payload: {
			ops: [
				{
					op: 'adjust_set',
					sessionLineage: SESSION,
					plannedExerciseLineage: PLANNED,
					position: 1,
					...op
				}
			]
		}
	});
	const [row] = describeProposal(proposal, CONTEXT).rows;
	return row!;
}

/** The one change the review offers, through nextWeekView as the review's load builds it. */
function itemOf(row: ReturnType<typeof rowOf>, half: ProgramOp | null) {
	const view = {
		legacy: false,
		proposal: { id: 'p1', rows: [row], decisionNote: null },
		decision: { state: 'undecided', proposalId: 'p1' },
		noProposal: null,
		notProposed: []
	} as unknown as WeeklyReviewView;
	const offer = { id: 'load:a:1', sessionDate: MONDAY, why: 'Why', halfStep: half, ahead: true };
	return nextWeekView(view, [offer as NextWeekOffer], '2026-11-12')!.items[0]!;
}

describe('a load change, as the diff words it', () => {
	const row = rowOf({ loadValue: 87.5 });
	const half = { op: 'adjust_set', loadValue: 86.25 } as unknown as ProgramOp;

	it('the diff row is the whole set on both sides', () => {
		expect(row.before).toBe('3 × 5 @ RPE 8, 85 kg, rest 2:30');
		expect(row.after).toBe('3 × 5 @ RPE 8, 87.5 kg, rest 2:30');
	});

	it('the change is the load: the row says 85 kg to 87.5 kg', () => {
		const item = itemOf(row, half);
		expect([item.before, item.after]).toEqual(['85 kg', '87.5 kg']);
		expect(choiceValue(item, 'proposed')).toBe('85 kg to 87.5 kg');
		expect(choiceValue(item, 'half_step')).toBe('Half step, 86.25 kg');
	});

	it('the sheet offers Go to 87.5 kg, the half step and Leave it at 85 kg', () => {
		expect(choiceOptions(itemOf(row, half)).map((o) => o.label)).toEqual([
			'Go to 87.5 kg',
			'Half step, 86.25 kg',
			'Leave it at 85 kg'
		]);
	});

	it('Keep says what stays: the load', () => {
		expect(keepLead([itemOf(row, half)])).toBe(
			'The change is not made. Bench press, working stays at 85 kg'
		);
	});
});

describe('a change of the load and the rest', () => {
	it('both are what changes, in order', () => {
		const row = rowOf({ loadValue: 87.5, restSeconds: 180 });
		const item = itemOf(row, null);
		expect([item.before, item.after]).toEqual(['85 kg, rest 2:30', '87.5 kg, rest 3:00']);
	});

	it('the sets and the load: the headline and the load', () => {
		const item = itemOf(rowOf({ sets: 4, loadValue: 87.5 }), null);
		expect([item.before, item.after]).toEqual(['3 × 5 @ RPE 8, 85 kg', '4 × 5 @ RPE 8, 87.5 kg']);
	});
});

describe('changedWords', () => {
	it('drops the parts both sides share and keeps each side’s own, in order', () => {
		expect(changedWords('a, b, c', 'a, x, c')).toEqual({ before: 'b', after: 'x' });
		expect(changedWords('a, b, c', 'z, b, y')).toEqual({ before: 'a, c', after: 'z, y' });
	});

	it('counts a repeated part once for each time both have it', () => {
		expect(changedWords('a, a, b', 'a, c')).toEqual({ before: 'a, b', after: 'c' });
	});

	it('keeps the whole words when a side has nothing of its own, or is missing', () => {
		expect(changedWords('a, b', 'a, b')).toEqual({ before: 'a, b', after: 'a, b' });
		expect(changedWords('a, b', 'a')).toEqual({ before: 'a, b', after: 'a' });
		expect(changedWords(null, 'Tempo run')).toEqual({ before: null, after: 'Tempo run' });
		expect(changedWords('Long run', null)).toEqual({ before: 'Long run', after: null });
	});

	it('a session moved: the day it was on and the day it goes to', () => {
		expect(changedWords('Fri 20 Nov, Evening', 'Sat 21 Nov, Evening')).toEqual({
			before: 'Fri 20 Nov',
			after: 'Sat 21 Nov'
		});
	});
});
