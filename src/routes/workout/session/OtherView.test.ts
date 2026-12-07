/**
 * A class's live screen as the server renders it (v2/13f, Paper F7): the page's step on mount is
 * the live one, so this reads what a reload shows. The workout's title as its label, the class
 * clock in its own words, one hint, Finish and Something hurts, and the tab's title. How was it?
 * (F8) and Save are the class's e2e: they need the store and a real server.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../../tests/fixtures/workout-day';
import type { ActiveSnapshot, ActiveWorkout } from '#lib/client/workout/active.svelte.ts';
import { createMutation } from '#lib/domain/workout/index.ts';
import type { OtherKit, WorkoutView } from '#lib/domain/workout/index.ts';
import { project } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { otherTable } from '#lib/domain/workout/reducers/other.ts';
import OtherView from './OtherView.svelte';

const PLANNED = workoutDayKits({ date: '2026-11-06' }).other;
const OWN: OtherKit = {
	...PLANNED,
	plannedSessionId: null,
	plannedLineage: null,
	programId: null,
	title: 'Pad work'
};
const W = '00000000-0000-4000-8000-0000000013f1';
const STARTED = '2026-11-06T18:00:00.000Z';

function viewOf(kit: OtherKit, paused = true): WorkoutView {
	const start = createMutation('workout.start', {
		workoutId: W,
		entityId: W,
		at: STARTED,
		payload: {
			kind: 'other',
			title: kit.title,
			sessionType: kit.sessionType,
			discipline: kit.discipline,
			plannedSessionId: kit.plannedSessionId,
			plannedLineage: kit.plannedLineage,
			programId: kit.programId
		}
	});
	const view = project(otherTable, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [start],
		device: initialDevice()
	})!;
	// A stopwatch that stands at 42:10, so the clock reads the same on any day.
	const at = Date.parse(STARTED);
	const stopwatch = {
		startedAt: at,
		accumulatedMs: (42 * 60 + 10) * 1000,
		runningSince: paused ? null : at
	};
	return { ...view, device: { ...view.device, stopwatch } };
}

function draw(view: WorkoutView, store: unknown = null) {
	const snapshot = { workoutId: W, view, notSaved: [], pending: 0 } as ActiveSnapshot;
	const active = { store, finishing: false, back: null, session: null } as unknown as ActiveWorkout;
	const { body, head } = render(OtherView, {
		props: { snapshot, load: (async () => null) as never, active }
	});
	const clean = (html: string) =>
		html
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/ class="svelte-[a-z0-9]+"/g, '')
			.replace(/ svelte-[a-z0-9]+/g, '');
	return { html: clean(body), head: clean(head) };
}

describe('a class, live', () => {
	const { html, head } = draw(viewOf(PLANNED));

	it('is a region named by the workout’s title, which the tab’s title carries', () => {
		expect(html).toMatch(
			/<section class="live" aria-labelledby="session-label" data-testid="session-entry">/
		);
		expect(html).toMatch(/<h2 id="session-label"[^>]*data-testid="session-label">Muay Thai class</);
		expect(head).toContain('<title>Muay Thai class · Session · Performance Coach</title>');
	});

	it('shows the class clock as the time alone, its name carrying the time', () => {
		const timer = /<span[^>]*role="timer"[^>]*>/.exec(html)?.[0] ?? '';
		expect(timer).toContain('aria-label="Class time, 42:10, paused"');
		expect(timer).toContain('data-variant="xl"');
		expect(timer).toContain('data-testid="stopwatch"');
		expect(html).toMatch(/<span class="time">42:10<\/span>/);
		expect(html).not.toContain('<button type="button" class="toggle"');
	});

	it('says the plan in one hint, and that a paused clock waits for the × menu', () => {
		expect(html).toMatch(/data-testid="session-hint">Paused\. The × menu resumes it\.</);
		const running = draw(viewOf(PLANNED, false)).html;
		expect(running).toMatch(
			/data-testid="session-hint">90 min planned at effort 7\. Finish when you’re out\.</
		);
	});

	it('has one Finish and one Something hurts, and Finish waits for the store', () => {
		expect(html).toMatch(
			/<button type="button" class="done" aria-disabled="true" data-testid="class-finish">Finish<\/button>/
		);
		expect(html).toMatch(
			/<button type="button" class="link" aria-haspopup="dialog"[^>]*data-testid="session-hurts">Something hurts<\/button>/
		);
		const open = draw(viewOf(PLANNED), {}).html;
		expect(open).not.toContain('aria-disabled');
	});

	it('draws none of How was it?, the plan’s old line or the old status', () => {
		for (const gone of [
			'session-after',
			'save-session',
			'session-plan',
			'session-line',
			'session-status'
		])
			expect(html, gone).not.toContain(gone);
	});

	it('tells a session of your own that the clock is all there is to do', () => {
		const own = draw(viewOf(OWN, false));
		expect(own.html).toMatch(
			/data-testid="session-hint">The clock is all there is to do\. Finish when you’re out\.</
		);
		expect(own.head).toContain('<title>Pad work · Session · Performance Coach</title>');
	});
});
