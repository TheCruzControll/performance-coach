/**
 * The run view as the server renders it (v2/13d, spec 4.1): which screen the device's position is.
 * A planned segment is the segment screen; a planned recovery with a time and a rest held is the
 * resting screen again, with nothing drawn until a rest is held; a logged segment reads what it
 * logged; a run with no plan is one segment of your own; the store not open yet holds Done. The
 * views are built by the real domain, as the other run screens' tests are. Effects, taps, the
 * sheets and the double-tap window are the run page's e2e.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import {
	kitOf,
	RUN_STARTED,
	runViewOf,
	seg,
	throughPosition
} from '../../../../tests/fixtures/run-view';
import type { ActiveSnapshot, ActiveWorkout } from '#lib/client/workout/active.svelte.ts';
import type { WorkoutView } from '#lib/domain/workout/index.ts';
import RunView from './RunView.svelte';

/** What the view reads of the active workout: its store (none yet, unless asked), and the seams it sets. */
const activeOf = (store: unknown = null) =>
	({
		store,
		finishing: false,
		back: null,
		resting: null,
		write: () => () => {}
	}) as unknown as ActiveWorkout;

function draw(view: WorkoutView, { store = null as unknown, notSaved = 0 } = {}) {
	const snapshot = {
		workoutId: view.workout.id,
		view,
		notSaved: Array.from({ length: notSaved }, (_, i) => ({ id: `m${i}` })),
		pending: 0
	} as unknown as ActiveSnapshot;
	const { body, head } = render(RunView, {
		props: { snapshot, load: async () => null, active: activeOf(store) }
	});
	const clean = (html: string) =>
		html.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');
	return { html: clean(body), head: clean(head) };
}

const textOf = (html: string, testid: string) => {
	const open = new RegExp(`<(\\w+)[^>]*data-testid="${testid}"[^>]*>`).exec(html);
	if (!open) return null;
	const rest = html.slice(open.index + open[0].length);
	return rest
		.slice(0, rest.indexOf(`</${open[1]}>`))
		.split(/<[^>]*>/)
		.map((part) => part.trim())
		.filter(Boolean)
		.join(' ');
};

describe('the run view', () => {
	it('is the segment screen at a planned segment: its heading, its number, one Done', () => {
		const { html, head } = draw(runViewOf(throughPosition(3), { position: 4 }));
		expect(html).toContain('data-testid="run-entry"');
		expect(textOf(html, 'segment-name')).toBe('Interval 2 of 6');
		expect(textOf(html, 'run-xl')).toBe('400 m');
		expect(html).toContain('data-testid="log-segment"');
		expect(html).not.toContain('data-testid="rest-timer"');
		expect(head).toContain('<title>Intervals · Run · Performance Coach</title>');
	});

	it('holds Done and the numbers until the store is open', () => {
		const view = runViewOf(throughPosition(3), { position: 4 });
		expect(draw(view).html).toMatch(/class="done"[^>]*aria-disabled="true"/);
		expect(draw(view, { store: {} }).html).not.toMatch(/class="done"[^>]*aria-disabled/);
	});

	it('is the resting screen at a planned recovery with a time, once a rest is held', () => {
		const rest = { startedAt: RUN_STARTED, durationMs: 90_000, pausedAt: null, addedMs: 0 };
		const { html, head } = draw(runViewOf(throughPosition(4), { position: 5, rest }));
		expect(html).toContain('data-testid="rest-timer"');
		expect(html).toContain('data-testid="start-next"');
		expect(html).not.toContain('data-testid="log-segment"');
		expect(textOf(html, 'start-next')).toBe('Start interval 3');
		expect(head).toContain('<title>Intervals · Run · Performance Coach</title>');
	});

	it('draws nothing for a recovery until its rest is held: the arrival starts it', () => {
		const { html } = draw(runViewOf(throughPosition(4), { position: 5 }));
		expect(html).not.toContain('data-testid="rest-timer"');
		expect(html).not.toContain('data-testid="log-segment"');
	});

	it('is the segment screen at a recovery with no time to run', () => {
		const kit = kitOf('Fartlek', [
			seg('interval', { repeatGroup: 1, repeats: 2, distanceMetres: 400 }),
			seg('recovery', { repeatGroup: 1, repeats: 2, distanceMetres: 200 })
		]);
		const { html } = draw(runViewOf([[1, 400, 90]], { position: 2 }, kit));
		expect(textOf(html, 'segment-name')).toBe('Recovery 1 of 2');
		expect(html).not.toContain('data-testid="rest-timer"');
	});

	it('reads a logged segment as it was logged, and says it can be changed', () => {
		const { html } = draw(runViewOf(throughPosition(3), { position: 3 }));
		expect(textOf(html, 'run-hint')).toBe('Logged. Tap a number to change it.');
		expect(textOf(html, 'run-xl')).toBe('1:30');
	});

	it('is one segment of your own for a run with no plan: Done asks for the distance', () => {
		const { html } = draw(runViewOf([], { position: 1 }, kitOf('Run', [])));
		expect(textOf(html, 'segment-name')).toBe('Easy');
		expect(textOf(html, 'run-hint')).toBe('Done asks for the distance.');
	});

	it('says what this device could not save, in one red line, and Done reads Try again', () => {
		const { html } = draw(runViewOf(throughPosition(3), { position: 4 }), { notSaved: 1 });
		expect(textOf(html, 'not-saved')).toBe('This device couldn’t save the segment.');
		expect(textOf(html, 'log-segment')).toBe('Try again');
	});

	it('keeps the room of the hint it could show: the logged one and the unsaved one are ghosts', () => {
		const { html } = draw(runViewOf(throughPosition(3), { position: 4 }));
		const ghosts = [...html.matchAll(/<p class="ghost" aria-hidden="true">([^<]*)<\/p>/g)].map(
			(m) => m[1]
		);
		expect(ghosts).toEqual([
			'Logged. Tap a number to change it.',
			'This device couldn’t save the segment.'
		]);
	});
});
