/**
 * The CI e2e legs (scripts/ci-legs.ts): each leg's shape and shards, the journeys' file filter,
 * the failure paths an evidence run drives, the legs each event runs, and what scripts/ci-scope.ts
 * writes for them (.github/workflows/ci.yml).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
	CHROMIUM_LEGS,
	EVIDENCE_LEGS,
	FAILURE_PATHS,
	fileFilter,
	type Leg,
	JOURNEYS_CHROMIUM,
	JOURNEYS_WEBKIT,
	legsFor,
	NIGHTLY_WEBKIT,
	SEASON_PHONE
} from './ci-legs.ts';
import { CEILING_MINUTES } from './e2e-timing.ts';

const legKey = (leg: Leg) => `${leg.group}/${leg.engine}`;
/** The spec files directly under e2e/, where the journeys live. */
const specs = readdirSync(new URL('../e2e/', import.meta.url));

describe('CHROMIUM_LEGS', () => {
	it('holds whole, well-formed entries of the Chromium groups CI tests', () => {
		for (const leg of CHROMIUM_LEGS) {
			expect(leg.engine, JSON.stringify(leg)).toBe('chromium');
			// `alone` (perf) is absent by the owner's decision: performance is not tested in CI.
			expect(['main', 'serial', 'exclusive'], JSON.stringify(leg)).toContain(leg.group);
			expect(leg.only, JSON.stringify(leg)).toBeUndefined();
			for (const key of ['shard', 'of', 'minutes'] as const) {
				expect(Number.isInteger(leg[key]), `${key} in ${JSON.stringify(leg)}`).toBe(true);
				expect(leg[key], `${key} in ${JSON.stringify(leg)}`).toBeGreaterThanOrEqual(1);
			}
			expect(leg.shard, JSON.stringify(leg)).toBeLessThanOrEqual(leg.of);
		}
	});

	it('bounds each entry by its minutes, within the ceiling and at least 5', () => {
		for (const leg of CHROMIUM_LEGS) {
			expect(leg.minutes, JSON.stringify(leg)).toBeLessThanOrEqual(
				Math.ceil(1.5 * CEILING_MINUTES)
			);
			expect(leg.minutes, JSON.stringify(leg)).toBeGreaterThanOrEqual(5);
		}
	});

	it('has contiguous shards within each group and engine', () => {
		const legs = new Map<string, Leg[]>();
		for (const leg of CHROMIUM_LEGS) legs.set(legKey(leg), [...(legs.get(legKey(leg)) ?? []), leg]);
		for (const [key, shards] of legs) {
			const of = shards[0]!.of;
			expect(
				shards.map((s) => s.of),
				key
			).toEqual(shards.map(() => of));
			expect(
				shards.map((s) => s.shard).sort((a, b) => a - b),
				key
			).toEqual(Array.from({ length: of }, (_, i) => i + 1));
		}
	});
});

describe('the PRD journeys', () => {
	it.each([
		['chromium', JOURNEYS_CHROMIUM],
		['webkit', JOURNEYS_WEBKIT]
	])('on %s: one unsharded serial leg filtered to the journey specs', (engine, leg) => {
		expect(leg).toEqual({
			group: 'serial',
			engine,
			shard: 1,
			of: 1,
			minutes: 15,
			only: 'e2e/journey-'
		});
		// Playwright matches a file filter as a substring of the spec's path.
		expect(specs.filter((file) => `e2e/${file}`.includes(leg.only!)).length).toBeGreaterThan(0);
	});
});

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * The spec files under e2e/ (repo-relative) a leg's file filter selects, read as Playwright reads
 * it: a regular expression with flags `gi`, tested against each spec's absolute path.
 */
function selected(only: string): string[] {
	const re = new RegExp(only, 'gi');
	return readdirSync(path.join(ROOT, 'e2e'), { recursive: true, encoding: 'utf8' })
		.map((file) => `e2e/${file.split(path.sep).join('/')}`)
		.filter((file) => /\.e2e\.ts$/.test(file))
		.filter((file) => {
			re.lastIndex = 0;
			return re.test(path.join(ROOT, file));
		})
		.sort();
}

it('NIGHTLY_WEBKIT runs the PRD journeys and the season on an iPhone, never its desktop twin', () => {
	expect(NIGHTLY_WEBKIT).toMatchObject({ group: 'serial', engine: 'webkit', shard: 1, of: 1 });
	expect(NIGHTLY_WEBKIT.evidence).toBeUndefined();
	expect(NIGHTLY_WEBKIT.minutes).toBeGreaterThanOrEqual(5);
	expect(NIGHTLY_WEBKIT.minutes).toBeLessThanOrEqual(Math.ceil(1.5 * CEILING_MINUTES));
	const journeys = readdirSync(path.join(ROOT, 'e2e'))
		.filter((file) => /^journey-.*\.e2e\.ts$/.test(file))
		.map((file) => `e2e/${file}`);
	expect(journeys.length).toBeGreaterThan(0);
	expect(SEASON_PHONE).toBe('e2e/season.serial.e2e.ts');
	expect(selected(NIGHTLY_WEBKIT.only!)).toEqual([...journeys, SEASON_PHONE].sort());
	expect(selected(NIGHTLY_WEBKIT.only!)).not.toContain('e2e/season-desktop.serial.e2e.ts');
});

const failureFiles = [...new Set(FAILURE_PATHS.flatMap((p) => p.files))].sort();
const isSerial = (file: string) => file.endsWith('.serial.e2e.ts');

describe('FAILURE_PATHS', () => {
	it('names each failure once, with spec files that exist', () => {
		const failures = FAILURE_PATHS.map((p) => p.failure);
		expect(new Set(failures).size).toBe(failures.length);
		for (const { failure, files } of FAILURE_PATHS) {
			expect(files.length, failure).toBeGreaterThan(0);
			for (const file of files) {
				expect(file, failure).toMatch(/^e2e\/[a-z0-9-]+(?:\.[a-z]+)?\.e2e\.ts$/);
				expect(existsSync(path.join(ROOT, file)), `${failure}: ${file} exists`).toBe(true);
			}
		}
	});

	it('lists only files a main or serial leg runs: no perf, exclusive or sweep spec', () => {
		for (const file of failureFiles) {
			expect(file).not.toMatch(/(?:^e2e\/perf[.-]|\.exclusive\.e2e\.ts$|\.sweep\.e2e\.ts$)/);
		}
	});
});

describe('fileFilter', () => {
	it('selects exactly its files, never one whose name only ends like one', () => {
		expect(selected(fileFilter(['e2e/offline.e2e.ts']))).toEqual(['e2e/offline.e2e.ts']);
		expect(selected(fileFilter(['e2e/auth.e2e.ts', 'e2e/offline.e2e.ts']))).toEqual([
			'e2e/auth.e2e.ts',
			'e2e/offline.e2e.ts'
		]);
		expect(() => fileFilter([])).toThrow();
	});
});

describe('EVIDENCE_LEGS', () => {
	it('are whole, unsharded evidence legs with a file filter, within the ceiling', () => {
		expect(EVIDENCE_LEGS.length).toBeGreaterThan(0);
		for (const leg of EVIDENCE_LEGS) {
			expect(leg, JSON.stringify(leg)).toMatchObject({ shard: 1, of: 1, evidence: true });
			expect(['main', 'serial'], JSON.stringify(leg)).toContain(leg.group);
			expect(Number.isInteger(leg.minutes), JSON.stringify(leg)).toBe(true);
			expect(leg.minutes, JSON.stringify(leg)).toBeGreaterThanOrEqual(5);
			expect(leg.minutes, JSON.stringify(leg)).toBeLessThanOrEqual(
				Math.ceil(1.5 * CEILING_MINUTES)
			);
			expect(leg.only, JSON.stringify(leg)).toBeTruthy();
		}
		// One leg per group and engine: their artifact names stay unique within the run.
		const keys = EVIDENCE_LEGS.map(legKey);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('run every failure-path file on Chromium, each in the leg of its group, and nothing else', () => {
		const chromium = EVIDENCE_LEGS.filter((leg) => leg.engine === 'chromium');
		const main = chromium.find((leg) => leg.group === 'main')!;
		const serial = chromium.find((leg) => leg.group === 'serial')!;
		expect(chromium).toEqual([main, serial]);
		expect(selected(main.only!)).toEqual(failureFiles.filter((file) => !isSerial(file)));
		expect(selected(serial.only!)).toEqual(failureFiles.filter(isSerial));
	});

	it('run on WebKit only the failure-path files CI already runs there, the PRD journeys', () => {
		const webkit = EVIDENCE_LEGS.filter((leg) => leg.engine === 'webkit');
		const already = failureFiles.filter((file) => file.includes(JOURNEYS_WEBKIT.only!));
		expect(already.length).toBeGreaterThan(0);
		expect(webkit.map((leg) => leg.group)).toEqual(['serial']);
		expect(selected(webkit[0]!.only!)).toEqual(already);
	});
});

describe('legsFor', () => {
	it('runs every Chromium leg, and the journeys and the season on WebKit, on a scheduled or manual run', () => {
		expect(legsFor('schedule')).toEqual([...CHROMIUM_LEGS, NIGHTLY_WEBKIT]);
		expect(legsFor('workflow_dispatch')).toEqual([...CHROMIUM_LEGS, NIGHTLY_WEBKIT]);
		expect(legsFor('schedule').filter((leg) => leg.engine === 'webkit')).toEqual([NIGHTLY_WEBKIT]);
	});

	it('runs only the journeys on Chromium on a pull request or a push', () => {
		expect(legsFor('pull_request')).toEqual([JOURNEYS_CHROMIUM]);
		expect(legsFor('push')).toEqual([JOURNEYS_CHROMIUM]);
	});

	it('runs only the evidence legs on a manual run with evidence, and ignores it on other events', () => {
		expect(legsFor('workflow_dispatch', true)).toEqual([...EVIDENCE_LEGS]);
		expect(legsFor('workflow_dispatch', false)).toEqual([...CHROMIUM_LEGS, NIGHTLY_WEBKIT]);
		expect(legsFor('schedule', true)).toEqual([...CHROMIUM_LEGS, NIGHTLY_WEBKIT]);
		expect(legsFor('pull_request', true)).toEqual([JOURNEYS_CHROMIUM]);
		for (const event of ['schedule', 'workflow_dispatch', 'pull_request', 'push']) {
			expect(
				legsFor(event).filter((leg) => leg.evidence),
				event
			).toEqual([]);
		}
	});
});

describe('scripts/ci-scope.ts legs output', () => {
	it('writes the scope and the legs of a manual run, one line each', () => {
		const script = fileURLToPath(new URL('./ci-scope.ts', import.meta.url));
		const result = spawnSync(process.execPath, [script], {
			encoding: 'utf8',
			env: { ...process.env, EVENT_NAME: 'workflow_dispatch' }
		});
		expect(result.status, result.stderr).toBe(0);
		const legs = JSON.stringify({ include: [...CHROMIUM_LEGS, NIGHTLY_WEBKIT] });
		expect(result.stdout.split('\n')).toEqual(['scope=full', `legs=${legs}`, '']);
	});

	it('writes the evidence legs for a manual run whose evidence input is true', () => {
		const script = fileURLToPath(new URL('./ci-scope.ts', import.meta.url));
		const run = (evidence: string) =>
			spawnSync(process.execPath, [script], {
				encoding: 'utf8',
				env: { ...process.env, EVENT_NAME: 'workflow_dispatch', EVIDENCE: evidence }
			});
		const evidence = run('true');
		expect(evidence.status, evidence.stderr).toBe(0);
		expect(evidence.stdout.split('\n')).toEqual([
			'scope=full',
			`legs=${JSON.stringify({ include: EVIDENCE_LEGS })}`,
			''
		]);
		const plain = run('false');
		expect(plain.stdout).toContain(
			`legs=${JSON.stringify({ include: [...CHROMIUM_LEGS, NIGHTLY_WEBKIT] })}`
		);
	});
});
