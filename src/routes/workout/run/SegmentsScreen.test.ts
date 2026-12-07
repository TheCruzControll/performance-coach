/**
 * Segments as the server renders it (v2/13c, spec 7.1): the workout's title, how many are done
 * and the run's time, and a MenuRow for each of run-screen.ts's rows (segmentsRows) with its
 * state: done in the text colour with its time, the current one 'Now', the ones to come dim with
 * what they ask for and the to-do rounds folded, then Add a segment. Built from a run the real
 * domain projects. A tap and the way back are the run page's e2e.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { kitOf, runViewOf, seg, throughPosition } from '../../../../tests/fixtures/run-view';
import type { WorkoutView } from '#lib/domain/workout/index.ts';
import { segmentItems } from './run-log.ts';
import { segmentsRows } from './run-screen.ts';
import SegmentsScreen from './SegmentsScreen.svelte';

function draw(view: WorkoutView, position: number, time = '16:05') {
	const words = segmentsRows(view, segmentItems(view), position, 'km');
	const { body, head } = render(SegmentsScreen, {
		props: { words, time, onpick: () => {}, onadd: () => {} }
	});
	const clean = (html: string) =>
		html
			.replace(/<!--[\s\S]*?-->/g, '')
			.replace(/ class="svelte-[a-z0-9]+"/g, '')
			.replace(/ svelte-[a-z0-9]+/g, '');
	return { html: clean(body), head: clean(head), words };
}

/** Each row: its words, trailing words and data-state, in order. */
const rowsOf = (html: string) =>
	[...html.matchAll(/<button[^>]*data-testid="run-segment"[^>]*>[\s\S]*?<\/button>/g)].map((m) => ({
		words: /<span class="words">([^<]*)<\/span>/.exec(m[0])?.[1],
		trailing: /<span class="trailing column">([^<]*)<\/span>/.exec(m[0])?.[1],
		state: /data-state="(\w+)"/.exec(m[0])?.[1],
		current: m[0].includes('aria-current="step"'),
		dim: /class="row dim/.test(m[0])
	}));

/** 2 of 6 done: the warm-up, interval 1 and interval 2 logged, interval 3 at hand. */
const view = runViewOf(
	[
		[1, null, 602],
		[2, 400, 93],
		[4, 400, 91]
	],
	{ position: 6 }
);

describe('Segments, 2 of 6 done', () => {
	const { html, head } = draw(view, 6);

	it('is a region named by the workout’s title, with how far it is and the run’s time', () => {
		expect(html).toMatch(
			/<section class="segments" aria-labelledby="segments-title" data-testid="run-segments">/
		);
		expect(html).toContain('<h2 id="segments-title" tabindex="-1">Intervals</h2>');
		expect(html).toContain('<p>2 of 6 done · 16:05</p>');
		expect(head).toContain('<title>Segments · Run · Performance Coach</title>');
	});

	it('has seven rows: the done ones with their times, Now, the folded rounds, and Add a segment', () => {
		const rows = rowsOf(html);
		expect(rows.map(({ words, trailing, state }) => [words, trailing, state])).toEqual([
			['Warm-up', '10:02', 'done'],
			['Interval 1', '1:33', 'done'],
			['Interval 2', '1:31', 'done'],
			['Interval 3', 'Now', 'current'],
			['Intervals 4 to 6', '400 m each', 'todo'],
			['Cool-down', '10 min', 'todo']
		]);
		expect(html).toMatch(/data-testid="add-segment"/);
		expect(html.match(/<li>/g)).toHaveLength(7);
	});

	it('marks the current row as the step, and the rows to come dim', () => {
		const rows = rowsOf(html);
		expect(rows.map((r) => r.current)).toEqual([false, false, false, true, false, false]);
		expect(rows.map((r) => r.dim)).toEqual([false, false, false, false, true, true]);
	});

	it('sets every trailing word in the 110 px column', () => {
		expect(html.match(/<span class="trailing column">/g)).toHaveLength(6);
	});

	it('closes with Add a segment: quiet, a dialog’s opener, in the last item', () => {
		expect(html).toMatch(
			/<li><button[^>]*class="row quiet"[^>]*aria-haspopup="dialog"[^>]*data-testid="add-segment"[^>]*>\s*<span class="words">Add a segment<\/span>\s*<\/button><\/li><\/ul>/
		);
	});
});

describe('Segments, other runs', () => {
	it('lists a logged recovery as a done row, and never one still to come', () => {
		const logged = [...throughPosition(5)];
		const { html } = draw(runViewOf(logged, { position: 6 }), 6);
		const names = rowsOf(html).map((r) => r.words);
		expect(names).toEqual([
			'Warm-up',
			'Interval 1',
			'Recovery 1',
			'Interval 2',
			'Recovery 2',
			'Interval 3',
			'Intervals 4 to 6',
			'Cool-down'
		]);
		expect(rowsOf(html)[2]).toMatchObject({ trailing: '1:30', state: 'done' });
	});

	it('names the one round left as its own row', () => {
		const logged = [...throughPosition(11)];
		const { html } = draw(runViewOf(logged, { position: 12 }), 12);
		const rows = rowsOf(html);
		expect(rows.at(-2)).toMatchObject({ words: 'Interval 6', trailing: 'Now', state: 'current' });
		expect(rows.at(-1)).toMatchObject({ words: 'Cool-down', trailing: '10 min', state: 'todo' });
	});

	it('shows a run of your own with the one it is at, as its kind', () => {
		const own = runViewOf([], {}, kitOf('Just run', []));
		const { html, words } = draw(own, 1, '0:48');
		expect(words.rows).toEqual([{ name: 'Easy', trailing: 'Now', state: 'current', position: 1 }]);
		expect(rowsOf(html)).toHaveLength(1);
		expect(html).toContain('<p>0 done · 0:48</p>');
	});

	it('keys each row by a position no other row has, in every run it can show', () => {
		const views: [WorkoutView, number][] = [
			[view, 6],
			[runViewOf(throughPosition(5), { position: 6 }), 6],
			[runViewOf(throughPosition(13), { position: 14 }), 14],
			[runViewOf([], { position: 1 }), 1],
			[
				runViewOf(
					[],
					{},
					kitOf('Tempo', [
						seg('warm_up', { durationSeconds: 300 }),
						seg('tempo', { distanceMetres: 3000 })
					])
				),
				2
			]
		];
		for (const [v, position] of views) {
			const positions = segmentsRows(v, segmentItems(v), position, 'km').rows.map(
				(r) => r.position
			);
			expect(new Set(positions).size).toBe(positions.length);
		}
	});
});
