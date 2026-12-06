/**
 * What happened? as the server renders it (v2/13b, F6): a dialog named by its title and drawing no
 * description under it. The rows mount with the open sheet, so session-actions.test.ts
 * (happenedSkips), sheet-words.test.ts and copy.test.ts say what they are and what they read.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import { createMutation } from '#lib/domain/workout/index.ts';
import { project } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { otherTable } from '#lib/domain/workout/reducers/other.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import SessionActionsSheet from './SessionActionsSheet.svelte';

const KITS = workoutDayKits({ date: '2026-11-06' });
const W = '00000000-0000-4000-8000-0000000000f3';
let ids = 0;
const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;

function viewOf(kit: typeof KITS.run | typeof KITS.other) {
	const start = createMutation(
		'workout.start',
		{
			workoutId: W,
			at: '2026-11-06T18:00:00.000Z',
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
	return project(kit.kind === 'run' ? runTable : otherTable, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [start],
		device: initialDevice()
	})!;
}

const draw = (kit: typeof KITS.run | typeof KITS.other) =>
	render(SessionActionsSheet, {
		props: {
			view: viewOf(kit),
			request: {},
			store: {} as never,
			load: (async () => null) as never,
			skipTo: kit.kind === 'run' ? 2 : null,
			minutesLeft: null,
			sessionKind: null,
			onlighter: () => {},
			onfinish: () => {}
		}
	}).body.replace(/<!--[\s\S]*?-->/g, '');

describe('What happened?', () => {
	it.each([
		['a run', KITS.run],
		['a class', KITS.other]
	] as const)(
		'is named by its title in %s, with no description or workout title under it',
		(_, kit) => {
			const html = draw(kit);
			const dialog = /<dialog[^>]*>/.exec(html)?.[0] ?? '';
			expect(dialog).toContain('data-testid="session-actions-sheet"');
			const named = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
			expect(html).toMatch(new RegExp(`<h2 id="${named}"[^>]*>What happened\\?</h2>`));
			expect(html).not.toContain('class="description"');
			expect(html).not.toContain(kit.title);
		}
	);
});
