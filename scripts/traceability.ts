/**
 * The traceability matrix: checks the rows in scripts/traceability/rows/ against the PRD, the
 * milestone criteria and the repository, and renders docs/traceability.md.
 *
 * - A row quotes its source exactly, and a PRD row's quote occurs once in its section, so it names
 *   one requirement, and a reworded requirement fails until its row follows.
 * - Every word of the PRD, all of its characters, is quoted by a row or by a context entry (a
 *   lead-in that asks for nothing, of at most 15 words), the few connectors in CONNECTORS aside. A
 *   new requirement fails until it is mapped, even one word added to a block a row already quotes.
 *   Every numbered acceptance criterion has a row, which quotes the whole criterion.
 * - A row without a gap is proven: each proof holds, and one is of a kind its surface accepts (a
 *   screen needs a Playwright test). A proof holds when its file is where its kind of test lives,
 *   a test proof names a test the file declares and runs (scripts/traceability/test-titles.ts),
 *   the last full CI run did not fail that test (scripts/traceability/full-run.ts), and a record
 *   holds the words it cites. A row with a gap is unproven, or missing when nothing meets it.
 * - An e2e test proves a row only when the recorded full run passed it in at least one project.
 *   A row citing one the run skipped everywhere, did not run or did not record is unproven, under
 *   a gap the check writes (`judged`), and so is a row that rests on an unproven one. The run's
 *   unit and integration jobs are all or nothing: the recorder takes only a run in which both
 *   passed, and a vitest test skipped in its declaration names no test that runs.
 * - Strict mode (`STRICT=1`, the release) allows no gap, and needs the last full run to have run
 *   on HEAD's code: an ancestor of HEAD with no change since under src, e2e, tests or
 *   scripts/explain, or to a script the rows' tests cite or one it imports (`testedScripts`).
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import ts from 'typescript';
import { splitFences } from './lib/docs-scan.ts';
import { REPO_ROOT, type DocsTree } from './lib/docs-tree.ts';
import { criteriaBySection } from './lib/milestones.ts';
import { declaredTests, type DeclaredTest } from './traceability/test-titles.ts';
import {
	PROOF_FOR,
	type Context,
	type FullRun,
	type Proof,
	type Requirement,
	type RowGap,
	type Status,
	type TestProof
} from './traceability/types.ts';

export const PRD = 'docs/product-requirements.md';
export const MILESTONES = 'docs/acceptance-criteria.md';
export const TOOLS = 'docs/coach-tools.md';
export const MATRIX = 'docs/traceability.md';
const FULL_RUN = 'scripts/traceability/full-run.ts';

/** The shortest quote, a row's or a context entry's, that can name one place in the PRD. */
const MIN_QUOTE = 8;

/**
 * Where each kind of test lives, from vite.config.ts's Vitest projects and playwright.config.ts:
 * a Playwright spec, a setup project's spec, or a `-suite.ts` module of tests that specs run
 * (e2e/a11y-suite.ts); an integration test, or the explain project on its real database
 * (`*.explain.ts` and the `*.cases.ts` modules it runs); the unit project; the live project; a
 * model check.
 */
const PROOF_PATHS: Record<Proof['kind'], RegExp | null> = {
	e2e: /^e2e\/(.+\.(e2e|setup)\.ts|[^/]+-suite\.ts)$/,
	integration: /^(tests\/integration\/.+\.test\.ts|scripts\/explain\/[^/]+\.(explain|cases)\.ts)$/,
	unit: /^(src\/.+(?<!\.svelte)\.(test|spec)\.ts|scripts\/.+\.test\.ts)$/,
	live: /^tests\/live\/.+\.live\.test\.ts$/,
	model: /^verification\//,
	measured: null,
	record: null
};

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();
const clip = (text: string) => (text.length > 70 ? `${text.slice(0, 70)}…` : text);

/**
 * A PRD section's blocks: each paragraph and each list item, as one line of text. A line that
 * starts with a list marker starts a new item after a blank line, or when it continues the open
 * list: `-` after a `-` item, `n.` after item `n - 1`. Otherwise it is wrapped text (§21 wraps
 * "4. Workout application" onto a new line of item 1). A heading that is not `## <n>.` ends the
 * section.
 */
export function prdBlocks(prd: string): Map<string, string[]> {
	const sections = new Map<string, string[]>();
	let blocks: string[] | null = null;
	type Block = 'paragraph' | '-' | number;
	let open: Block | null = null;
	for (const line of splitFences(prd).prose.split('\n')) {
		if (/^##\s/.test(line)) {
			const number = /^##\s+(\d+)\./.exec(line)?.[1];
			blocks = number === undefined ? null : [];
			if (number !== undefined) sections.set(number, blocks!);
			open = null;
			continue;
		}
		if (!blocks) continue;
		if (line.trim() === '') {
			open = null;
			continue;
		}
		const marker = /^(?:(-)|(\d+)\.)\s/.exec(line);
		const item: Block = !marker ? 'paragraph' : marker[1] ? '-' : Number(marker[2]);
		const starts =
			open === null ||
			(item === '-' && open === '-') ||
			(typeof item === 'number' && typeof open === 'number' && item === open + 1);
		if (starts) {
			blocks.push(line.trim());
			open = item;
		} else blocks[blocks.length - 1] += ` ${line.trim()}`;
	}
	for (const [id, list] of sections) sections.set(id, list.map(squash));
	return sections;
}

/**
 * Each milestone criterion's whole text by its row id, `M4.2`, without its `2. `: a criterion row
 * quotes all of it, so the row shows everything its proofs must meet.
 */
export function criteria(milestones: string): Map<string, string> {
	const byId = new Map<string, string>();
	for (const [milestone, list] of criteriaBySection(milestones)) {
		list.forEach((text, index) =>
			byId.set(`${milestone}.${index + 1}`, squash(text).replace(/^\d+\.\s+/, ''))
		);
	}
	return byId;
}

export function status(row: Requirement): Status {
	if (!row.gap) return 'proven';
	return row.meets.length === 0 ? 'missing' : 'unproven';
}

const sectionOf = (id: string) => id.slice(0, id.indexOf('.'));

/** Every offset at which `quote` starts in `text`. */
function offsets(text: string, quote: string): number[] {
	const found: number[] = [];
	for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) found.push(at);
	return found;
}

/**
 * The only PRD words no row or context entry quotes, as patterns over a block: the connectors
 * "and", "or" and "with", the e and g of "e.g.", and a numbered list item's own number. Every other
 * word asks for something or leads into what does, so a row quotes it, or a context entry says why
 * it asks for nothing. Do not add to this list to make a row pass.
 */
export const CONNECTORS: readonly RegExp[] = [
	/(?<![\p{L}\p{N}])(?:and|or|with)(?![\p{L}\p{N}])/gu,
	/(?<![\p{L}\p{N}])e\.g\./gu,
	/^\d+(?=\.\s)/gu
];

/** A context entry's most words: a lead-in, not a place to hide a requirement. */
const CONTEXT_WORDS = 15;
const words = (text: string) => [...text.matchAll(/[\p{L}\p{N}]+/gu)];

/**
 * The runs of words in a block that nothing quotes, connectors aside. A word is quoted only when
 * every one of its characters is: a quote that ends inside a word leaves the word open.
 */
function uncovered(block: string, covered: readonly boolean[]): string[] {
	const free = new Array<boolean>(block.length).fill(false);
	for (const pattern of CONNECTORS) {
		for (const m of block.matchAll(pattern)) free.fill(true, m.index, m.index + m[0].length);
	}
	const runs: { from: number; to: number; open: boolean }[] = [];
	let run: (typeof runs)[number] | null = null;
	for (const m of words(block)) {
		const [from, to] = [m.index, m.index + m[0].length];
		if (covered.slice(from, to).every(Boolean)) {
			run = null;
			continue;
		}
		const open = !free.slice(from, to).every(Boolean);
		if (run) Object.assign(run, { to, open: run.open || open });
		else runs.push((run = { from, to, open }));
	}
	return runs.filter((r) => r.open).map((r) => block.slice(r.from, r.to));
}

const ownTitle = (title: string) => squash(title.split(' › ').at(-1)!);
const holds = (parts: readonly string[], words: string) =>
	parts.some((part) => squash(part).includes(words));

/** Why a test proof's title names no test that runs in the file, or null when it names one. */
function titleError(tests: readonly DeclaredTest[], title: string): string | null {
	const path = title.split(' › ').map(squash);
	const own = path.pop()!;
	// A template's fixed parts can be as short as " (": a title must be words enough to find a test.
	if (own.length < MIN_QUOTE) return `names too little of a title to find a test: "${title}"`;
	const inside = (test: DeclaredTest) => {
		let from = 0;
		for (const words of path) {
			from = test.within.findIndex((d, i) => i >= from && holds(d, words)) + 1;
			if (from === 0) return false;
		}
		return true;
	};
	const named = tests.filter((t) => t.kind === 'test' && holds(t.title, own) && inside(t));
	if (named.some((t) => !t.skipped)) return null;
	if (named.length > 0)
		return `names a test that does not run (skip, fixme, todo, fail): "${title}"`;
	if (tests.some((t) => t.kind === 'describe' && holds(t.title, own)))
		return `names a describe, which asserts nothing, not a test: "${title}"`;
	return `names no test: "${title}"`;
}

function proofError(
	tree: DocsTree,
	proof: Proof,
	testsIn: (file: string, text: string) => readonly DeclaredTest[]
): string | null {
	const text = tree.read(proof.file);
	if (text === undefined) return `${proof.kind} proof ${proof.file} does not exist`;
	const where = PROOF_PATHS[proof.kind];
	if (where && !where.test(proof.file))
		return `${proof.kind} proof ${proof.file} is not where ${proof.kind} tests live`;
	if (proof.kind === 'model') return null;
	if ('text' in proof) {
		if (proof.text.trim() === '')
			return `${proof.kind} proof ${proof.file} names nothing in the file`;
		return squash(text).includes(squash(proof.text))
			? null
			: `${proof.kind} proof ${proof.file} does not contain "${proof.text}"`;
	}
	const error = titleError(testsIn(proof.file, text), proof.title);
	return error && `${proof.kind} proof ${proof.file} ${error}`;
}

/**
 * The text of the module a relative import in `file` names: `./season-story` in
 * e2e/season.serial.e2e.ts is e2e/season-story.ts. Only a module inside the repository: an import
 * that climbs past its root names nothing.
 */
function moduleText(tree: DocsTree, file: string, specifier: string): string | undefined {
	const found = modulePath(tree, file, specifier);
	return found && tree.read(found);
}

/** The path of the module a relative import in `file` names, inside the repository, or none. */
function modulePath(tree: DocsTree, file: string, specifier: string): string | undefined {
	const base = path.posix.join(path.posix.dirname(file), specifier);
	if (base === '..' || base.startsWith('../') || path.posix.isAbsolute(base)) return undefined;
	const candidates = /\.[cm]?[jt]s$/.test(base) ? [base] : [`${base}.ts`, `${base}/index.ts`];
	return candidates.find((candidate) => tree.read(candidate) !== undefined);
}

/** Whether the last full run failed the test a proof names. */
const failedIn = (run: FullRun, proof: TestProof) =>
	run.failed.some(
		(f) => f.file === proof.file && ownTitle(f.title).includes(ownTitle(proof.title))
	);

/**
 * Why the recorded full run does not show an e2e proof's test passing, and what would, or null
 * when it passed it in some project. Unit and integration proofs have no per-test record: their
 * jobs are all or nothing, and the recorder takes only a run in which both passed.
 */
function notPassed(run: FullRun, proof: Proof): { why: string; closes: string } | null {
	if (proof.kind !== 'e2e') return null;
	const outcome = run.e2e[proof.file]?.[proof.title];
	if (outcome === 'passed') return null;
	const test = `e2e proof ${proof.file} ("${proof.title}")`;
	const record = 'record a full run (node scripts/traceability/record-run.ts <runId>)';
	const passes = `a recorded full run that passes ${proof.file} ("${proof.title}") in some project`;
	if (outcome === undefined) {
		return {
			why: `${test} is not in the record of full run ${run.run}, which predates its citation`,
			closes: `${record} that passes it in some project`
		};
	}
	if (outcome === 'absent') {
		return {
			why: `${test} ran in no leg of full run ${run.run}`,
			closes: `${passes}: a leg a full run tests (legsFor in scripts/ci-legs.ts) must run it`
		};
	}
	if (outcome === 'failed') {
		return { why: `${test} passed in no project of full run ${run.run}`, closes: passes };
	}
	return {
		why: `${test} was skipped in every project of full run ${run.run} that has it (${outcome.replace(/^skipped in /, '')})`,
		closes: `${passes}, one it does not skip in: another project, or a day the skip does not hold`
	};
}

/**
 * The rows as the recorded run shows them: a row with no gap of its own gets one when the run did
 * not pass an e2e test it cites (`notPassed`), and then when a row it rests on has a gap. Every
 * test a row cites is part of its proof, so one the run did not pass leaves the row unproven
 * though others passed.
 */
export function judged(rows: readonly Requirement[], run: FullRun): Requirement[] {
	const shown = rows.map((row) => {
		const open = row.gap ? [] : row.proof.flatMap((proof) => notPassed(run, proof) ?? []);
		return open.length === 0 ? row : { ...row, gap: generatedGap(open) };
	});
	const open = (id: string) => shown.some((row) => row.id === id && row.gap);
	for (let changed = true; changed;) {
		changed = false;
		shown.forEach((row, i) => {
			const under = row.gap ? [] : (row.rests ?? []).filter(open);
			if (under.length === 0) return;
			const why = `rests on ${under.join(', ')}, unproven in full run ${run.run}`;
			shown[i] = { ...row, gap: { why, closes: `${under.join(', ')} proven`, who: 'agent' } };
			changed = true;
		});
	}
	return shown;
}

const generatedGap = (open: readonly { why: string; closes: string }[]): RowGap => ({
	why: open.map((o) => o.why).join('; '),
	closes: [...new Set(open.map((o) => o.closes))].join('; '),
	who: 'agent'
});

/** What the tests and the code they test live in: a full run on a head speaks for these. */
const TESTED = ['src', 'e2e', 'tests', 'scripts/explain'];

/**
 * What changes in the commit that records a run: the record itself, and the rows whose citations
 * it records. Neither is code a run tests, so neither makes the run it records stale.
 */
const RECORDING = [FULL_RUN, 'scripts/traceability/rows/'];

/**
 * The scripts a full run tests for the rows: each file under scripts/ a test proof cites, and each
 * script a cited test reaches through relative imports, from any folder (src, e2e and tests are
 * TESTED whole). A script no cited test reaches, and the RECORDING, are not among them.
 */
export function testedScripts(rows: readonly Requirement[], tree: DocsTree): Set<string> {
	const seen = new Set<string>();
	const reach = (file: string): void => {
		if (seen.has(file) || recording(file)) return;
		const text = tree.read(file);
		if (text === undefined) return;
		seen.add(file);
		for (const { fileName } of ts.preProcessFile(text, true, true).importedFiles) {
			if (!fileName.startsWith('.')) continue;
			const next = modulePath(tree, file, fileName);
			if (next) reach(next);
		}
	};
	for (const row of rows) for (const proof of row.proof) if ('title' in proof) reach(proof.file);
	return new Set([...seen].filter((file) => file.startsWith('scripts/')));
}

const recording = (file: string) =>
	RECORDING.some((entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry));

/** Whether a change to `file` changes code a full run tested: TESTED, or one of `scripts`. */
export function isTested(file: string, scripts: ReadonlySet<string>): boolean {
	if (recording(file)) return false;
	return TESTED.some((dir) => file.startsWith(`${dir}/`)) || scripts.has(file);
}

/**
 * Whether HEAD's code is the code a full run ran on `head`: `tested` when `head` is an ancestor of
 * HEAD and no file `tested` takes changed since; `absent` when this clone does not have `head` (CI
 * checks out one commit).
 */
export type CodeSince = 'tested' | 'changed' | 'not an ancestor' | 'absent';
export function codeSince(
	head: string,
	tested: (file: string) => boolean = (file) => isTested(file, new Set()),
	root = REPO_ROOT
): CodeSince {
	const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
	if (git('cat-file', '-e', `${head}^{commit}`).status !== 0) return 'absent';
	if (git('merge-base', '--is-ancestor', head, 'HEAD').status !== 0) return 'not an ancestor';
	// A rename shows as its old path deleted and its new one added: either may be tested.
	const diff = git('diff', '--name-only', '--no-renames', head, 'HEAD');
	if (diff.status !== 0) throw new Error(`git diff ${head} HEAD failed: ${diff.stderr}`);
	return diff.stdout.split('\n').some((file) => file !== '' && tested(file)) ? 'changed' : 'tested';
}

export interface CheckOptions {
	/** No gap is allowed, and the recorded full run must have run this code (`STRICT=1`, the release). */
	strict: boolean;
	run: FullRun;
	/**
	 * How HEAD stands to the run's head, given which changed files count (`isTested` over the
	 * rows' `testedScripts`); git by default, replaced in a fixture.
	 */
	codeSince?: (head: string, tested: (file: string) => boolean) => CodeSince;
}

/** Why the recorded full run does not speak for HEAD, or null when it does. */
function staleRun(run: FullRun, since: CodeSince): string | null {
	const record = `run a full CI run on this head and record it (node scripts/traceability/record-run.ts <runId>)`;
	const at = `${FULL_RUN}: full run ${run.run} ran on ${run.head}`;
	if (since === 'absent')
		return `${at}, which this clone does not have (a shallow checkout?): fetch it, or ${record}`;
	if (since === 'not an ancestor') return `${at}, which is not an ancestor of HEAD: ${record}`;
	if (since === 'changed') {
		return `${at}, and ${TESTED.join(', ')} or a script the rows' tests cite changed since: ${record}`;
	}
	return null;
}

/** Everything wrong with the rows. Empty means the matrix holds. */
export function check(
	rows: readonly Requirement[],
	context: readonly Context[],
	tree: DocsTree,
	{ strict, run, codeSince: since = codeSince }: CheckOptions
): string[] {
	const errors: string[] = [];
	if (strict) {
		const scripts = testedScripts(rows, tree);
		const stale = staleRun(
			run,
			since(run.head, (file) => isTested(file, scripts))
		);
		if (stale) errors.push(stale);
	}
	const shown = new Map(judged(rows, run).map((row) => [row.id, row]));
	const blocks = prdBlocks(tree.read(PRD) ?? '');
	const criterion = criteria(tree.read(MILESTONES) ?? '');
	// The generated catalogue heads each tool with its name, plain or in backticks.
	const toolNames = new Set(
		[...(tree.read(TOOLS) ?? '').matchAll(/^#{2,3}\s+`?([a-z_]+)`?\s*$/gm)].map((m) => m[1]!)
	);
	const parsed = new Map<string, readonly DeclaredTest[]>();
	const testsIn = (file: string, text: string) => {
		if (!parsed.has(file)) {
			parsed.set(
				file,
				declaredTests(text, {
					cases: file.startsWith('scripts/explain/'),
					imported: (specifier) => moduleText(tree, file, specifier)
				})
			);
		}
		return parsed.get(file)!;
	};
	// Per PRD block, which of its characters a row or a context entry quotes.
	const covered = new Map(
		[...blocks].map(([section, list]) => [
			section,
			list.map((block) => new Array<boolean>(block.length).fill(false))
		])
	);
	// Per PRD block, how many rows quote each character. A twin counts once with its twin.
	const quoters = new Map(
		[...blocks].map(([section, list]) => [
			section,
			list.map((block) => new Array<number>(block.length).fill(0))
		])
	);
	/** Where each PRD row's quote sits: its section, block, offset and length. */
	const placed = new Map<string, readonly [string, number, number, number]>();
	/** Where each context entry's quote sits, under the label its errors carry. */
	const placedContext: (readonly [string, string, number, number, number])[] = [];
	let last: readonly [string, number, number, number] | null = null;
	/** Marks the quote's one place in a PRD section covered, or says why it has none. */
	const place = (section: string, quote: string, row?: Requirement): string | null => {
		const found = (blocks.get(section) ?? []).flatMap((block, i) =>
			offsets(block, quote).map((at) => [i, at] as const)
		);
		if (found.length === 0) return `is not in one block of PRD §${section}`;
		if (found.length > 1)
			return `occurs ${found.length} times in PRD §${section}, so it names no one place`;
		const [i, at] = found[0]!;
		covered.get(section)![i]!.fill(true, at, at + quote.length);
		// The second of two twins adds nothing: the pair is one quoter. A context entry is a
		// quoter too, so a row cannot rest on words a context entry also quotes.
		if (!(row?.twin && placed.has(row.twin))) {
			const counts = quoters.get(section)![i]!;
			for (let c = at; c < at + quote.length; c += 1) counts[c]! += 1;
		}
		last = [section, i, at, quote.length];
		if (row) placed.set(row.id, last);
		return null;
	};
	/** A quote under MIN_QUOTE that is one whole word, such as a metric's name: "INP". */
	const oneWord = (quote: string) => /^(?=.*\p{L})[\p{L}\p{N}]{2,}$/u.test(quote);
	const seen = new Set<string>();

	for (const row of rows) {
		const fail = (message: string) => errors.push(`${row.id}: ${message}`);
		if (!/^(\d+|M\d+)\.\d+$/.test(row.id)) fail('id is not <section>.<n> or M<n>.<criterion>');
		if (seen.has(row.id)) fail('duplicate id');
		seen.add(row.id);

		const quote = squash(row.quote);
		if (quote.length < MIN_QUOTE && (row.id.startsWith('M') || !oneWord(quote)))
			fail('quote is too short to identify a requirement');
		else if (row.id.startsWith('M')) {
			const text = criterion.get(row.id);
			if (text === undefined) fail(`${MILESTONES} has no such criterion`);
			else if (quote !== text) fail(`quote is not the whole criterion, which reads: "${text}"`);
		} else {
			const section = sectionOf(row.id);
			const miss = place(section, quote, row);
			if (miss) fail(`quote ${miss}: "${quote}"`);
			// A lone word must stand alone in the block too: "INP", not the INP of "INPUT".
			else if (quote.length < MIN_QUOTE) {
				const [, i, at, length] = placed.get(row.id)!;
				const block = blocks.get(section)![i]!;
				if (!words(block).some((m) => m.index === at && m[0].length === length))
					fail(`quote is part of a longer word in PRD §${section}: "${quote}"`);
			}
		}

		for (const target of row.meets) {
			if (target.startsWith('tool:')) {
				if (!toolNames.has(target.slice(5))) fail(`${TOOLS} has no ${target}`);
			} else if (!tree.exists(target)) fail(`meets ${target}, which does not exist`);
		}
		for (const proof of row.proof) {
			const error = proofError(tree, proof, testsIn);
			if (error) fail(error);
			else if (!row.gap && 'title' in proof && failedIn(run, proof)) {
				fail(
					`${proof.kind} proof ${proof.file} failed in run ${run.run} (${run.head}): "${proof.title}"`
				);
			}
		}

		if (row.gap) {
			if (strict) fail(`has a gap (strict: no gap is allowed): ${row.gap.why}`);
			if (row.gap.why.trim() === '' || row.gap.closes.trim() === '')
				fail('gap needs why and closes');
		} else {
			// A gap the recorded run gives the row: a cited e2e test it did not pass.
			const judgedGap = shown.get(row.id)?.gap;
			if (strict && judgedGap) fail(`has a gap (strict: no gap is allowed): ${judgedGap.why}`);
			const accepted = PROOF_FOR[row.surface];
			if (row.meets.length === 0 && row.surface !== 'process')
				fail('nothing meets it, and it has no gap');
			if (!row.proof.some((proof) => accepted.includes(proof.kind))) {
				fail(
					`no evidence: a ${row.surface} row needs a proof of kind ${accepted.join(' or ')}, or a gap`
				);
			}
		}
	}

	// Context is placed before rows are judged alone, so its words count against them.
	for (const entry of context) {
		const quote = squash(entry.quote);
		const at = `PRD §${entry.section}: context "${quote}"`;
		if (entry.why.trim() === '') errors.push(`${at} needs a why`);
		const count = words(quote).length;
		if (count > CONTEXT_WORDS) {
			errors.push(
				`${at} is ${count} words: a context entry holds at most ${CONTEXT_WORDS}, so no requirement hides in one`
			);
		}
		if (quote.length < MIN_QUOTE) errors.push(`${at} is too short to name one place`);
		else {
			const miss = place(entry.section, quote);
			if (miss) errors.push(`${at} ${miss}`);
			else placedContext.push([at, ...last!]);
		}
	}

	/** Whether a placed quote is the only one to quote some word that is not a connector. */
	const sole = ([section, i, from, length]: readonly [string, number, number, number]) => {
		const block = blocks.get(section)![i]!;
		const counts = quoters.get(section)![i]!;
		const free = new Array<boolean>(block.length).fill(false);
		for (const pattern of CONNECTORS) {
			for (const m of block.matchAll(pattern)) free.fill(true, m.index, m.index + m[0].length);
		}
		return words(block).some((m) => {
			const [start, end] = [m.index, m.index + m[0].length];
			if (start < from || end > from + length) return false;
			if (free.slice(start, end).every(Boolean)) return false;
			return counts.slice(start, end).every((n) => n === 1);
		});
	};
	for (const [at, ...where] of placedContext) {
		if (!sole(where))
			errors.push(
				`${at} quotes only words a row or another entry quotes, so it could be deleted unnoticed`
			);
	}
	const byId = new Map(rows.map((row) => [row.id, row]));
	for (const row of rows) {
		if (row.twin !== undefined) {
			const twin = byId.get(row.twin);
			if (!twin) errors.push(`${row.id}: its twin ${row.twin} is not a row`);
			else if (twin.twin !== row.id)
				errors.push(`${row.id}: its twin ${row.twin} does not name it`);
			else if (squash(twin.quote) !== squash(row.quote))
				errors.push(`${row.id}: its twin ${row.twin} quotes other words`);
			else if (twin.surface === row.surface)
				errors.push(`${row.id}: its twin ${row.twin} has the same surface, so one is a copy`);
		}
		// Each row must be the only one to quote some word, or deleting it would change nothing.
		const at = placed.get(row.id);
		if (at && !sole(at))
			errors.push(
				`${row.id}: every word it quotes is quoted by another row, so it could be deleted unnoticed: "${clip(squash(row.quote))}"`
			);
		for (const id of row.rests ?? []) {
			const other = byId.get(id);
			if (!other) errors.push(`${row.id}: rests on ${id}, which is not a row`);
			else if (other.gap && !row.gap) {
				errors.push(`${row.id}: has no gap, but rests on ${id}, which has one`);
			}
		}
	}

	for (const [section, list] of blocks) {
		list.forEach((block, i) => {
			for (const words of uncovered(block, covered.get(section)![i]!))
				errors.push(`PRD §${section}: no row quotes "${clip(words)}"`);
		});
	}
	for (const id of criterion.keys()) {
		if (!seen.has(id)) errors.push(`${MILESTONES}: no row for criterion ${id}`);
	}
	return errors;
}

export interface Counts {
	proven: number;
	unproven: number;
	missing: number;
}

export function counts(rows: readonly Requirement[]): Counts {
	const total: Counts = { proven: 0, unproven: 0, missing: 0 };
	for (const row of rows) total[status(row)] += 1;
	return total;
}

const cell = (text: string) => squash(text).replace(/\|/g, '\\|');
const proofCell = (proof: Proof) =>
	proof.kind === 'model'
		? `model: \`${proof.file}\``
		: `${proof.kind}: \`${proof.file}\` (${cell('title' in proof ? proof.title : proof.text)})`;

/** docs/traceability.md. */
export function render(
	cited: readonly Requirement[],
	sectionTitles: ReadonlyMap<string, string>,
	run: FullRun
): string {
	const rows = judged(cited, run);
	const total = counts(rows);
	const unpassed = Object.values(run.e2e).flatMap((tests) =>
		Object.values(tests).filter((outcome) => outcome !== 'passed')
	).length;
	const out: string[] = [
		'# Traceability',
		'',
		'<!-- Generated by `pnpm docs:traceability` from scripts/traceability/rows/. Do not edit. -->',
		'',
		'Every requirement in [product-requirements.md](product-requirements.md) and every numbered',
		'acceptance criterion in [acceptance criteria](acceptance-criteria.md), with what meets it and what proves it.',
		'A proof is a test, a measurement or a record that exists and says what the row claims: a test',
		'proof names a test its file declares and runs, not a describe block and not a skipped test.',
		'A row is **proven** when a proof of the kind its surface needs holds (a screen needs a',
		'Playwright test), **unproven** when something meets it and nothing yet proves it, and',
		'**missing** when nothing meets it.',
		'',
		`The last full CI run recorded is run ${run.run} on ${run.head}, ${run.date}`,
		`(scripts/traceability/full-run.ts). The ${run.failed.length} tests that failed in it prove nothing`,
		'until a later full run passes them. An e2e test proves a row only when the run passed it in at',
		`least one project: ${unpassed} of the e2e tests the rows cite did not pass in it (skipped in every`,
		'project, failed or not run), and a row citing one is unproven, as is a row that rests on one. Its',
		'unit and integration jobs passed whole; they keep no per-test report, so a vitest test that skips',
		'itself at run time (`skipIf`, `runIf`, `ctx.skip()`) is not seen.',
		'',
		`${rows.length} rows: ${total.proven} proven, ${total.unproven} unproven, ${total.missing} missing.`,
		''
	];
	const sections = [...new Set(rows.map((row) => sectionOf(row.id)))];
	out.push('| Source | Rows | Proven | Unproven | Missing |', '| --- | --- | --- | --- | --- |');
	for (const section of sections) {
		const own = rows.filter((row) => sectionOf(row.id) === section);
		const c = counts(own);
		const name = `${section.startsWith('M') ? section : `§${section}`} ${sectionTitles.get(section) ?? ''}`;
		out.push(`| ${name.trim()} | ${own.length} | ${c.proven} | ${c.unproven} | ${c.missing} |`);
	}
	const gaps = rows.filter((row) => row.gap);
	const who = {
		agent: 'An agent can close',
		owner: 'Only the owner can close',
		decision: 'Needs a decision'
	};
	for (const key of ['agent', 'owner', 'decision'] as const) {
		const own = gaps.filter((row) => row.gap!.who === key);
		if (own.length === 0) continue;
		out.push(
			'',
			`## ${who[key]} (${own.length})`,
			'',
			'| Row | Status | Why | Closes when |',
			'| --- | --- | --- | --- |'
		);
		for (const row of own) {
			out.push(`| ${row.id} | ${status(row)} | ${cell(row.gap!.why)} | ${cell(row.gap!.closes)} |`);
		}
	}
	for (const section of sections) {
		const name = `${section.startsWith('M') ? section : `§${section}`} ${sectionTitles.get(section) ?? ''}`;
		out.push(
			'',
			`## ${name.trim()}`,
			'',
			'| Row | Requirement | Met by | Proof | Status |',
			'| --- | --- | --- | --- | --- |'
		);
		for (const row of rows.filter((r) => sectionOf(r.id) === section)) {
			const meets = row.meets.map((m) => `\`${m}\``).join('<br>') || 'nothing';
			const proof = row.proof.map(proofCell).join('<br>') || 'none';
			out.push(`| ${row.id} | ${cell(row.quote)} | ${meets} | ${proof} | ${status(row)} |`);
		}
	}
	return `${out.join('\n')}\n`;
}

/** Section titles for the rendered headings: the PRD's `## 7. Title` and `## M4 — Title`. */
export function sectionTitles(prd: string, milestones: string): Map<string, string> {
	const titles = new Map<string, string>();
	for (const match of prd.matchAll(/^##\s+(\d+)\.\s+(.+)$/gm))
		titles.set(match[1]!, match[2]!.trim());
	for (const match of milestones.matchAll(/^##\s+(M\d+)\s+—\s+([^[\n]+)/gm)) {
		titles.set(match[1]!, match[2]!.trim());
	}
	return titles;
}
