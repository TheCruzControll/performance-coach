/**
 * Before you start as the server renders it (v2/10h, v2/13g): a planned run is the same screen as
 * a strength session's, its lines in place of the exercise rows. Sizes, hairlines and the Start
 * button's place are CSS; the e2e measures them (workout-start.serial.e2e.ts).
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import BeforeStart from './BeforeStart.svelte';

const kits = workoutDayKits({ date: '2026-11-06' });

const draw = (kit: unknown, props: Record<string, unknown> = {}) =>
	render(BeforeStart, { props: { kit, onstart: () => {}, ...props } as never })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '')
		.replace(/\s+/g, ' ');

/** The text of every `li`, one string each. */
const items = (html: string) =>
	[...html.matchAll(/<li>(.*?)<\/li>/g)].map((m) =>
		m[1]!
			.replace(/<[^>]+>/g, '|')
			.replace(/\|+/g, '|')
			.replace(/^\||\|$/g, '')
			.trim()
	);

describe('Before you start, a run', () => {
	const html = draw(kits.run);

	it('says the title, the time, and the plan as three lines', () => {
		expect(html).toMatch(/<h1[^>]*>Intervals<\/h1>/);
		expect(html).toContain('<p>About 38 min</p>');
		expect(items(html)).toEqual([
			'Warm-up| |10 min, Zone 2',
			'6 × 400 m| |3:45 to 4:00 per km, 1:30 recovery',
			'Cool-down| |10 min, Zone 2'
		]);
	});

	it('keeps Back, Change and Start as the strength session’s', () => {
		expect(html).toContain('data-testid="before-start-back"');
		expect(html).toContain('data-testid="change-session"');
		expect(html).toContain('data-testid="start-workout"');
		expect(html).toContain('data-testid="before-start"');
	});

	it('draws no line list for a strength session, and no exercise rows for a run', () => {
		expect(html).not.toContain('class="load');
		expect(draw(kits.strength)).not.toContain('class="lines"');
	});
});

describe('Before you start, a strength session', () => {
	it('is the exercise rows, as it was', () => {
		const html = draw(kits.strength);
		expect(html).toMatch(/<h1[^>]*>Lower body &amp; pull<\/h1>/);
		expect(html).toContain('Five exercises');
		expect(html).toContain('Back squat');
	});
});
