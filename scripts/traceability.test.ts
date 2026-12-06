/**
 * The traceability matrix holds (scripts/traceability.ts): every word of the PRD and every
 * milestone criterion has a row, every row's quote names one place, its targets exist, its test
 * proofs name tests that run and did not fail in the last full run, and a row with no evidence
 * fails unless it carries a gap. `STRICT=1` allows no gap. The committed docs/traceability.md
 * equals a fresh render.
 *
 * `pnpm docs:traceability` runs this file with TRACEABILITY_DOC=write and writes the doc.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { legsFor } from './ci-legs.ts';
import { isStrict } from './lib/docs-scan.ts';
import { fsTree, memoryTree, REPO_ROOT } from './lib/docs-tree.ts';
import {
	check,
	codeSince,
	counts,
	isTested,
	judged,
	MATRIX,
	MILESTONES,
	PRD,
	prdBlocks,
	render,
	sectionTitles,
	status,
	testedScripts,
	TOOLS,
	type CodeSince
} from './traceability.ts';
import { FULL_RUN } from './traceability/full-run.ts';
import {
	e2eOutcomes,
	failedTests,
	legArtifact,
	legJob,
	recordRun,
	refusals,
	type PlaywrightReport,
	type RunView
} from './traceability/record-run.ts';
import { declaredTests } from './traceability/test-titles.ts';
import { CONTEXT, ROWS } from './traceability/rows/index.ts';
import type { Context, E2eOutcome, FullRun, Requirement } from './traceability/types.ts';

const WRITE = process.env.TRACEABILITY_DOC === 'write';

const prd =
	'# PRD\n\n> About.\n\n## 7. Workout\n\nLog a set fast,\nwith one hand.\n\n- Rest timer between sets\n';
const milestones =
	'# Milestones\n\n## M4 — Workout [§7]\n\nAcceptance criteria:\n\n1. Playwright: start a workout.\n';
const spec = [
	'// logs a set in a comment',
	"test('logs a set with one hand', () => {});",
	"test.describe('the rest timer', () => {",
	'\ttest(',
	"\t\t'counts down between sets',",
	'\t\t() => {}',
	'\t);',
	"\ttest.skip('rings at zero', () => {});",
	"\ttest.fixme('pauses with the screen locked', () => {});",
	'\ttest(`${screen} keeps its place on a reload`, () => {});',
	'});',
	"const route = '/workout/history';"
].join('\n');
const files = {
	[PRD]: prd,
	[MILESTONES]: milestones,
	[TOOLS]: '### `get_current_workout`\n',
	'src/routes/workout/+page.svelte': '',
	'e2e/workout.e2e.ts': spec,
	'e2e/auth.setup.ts':
		"import { test as setup } from '@playwright/test';\nsetup('the owner signs up with a passkey', () => {});",
	'scripts/explain/history.cases.ts': [
		"const INDEXES = ['sets_by_week_idx', 'sets_by_exercise_idx'];",
		"const CASES: Case[] = [['sets by week', INDEXES, () => q.sets]];",
		"it.each(CASES)('%s', () => {});"
	].join('\n'),
	'docs/performance.md': 'INP p75 is 88 ms'
};
const proven: Requirement = {
	id: '7.1',
	quote: 'Log a set fast, with one hand.',
	surface: 'screen',
	meets: ['src/routes/workout/+page.svelte'],
	proof: [{ kind: 'e2e', file: 'e2e/workout.e2e.ts', title: 'logs a set with one hand' }]
};
const timer: Requirement = { ...proven, id: '7.2', quote: 'Rest timer between sets' };
const criterion: Requirement = { ...proven, id: 'M4.1', quote: 'Playwright: start a workout.' };
const passed: FullRun = {
	run: 7,
	head: 'abc1234',
	date: '2026-12-04',
	failed: [],
	e2e: { 'e2e/workout.e2e.ts': { 'logs a set with one hand': 'passed' } }
};
const errors = (
	rows: Requirement[],
	strict = false,
	context: Context[] = [],
	{ tree = memoryTree(files), run = passed, since = 'tested' as CodeSince } = {}
) => check(rows, context, tree, { strict, run, codeSince: () => since });
/** The fixture tree with §7 holding `body` in place of its blocks. */
const section7 = (body: string) =>
	memoryTree({ ...files, [PRD]: `# PRD\n\n## 7. Workout\n\n${body}\n` });
const gap = { why: 'no test yet', closes: 'a journey logs a set', who: 'agent' } as const;
/** ci.yml's unit and integration jobs, and the jobs of the legs legsFor gives a full run. */
const VITEST_JOBS = ['Unit tests', 'Integration tests & query plans'];
const FULL_LEGS = [
	'E2E main · chromium · 1/3',
	'E2E main · chromium · 2/3',
	'E2E main · chromium · 3/3',
	'E2E serial · chromium · 1/4',
	'E2E serial · chromium · 2/4',
	'E2E serial · chromium · 3/4',
	'E2E serial · chromium · 4/4',
	'E2E exclusive · chromium · 1/1',
	'E2E serial · webkit · 1/1'
];
/** A table cell as render writes one. */
const cell = (text: string) => text.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
/** A manual run with every job a full run has, each passed. */
const fullRun: RunView = {
	event: 'workflow_dispatch',
	workflowName: 'CI',
	conclusion: 'success',
	headSha: '902a9a5a2e891b0ba98fb1d0966b23a5a9f6ecd3',
	createdAt: '2026-12-05T08:30:00Z',
	jobs: [...VITEST_JOBS, ...FULL_LEGS].map((name) => ({ name, conclusion: 'success' }))
};

describe('traceability check', () => {
	it('fails a row whose every word another row quotes: a copy, or one a neighbour covers', () => {
		const copy = { ...timer, id: '7.9' };
		expect(errors([proven, timer, copy, criterion])).toEqual([
			'7.2: every word it quotes is quoted by another row, so it could be deleted unnoticed: "Rest timer between sets"',
			'7.9: every word it quotes is quoted by another row, so it could be deleted unnoticed: "Rest timer between sets"'
		]);
		const tree = section7('Track LCP, INP, CLS, TTFB for the workout.');
		const row = (id: string, quote: string): Requirement => ({ ...proven, id, quote });
		const rest = row('7.5', 'TTFB for the workout.');
		const overlapped = [
			row('7.1', 'Track LCP'),
			row('7.2', 'LCP, INP'),
			row('7.3', 'INP, CLS'),
			rest
		];
		expect(errors([...overlapped, criterion], false, [], { tree })).toEqual([
			'7.2: every word it quotes is quoted by another row, so it could be deleted unnoticed: "LCP, INP"'
		]);
		// One whole word may be a quote, however short: each metric is then its own row's.
		const apart = [row('7.1', 'Track LCP'), row('7.2', 'INP'), row('7.3', 'CLS'), rest];
		expect(errors([...apart, criterion], false, [], { tree })).toEqual([]);
		expect(
			errors(
				[row('7.1', 'Track LCP'), row('7.2', 'IN'), row('7.3', 'CLS'), rest, criterion],
				false,
				[],
				{ tree }
			)
		).toContain('7.2: quote is part of a longer word in PRD §7: "IN"');
		// A number alone names no requirement, so it is no one-word quote.
		const timed = section7('Log a set in under 200 ms.');
		expect(
			errors([row('7.1', 'Log a set in under'), row('7.2', '200'), criterion], false, [], {
				tree: timed
			})
		).toContain('7.2: quote is too short to identify a requirement');
	});

	it('counts a context entry as a quoter, so a row cannot rest on words context also quotes', () => {
		const context = [{ section: '7', quote: 'Rest timer between sets', why: 'a lead-in' }];
		expect(errors([proven, timer, criterion], false, context)).toEqual([
			'PRD §7: context "Rest timer between sets" quotes only words a row or another entry quotes, so it could be deleted unnoticed',
			'7.2: every word it quotes is quoted by another row, so it could be deleted unnoticed: "Rest timer between sets"'
		]);
		// A context entry inside a row's quote takes nothing from the row, and is itself spare.
		const inside = [{ section: '7', quote: 'Rest timer between', why: 'a lead-in' }];
		expect(errors([proven, timer, criterion], false, inside)).toEqual([
			'PRD §7: context "Rest timer between" quotes only words a row or another entry quotes, so it could be deleted unnoticed'
		]);
	});

	it('lets two rows share a quote only as twins: each names the other, on different surfaces', () => {
		const coach: Requirement = { ...timer, id: '7.8', surface: 'coach', twin: '7.2' };
		const screen: Requirement = { ...timer, twin: '7.8' };
		expect(errors([proven, screen, coach, criterion])).toEqual([]);
		expect(errors([proven, screen, criterion])).toEqual(['7.2: its twin 7.8 is not a row']);
		expect(errors([proven, screen, { ...coach, twin: undefined }, criterion])).toContain(
			'7.2: its twin 7.8 does not name it'
		);
		expect(errors([proven, screen, { ...coach, surface: 'screen' }, criterion])).toContain(
			'7.2: its twin 7.8 has the same surface, so one is a copy'
		);
	});

	it('passes when every block and criterion has a proven row', () => {
		expect(errors([proven, timer, criterion], true)).toEqual([]);
	});

	it('fails a row with no evidence, and a screen row proven only below the browser', () => {
		expect(errors([{ ...proven, proof: [] }, timer, criterion])).toEqual([
			'7.1: no evidence: a screen row needs a proof of kind e2e, or a gap'
		]);
		const measured = { kind: 'measured', file: 'docs/performance.md', text: '88 ms' } as const;
		expect(errors([{ ...proven, proof: [measured] }, timer, criterion])).toHaveLength(1);
		expect(errors([{ ...proven, surface: 'system', proof: [measured] }, timer, criterion])).toEqual(
			[]
		);
	});

	it('lets a gap stand in for evidence until strict, and calls the row unproven or missing', () => {
		const unproven = { ...proven, proof: [], gap };
		expect(errors([unproven, timer, criterion])).toEqual([]);
		expect(errors([unproven, timer, criterion], true)).toEqual([
			'7.1: has a gap (strict: no gap is allowed): no test yet'
		]);
		expect(status(unproven)).toBe('unproven');
		expect(status({ ...unproven, meets: [] })).toBe('missing');
		expect(counts([unproven, timer])).toEqual({ proven: 1, unproven: 1, missing: 0 });
	});

	it('fails a quote the source does not hold, a target or a proof that is gone, and an unknown tool', () => {
		expect(errors([{ ...proven, quote: 'Log a set slowly' }, timer, criterion])).toEqual([
			'7.1: quote is not in one block of PRD §7: "Log a set slowly"',
			'PRD §7: no row quotes "Log a set fast, with one hand"'
		]);
		expect(
			errors([{ ...proven, meets: ['src/gone.ts', 'tool:get_gone'] }, timer, criterion])
		).toEqual([
			'7.1: meets src/gone.ts, which does not exist',
			`7.1: ${TOOLS} has no tool:get_gone`
		]);
		const renamed = { kind: 'e2e', file: 'e2e/workout.e2e.ts', title: 'logs a run' } as const;
		expect(errors([{ ...proven, proof: [renamed] }, timer, criterion])).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names no test: "logs a run"'
		]);
		expect(errors([{ ...criterion, id: 'M4.2' }, proven, timer])).toEqual([
			`M4.2: ${MILESTONES} has no such criterion`,
			`${MILESTONES}: no row for criterion M4.1`
		]);
	});

	// N7: a criterion row could quote part of its criterion, and show less than its proofs must meet.
	it('fails a criterion row that quotes less than the whole criterion', () => {
		expect(errors([proven, timer, { ...criterion, quote: 'Playwright: start' }])).toEqual([
			'M4.1: quote is not the whole criterion, which reads: "Playwright: start a workout."'
		]);
	});

	it('fails a PRD block or a criterion no row covers, unless a context entry quotes it', () => {
		expect(errors([proven, criterion])).toEqual([
			'PRD §7: no row quotes "Rest timer between sets"'
		]);
		const context = [{ section: '7', quote: '- Rest timer between sets', why: 'an example' }];
		expect(errors([proven, criterion], false, context)).toEqual([]);
		expect(
			errors([proven, timer, criterion], false, [{ section: '7', quote: 'Nothing here', why: 'x' }])
		).toEqual(['PRD §7: context "Nothing here" is not in one block of PRD §7']);
		expect(errors([proven, timer])).toEqual([`${MILESTONES}: no row for criterion M4.1`]);
	});

	// R1: coverage was per block, so one row covered a whole block.
	it('fails words no row quotes, even in a block another row quotes', () => {
		// A requirement appended to a bullet a row already quotes.
		const appended = section7(
			'Log a set fast, with one hand.\n\n- Rest timer between sets, and a stopwatch for the whole workout'
		);
		expect(errors([proven, timer, criterion], false, [], { tree: appended })).toEqual([
			'PRD §7: no row quotes "and a stopwatch for the whole workout"'
		]);
		// Every row of a block but one deleted.
		const two = section7('Log a set fast, and edit a set already logged, with one hand.');
		const fast = { ...proven, quote: 'Log a set fast' };
		const edit = { ...proven, id: '7.2', quote: 'edit a set already logged' };
		const hand = { ...proven, id: '7.3', quote: 'with one hand' };
		expect(errors([fast, edit, hand, criterion], false, [], { tree: two })).toEqual([]);
		expect(errors([fast, hand, criterion], false, [], { tree: two })).toEqual([
			'PRD §7: no row quotes "and edit a set already logged"'
		]);
		// Two loose words ("and", "e.g.") are a connector, not a requirement.
		const joined = section7('Log a set fast, and with one hand.');
		expect(errors([fast, hand, criterion], false, [], { tree: joined })).toEqual([]);
		// A lead-in of three words passes only with a context entry and its why.
		const lead = section7('Capabilities, for example: log a set fast.');
		const log = { ...proven, quote: 'log a set fast.' };
		expect(errors([log, criterion], false, [], { tree: lead })).toEqual([
			'PRD §7: no row quotes "Capabilities, for example"'
		]);
		const leadIn = { section: '7', quote: 'Capabilities, for example:', why: 'a lead-in' };
		expect(errors([log, criterion], false, [leadIn], { tree: lead })).toEqual([]);
	});

	// B1: one or two words no row quoted passed, and so did a word a quote reached only part of.
	it('fails a single word no row quotes, and a word a quote ends inside', () => {
		const section10 = (body: string) =>
			memoryTree({ ...files, [PRD]: `# PRD\n\n## 10. Analytics\n\n${body}\n` });
		const row = (id: string, quote: string): Requirement => ({
			...proven,
			id,
			quote,
			proof: [],
			gap
		});
		const strength = section10('Strength: weight/rep progression, PRs, weekly volume, avg RPE.');
		const rows = [
			row('10.1', 'Strength: weight/rep progression,'),
			row('10.3', 'weekly volume, avg RPE.')
		];
		expect(errors([...rows, criterion], false, [], { tree: strength })).toEqual([
			'PRD §10: no row quotes "PRs"'
		]);
		expect(
			errors([...rows, row('10.2', 'progression, PRs'), criterion], false, [], { tree: strength })
		).toEqual([]);
		const stopwatch = section10('Log a set fast, and a stopwatch for workouts, with one hand.');
		const hand = row('10.2', 'with one hand.');
		expect(
			errors([row('10.1', 'Log a set fast, and a s'), hand, criterion], false, [], {
				tree: stopwatch
			})
		).toEqual(['PRD §10: no row quotes "stopwatch for workouts"']);
		expect(
			errors(
				[row('10.1', 'Log a set fast, and a stopwatch for workouts'), hand, criterion],
				false,
				[],
				{
					tree: stopwatch
				}
			)
		).toEqual([]);
	});

	it('leaves only the connectors unquoted: and, or, with, the e and g of e.g., and an item’s number', () => {
		const free = section7(
			'1. Log a set fast (e.g. a squat), or a long run and a bike ride with one hand.'
		);
		const rows = [
			{ ...proven, quote: 'Log a set fast (' },
			{ ...proven, id: '7.2', quote: 'a squat)' },
			{ ...proven, id: '7.3', quote: 'a long run' },
			{ ...proven, id: '7.4', quote: 'a bike ride' },
			{ ...proven, id: '7.5', quote: 'one hand.' }
		].map((r) => ({ ...r, proof: [], gap }));
		expect(errors([...rows, criterion], false, [], { tree: free })).toEqual([]);
		// Capitalised, or another word, it is not a connector.
		const other = section7('Log a set fast. With one hand, then a ride.');
		const log = [
			{ ...proven, quote: 'Log a set fast.' },
			{ ...proven, id: '7.2', quote: 'one hand, then a ride.' }
		];
		expect(errors([...log, criterion], false, [], { tree: other })).toEqual([
			'PRD §7: no row quotes "With"'
		]);
	});

	// R2: the first block holding the quote took the row.
	it('fails a quote that occurs more than once in its section', () => {
		const twice = section7('Log a set fast, with one hand.\n\n- Log a set fast between rests');
		const rest = { ...timer, quote: 'between rests' };
		expect(
			errors([{ ...proven, quote: 'Log a set fast' }, rest, criterion], false, [], { tree: twice })
		).toEqual([
			'7.1: quote occurs 2 times in PRD §7, so it names no one place: "Log a set fast"',
			'PRD §7: no row quotes "Log a set fast, with one hand"',
			'PRD §7: no row quotes "Log a set fast"'
		]);
		// Twice in one block, as "migrations" is in §14.
		const one = section7('Database: indexed, migrations. Infra: secure hosting, migrations.');
		const migrations = { ...proven, quote: 'migrations' };
		expect(errors([migrations, criterion], false, [], { tree: one })[0]).toBe(
			'7.1: quote occurs 2 times in PRD §7, so it names no one place: "migrations"'
		);
	});

	// R3: a context entry matched any block of any section by prefix, and could be empty.
	it('fails a context entry that is empty, short, in another section or in two places', () => {
		expect(errors([criterion], false, [{ section: '7', quote: '', why: 'x' }])).toEqual([
			'PRD §7: context "" is too short to name one place',
			'PRD §7: no row quotes "Log a set fast, with one hand"',
			'PRD §7: no row quotes "Rest timer between sets"'
		]);
		expect(
			errors([proven, timer, criterion], false, [{ section: '7', quote: 'Rest', why: 'x' }])
		).toEqual(['PRD §7: context "Rest" is too short to name one place']);
		expect(
			errors([proven, criterion], false, [
				{ section: '8', quote: 'Rest timer between sets', why: 'x' }
			])
		).toEqual([
			'PRD §8: context "Rest timer between sets" is not in one block of PRD §8',
			'PRD §7: no row quotes "Rest timer between sets"'
		]);
		const twice = section7('Log a set fast, with one hand.\n\n- Log a set fast, with one hand.');
		expect(
			errors(
				[criterion],
				false,
				[{ section: '7', quote: 'Log a set fast, with one hand.', why: 'x' }],
				{
					tree: twice
				}
			)[0]
		).toBe(
			'PRD §7: context "Log a set fast, with one hand." occurs 2 times in PRD §7, so it names no one place'
		);
		expect(
			errors([proven, criterion], false, [
				{ section: '7', quote: 'Rest timer between sets', why: ' ' }
			])
		).toEqual(['PRD §7: context "Rest timer between sets" needs a why']);
		// B1: a context entry is a lead-in of 15 words at most, not a requirement's hiding place.
		const long = section7(
			'Example tools: log a set fast with one hand, rest between sets, and swap a machine that is taken.'
		);
		const all =
			'Example tools: log a set fast with one hand, rest between sets, and swap a machine that is taken.';
		expect(
			errors([criterion], false, [{ section: '7', quote: all, why: 'x' }], { tree: long })
		).toEqual([
			`PRD §7: context "${all}" is 19 words: a context entry holds at most 15, so no requirement hides in one`
		]);
	});

	// R4: a proof's kind was not tied to its file, and its title matched anywhere in the file.
	it('takes a test proof only from a file of its kind and the title of a test that runs', () => {
		const proof = (title: string, file = 'e2e/workout.e2e.ts', kind = 'e2e' as const) => [
			{ ...proven, proof: [{ kind, file, title }] },
			timer,
			criterion
		];
		const holds = [
			'counts down between sets', // the title on the line after `test(`
			'the rest timer › counts down between sets', // a describe's words, as a title path
			'keeps its place on a reload' // a template literal's fixed part
		];
		for (const title of holds) expect(errors(proof(title)), title).toEqual([]);
		expect(errors(proof('the owner signs up', 'e2e/auth.setup.ts'))).toEqual([]);
		expect(
			errors([
				{
					...proven,
					surface: 'system',
					proof: [
						{ kind: 'integration', file: 'scripts/explain/history.cases.ts', title: 'sets by week' }
					]
				},
				timer,
				criterion
			])
		).toEqual([]);

		const fails = (
			title: string,
			file = 'e2e/workout.e2e.ts',
			kind: 'e2e' | 'unit' | 'integration' = 'e2e'
		) => errors([{ ...proven, proof: [{ kind, file, title }] }, timer, criterion]);
		expect(fails('logs a set in a comment')).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names no test: "logs a set in a comment"'
		]);
		expect(fails('/workout/history')).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names no test: "/workout/history"'
		]);
		// A template's fixed part can be one word: too little to say which test.
		expect(fails('keeps')).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names too little of a title to find a test: "keeps"'
		]);
		expect(fails('the rest timer')).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names a describe, which asserts nothing, not a test: "the rest timer"'
		]);
		expect(fails('the stopwatch › counts down between sets')).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts names no test: "the stopwatch › counts down between sets"'
		]);
		for (const title of ['rings at zero', 'pauses with the screen locked']) {
			expect(fails(title)).toEqual([
				`7.1: e2e proof e2e/workout.e2e.ts names a test that does not run (skip, fixme, todo, fail): "${title}"`
			]);
		}
		expect(fails('logs a set with one hand', 'e2e/workout.e2e.ts', 'unit')[0]).toBe(
			'7.1: unit proof e2e/workout.e2e.ts is not where unit tests live'
		);
		expect(fails('sets_by_week_idx', 'scripts/explain/history.cases.ts', 'integration')[0]).toBe(
			'7.1: integration proof scripts/explain/history.cases.ts names no test: "sets_by_week_idx"'
		);
	});

	// S2: a test switched off from inside its body, its describe or its file counted as running.
	it('takes a test switched off by a bare skip, fixme or fail in its body, describe or file as not run', () => {
		const title = 'logs a set with one hand';
		const proofIn = (spec: string) =>
			errors(
				[{ ...proven, proof: [{ kind: 'e2e', file: 'e2e/off.e2e.ts', title }] }, timer, criterion],
				false,
				[],
				{
					tree: memoryTree({ ...files, 'e2e/off.e2e.ts': spec })
				}
			);
		const off = [
			`7.1: e2e proof e2e/off.e2e.ts names a test that does not run (skip, fixme, todo, fail): "${title}"`
		];
		expect(proofIn(`test('${title}', async () => {\n\ttest.fixme();\n});`)).toEqual(off);
		// Every test of the describe, those above the call too.
		expect(
			proofIn(
				`test.describe('the log', () => {\n\ttest('${title}', () => {});\n\ttest.skip();\n});`
			)
		).toEqual(off);
		// Every test of the file, those above the call too, as Playwright applies it.
		expect(proofIn(`test.fail(true, 'broken');\ntest('${title}', () => {});`)).toEqual(off);
		expect(proofIn(`test('${title}', () => {});\ntest.skip();`)).toEqual(off);
		// A condition, or a call inside an `if` or another function, is the run's to decide.
		for (const runs of [
			`test('${title}', ({ browserName }) => {\n\ttest.skip(browserName !== 'webkit', 'webkit only');\n});`,
			`test('${title}', () => {\n\tif (process.env.CI) test.skip();\n});`,
			`test.describe('the log', () => {\n\ttest.beforeEach(() => test.fixme());\n\ttest('${title}', () => {});\n});`
		]) {
			expect(proofIn(runs), runs).toEqual([]);
		}
	});

	// N5: any `[string, non-string…]` array in an explain file was a case, so a report's line was.
	it('takes an explain case only from the table an each or the file’s runner runs', () => {
		const screens = [
			"const ranges = [['12 weeks', { from: '2026-09-07' }]];",
			'function casesFor(label) {',
			"\tconst cases = [['setFacts', [], () => q.setFacts]];",
			'\treturn cases.map(([name, expected]) => [`${name} (${label})`, expected]);',
			'}',
			"const LOADS = [...ranges.flatMap(([label]) => casesFor(label)), ['/today, with its plan', today]];",
			'function timed(title, loads) {',
			"\tdescribe(title, () => it.each(loads)('times %s', () => {}));",
			'}',
			"timed('main screens', LOADS);",
			"const report = () => ['## Main screens', '', ...rows];"
		].join('\n');
		const cite = (title: string) =>
			errors(
				[
					{
						...proven,
						surface: 'system',
						proof: [{ kind: 'integration', file: 'scripts/explain/screens.cases.ts', title }]
					},
					timer,
					criterion
				],
				false,
				[],
				{ tree: memoryTree({ ...files, 'scripts/explain/screens.cases.ts': screens }) }
			);
		for (const title of ['setFacts', '/today, with its plan'])
			expect(cite(title), title).toEqual([]);
		for (const title of ['## Main screens', '12 weeks']) {
			expect(cite(title)).toEqual([
				`7.1: integration proof scripts/explain/screens.cases.ts names no test: "${title}"`
			]);
		}
	});

	// The season's two specs run one story, titled by a const its module exports: no title was read.
	it('reads a title a spec imports by name from a module of its own, and from nothing else', () => {
		const title = 'a season: onboarding, the build, weeks of logging';
		const cite = (spec: string, story: string) =>
			errors(
				[
					{ ...proven, proof: [{ kind: 'e2e', file: 'e2e/season.e2e.ts', title }] },
					timer,
					criterion
				],
				false,
				[],
				{ tree: memoryTree({ ...files, 'e2e/season.e2e.ts': spec, 'e2e/story.ts': story }) }
			);
		const named = `export const STORY = '${title}';`;
		expect(cite("import { STORY } from './story';\ntest(STORY, () => {});", named)).toEqual([]);
		expect(
			cite("import { STORY as S } from './story.ts';\ntest(S, () => {});", named),
			'an alias, and a specifier with its extension'
		).toEqual([]);
		const none = [`7.1: e2e proof e2e/season.e2e.ts names no test: "${title}"`];
		for (const [spec, story] of [
			["import { STORY } from 'story';\ntest(STORY, () => {});", named],
			["import { STORY } from './story';\ntest(STORY, () => {});", `const STORY = '${title}';`],
			[
				"import { STORY } from './story';\ntest(STORY, () => {});",
				`export let STORY = '${title}';`
			],
			["import { STORY } from './missing';\ntest(STORY, () => {});", named]
		]) {
			expect(cite(spec!, story!), spec).toEqual(none);
		}
	});

	// A relative import that climbs past the repository's root read a file outside it (moduleText).
	it('reads no title from a module outside the repository, however the import climbs', () => {
		const title = 'a season: onboarding, the build, weeks of logging';
		const named = `export const STORY = '${title}';`;
		const cite = (specifier: string, story: Record<string, string>) =>
			errors(
				[
					{ ...proven, proof: [{ kind: 'e2e', file: 'e2e/season.e2e.ts', title }] },
					timer,
					criterion
				],
				false,
				[],
				{
					tree: memoryTree({
						...files,
						...story,
						'e2e/season.e2e.ts': `import { STORY } from '${specifier}';\ntest(STORY, () => {});`
					})
				}
			);
		const none = [`7.1: e2e proof e2e/season.e2e.ts names no test: "${title}"`];
		expect(cite('../../story', { '../story.ts': named }), 'one level above the root').toEqual(none);
		expect(
			cite('./../../../elsewhere/story', { '../../elsewhere/story.ts': named }),
			'further up'
		).toEqual(none);
		expect(
			cite('../e2e/story', { 'e2e/story.ts': named }),
			'out of its folder and back in: still inside the repository'
		).toEqual([]);
	});

	// R5: a proof was a test that exists, not one that passes.
	it('refuses a test the last full run failed as proof of a row with no gap', () => {
		const failed: FullRun = {
			...passed,
			failed: [{ file: 'e2e/workout.e2e.ts', title: 'the rest timer › counts down between sets' }]
		};
		const row = {
			...proven,
			proof: [
				{ kind: 'e2e', file: 'e2e/workout.e2e.ts', title: 'counts down between sets' }
			] as const
		};
		expect(errors([row, timer, criterion], false, [], { run: failed })).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts failed in run 7 (abc1234): "counts down between sets"'
		]);
		expect(errors([{ ...row, gap }, timer, criterion], false, [], { run: failed })).toEqual([]);
		expect(errors([proven, timer, criterion], false, [], { run: failed })).toEqual([]);
		const doc = render([proven], new Map(), failed);
		expect(doc).toContain('The last full CI run recorded is run 7 on abc1234, 2026-12-04');
		expect(doc).toContain('The 1 tests that failed in it prove nothing');
	});

	// H1: a cited e2e test the run skipped in every project, or never ran, counted as passed.
	it('proves a row by an e2e test only when the recorded run passed it in some project', () => {
		const timed = {
			kind: 'e2e',
			file: 'e2e/workout.e2e.ts',
			title: 'counts down between sets'
		} as const;
		const rows = [proven, { ...timer, proof: [timed] }, { ...criterion, proof: [timed] }];
		const ran = (outcome?: E2eOutcome): FullRun => ({
			...passed,
			e2e: {
				'e2e/workout.e2e.ts': {
					'counts down between sets': 'passed',
					...(outcome && { 'logs a set with one hand': outcome })
				}
			}
		});
		const test = 'e2e proof e2e/workout.e2e.ts ("logs a set with one hand")';
		const reason = 'serial-chromium, serial-webkit: "From Friday: every change has passed"';
		const friday: E2eOutcome = `skipped in ${reason}`;
		const cases: [E2eOutcome | undefined, string][] = [
			[friday, `${test} was skipped in every project of full run 7 that has it (${reason})`],
			['absent', `${test} ran in no leg of full run 7`],
			['failed', `${test} passed in no project of full run 7`],
			[undefined, `${test} is not in the record of full run 7, which predates its citation`]
		];
		for (const [outcome, why] of cases) {
			const run = ran(outcome);
			// No error: the row is unproven, under a gap the check writes, until strict.
			expect(errors(rows, false, [], { run }), why).toEqual([]);
			expect(errors(rows, true, [], { run }), why).toEqual([
				`7.1: has a gap (strict: no gap is allowed): ${why}`
			]);
			expect(counts(judged(rows, run))).toEqual({ proven: 2, unproven: 1, missing: 0 });
			const doc = render(rows, new Map(), run);
			expect(doc).toMatch(/^\| 7\.1 \| Log a set fast, with one hand\. \|.*\| unproven \|$/m);
			expect(doc).toContain(`| 7.1 | unproven | ${cell(why)} |`);
		}
		expect(judged(rows, ran(friday))[0]!.gap!.closes).toBe(
			'a recorded full run that passes e2e/workout.e2e.ts ("logs a set with one hand") in some project, one it does not skip in: another project, or a day the skip does not hold'
		);
		// Passed: proven, strict too.
		expect(errors(rows, true, [], { run: ran('passed') })).toEqual([]);
		expect(render(rows, new Map(), ran('passed'))).toMatch(/^\| 7\.1 \|.*\| proven \|$/m);
		// One test the run did not pass leaves the row unproven, though another it cites passed.
		const both = [{ ...proven, proof: [...proven.proof, timed] }, rows[1]!, rows[2]!];
		expect(counts(judged(both, ran('absent')))).toEqual({ proven: 2, unproven: 1, missing: 0 });
		// A row that rests on an unproven row is unproven with it; a written gap stays as written.
		const resting = { ...rows[1]!, rests: ['7.1'] };
		const shown = judged(
			[proven, resting, rows[2]!, { ...criterion, id: 'M4.2', gap }],
			ran('absent')
		);
		expect(shown.map((row) => row.gap?.why)).toEqual([
			`${test} ran in no leg of full run 7`,
			'rests on 7.1, unproven in full run 7',
			undefined,
			'no test yet'
		]);
	});

	// S4: the recorded run was not tied to the code, so a run on an older head proved a newer one.
	it('in strict mode, needs the recorded full run to have run on HEAD’s code', () => {
		const record =
			'run a full CI run on this head and record it (node scripts/traceability/record-run.ts <runId>)';
		const at = (since: CodeSince, strict = true) =>
			errors([proven, timer, criterion], strict, [], { since });
		expect(at('tested')).toEqual([]);
		expect(at('changed')).toEqual([
			`scripts/traceability/full-run.ts: full run 7 ran on abc1234, and src, e2e, tests, scripts/explain or a script the rows' tests cite changed since: ${record}`
		]);
		expect(at('not an ancestor')).toEqual([
			`scripts/traceability/full-run.ts: full run 7 ran on abc1234, which is not an ancestor of HEAD: ${record}`
		]);
		expect(at('absent')).toEqual([
			`scripts/traceability/full-run.ts: full run 7 ran on abc1234, which this clone does not have (a shallow checkout?): fetch it, or ${record}`
		]);
		expect(at('changed', false)).toEqual([]);
		// The git behind it, on this repository.
		expect(codeSince('HEAD')).toBe('tested');
		expect(codeSince('0'.repeat(40))).toBe('absent');
	});

	// H3: an edit under scripts/ to a test the rows cite left the recorded run "tested".
	it('takes the run as stale after an edit to a script a cited test reaches, never after recording one', () => {
		const repo = mkdtempSync(path.join(tmpdir(), 'traceability-'));
		try {
			const git = (...args: string[]) => {
				const config = ['user.name=t', 'user.email=t@example.test', 'commit.gpgsign=false'];
				const out = spawnSync(
					'git',
					[...config.flatMap((c) => ['-c', c]), '-c', 'core.hooksPath=/dev/null', ...args],
					{ cwd: repo, encoding: 'utf8' }
				);
				if (out.status !== 0) throw new Error(out.stderr);
				return out.stdout.trim();
			};
			const tree: Record<string, string> = {
				'scripts/ci-legs.test.ts':
					"import { legsFor } from './ci-legs.ts';\nit('runs every leg', () => {});",
				'scripts/ci-legs.ts': 'export const legsFor = () => [];',
				'scripts/budgets.ts': 'export const budget = 1;',
				'scripts/traceability/full-run.ts': 'export const FULL_RUN = 1;',
				'scripts/traceability/rows/m-2.ts': 'export const ROWS = [];',
				'docs/traceability.md': '# Traceability'
			};
			const commit = (changes: Record<string, string>) => {
				for (const [file, text] of Object.entries(changes)) {
					mkdirSync(path.join(repo, path.dirname(file)), { recursive: true });
					writeFileSync(path.join(repo, file), text);
				}
				git('add', '-A');
				git('commit', '-qm', Object.keys(changes).join(', '));
			};
			git('init', '-q');
			commit(tree);
			const head = git('rev-parse', 'HEAD');
			const cites: Requirement = {
				...proven,
				id: 'M4.1',
				quote: criterion.quote,
				surface: 'system',
				proof: [{ kind: 'unit', file: 'scripts/ci-legs.test.ts', title: 'runs every leg' }]
			};
			const scripts = testedScripts([proven, cites], memoryTree(tree));
			expect([...scripts].sort()).toEqual(['scripts/ci-legs.test.ts', 'scripts/ci-legs.ts']);
			const since = () => codeSince(head, (file) => isTested(file, scripts), repo);
			// The commit that records a run: the record, the rows, the matrix; and a script no row reaches.
			commit({
				'scripts/traceability/full-run.ts': 'export const FULL_RUN = 2;',
				'scripts/traceability/rows/m-2.ts': 'export const ROWS = [1];',
				'docs/traceability.md': '# Traceability, again',
				'scripts/budgets.ts': 'export const budget = 2;'
			});
			expect(since()).toBe('tested');
			commit({ 'scripts/ci-legs.test.ts': `${tree['scripts/ci-legs.test.ts']}\n// edited` });
			expect(since()).toBe('changed');
			// What the test tests counts too.
			expect(isTested('scripts/ci-legs.ts', scripts)).toBe(true);
			// The check asks with the rows' scripts.
			const asked: string[] = [];
			check([proven, timer, cites], [], memoryTree({ ...files, ...tree }), {
				strict: true,
				run: passed,
				codeSince: (_, tested) => {
					asked.push(
						...[
							'scripts/ci-legs.ts',
							'scripts/budgets.ts',
							'scripts/traceability/full-run.ts'
						].filter(tested)
					);
					return 'tested';
				}
			});
			expect(asked).toEqual(['scripts/ci-legs.ts']);
		} finally {
			rmSync(repo, { recursive: true, force: true });
		}
	});

	it('records the tests a run failed from Playwright’s summary, never a retry that passed', () => {
		const job = (name: string, lines: string[]) =>
			lines.map((line) => `${name}\tUNKNOWN STEP\t2026-12-04T19:10:53.7637633Z ${line}`);
		const log = [
			...job('E2E serial · chromium · 2/3', [
				'  ✘  102 [serial-chromium] › e2e/profile-specifics.serial.e2e.ts:157:1 › times typed (13.2s)',
				'  ✘  103 [serial-chromium] › e2e/flaky.serial.e2e.ts:9:1 › passes on retry (1.2s)',
				'  2 failed',
				'    [serial-chromium] › e2e/profile-specifics.serial.e2e.ts:157:1 › times typed ',
				'    [serial-chromium] › e2e/today-plan.serial.e2e.ts:358:1 › a finished first block ',
				'  1 flaky',
				'    [serial-chromium] › e2e/flaky.serial.e2e.ts:9:1 › passes on retry ',
				'  246 passed (7.7m)'
			]),
			...job('E2E main · chromium · 3/3', [
				'  1 failed',
				'    [desktop-chromium] › e2e/workout-prepaint.desktop.e2e.ts:13:2 › on a desktop › a reload paints ',
				'  255 passed (4.6m)'
			])
		].join('\n');
		expect(failedTests(log)).toEqual([
			{ file: 'e2e/profile-specifics.serial.e2e.ts', title: 'times typed' },
			{ file: 'e2e/today-plan.serial.e2e.ts', title: 'a finished first block' },
			{ file: 'e2e/workout-prepaint.desktop.e2e.ts', title: 'on a desktop › a reload paints' }
		]);
		expect(() =>
			failedTests(job('Unit tests', [' FAIL  src/a.test.ts > adds']).join('\n'))
		).toThrow('Unit tests: failed, and its log has no Playwright "N failed" list');
	});

	it('refuses a failed leg whose log counts tests that did not run', () => {
		const log = [
			'  1 failed',
			'    [serial-chromium] › e2e/today-plan.serial.e2e.ts:358:1 › a finished first block ',
			'  3 did not run',
			'  240 passed (7.7m)'
		]
			.map(
				(line) => `E2E serial · chromium · 1/3\tUNKNOWN STEP\t2026-12-04T19:10:53.7637633Z ${line}`
			)
			.join('\n');
		expect(() => failedTests(log)).toThrow(
			'E2E serial · chromium · 1/3: "3 did not run", and the log does not say which'
		);
	});

	// S3: any completed run was recorded, so a light run with no e2e leg recorded no failures.
	it('records only a full run: CI, scheduled or manual, ended, with every e2e leg run', () => {
		const jobs = (conclusion: string, names: string[]) =>
			names.map((name) => ({ name, conclusion }));
		// Every leg a full run tests, and the unit and integration jobs.
		const legs = FULL_LEGS;
		// The pull request gate, which every full run skips, as run 47404061725 did.
		const gate = jobs('skipped', ['E2E (iPhone viewport · Chromium + WebKit)']);
		const nightly: RunView = {
			event: 'schedule',
			workflowName: 'CI',
			conclusion: 'success',
			headSha: 'e66acfbdb02657c7e0551dc8ac9a3cc2ac25af57',
			createdAt: '2026-12-04T10:17:00Z',
			jobs: [...jobs('success', [...VITEST_JOBS, ...legs]), ...gate]
		};
		const noLog = () => {
			throw new Error('a green run has no failed log to read');
		};
		expect(recordRun(1, nightly, noLog)).toEqual({
			run: 1,
			head: 'e66acfbd',
			date: '2026-12-04',
			failed: [],
			e2e: {}
		});
		expect(refusals({ ...nightly, event: 'pull_request' })).toEqual([
			"it was started by pull_request, and only a scheduled or manual run is always full (a pull request's or a push's can skip the e2e legs)"
		]);
		// The jobs of run 47449650362, a light push: its matrix of legs skipped, unexpanded. Its
		// event is set to a manual run's so that the legs alone refuse it.
		const light = {
			...nightly,
			event: 'workflow_dispatch',
			jobs: [
				...jobs('success', VITEST_JOBS),
				...jobs('skipped', [
					'E2E ${{ matrix.group }} · ${{ matrix.engine }} · ${{ matrix.shard }}/${{ matrix.of }}'
				]),
				...gate
			]
		};
		expect(refusals(light)).toEqual([
			'its leg "E2E ${{ matrix.group }} · ${{ matrix.engine }} · ${{ matrix.shard }}/${{ matrix.of }}" ended skipped, so not all its tests ran',
			`it has no job for 9 of the 9 legs a full run tests (legsFor in scripts/ci-legs.ts), so their tests did not run: ${legs.map((name) => `"${name}"`).join(', ')}`
		]);
		expect(refusals({ ...nightly, jobs: [...jobs('success', VITEST_JOBS), ...gate] })).toEqual([
			'it has no e2e leg, no job named "E2E …"'
		]);
		expect(() =>
			recordRun(
				2,
				{
					...nightly,
					conclusion: 'cancelled',
					jobs: nightly.jobs.map((job) =>
						job.name === 'E2E serial · webkit · 1/1' ? { ...job, conclusion: 'cancelled' } : job
					)
				},
				noLog
			)
		).toThrow(
			'run 2 is not a full run: it ended cancelled, not in success or failure; its leg "E2E serial · webkit · 1/1" ended cancelled, so not all its tests ran'
		);
		expect(refusals({ ...nightly, workflowName: 'Nightly backup', conclusion: '' })).toEqual([
			'it is a run of "Nightly backup", not of CI',
			'it ended not yet, not in success or failure'
		]);

		// Run 47404061725, on today's legs (it ran serial·chromium in three shards): four legs failed
		// five tests between them.
		const failing = [
			'E2E serial · chromium · 1/4',
			'E2E serial · chromium · 2/4',
			'E2E serial · chromium · 3/4',
			'E2E main · chromium · 3/3'
		];
		const run47404061725 = {
			...nightly,
			conclusion: 'failure',
			jobs: [
				...jobs('success', [
					...VITEST_JOBS,
					'E2E main · chromium · 1/3',
					'E2E main · chromium · 2/3',
					'E2E serial · chromium · 4/4',
					'E2E serial · webkit · 1/1',
					'E2E exclusive · chromium · 1/1'
				]),
				...jobs('failure', failing),
				...gate
			]
		};
		const summary = (job: string, tests: string[]) =>
			[`  ${tests.length} failed`, ...tests.map((t) => `    [chromium] › ${t} `), '  9 passed']
				.map((line) => `${job}\tUNKNOWN STEP\t2026-12-04T19:10:53.7637633Z ${line}`)
				.join('\n');
		const log = [
			summary(failing[0]!, ['e2e/profile-goals.serial.e2e.ts:12:1 › a goal achieved']),
			summary(failing[1]!, ['e2e/profile-specifics.serial.e2e.ts:157:1 › times typed']),
			summary(failing[2]!, [
				'e2e/today-desktop.serial.e2e.ts:40:1 › the first block complete',
				'e2e/today-plan.serial.e2e.ts:358:1 › a finished first block'
			]),
			summary(failing[3]!, ['e2e/workout-prepaint.desktop.e2e.ts:13:2 › on a desktop › a reload'])
		].join('\n');
		expect(recordRun(47404061725, run47404061725, () => log).failed).toEqual([
			{ file: 'e2e/profile-goals.serial.e2e.ts', title: 'a goal achieved' },
			{ file: 'e2e/profile-specifics.serial.e2e.ts', title: 'times typed' },
			{ file: 'e2e/today-desktop.serial.e2e.ts', title: 'the first block complete' },
			{ file: 'e2e/today-plan.serial.e2e.ts', title: 'a finished first block' },
			{ file: 'e2e/workout-prepaint.desktop.e2e.ts', title: 'on a desktop › a reload' }
		]);
	});

	// H1: the recorder took any cited test the run did not fail as passed.
	it('records a cited e2e test as passed when it passed in one project, whatever the others did', () => {
		const result = (projectName: string, status: string, skip?: string) => ({
			projectName,
			expectedStatus: status === 'skipped' ? 'skipped' : 'passed',
			status,
			annotations: skip ? [{ type: 'skip', description: skip }] : []
		});
		const spec = (title: string, ...tests: ReturnType<typeof result>[]) => ({
			title,
			file: 'workout.e2e.ts',
			tests
		});
		const leg = (
			specs: ReturnType<typeof spec>[],
			timer: ReturnType<typeof spec>[]
		): PlaywrightReport => ({
			suites: [
				{
					title: 'workout.e2e.ts',
					specs,
					suites: [{ title: 'the rest timer', specs: timer }]
				}
			]
		});
		const webkit = 'the owner signs out on iOS Safari; WebKit covers it';
		const main = leg(
			[
				spec('logs a set with one hand', result('iphone-chromium', 'skipped', webkit)),
				spec('signs out on a phone', result('iphone-chromium', 'skipped', webkit)),
				spec('times a set', result('iphone-chromium', 'unexpected'))
			],
			[spec('counts down between sets', result('desktop-chromium', 'flaky'))]
		);
		const serial = leg(
			[
				spec('logs a set with one hand', result('serial-chromium', 'expected')),
				spec('signs out on a phone', result('serial-chromium', 'skipped', webkit))
			],
			[]
		);
		const cite = (title: string) => ({ file: 'e2e/workout.e2e.ts', title });
		const titles = [
			'logs a set with one hand',
			'the rest timer › counts down between sets',
			'signs out on a phone',
			'times a set',
			'rings at zero',
			'the stopwatch › counts down between sets'
		];
		expect(e2eOutcomes([main, serial], titles.map(cite))).toEqual({
			'e2e/workout.e2e.ts': {
				'logs a set with one hand': 'passed',
				'the rest timer › counts down between sets': 'passed',
				'signs out on a phone': `skipped in iphone-chromium, serial-chromium: "${webkit}"`,
				'times a set': 'failed',
				'rings at zero': 'absent',
				'the stopwatch › counts down between sets': 'absent'
			}
		});
		// The record reaches the check: the skipped test proves nothing, the passed one proves its row.
		const run = recordRun(8, fullRun, () => '', {
			reports: () => [main, serial],
			cited: titles.map(cite)
		});
		const signsOut = {
			...proven,
			id: '7.2',
			proof: [{ ...cite('signs out on a phone'), kind: 'e2e' as const }]
		};
		expect(counts(judged([proven, signsOut], run))).toEqual({ proven: 1, unproven: 1, missing: 0 });
	});

	// H2: an evidence run, whose e2e legs run only the failure-path files, read as a full run.
	it('refuses an evidence run, and any run without every full leg or a green unit and integration job', () => {
		const evidence: RunView = {
			...fullRun,
			// The jobs of run 47495372972, the first evidence run.
			jobs: [
				...[
					'Scope of the run',
					'Build (Vercel + Node) & budgets',
					'Unit tests',
					'Lint & type-check',
					'E2E serial · webkit · 1/1',
					'Integration tests & query plans',
					'E2E main · chromium · 1/1',
					'E2E serial · chromium · 1/1'
				].map((name) => ({ name, conclusion: 'success' })),
				{ name: 'E2E (iPhone viewport · Chromium + WebKit)', conclusion: 'skipped' },
				{ name: 'Unit & integration tests', conclusion: 'skipped' }
			]
		};
		const missing = [
			'E2E main · chromium · 1/3',
			'E2E main · chromium · 2/3',
			'E2E main · chromium · 3/3',
			'E2E serial · chromium · 1/4',
			'E2E serial · chromium · 2/4',
			'E2E serial · chromium · 3/4',
			'E2E serial · chromium · 4/4',
			'E2E exclusive · chromium · 1/1'
		];
		const lacks = `it has no job for 8 of the 9 legs a full run tests (legsFor in scripts/ci-legs.ts), so their tests did not run: ${missing.map((name) => `"${name}"`).join(', ')}`;
		expect(refusals(evidence)).toEqual([lacks]);
		expect(() => recordRun(47495372972, evidence, () => '')).toThrow(
			`run 47495372972 is not a full run: ${lacks}`
		);
		expect(refusals(fullRun)).toEqual([]);
		const without = (name: string, conclusion?: string) => ({
			...fullRun,
			jobs: fullRun.jobs.flatMap((job) =>
				job.name !== name ? [job] : conclusion ? [{ name, conclusion }] : []
			)
		});
		const vitest =
			'it keeps no per-test report, so only its success shows the tests the rows cite passed';
		expect(refusals(without('Integration tests & query plans'))).toEqual([
			`its job "Integration tests & query plans" did not run: ${vitest}`
		]);
		expect(refusals(without('Unit tests', 'failure'))).toEqual([
			`its job "Unit tests" ended failure: ${vitest}`
		]);
		// The names are ci.yml's: a leg's job and its artifact.
		const ci = readFileSync(path.join(REPO_ROOT, '.github/workflows/ci.yml'), 'utf8');
		expect(ci).toContain(
			'name: E2E ${{ matrix.group }} · ${{ matrix.engine }} · ${{ matrix.shard }}/${{ matrix.of }}'
		);
		expect(ci).toContain(
			'name: playwright-${{ github.run_id }}-${{ matrix.group }}-${{ matrix.engine }}-${{ matrix.shard }}'
		);
		expect(legsFor('schedule').map(legJob)).toEqual(FULL_LEGS);
		expect(legArtifact(9, legsFor('schedule')[0]!)).toBe('playwright-9-main-chromium-1');
	});

	it('fails a row with no gap that rests on a row with one', () => {
		const open = { ...timer, proof: [], gap };
		expect(errors([{ ...proven, rests: ['7.2', '7.9'] }, open, criterion])).toEqual([
			'7.1: has no gap, but rests on 7.2, which has one',
			'7.1: rests on 7.9, which is not a row'
		]);
		expect(errors([{ ...proven, rests: ['7.2'], gap }, open, criterion])).toEqual([]);
	});

	it('reads a PRD section as paragraphs and list items, joined across line breaks', () => {
		expect(prdBlocks(prd).get('7')).toEqual([
			'Log a set fast, with one hand.',
			'- Rest timer between sets'
		]);
	});

	// R6: any line starting `\d+.` began a new item, so §21's one wrapped list split in three.
	it('starts a list item only where the list goes on, and ends a section at any other heading', () => {
		const blocks = prdBlocks(
			[
				'## 21. Milestones',
				'',
				'1. Foundation · 2. Auth ·',
				'4. Workout · 5. Coach.',
				'',
				'Build it.',
				'',
				'## 1. Overview',
				'',
				'1. **Coach** — plans',
				'   and adapts.',
				'2. **App** — logs.',
				'',
				'## Appendix',
				'',
				'Not a requirement.'
			].join('\n')
		);
		expect(blocks.get('21')).toEqual([
			'1. Foundation · 2. Auth · 4. Workout · 5. Coach.',
			'Build it.'
		]);
		expect(blocks.get('1')).toEqual(['1. **Coach** — plans and adapts.', '2. **App** — logs.']);
	});
});

describe('a helper that registers tests from a table', () => {
	it('reads the titles a helper runs under from the table its caller loops over', () => {
		const text = [
			"const TALKS: [string, () => void][] = [['1. grounding and caching', () => {}], ['2. a proposal is drafted', () => {}]];",
			'function talk(pass: number, name: string, body: () => void) {',
			'\tit(name, body);',
			'}',
			"describe('the coach', () => {",
			'\tfor (const [name, body] of TALKS) talk(1, name, body);',
			"\ttalk(1, 'spends at most a dollar', () => {});",
			'});',
			"const ROUTES = [['/workout/history', 1]];"
		].join('\n');
		const titles = declaredTests(text)
			.filter((t) => t.kind === 'test')
			.map((t) => t.title.join(''));
		expect(titles.sort()).toEqual([
			'1. grounding and caching',
			'2. a proposal is drafted',
			'spends at most a dollar'
		]);
	});
});

describe('the traceability matrix', () => {
	const tree = fsTree();

	it('holds for the repository: no row without evidence or a gap, and none with a gap when strict', () => {
		expect(check(ROWS, CONTEXT, tree, { strict: isStrict(process.env), run: FULL_RUN })).toEqual(
			[]
		);
	});

	it('is what docs/traceability.md shows', () => {
		const fresh = render(ROWS, sectionTitles(tree.read(PRD)!, tree.read(MILESTONES)!), FULL_RUN);
		if (WRITE) writeFileSync(path.join(REPO_ROOT, MATRIX), fresh);
		expect(fsTree().read(MATRIX)).toBe(fresh);
	});
});
