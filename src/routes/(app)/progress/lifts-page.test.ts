/**
 * All lifts' page as it renders (LiftsPage, spec v2/15 8), over the lists the server builds
 * (screens/lifts.ts liftsPage): the title, the one search field with its icon, its status line and
 * the rows, each a link; and the page with nothing to list: its sentence, its lead and the one row on.
 * Rendered on the server, as without JavaScript: the field filters nothing and every row is there.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import type { StrengthDashboard } from '#lib/server/services/analytics/strength.ts';
import LiftsPageView from './LiftsPage.svelte';
import { liftsPage } from './screens/lifts.ts';
import type { LiftsPage, ScreenState } from './screen.ts';

const BACK = { href: '/progress?view=strength', label: 'Strength' };

/** The page's lists from the real builder, over lifts done without a load (no figure to work out). */
function pageOf(
	period: Period,
	lifts: { id: string; name: string; sessions: number }[],
	state: ScreenState | null = null
): LiftsPage {
	const d = {
		units: { weight: 'kg', distance: 'km' },
		window: { period },
		keyLifts: []
	} as unknown as StrengthDashboard;
	return liftsPage(
		d,
		lifts.map(({ id, name, sessions }) => ({ exerciseId: id, name, sessions, figure: null })),
		state
	);
}

const LIFTS = [
	{ id: 'wheel', name: 'Ab wheel', sessions: 1 },
	{ id: 'pull', name: 'Pull-up', sessions: 3 },
	{ id: 'dip', name: 'Dip', sessions: 2 }
];

const html = (lifts: LiftsPage | null, period: Period = '12w') =>
	render(LiftsPageView, { props: { lifts, back: BACK, period } }).body;

describe('All lifts, with lifts', () => {
	const body = html(pageOf('12w', LIFTS));

	it('is titled by its name, and is the closer page the walks wait for', () => {
		expect(body).toMatch(/<h1[^>]*data-testid="lifts-title"[^>]*>Lifts<\/h1>/);
		expect(body).toContain('data-testid="closer-page"');
		expect(body).toContain('data-detail="lifts"');
		expect(body).not.toContain('detail-statement');
	});

	it('has one search field: a search box named by its hidden label, with its icon, outside any form', () => {
		const field = /<input[^>]*data-testid="lift-search"[^>]*>/.exec(body)![0];
		expect(field).toContain('type="search"');
		expect(field).toContain('placeholder="Search lifts"');
		expect(field).toContain('autocomplete="off"');
		expect(field).toContain('enterkeyhint="search"');
		expect(field).toContain('maxlength="80"');
		expect(body).toMatch(/<label[^>]*visually-hidden[^>]*>Search lifts(<!--[^>]*-->)*<\/label>/);
		expect(body.match(/<input/g)).toHaveLength(1);
		expect(body).not.toContain('<form');
		// The magnifier is drawn from the sprite, beside the field and not part of its label.
		expect(body).toMatch(/<span class="icon[^"]*"><svg[\s\S]*?#search"/);
	});

	it('says the count in a polite status, and lists every lift, alphabetical, each a link', () => {
		expect(body).toMatch(/<p[^>]*role="status"[^>]*>\s*3 lifts\s*<\/p>/);
		const hrefs = [...body.matchAll(/<a[^>]*href="(\/progress\/exercises\/[^"]*)"/g)].map(
			(m) => m[1]
		);
		expect(hrefs).toEqual([
			'/progress/exercises/wheel?from=lifts',
			'/progress/exercises/dip?from=lifts',
			'/progress/exercises/pull?from=lifts'
		]);
		expect(body).toContain('data-testid="lifts-rows"');
		expect(body.match(/data-testid="other-lift"/g)).toHaveLength(3);
		expect(body).not.toContain('lifts-none');
	});

	it('names a lift done without a load by its sessions in the period', () => {
		expect(body).toContain('Pull-up, 3 sessions in these weeks');
		expect(body).toContain('1 session');
	});
});

describe('All lifts, with nothing to list', () => {
	it('says an empty period in the lifts’ words and offers the next longer one, with no search', () => {
		const state = { kind: 'empty_period' } as ScreenState;
		const body = html(pageOf('4w', [], state), '4w');
		expect(body).toContain('No lifts in the last 4 weeks');
		expect(body).toContain('Your earlier lifts are still here.');
		expect(body).toMatch(
			/<a[^>]*href="\/progress\/strength\/lifts"[^>]*data-testid="lifts-look-back"[^>]*>[\s\S]*Look back over 12 weeks/
		);
		expect(body).not.toContain('data-testid="lift-search"');
		expect(body).not.toContain('detail-empty');
		// Named by its name, which is the page's h1 whatever it says.
		expect(body).toMatch(/<h1 class="visually-hidden">Lifts<\/h1>/);
		expect(body).toMatch(/<h2[^>]*data-testid="detail-statement"/);
	});

	it('says the view’s own words in its states, and ends in the way back to the view', () => {
		const state = {
			kind: 'new',
			statement: 'No lifting yet',
			lead: 'Log a strength session and your lifts show here.'
		} as ScreenState;
		const body = html(pageOf('12w', [], state));
		expect(body).toContain('No lifting yet');
		expect(body).toContain('Log a strength session and your lifts show here.');
		expect(body).toMatch(
			/<a[^>]*href="\/progress\?view=strength"[^>]*data-testid="detail-empty"[^>]*>[\s\S]*Strength/
		);
		expect(body).not.toContain('data-testid="lift-search"');
		expect(body).not.toContain('lifts-look-back');
	});

	it('says there is nothing to show when the read gave no lifts at all', () => {
		const body = html(null, '26w');
		expect(body).toContain('Nothing to show here for the last 6 months');
		expect(body).toContain('It shows here once there is something to read.');
		expect(body).toContain('data-testid="detail-empty"');
	});
});
