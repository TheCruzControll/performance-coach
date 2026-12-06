/**
 * Done and Finished as the server renders them, by the kind of workout they end (v2/13b, spec
 * 9.2 to 9.5): a run's three facts, its open-segments sentence and its one effort question; a
 * class's Finished facts; the strength screen with no effort question; and the document's own
 * title for each. What a pick sends is finish.test.ts's (runFieldMutation, finishRpe).
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import { createMutation } from '#lib/domain/workout/index.ts';
import type { Mutation, OtherKit, RunKit, StartKit } from '#lib/domain/workout/index.ts';
import { project, type AnyTable } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { otherTable } from '#lib/domain/workout/reducers/other.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import FinishScreen from './FinishScreen.svelte';

const KITS = workoutDayKits({ date: '2026-11-06' });
const W = '00000000-0000-4000-8000-0000000000f2';
const T0 = Date.parse('2026-11-06T18:00:00.000Z');
let ids = 0;
const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const at = (minutes = 0) => new Date(T0 + minutes * 60_000).toISOString();

/** A workout of `kit`'s kind after `pending`, its stopwatch started at T0 and running. */
function viewOf(kit: StartKit, pending: Mutation[] = []) {
	const table: AnyTable =
		kit.kind === 'run' ? runTable : kit.kind === 'other' ? otherTable : strengthTable;
	const start = createMutation(
		'workout.start',
		{
			workoutId: W,
			at: at(),
			payload: {
				kind: kit.kind,
				title: kit.title,
				sessionType: kit.sessionType,
				discipline: kit.discipline,
				plannedSessionId: kit.plannedSessionId,
				plannedLineage: kit.plannedLineage,
				programId: kit.programId
			}
		},
		fresh
	);
	return project(table, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [start, ...pending],
		device: {
			...initialDevice(),
			stopwatch: { startedAt: T0, accumulatedMs: 0, runningSince: T0 }
		}
	})!;
}

const segment = (
	position: number,
	kind: 'warm_up' | 'interval' | 'recovery' | 'cool_down',
	distanceMetres: number | null,
	durationSeconds: number | null
) =>
	createMutation(
		'run.segment',
		{
			workoutId: W,
			at: at(1),
			payload: { position, kind, distanceMetres, durationSeconds, avgHr: null, rpe: null }
		},
		fresh
	);

const runLog = (payload: Record<string, unknown>) =>
	createMutation('run.log', { workoutId: W, at: at(1), payload }, fresh);

/** A warm-up and two 400 m intervals in 1:30 of the Intervals run: 800 m in 13:00 so far. */
const RUN = (rpe: number | null = null): [RunKit, Mutation[]] => [
	KITS.run,
	[
		segment(1, 'warm_up', null, 600),
		segment(2, 'interval', 400, 90),
		segment(4, 'interval', 400, 90),
		runLog({ distanceMetres: 800, durationSeconds: 780, avgHr: null, ...(rpe ? { rpe } : {}) })
	]
];

const classView = (rpe: number | null): [OtherKit, Mutation[]] => [
	KITS.other,
	[
		createMutation(
			'other.log',
			{
				workoutId: W,
				at: at(1),
				payload: {
					kind: 'class',
					durationMinutes: 90,
					rpe,
					metrics: [
						{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
						{ key: 'sparred', label: 'Sparred', unit: null, value: true }
					],
					notes: null
				}
			},
			fresh
		)
	]
];

/** The screen's head (its title) and body, as the server renders them. */
const draw = (props: Record<string, unknown>) => {
	const { head, body } = render(FinishScreen, { props: props as never });
	return `${head}${body}`.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');
};

/** The facts, in order, as [label, value]. */
const facts = (html: string) =>
	[
		...html.matchAll(/<span class="label">([^<]*)<\/span> <span class="value">([^<]*)<\/span>/g)
	].map((m) => [m[1], m[2]]);

const radios = (html: string) => [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)];
const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];

describe('a run’s Done (R5)', () => {
	const view = viewOf(...RUN());
	const done = () => draw({ view, write: () => () => {} });

	it('is titled for the run', () => {
		expect(done()).toContain('<title>Done · Run · Performance Coach</title>');
	});

	it('says its three facts: the distance, the time and the intervals’ own pace', () => {
		expect(facts(done())).toEqual([
			['Distance', '800 m'],
			['Time', '13:00'],
			['Interval pace', '3:45 per km']
		]);
	});

	it('asks the effort once, 1 to 10, with the legend for a run and no link before one is picked', () => {
		const html = done();
		expect(html).toContain('How hard was the run?');
		expect(radios(html).map((m) => /value="(\d+)"/.exec(m[0])?.[1])).toEqual([
			'1',
			'2',
			'3',
			'4',
			'5',
			'6',
			'7',
			'8',
			'9',
			'10'
		]);
		// Its room is kept, hidden, while none is picked.
		expect(html).toMatch(/<button[^>]*class="clear quiet"[^>]*data-testid="effort-clear"/);
	});

	it('shows the effort the run holds as the picked circle, with its link there', () => {
		const html = draw({ view: viewOf(...RUN(8)), write: () => () => {} });
		expect(html).toMatch(/<input[^>]*value="8"[^>]*checked/);
		expect(html).toMatch(/<button[^>]*class="clear"[^>]*data-testid="effort-clear"/);
	});

	it('says how many planned segments Finish leaves open, and keeps Finish and the note', () => {
		const html = done();
		expect(html).toMatch(
			/data-testid="finish-sentence">11 planned segments are still open\. Finishing leaves them not done\.</
		);
		expect(html).toContain('data-testid="finish-done"');
		expect(html).toContain('data-testid="summary-notes"');
	});
});

describe('a run’s Finished', () => {
	it('keeps its facts and asks nothing', () => {
		const html = draw({
			view: viewOf(...RUN(8)),
			completed: { status: null, notSaved: [], pending: 0, store: null }
		});
		expect(titleOf(html)).toBe('Done · Run · Performance Coach');
		expect(facts(html).map(([label]) => label)).toEqual(['Distance', 'Time', 'Interval pace']);
		expect(html).not.toContain('How hard was the run?');
		expect(html).not.toContain('finish-sentence');
		expect(html).toContain('data-testid="back-to-today"');
	});
});

describe('a class’s Finished (9.4)', () => {
	it('says its Effort and its first two metrics, in the session’s own title', () => {
		const html = draw({
			view: viewOf(...classView(8)),
			completed: { status: null, notSaved: [], pending: 0, store: null }
		});
		expect(titleOf(html)).toBe('Done · Session · Performance Coach');
		expect(facts(html)).toEqual([
			['Effort', '8 of 10'],
			['Rounds', '6'],
			['Sparred', 'Yes']
		]);
		expect(html).not.toContain('How hard was the run?');
	});
});

describe('the strength Done, as before', () => {
	it('is titled for the workout and has no effort question of its own', () => {
		const html = draw({ view: viewOf(KITS.strength), write: () => () => {} });
		expect(titleOf(html)).toBe('Done · Workout · Performance Coach');
		expect(html).not.toContain('How hard was the run?');
		expect(html).not.toContain('data-testid="effort"');
		expect(facts(html)[0]?.[0]).toBe('Sets');
	});
});
