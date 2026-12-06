/**
 * The segment screen as the server renders it (v2/13c, spec 4): the words are run-screen.ts's
 * (segmentScreen), built here from a run the real domain projects, so this says how they are laid
 * out: the hidden heading, the label and dashes that open Segments, the XL and M numerals as
 * buttons, the hint with the room of the longest, Done and the one link, and what changes when the
 * device could not save the segment or the store is not open. Clicks, the half second Done waits
 * and the keyboard are the run page's e2e.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import {
	kitOf,
	RUN_KIT,
	runViewOf,
	seg,
	throughPosition
} from '../../../../tests/fixtures/run-view';
import type { WorkoutView } from '#lib/domain/workout/index.ts';
import { freeItem, segmentItems } from './run-log.ts';
import { FREE_HINT, LOGGED_HINT, NOT_SAVED_SEGMENT, segmentScreen } from './run-screen.ts';
import SegmentScreen from './SegmentScreen.svelte';

/** The screen for the segment at `position` of `view`, `kept` seconds in. */
function draw(
	view: WorkoutView,
	position: number,
	kept: number,
	props: Partial<ComponentProps<typeof SegmentScreen>> = {}
) {
	const items = segmentItems(view);
	const item = items.find((i) => i.position === position) ?? freeItem(position, 'easy');
	const words = segmentScreen(view, items, item, view.kit?.units.distance ?? 'km', kept);
	const { body, head } = render(SegmentScreen, {
		props: {
			words,
			title: view.workout.title,
			itemKey: `${position}:${item.logged?.id ?? 'new'}`,
			ondone: () => {},
			onmore: () => {},
			onnumber: () => {},
			onsegments: () => {},
			...props
		}
	});
	const clean = (html: string) =>
		html.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');
	return { html: clean(body), head: clean(head), words };
}

/** The text inside the element with this test id, tags dropped, spaces folded. */
function textOf(html: string, testid: string) {
	const open = new RegExp(`<(\\w+)[^>]*data-testid="${testid}"[^>]*>`).exec(html);
	if (!open) return null;
	const rest = html.slice(open.index + open[0].length);
	const inner = rest.slice(0, rest.indexOf(`</${open[1]}>`));
	return inner
		.split(/<[^>]*>/)
		.map((part) => part.trim())
		.filter(Boolean)
		.join('|');
}

const dashes = (html: string) =>
	[...html.matchAll(/<span class="dash" data-state="(\w+)">/g)].map((m) => m[1]);

describe('the segment screen: Interval 2 of 6', () => {
	const view = runViewOf(throughPosition(3), { position: 4 });
	const { html, head } = draw(view, 4, 48);

	it('is one region named by a heading that only assistive tech reads', () => {
		expect(html).toMatch(
			/<section class="segment" aria-labelledby="segment-name" data-testid="run-entry">/
		);
		expect(html).toMatch(
			/<h2 id="segment-name" class="visually-hidden" data-testid="segment-name">Interval 2 of 6<\/h2>/
		);
	});

	it('says the label, which opens Segments, with its hidden words', () => {
		expect(html).toMatch(/<button type="button" class="label"[^>]*data-testid="run-label">/);
		expect(textOf(html, 'run-label')).toBe('Interval 2 of 6|, all segments');
	});

	it('draws the repeat group’s six dashes, done, current and to do, and names them', () => {
		expect(dashes(html)).toEqual(['done', 'current', 'todo', 'todo', 'todo', 'todo']);
		expect(textOf(html, 'run-dashes')).toBe('1 of 6 done, all segments');
		expect(html).not.toContain('class="label alone"');
	});

	it('shows the distance as 400 and m, the pace asked as 3:45 to 4:00 per km, and the kept time', () => {
		expect(textOf(html, 'run-xl')).toBe('400|m');
		expect(html).toMatch(
			/<button[^>]*class="xl"[^>]*aria-haspopup="dialog"[^>]*data-testid="run-xl"/
		);
		expect(textOf(html, 'run-m')).toBe('3:45 to 4:00|per km');
		expect(textOf(html, 'run-hint')).toBe('0:48 so far');
	});

	it('has Done, filled, and the one link', () => {
		expect(html).toMatch(
			/<button type="button" class="done"[^>]*data-testid="log-segment">Done<\/button>/
		);
		expect(html).toMatch(
			/<button type="button" class="link" aria-haspopup="dialog"[^>]*data-testid="run-more">Something went differently<\/button>/
		);
		expect(html).not.toContain('aria-disabled');
	});

	it('keeps the room of the hint it could become, hidden from assistive tech', () => {
		expect(html).toContain(`<p class="ghost" aria-hidden="true">${LOGGED_HINT}</p>`);
		expect(html).toContain(`<p class="ghost" aria-hidden="true">${NOT_SAVED_SEGMENT}</p>`);
	});

	it('sets the document’s title', () => {
		expect(head).toContain('<title>Intervals · Run · Performance Coach</title>');
	});
});

describe('the segment screen: a warm-up, a steady run, a free segment, a logged one', () => {
	it('shows the warm-up’s time with no dashes and no M row, its label 36 above the numeral', () => {
		const { html } = draw(runViewOf(), 1, 120);
		expect(textOf(html, 'run-label')).toBe('Warm-up|, all segments');
		expect(html).toContain('class="label alone"');
		expect(html).not.toContain('run-dashes');
		expect(textOf(html, 'run-xl')).toBe('10:00');
		expect(html).not.toContain('data-testid="run-m"');
		expect(textOf(html, 'run-hint')).toBe('Zone 2 · 2:00 so far');
	});

	it('shows a steady run by the workout’s title, with its intensity and no kept time', () => {
		const view = runViewOf(
			[],
			{},
			kitOf('Long run', [seg('long', { distanceMetres: 14_000, hrZone: 2, targetRpe: 4 })])
		);
		const { html } = draw(view, 1, 75);
		expect(html).toContain('>Long run</h2>');
		expect(html).not.toContain('run-dashes');
		expect(textOf(html, 'run-xl')).toBe('14|km');
		expect(textOf(html, 'run-hint')).toBe('Zone 2 · effort 4');
	});

	it('shows a free segment as its kind, the kept time ticking, and says what Done asks for', () => {
		const view = runViewOf([], {}, kitOf('Just run', []));
		const { html } = draw(view, 1, 48);
		expect(textOf(html, 'run-label')).toBe('Easy|, all segments');
		expect(textOf(html, 'run-xl')).toBe('0:48');
		expect(html).not.toContain('data-testid="run-m"');
		expect(textOf(html, 'run-hint')).toBe(FREE_HINT);
	});

	it('shows a logged segment with what was logged, its pace, and says a number changes it', () => {
		const view = runViewOf([...throughPosition(3), [4, 400, 93]], { position: 4 });
		const { html } = draw(view, 4, 0);
		expect(textOf(html, 'run-xl')).toBe('400|m');
		expect(textOf(html, 'run-m')).toBe('3:53|per km');
		expect(textOf(html, 'run-hint')).toBe(LOGGED_HINT);
		// The hint it shows is not also a ghost.
		expect(html.match(new RegExp(LOGGED_HINT, 'g'))).toHaveLength(1);
	});

	it('shows miles in miles', () => {
		const view = runViewOf(
			throughPosition(3),
			{ position: 4 },
			{ ...RUN_KIT, units: { ...RUN_KIT.units, distance: 'mi' } }
		);
		const { html } = draw(view, 4, 10);
		expect(textOf(html, 'run-xl')).toBe('0.25|mi');
		expect(textOf(html, 'run-m')).toBe('6:02 to 6:26|per mi');
	});
});

describe('the segment screen: not saved, and the store not open', () => {
	const view = runViewOf(throughPosition(3), { position: 4 });

	it('says it once in red, an alert, reads Try again, and its numerals are not buttons', () => {
		const { html } = draw(view, 4, 48, { unsaved: true });
		expect(html).toMatch(
			/<p class="hint error" role="alert" data-testid="not-saved">This device couldn’t save the segment\.<\/p>/
		);
		expect(html).not.toContain('data-testid="run-hint"');
		expect(textOf(html, 'log-segment')).toBe('Try again');
		expect(html).toMatch(/<p class="xl" data-testid="run-xl">/);
		expect(html).toMatch(/<p class="m" data-testid="run-m">/);
	});

	it('marks Done and the numerals aria-disabled until the store is open', () => {
		const { html } = draw(view, 4, 48, { disabled: true });
		expect(html).toMatch(/class="done"[^>]*aria-disabled="true"/);
		expect(html.match(/aria-disabled="true"/g)).toHaveLength(3);
	});
});
