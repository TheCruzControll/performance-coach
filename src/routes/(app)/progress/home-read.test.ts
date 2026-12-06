/**
 * When Progress reads its home again (home-read.ts, v2/14g): back on the home from a view, after
 * the home's read failed, or when the view landed on was read on another day than the list beside
 * it; never between two views on the same day, never when the period changed (the layout ran with
 * it), and never outside Progress.
 */
import { describe, expect, it } from 'vitest';
import { readHomeAgain, type HomeNavigation, type NavigationEnd } from './home-read.ts';

const PROGRESS = '/(app)/progress';
const DAY = '2026-12-05';

const at = (href: string, id: string | null = PROGRESS): NavigationEnd => ({
	route: { id },
	url: new URL(href, 'https://coach.example.test')
});

/** A navigation from `from` to `to`, the home and the view both read on DAY unless given. */
const going = (from: string, to: string, over: Partial<HomeNavigation> = {}): HomeNavigation => ({
	from: at(from),
	to: at(to),
	homeDay: DAY,
	viewDay: new URL(to, 'https://x.test').searchParams.has('view') ? DAY : null,
	...over
});

describe('reading the home again', () => {
	it('reads it on the way back to the home from a view, by link, Back or the rail', () => {
		expect(readHomeAgain(going('/progress?view=strength', '/progress'))).toBe(true);
		expect(readHomeAgain(going('/progress?view=running&period=4w', '/progress?period=4w'))).toBe(
			true
		);
		// An old id is a view too (?view=general opens Consistency).
		expect(readHomeAgain(going('/progress?view=general', '/progress?view=overview'))).toBe(true);
	});

	it('does not read it when a view is picked from the list, or another view, on the same day', () => {
		expect(readHomeAgain(going('/progress', '/progress?view=strength'))).toBe(false);
		expect(readHomeAgain(going('/progress?view=strength', '/progress?view=running'))).toBe(false);
	});

	it('reads it after its read failed, on the way to any screen of Progress', () => {
		const failed = { homeDay: null };
		expect(readHomeAgain(going('/progress', '/progress?view=strength', failed))).toBe(true);
		expect(readHomeAgain(going('/progress?view=strength', '/progress?view=load', failed))).toBe(
			true
		);
	});

	it('reads it when the view landed on was read on another day than the list', () => {
		const later = { viewDay: '2026-12-06' };
		expect(readHomeAgain(going('/progress', '/progress?view=strength', later))).toBe(true);
		expect(readHomeAgain(going('/progress?view=strength', '/progress?view=running', later))).toBe(
			true
		);
		// Before the view's data is in (beforeNavigate), its day is not known.
		expect(readHomeAgain(going('/progress', '/progress?view=strength', { viewDay: null }))).toBe(
			false
		);
	});

	it('leaves it to the layout when the period changes: it ran with the page', () => {
		expect(readHomeAgain(going('/progress?view=strength', '/progress?period=4w'))).toBe(false);
		expect(
			readHomeAgain(going('/progress', '/progress?view=load&period=4w', { homeDay: null }))
		).toBe(false);
		// The period's parameter as SvelteKit compares it: written out, it is another value.
		expect(readHomeAgain(going('/progress?view=strength', '/progress?period=12w'))).toBe(false);
	});

	it('reads nothing on arrival, on leaving Progress, or from a page under it', () => {
		expect(readHomeAgain({ ...going('/progress', '/progress'), from: null })).toBe(false);
		expect(
			readHomeAgain({
				...going('/progress?view=strength', '/today'),
				to: at('/today', '/(app)/today')
			})
		).toBe(false);
		const workouts = at('/progress/workouts', '/(app)/progress/workouts/[[id]]');
		expect(readHomeAgain({ ...going('/progress/workouts', '/progress'), from: workouts })).toBe(
			false
		);
	});
});
