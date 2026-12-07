/**
 * The 'today' fixture on every weekday (program-fixtures.ts). Today's e2e (today-plan.serial.e2e.ts)
 * skips both of today's sessions and expects the day to read Skipped. A block whose last week has
 * every session done or skipped is to review before it ends (cycle.ts, weekly.ts allDone), and a
 * block to review is Today's day (plan.server.ts, rule 4). So on no weekday may today's sessions
 * be all of week 1's, the baseline block's last: on a Monday they once were, and Today read
 * block-end.
 */
import { describe, expect, it } from 'vitest';
import { addDays } from '../../domain/calendar';
import { allDone } from '../services/reviews/weekly';
import { programFixture } from './program-fixtures';

/** A Monday. */
const MONDAY = '2026-12-07';
const WEEK = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(MONDAY, n));

describe("the 'today' fixture", () => {
	it.each(WEEK)('on %s, resolving today’s sessions leaves the baseline block running', (today) => {
		const [baseline] = programFixture('today', { monday: MONDAY, today }).blocks;
		expect(baseline!.endsOn >= today, 'the block has not ended').toBe(true);
		const sessions = baseline!.weeks.at(-1)!.sessions;
		expect(sessions.filter((s) => s.date === today).map((s) => s.title)).toEqual([
			'Full body',
			'Muay Thai class'
		]);
		const lineages = sessions.map((s, i) => ({ lineage: `s${i}`, date: s.date }));
		const skipped = lineages.map((s) => ({
			...s,
			status: s.date === today ? 'skipped' : 'planned'
		}));
		expect(allDone(skipped, new Set()), 'today’s skipped').toBe(false);
		const done = new Set(lineages.filter((s) => s.date === today).map((s) => s.lineage));
		const planned = lineages.map((s) => ({ ...s, status: 'planned' }));
		expect(allDone(planned, done), 'today’s done').toBe(false);
	});

	it('on a Monday, tomorrow stays a rest day: the other day today-plan taps with none before', () => {
		const plan = programFixture('today', { monday: MONDAY, today: MONDAY });
		const dates = plan.blocks[0]!.weeks[0]!.sessions.map((s) => s.date);
		expect(dates).not.toContain(addDays(MONDAY, 1));
	});
});
