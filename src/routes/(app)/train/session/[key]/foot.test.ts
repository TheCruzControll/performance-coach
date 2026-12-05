import { describe, expect, it } from 'vitest';
import { startLink } from '#lib/ui/program/start-link.ts';
import { footAction, type FootSession } from './foot.ts';

const LINEAGE = '00000000-0000-4000-8000-000000000081';
const TODAY = '2026-11-18';

const session = (over: Partial<FootSession> = {}): FootSession => ({
	lineage: LINEAGE,
	date: TODAY,
	today: TODAY,
	start: startLink({ lineage: LINEAGE, status: 'planned' }),
	...over
});

/** The device's workout in progress, started from `plannedLineage`. */
const active = (plannedLineage: string | null) => ({ plannedLineage, href: '/workout/session' });

describe('footAction', () => {
	it('starts a planned session: amber on its own day, quiet on any other', () => {
		expect(footAction(session(), null)).toEqual({
			id: 'start-workout',
			label: 'Start',
			href: `/workout?start=${LINEAGE}`,
			primary: true
		});
		expect(footAction(session({ date: '2026-11-20' }), null)).toMatchObject({
			id: 'start-workout',
			label: 'Start it today',
			primary: false
		});
		// A workout in progress from another session, or an ad-hoc one, changes nothing.
		expect(footAction(session(), active('another'))).toMatchObject({ id: 'start-workout' });
		expect(footAction(session(), active(null))).toMatchObject({ id: 'start-workout' });
	});

	it('resumes the workout in progress on this device, in amber, whatever its day', () => {
		expect(footAction(session({ date: '2026-11-20' }), active(LINEAGE))).toEqual({
			id: 'resume-workout',
			label: 'Resume',
			href: '/workout/session',
			primary: true
		});
	});

	it('offers nothing once done, even when a stale workout on the device names the session', () => {
		const done = session({ start: startLink({ lineage: LINEAGE, status: 'completed' }, 'w1') });
		expect(footAction(done, null)).toBeNull();
		expect(footAction(done, active(LINEAGE))).toBeNull();
	});

	it('offers nothing once skipped or on an older version, which have no way in', () => {
		expect(footAction(session({ start: null }), null)).toBeNull();
		expect(footAction(session({ start: null }), active(LINEAGE))).toBeNull();
	});
});
