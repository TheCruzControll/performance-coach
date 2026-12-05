/**
 * The traceability matrix: checks the rows in scripts/traceability/rows/ against the PRD, the
 * milestone criteria and the repository, and renders docs/traceability.md.
 *
 * - A row quotes its source exactly, and a PRD row's quote occurs once in its section, so it names
 *   one requirement, and a reworded requirement fails until its row follows.
 * - Every word of the PRD is quoted by a row or by a context entry (a connector or a lead-in that
 *   asks for nothing): three or more words in a row, or a whole block, that nothing quotes fail. A
 *   new requirement fails until it is mapped, even one added to a block a row already quotes.
 *   Every numbered acceptance criterion has a row.
 * - A row without a gap is proven: each proof holds, and one is of a kind its surface accepts (a
 *   screen needs a Playwright test). A proof holds when its file is where its kind of test lives,
 *   a test proof names a test the file declares and runs (scripts/traceability/test-titles.ts),
 *   the last full CI run did not fail that test (scripts/traceability/full-run.ts), and a record
 *   holds the words it cites. A row with a gap is unproven, or missing when nothing meets it.
 *   Strict mode (`STRICT=1`, the release) allows no gap.
 */
import { splitFences } from './lib/docs-scan.ts';
import type { DocsTree } from './lib/docs-tree.ts';
import { criteriaBySection } from './lib/milestones.ts';
import { declaredTests, type DeclaredTest } from './traceability/test-titles.ts';
import {
	PROOF_FOR,
	type Context,
	type FullRun,
	type Proof,
	type Requirement,
	type Status,
	type TestProof
} from './traceability/types.ts';

export const PRD = 'docs/product-requirements.md';
export const MILESTONES = 'docs/milestones.md';
export const TOOLS = 'docs/coach-tools.md';
export const MATRIX = 'docs/traceability.md';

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

/** Each milestone criterion's text by its row id, `M4.2`. */
export function criteria(milestones: string): Map<string, string> {
	const byId = new Map<string, string>();
	for (const [milestone, list] of criteriaBySection(milestones)) {
		list.forEach((text, index) => byId.set(`${milestone}.${index + 1}`, squash(text)));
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

/** The runs of words in a block that nothing quotes: three words or more, or the whole block. */
function uncovered(block: string, covered: readonly boolean[]): string[] {
	const words = [...block.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({
		from: m.index,
		to: m.index + m[0].length
	}));
	const runs: { from: number; to: number; count: number }[] = [];
	let run: (typeof runs)[number] | null = null;
	for (const word of words) {
		if (covered.slice(word.from, word.to).some(Boolean)) run = null;
		else if (run) {
			run.to = word.to;
			run.count += 1;
		} else runs.push((run = { ...word, count: 1 }));
	}
	return runs
		.filter((r) => r.count >= 3 || r.count === words.length)
		.map((r) => block.slice(r.from, r.to));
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

/** Whether the last full run failed the test a proof names. */
const failedIn = (run: FullRun, proof: TestProof) =>
	run.failed.some(
		(f) => f.file === proof.file && ownTitle(f.title).includes(ownTitle(proof.title))
	);

export interface CheckOptions {
	/** No gap is allowed (`STRICT=1`, the release). */
	strict: boolean;
	run: FullRun;
}

/** Everything wrong with the rows. Empty means the matrix holds. */
export function check(
	rows: readonly Requirement[],
	context: readonly Context[],
	tree: DocsTree,
	{ strict, run }: CheckOptions
): string[] {
	const errors: string[] = [];
	const blocks = prdBlocks(tree.read(PRD) ?? '');
	const criterion = criteria(tree.read(MILESTONES) ?? '');
	// The generated catalogue heads each tool with its name, plain or in backticks.
	const toolNames = new Set(
		[...(tree.read(TOOLS) ?? '').matchAll(/^#{2,3}\s+`?([a-z_]+)`?\s*$/gm)].map((m) => m[1]!)
	);
	const parsed = new Map<string, readonly DeclaredTest[]>();
	const testsIn = (file: string, text: string) => {
		if (!parsed.has(file))
			parsed.set(file, declaredTests(text, { cases: file.startsWith('scripts/explain/') }));
		return parsed.get(file)!;
	};
	// Per PRD block, which of its characters a row or a context entry quotes.
	const covered = new Map(
		[...blocks].map(([section, list]) => [
			section,
			list.map((block) => new Array<boolean>(block.length).fill(false))
		])
	);
	/** Marks the quote's one place in a PRD section covered, or says why it has none. */
	const place = (section: string, quote: string): string | null => {
		const found = (blocks.get(section) ?? []).flatMap((block, i) =>
			offsets(block, quote).map((at) => [i, at] as const)
		);
		if (found.length === 0) return `is not in one block of PRD §${section}`;
		if (found.length > 1)
			return `occurs ${found.length} times in PRD §${section}, so it names no one place`;
		const [i, at] = found[0]!;
		covered.get(section)![i]!.fill(true, at, at + quote.length);
		return null;
	};
	const seen = new Set<string>();

	for (const row of rows) {
		const fail = (message: string) => errors.push(`${row.id}: ${message}`);
		if (!/^(\d+|M\d+)\.\d+$/.test(row.id)) fail('id is not <section>.<n> or M<n>.<criterion>');
		if (seen.has(row.id)) fail('duplicate id');
		seen.add(row.id);

		const quote = squash(row.quote);
		if (quote.length < MIN_QUOTE) fail('quote is too short to identify a requirement');
		else if (row.id.startsWith('M')) {
			const text = criterion.get(row.id);
			if (text === undefined) fail(`${MILESTONES} has no such criterion`);
			else if (!text.includes(quote)) fail(`quote is not in the criterion: "${quote}"`);
		} else {
			const miss = place(sectionOf(row.id), quote);
			if (miss) fail(`quote ${miss}: "${quote}"`);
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

	const byId = new Map(rows.map((row) => [row.id, row]));
	for (const row of rows) {
		for (const id of row.rests ?? []) {
			const other = byId.get(id);
			if (!other) errors.push(`${row.id}: rests on ${id}, which is not a row`);
			else if (other.gap && !row.gap) {
				errors.push(`${row.id}: has no gap, but rests on ${id}, which has one`);
			}
		}
	}

	for (const entry of context) {
		const quote = squash(entry.quote);
		const at = `PRD §${entry.section}: context "${quote}"`;
		if (entry.why.trim() === '') errors.push(`${at} needs a why`);
		if (quote.length < MIN_QUOTE) errors.push(`${at} is too short to name one place`);
		else {
			const miss = place(entry.section, quote);
			if (miss) errors.push(`${at} ${miss}`);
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
	rows: readonly Requirement[],
	sectionTitles: ReadonlyMap<string, string>,
	run: FullRun
): string {
	const total = counts(rows);
	const out: string[] = [
		'# Traceability',
		'',
		'<!-- Generated by `pnpm docs:traceability` from scripts/traceability/rows/. Do not edit. -->',
		'',
		'Every requirement in [product-requirements.md](product-requirements.md) and every numbered',
		'acceptance criterion in [milestones.md](milestones.md), with what meets it and what proves it.',
		'A proof is a test, a measurement or a record that exists and says what the row claims: a test',
		'proof names a test its file declares and runs, not a describe block and not a skipped test.',
		'A row is **proven** when a proof of the kind its surface needs holds (a screen needs a',
		'Playwright test), **unproven** when something meets it and nothing yet proves it, and',
		'**missing** when nothing meets it.',
		'',
		`The last full CI run recorded is run ${run.run} on ${run.head}, ${run.date}`,
		`(scripts/traceability/full-run.ts). The ${run.failed.length} tests that failed in it prove nothing`,
		'until a later full run passes them.',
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
