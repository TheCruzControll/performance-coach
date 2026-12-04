/**
 * The traceability matrix holds (scripts/traceability.ts): every PRD block and every milestone
 * criterion has a row, every row's quote, targets and proof exist, and a row with no evidence
 * fails unless it carries a gap. `STRICT=1` allows no gap. The committed docs/traceability.md
 * equals a fresh render.
 *
 * `pnpm docs:traceability` runs this file with TRACEABILITY_DOC=write and writes the doc.
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isStrict } from './lib/docs-scan.ts';
import { fsTree, memoryTree, REPO_ROOT } from './lib/docs-tree.ts';
import {
	check,
	counts,
	MATRIX,
	MILESTONES,
	PRD,
	prdBlocks,
	render,
	sectionTitles,
	status,
	TOOLS
} from './traceability.ts';
import { CONTEXT, ROWS } from './traceability/rows/index.ts';
import type { Requirement } from './traceability/types.ts';

const WRITE = process.env.TRACEABILITY_DOC === 'write';

const prd =
	'# PRD\n\n> About.\n\n## 7. Workout\n\nLog a set fast,\nwith one hand.\n\n- Rest timer between sets\n';
const milestones =
	'# Milestones\n\n## M4 — Workout [§7]\n\nAcceptance criteria:\n\n1. Playwright: start a workout.\n';
const files = {
	[PRD]: prd,
	[MILESTONES]: milestones,
	[TOOLS]: '### `get_current_workout`\n',
	'src/routes/workout/+page.svelte': '',
	'e2e/workout.e2e.ts': "test('logs a set with one hand', () => {});",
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
const errors = (
	rows: Requirement[],
	strict = false,
	context = [] as { starts: string; why: string }[]
) => check(rows, context, memoryTree(files), strict);

describe('traceability check', () => {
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
		const gap = { why: 'no test yet', closes: 'a journey logs a set', who: 'agent' } as const;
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
			'PRD §7: no row quotes "Log a set fast, with one hand.…"'
		]);
		expect(
			errors([{ ...proven, meets: ['src/gone.ts', 'tool:get_gone'] }, timer, criterion])
		).toEqual([
			'7.1: meets src/gone.ts, which does not exist',
			`7.1: ${TOOLS} has no tool:get_gone`
		]);
		const renamed = { kind: 'e2e', file: 'e2e/workout.e2e.ts', title: 'logs a run' } as const;
		expect(errors([{ ...proven, proof: [renamed] }, timer, criterion])).toEqual([
			'7.1: e2e proof e2e/workout.e2e.ts does not contain "logs a run"'
		]);
		expect(errors([{ ...criterion, id: 'M4.2' }, proven, timer])).toEqual([
			`M4.2: ${MILESTONES} has no such criterion`,
			`${MILESTONES}: no row for criterion M4.1`
		]);
	});

	it('fails a PRD block or a criterion no row covers, unless the block is listed as context', () => {
		expect(errors([proven, criterion])).toEqual([
			'PRD §7: no row quotes "- Rest timer between sets…"'
		]);
		const context = [{ starts: '- Rest timer', why: 'an example' }];
		expect(errors([proven, criterion], false, context)).toEqual([]);
		expect(errors([proven, timer, criterion], false, [{ starts: 'Nothing', why: 'x' }])).toEqual([
			'context "Nothing" starts no PRD block'
		]);
		expect(errors([proven, timer])).toEqual([`${MILESTONES}: no row for criterion M4.1`]);
	});

	it('fails a row with no gap that rests on a row with one', () => {
		const gap = { why: 'no test yet', closes: 'a journey', who: 'agent' } as const;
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
});

describe('the traceability matrix', () => {
	const tree = fsTree();

	it('holds for the repository: no row without evidence or a gap, and none with a gap when strict', () => {
		expect(check(ROWS, CONTEXT, tree, isStrict(process.env))).toEqual([]);
	});

	it('is what docs/traceability.md shows', () => {
		const fresh = render(ROWS, sectionTitles(tree.read(PRD)!, tree.read(MILESTONES)!));
		if (WRITE) writeFileSync(path.join(REPO_ROOT, MATRIX), fresh);
		expect(fsTree().read(MATRIX)).toBe(fresh);
	});
});
