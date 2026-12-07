/**
 * The coach's COROS read on real Postgres (plan/coros-fitness-sync.md, S6): get_coros_fitness
 * answers from the stored snapshots, every value a fact with a coros source, nulls left null,
 * stale snapshots flagged, and the output valid against its schema.
 */
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { toolContext } from '../../../src/lib/server/agent/tools/context';
import { COROS_TOOLS } from '../../../src/lib/server/agent/tools/coros';
import type { CoachTool } from '../../../src/lib/server/agent/tools/define';
import { executeToolCalls } from '../../../src/lib/server/agent/tools/execute';
import { createCorosRepository, type Executor } from '../../../src/lib/server/db';
import { toolRuntime, type ResolvedCoachDeps } from '../../../src/lib/server/services/coach/shared';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const TOOL = COROS_TOOLS[0]! as CoachTool<ResolvedCoachDeps>;
const TODAY = '2026-12-07';
const NOW = () => new Date('2026-12-07T18:00:00Z');

async function read(db: Executor, ownerId: string, today = TODAY) {
	const ctx = toolContext({
		session: { ownerId },
		message: { threadId: crypto.randomUUID(), runId: crypto.randomUUID(), text: '', entry: null },
		day: { today, timeZone: 'UTC' },
		runtime: toolRuntime({ db, now: NOW }),
		signal: new AbortController().signal,
		deadlineAt: Date.now() + 60_000,
		matchExercise: () => null
	});
	const { outcomes } = await executeToolCalls(
		[{ id: 'toolu_01Coros', name: 'get_coros_fitness', input: {} }],
		ctx,
		{ tools: [TOOL] }
	);
	const [outcome] = outcomes;
	expect(outcome!.error).toBeNull();
	expect(z.safeParse(TOOL.outputSchema, outcome!.output).success).toBe(true);
	return outcome!.output as Record<string, unknown>;
}

const snapshot = (takenOn: string, vo2max: number | null, restingHr: number) => ({
	takenOn,
	takenAt: NOW(),
	vo2max,
	thresholdPaceSecondsPerKm: 292,
	racePredictions: vo2max ? { '5k': 1300, half_marathon: 5970 } : {},
	recoveryPct: null,
	recoveryLevel: null,
	trainingLoad: null,
	restingHr,
	hrvMs: 68,
	sleepScore: 79,
	sleepSeconds: 25_500,
	sleepOn: takenOn,
	raw: {}
});

describe('get_coros_fitness', () => {
	it('says not connected, then not synced yet', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await read(db, owner)).toEqual({ status: 'not_connected' });
			await createCorosRepository(db).connect(
				owner,
				{
					mcpUrl: 'https://mcpus.coros.com/mcp',
					clientId: 'c',
					accessTokenSealed: 'a',
					accessExpiresAt: NOW(),
					refreshTokenSealed: 'r'
				},
				NOW()
			);
			expect(await read(db, owner)).toEqual({ status: 'insufficient_data' });
		});
	});

	it('gives the newest snapshot as COROS facts, with the trend oldest first', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertSnapshot(owner, snapshot('2026-11-20', null, 57), NOW());
			await repo.upsertSnapshot(owner, snapshot('2026-12-07', 51, 55), NOW());
			const out = await read(db, owner);
			const source = {
				type: 'coros',
				id: '2026-12-07',
				label: 'COROS 2026-12-07',
				date: '2026-12-07'
			};
			expect(out).toMatchObject({
				status: 'ok',
				takenOn: '2026-12-07',
				stale: false,
				fitness: {
					vo2max: { value: 51, sources: [source] },
					thresholdPace: '4:52 /km',
					racePredictions: [
						{ race: '5k', seconds: 1300, time: '21:40' },
						{ race: 'half_marathon', seconds: 5970, time: '1:39:30' }
					]
				},
				recovery: { percent: null, level: null },
				lastNight: { sleepMinutes: { value: 425 }, restingHr: { value: 55 } }
			});
			expect(out.trend).toEqual([
				{ on: '2026-11-20', vo2max: null, restingHr: 57, hrvMs: 68 },
				{ on: '2026-12-07', vo2max: 51, restingHr: 55, hrvMs: 68 }
			]);
		});
	});

	it('flags a snapshot over two days old as stale', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await createCorosRepository(db).upsertSnapshot(owner, snapshot('2026-12-01', 51, 55), NOW());
			expect(await read(db, owner)).toMatchObject({ status: 'ok', stale: true });
		});
	});

	it('is an analytics read', () => {
		expect(TOOL.entry).toEqual({ group: 'analytics', effect: 'read', drafts: false });
		expect(TOOL.definition.strict).toBe(false);
	});
});
