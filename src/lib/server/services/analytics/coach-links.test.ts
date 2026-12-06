/**
 * Where a coach figure links on Progress (services/analytics/index.ts): the view that shows it
 * (v2/14f), never General, which is no longer a view. The trends the coaching memory states
 * (trendsOf: sessions, minutes and load in AU) link to Training load, which draws the minutes and
 * the load; the services that read the database are checked in tests/integration.
 */
import { describe, expect, it } from 'vitest';
import type { LoggedSession } from '../training/history';
import { dashboardPath, trendsOf } from './index';

describe('the coach’s links to Progress', () => {
	it('opens the view a figure is on, with its period', () => {
		expect(dashboardPath('consistency', '4w')).toBe('/progress?view=consistency&period=4w');
		expect(dashboardPath('load', '12w')).toBe('/progress?view=load&period=12w');
	});

	it('links the memory’s trends to Training load, not General', () => {
		const session = {
			id: 'w-1',
			title: 'Strength A',
			kind: 'strength',
			status: 'completed',
			date: '2026-10-26',
			durationSeconds: 3600,
			load: 420
		} as unknown as LoggedSession;
		const trends = trendsOf([session], '2026-11-01', null);
		expect(trends.status).toBe('ok');
		expect(trends.status === 'ok' && trends.dashboard).toBe('/progress?view=load&period=12w');
	});
});
