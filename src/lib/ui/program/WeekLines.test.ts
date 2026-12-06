/**
 * A week's lines as the server renders them (v2/07; v2/08c's `current`): on a session's own page
 * at a desk the week beside it marks that session's line as the page, and nothing else; Train,
 * which passes no `current`, marks none.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { weekLines, type LineDay } from './week-lines';
import WeekLines from './WeekLines.svelte';

const TODAY = '2026-11-18';
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const session = (title: string) => ({
	lineage: title.toLowerCase().replace(/ /g, '-'),
	title,
	status: 'planned' as const,
	estMinutes: 60
});
const DAYS: LineDay[] = WEEKDAYS.map((weekday, i) => ({
	date: `2026-11-${String(16 + i).padStart(2, '0')}`,
	weekday,
	sessions: [[session('Lower body')], [], [session('Intervals')], [session('Long run')]][i] ?? []
}));

const body = (current?: string) =>
	render(WeekLines, {
		props: {
			lines: weekLines(DAYS, TODAY),
			label: 'Week 3 of 14 · Build',
			href: (lineage: string) => `/train/session/${lineage}`,
			current
		}
	}).body;

describe('WeekLines', () => {
	it('marks the line of the session whose page it is as the page, and only it', () => {
		const html = body('long-run');
		expect(html.match(/aria-current="page"/g)).toHaveLength(1);
		expect(html).toMatch(/href="\/train\/session\/long-run"[^>]*aria-current="page"/);
		// The list knows a line is picked: today's line then keeps its colour, not its 600.
		expect(html).toMatch(/<ul class="[^"]*\bpicked\b/);
	});

	it('marks no line where no session is the page, as on Train', () => {
		const html = body();
		expect(html).not.toContain('aria-current');
		expect(html).not.toMatch(/<ul class="[^"]*\bpicked\b/);
	});
});
