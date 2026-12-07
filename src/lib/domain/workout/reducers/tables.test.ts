import { describe, expect, expectTypeOf, it } from 'vitest';
import { createMutation, MUTATION_RULES, MUTATION_TYPES } from '../mutations';
import type { LocalAction, Mutation, MutationTypeFor } from '../mutations';
import { project } from '../project';
import type { SessionKind } from '../../training/types';
import { runTable } from './run';
import { strengthTable } from './tables';
import { otherTable } from './other';

const AT = '2026-11-06T18:00:00.000Z';
const W = '00000000-0000-4000-8000-0000000000a1';

const LOCAL_TYPES: LocalAction['type'][] = [
	'goTo',
	'draft',
	'session.draft',
	'exercise.add',
	'kit.attach',
	'rest.start',
	'rest.add',
	'rest.pause',
	'rest.resume',
	'rest.reset',
	'rest.skip',
	'rest.clear',
	'stopwatch.start',
	'stopwatch.pause',
	'stopwatch.resume',
	'stopwatch.reset'
];

const typesOf = (kind: SessionKind) =>
	MUTATION_TYPES.filter((type) => (MUTATION_RULES[type].kinds as readonly string[]).includes(kind));

describe('reducer tables', () => {
	it("hold exactly their kind's mutation types, and every device action", () => {
		for (const table of [strengthTable, runTable, otherTable]) {
			expect(Object.keys(table.mutations).sort(), table.kind).toEqual(typesOf(table.kind).sort());
			expect(Object.keys(table.local).sort(), table.kind).toEqual([...LOCAL_TYPES].sort());
		}
		expect(Object.keys(strengthTable.mutations)).not.toContain('run.log');
		expect(Object.keys(runTable.mutations)).not.toContain('set.log');
		expect(Object.keys(otherTable.mutations)).not.toContain('exercise.create');
	});

	it("are typed over their kind's mutation types, so a missing or foreign case fails pnpm check", () => {
		expectTypeOf<keyof typeof strengthTable.mutations>().toEqualTypeOf<
			MutationTypeFor<'strength'>
		>();
		expectTypeOf<keyof typeof runTable.mutations>().toEqualTypeOf<MutationTypeFor<'run'>>();
		expectTypeOf<keyof typeof otherTable.mutations>().toEqualTypeOf<MutationTypeFor<'other'>>();

		// @ts-expect-error strength has no run.* reducer
		expect(strengthTable.mutations['run.log']).toBeUndefined();
		// @ts-expect-error a run has no set.* reducer
		expect(runTable.mutations['set.log']).toBeUndefined();
		// @ts-expect-error a session has no set.* reducer
		expect(otherTable.mutations['set.edit']).toBeUndefined();
	});

	it('record a pain report naming no exercise in a run and in a class, once', () => {
		const cases = [
			{
				table: runTable,
				start: {
					kind: 'run',
					title: 'Intervals',
					sessionType: 'interval_run',
					discipline: 'running'
				},
				position: 3
			},
			{
				table: otherTable,
				start: {
					kind: 'other',
					title: 'Muay Thai class',
					sessionType: 'muay_thai',
					discipline: 'muay_thai'
				},
				position: 1
			}
		] as const;
		for (const { table, start: adhoc, position } of cases) {
			const start = createMutation('workout.start', {
				workoutId: W,
				at: AT,
				payload: { ...adhoc, plannedSessionId: null, plannedLineage: null, programId: null }
			});
			const rows = table.mutations['workout.start'](null, start);
			const report = createMutation('pain.report', {
				workoutId: W,
				at: AT,
				payload: {
					position,
					plannedLineage: null,
					exerciseId: null,
					area: 'shin_calf',
					severity: 'moderate',
					action: 'ended_workout',
					substitutionId: null,
					note: null
				}
			});
			const once = table.mutations['pain.report'](rows, report);
			expect(once?.pain, table.kind).toEqual([
				{
					id: report.entityId,
					position,
					plannedLineage: null,
					exerciseId: null,
					area: 'shin_calf',
					severity: 'moderate',
					action: 'ended_workout',
					substitutionId: null,
					note: null,
					reportedAt: report.at,
					deletedAt: null
				}
			]);
			expect(table.mutations['pain.report'](once, report), table.kind).toBe(once);
		}
	});

	describe('exercise.note', () => {
		const EXERCISE = '00000000-0000-4000-8000-0000000000e1';
		const OTHER = '00000000-0000-4000-8000-0000000000e2';
		const start = createMutation('workout.start', {
			workoutId: W,
			at: AT,
			payload: {
				kind: 'strength',
				title: 'Lower body',
				sessionType: 'strength',
				discipline: 'strength',
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		});
		const noteAt = (at: string, note: string | null, position = 2) =>
			createMutation('exercise.note', {
				workoutId: W,
				at,
				payload: { position, plannedLineage: null, exerciseId: EXERCISE, note }
			});
		const log = createMutation('set.log', {
			workoutId: W,
			at: AT,
			payload: {
				position: 2,
				plannedLineage: null,
				setIndex: 1,
				exerciseId: EXERCISE,
				reps: 5,
				seconds: null,
				metres: null,
				weight: 100,
				assistance: null,
				unit: 'kg',
				rpe: null,
				missedReps: 0,
				isWarmup: false,
				isExtra: false
			}
		});
		const slotNote = (pending: Mutation[], position = 2) =>
			project(strengthTable, { workoutId: W, kit: null, canonical: null, pending })!.slots.find(
				(s) => s.position === position
			)?.note;

		it('appends one row per note, and a replay of one adds none', () => {
			const rows = strengthTable.mutations['workout.start'](null, start);
			const first = noteAt('2026-11-06T18:01:00.000Z', 'Left knee felt stiff');
			const once = strengthTable.mutations['exercise.note'](rows, first);
			expect(once?.exerciseNotes).toEqual([
				{
					id: first.entityId,
					position: 2,
					plannedLineage: null,
					exerciseId: EXERCISE,
					note: 'Left knee felt stiff',
					notedAt: first.at,
					deletedAt: null
				}
			]);
			expect(strengthTable.mutations['exercise.note'](once, first)).toBe(once);
			const second = strengthTable.mutations['exercise.note'](
				once,
				noteAt('2026-11-06T18:02:00.000Z', 'Fine by set two')
			);
			expect(second?.exerciseNotes).toHaveLength(2);
			// With no rows yet, the note waits.
			expect(strengthTable.mutations['exercise.note'](null, first)).toBeNull();
		});

		it('shows the latest note in the slot, whatever order they came in, and null clears it', () => {
			const early = noteAt('2026-11-06T18:01:00.000Z', 'Left knee felt stiff');
			const late = noteAt('2026-11-06T18:05:00.000Z', 'Fine by set two');
			const cleared = noteAt('2026-11-06T18:09:00.000Z', null);
			expect(slotNote([start, log])).toBeNull();
			expect(slotNote([start, log, early])).toBe('Left knee felt stiff');
			expect(slotNote([start, log, early, late])).toBe('Fine by set two');
			expect(slotNote([start, log, late, early])).toBe('Fine by set two');
			expect(slotNote([start, log, early, late, cleared])).toBeNull();
			// Notes made at the same moment: the greater id is the later.
			const tie = [noteAt(late.at, 'one of a tie'), noteAt(late.at, 'the other of a tie')];
			const [loser, winner] = tie.sort((a, b) => (a.id < b.id ? -1 : 1));
			expect(slotNote([start, log, winner!, loser!])).toBe(winner!.payload.note);
			expect(slotNote([start, log, loser!, winner!])).toBe(winner!.payload.note);
			// Another slot's note is its own.
			expect(slotNote([start, log, noteAt(late.at, 'On the third', 3)])).toBeNull();
		});

		it('follows its exercise: after a swap the old exercise’s note is not the new one’s', () => {
			const note = noteAt('2026-11-06T18:01:00.000Z', 'Left knee felt stiff');
			const swap = createMutation('exercise.substitute', {
				workoutId: W,
				at: '2026-11-06T18:02:00.000Z',
				payload: {
					position: 2,
					plannedLineage: null,
					fromExerciseId: EXERCISE,
					toExerciseId: OTHER,
					reason: 'equipment_unavailable'
				}
			});
			expect(slotNote([start, log, note])).toBe('Left knee felt stiff');
			expect(slotNote([start, log, note, swap])).toBeNull();
			// A note on the new exercise is its own; the old one's still waits under the old.
			const mine = createMutation('exercise.note', {
				workoutId: W,
				at: '2026-11-06T18:03:00.000Z',
				payload: { position: 2, plannedLineage: null, exerciseId: OTHER, note: 'Easier' }
			});
			expect(slotNote([start, log, note, swap, mine])).toBe('Easier');
		});
	});
});
