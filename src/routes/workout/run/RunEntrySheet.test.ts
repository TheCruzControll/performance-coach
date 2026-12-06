/**
 * What actually happened as the server renders it (v2/13c, spec 6): the distance and the time as
 * steppers in the owner's unit, the pace worked out under them, the average heart rate as one
 * optional row, and Use with what it holds in words. A sheet's body is mounted by the browser, so
 * the sheet is swapped for one that is always open (tests/fixtures/OpenSheet.svelte). Typing, the
 * focus and Escape are the run page's e2e; what Use sends is run-log.ts's.
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { runViewOf, throughPosition } from '../../../../tests/fixtures/run-view';
import { prefillOf, segmentItems, type SegmentValues } from './run-log.ts';
import RunEntrySheet from './RunEntrySheet.svelte';

vi.mock(
	'#lib/ui/components/BottomSheet.svelte',
	() => import('../../../../tests/fixtures/OpenSheet.svelte')
);

const draw = (initial: SegmentValues, props: Partial<ComponentProps<typeof RunEntrySheet>> = {}) =>
	render(RunEntrySheet, {
		props: { open: true, itemKey: '4:new', unit: 'km', initial, onuse: () => {}, ...props }
	})
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ class="svelte-[a-z0-9]+"/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

const none = { distanceMetres: null, durationSeconds: null, avgHr: null };

/** The text of the element with this test id: its tags dropped, parts joined with a bar. */
function textOf(html: string, testid: string) {
	const open = new RegExp(`<(\\w+)[^>]*data-testid="${testid}"[^>]*>`).exec(html);
	if (!open) return null;
	const rest = html.slice(open.index + open[0].length);
	return rest
		.slice(0, rest.indexOf(`</${open[1]}>`))
		.split(/<[^>]*>/)
		.map((part) => part.trim())
		.filter(Boolean)
		.join('|');
}

/** The value of the input with this test id, or of the first one inside the element that has it. */
const inputOf = (html: string, testid: string) => {
	const own = new RegExp(`<input[^>]*value="([^"]*)"[^>]*data-testid="${testid}"`).exec(html);
	if (own) return own[1];
	const at = html.indexOf(`data-testid="${testid}"`);
	return /<input[^>]*value="([^"]*)"/.exec(html.slice(at))?.[1];
};

describe('What actually happened', () => {
	it('is a dialog named by its title', () => {
		const html = draw({ ...none, distanceMetres: 400, durationSeconds: 101 });
		expect(html).toContain('data-testid="run-entry-sheet"');
		expect(html).toContain('<h2>What actually happened</h2>');
	});

	it('starts from interval 2’s target: 0.4 km in the owner’s unit, the time from the middle of the pace range', () => {
		const view = runViewOf(throughPosition(3), { position: 4 });
		const initial = prefillOf(segmentItems(view).find((i) => i.position === 4)!);
		const html = draw(initial);
		expect(inputOf(html, 'segment-distance')).toBe('0.4');
		expect(html).toMatch(/data-testid="segment-distance"[\s\S]*?<span[^>]*>km<\/span>/);
		expect(inputOf(html, 'segment-time')).toBe('1:33');
		expect(textOf(html, 'use-segment')).toBe('Use 400 m in 1:33');
	});

	it('says the pace worked out from them, per km, and in miles per mile', () => {
		const html = draw({ ...none, distanceMetres: 400, durationSeconds: 101 });
		expect(textOf(html, 'segment-pace')).toBe('4:13 per km');
		expect(html).toMatch(/<p class="pace" aria-live="polite" data-testid="segment-pace">/);
		const miles = draw({ ...none, distanceMetres: 402.336, durationSeconds: 93 }, { unit: 'mi' });
		expect(textOf(miles, 'segment-pace')).toBe('6:12 per mi');
		expect(inputOf(miles, 'segment-distance')).toBe('0.25');
		expect(textOf(miles, 'use-segment')).toBe('Use 0.25 mi in 1:33');
	});

	it('words Use by what it holds, and a long time by the hour', () => {
		expect(textOf(draw({ ...none, durationSeconds: 101 }), 'use-segment')).toBe('Use 1:41');
		expect(textOf(draw({ ...none, distanceMetres: 400 }), 'use-segment')).toBe('Use 400 m');
		const long = draw({ ...none, distanceMetres: 14_200, durationSeconds: 4872 });
		expect(textOf(long, 'use-segment')).toBe('Use 14.2 km in 1:21:12');
	});

	it('shows a dash for a pace it cannot work out', () => {
		expect(textOf(draw({ ...none, durationSeconds: 101 }), 'segment-pace')).toBe('—');
	});

	it('with neither asks for one under Time and holds Use', () => {
		const html = draw(none);
		expect(html).toContain('Enter a distance or a time');
		expect(html).toMatch(/<button[^>]*disabled[^>]*data-testid="use-segment"/);
		expect(textOf(html, 'use-segment')).toBe('Use');
	});

	it('holds Use until the store is open, and leaves it free once there are values', () => {
		const values = { ...none, distanceMetres: 400, durationSeconds: 101 };
		expect(draw(values)).not.toMatch(/<button[^>]*disabled[^>]*data-testid="use-segment"/);
		expect(draw(values, { disabled: true })).toMatch(
			/<button[^>]*disabled[^>]*data-testid="use-segment"/
		);
	});
});

describe('What actually happened: the heart rate', () => {
	const values = { ...none, distanceMetres: 400, durationSeconds: 101 };

	it('is one optional row that says Add until there is one', () => {
		const html = draw(values);
		expect(html).toMatch(/data-testid="segment-hr-row"/);
		expect(textOf(html, 'segment-hr-row')).toContain('Average heart rate');
		expect(textOf(html, 'segment-hr-row')).toContain('Add');
		expect(html).toMatch(/data-testid="segment-hr"/);
	});

	it('says the rate it has, in bpm', () => {
		const html = draw({ ...values, avgHr: 148 });
		expect(textOf(html, 'segment-hr-row')).toContain('148 bpm');
		expect(inputOf(html, 'segment-hr')).toBe('148');
	});

	it('out of 20 to 250 says so under its row, and holds Use', () => {
		const html = draw({ ...values, avgHr: 300 });
		expect(html).toContain('Heart rate between 20 and 250');
		expect(html).toMatch(/<button[^>]*disabled[^>]*data-testid="use-segment"/);
		expect(html).not.toContain('Enter a distance or a time');
	});
});
