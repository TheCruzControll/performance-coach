/**
 * Add a segment as the server renders it (v2/13c, spec 7.2): a sheet titled by its words with one
 * row for each of the app's eight kinds, in SEGMENT_WORDS' order, the one picked last the current
 * row with a check. A sheet's rows are mounted by the browser, so the sheet is swapped for one
 * that is always open (tests/fixtures/OpenSheet.svelte). A tap is the run page's e2e.
 */
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { RunSegmentKind } from '#lib/domain/training/vocabulary.ts';
import { SEGMENT_WORDS } from './run-log.ts';
import AddSegmentSheet from './AddSegmentSheet.svelte';

vi.mock(
	'#lib/ui/components/BottomSheet.svelte',
	() => import('../../../../tests/fixtures/OpenSheet.svelte')
);

const draw = (current: RunSegmentKind) =>
	render(AddSegmentSheet, { props: { open: true, current, onpick: () => {} } })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ class="svelte-[a-z0-9]+"/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

const rowsOf = (html: string) =>
	[...html.matchAll(/<button[^>]*data-testid="add-segment-kind"[^>]*>[\s\S]*?<\/button>/g)].map(
		(m) => ({
			words: /<span class="kind">([^<]*)/.exec(m[0])?.[1],
			current: m[0].includes('aria-current="step"'),
			check: m[0].includes('<svg')
		})
	);

describe('Add a segment', () => {
	it('is a dialog titled Add a segment', () => {
		const html = draw('easy');
		expect(html).toContain('data-testid="add-segment-sheet"');
		expect(html).toContain('<h2>Add a segment</h2>');
	});

	it('lists the eight kinds in the order the app has them, as rows that pick one', () => {
		const rows = rowsOf(draw('easy'));
		expect(rows.map((r) => r.words)).toEqual([
			'Warm-up',
			'Easy',
			'Steady',
			'Tempo',
			'Interval',
			'Recovery',
			'Long',
			'Cool-down'
		]);
		expect(rows.map((r) => r.words)).toEqual(Object.values(SEGMENT_WORDS));
	});

	it('marks the kind picked last, and only it, as current with a check', () => {
		expect(rowsOf(draw('easy')).map((r) => [r.words, r.current, r.check])).toEqual([
			['Warm-up', false, false],
			['Easy', true, true],
			['Steady', false, false],
			['Tempo', false, false],
			['Interval', false, false],
			['Recovery', false, false],
			['Long', false, false],
			['Cool-down', false, false]
		]);
		const tempo = rowsOf(draw('tempo'));
		expect(tempo.filter((r) => r.current).map((r) => r.words)).toEqual(['Tempo']);
	});
});
