/**
 * The traceability matrix: checks the rows in scripts/traceability/rows/ against the PRD, the
 * milestone criteria and the repository, and renders docs/traceability.md.
 *
 * - A row quotes its source exactly, so a reworded requirement fails until its row follows.
 * - Every block of the PRD (a paragraph or a list item) has a row or is listed as context, and
 *   every numbered acceptance criterion has a row, so a new requirement fails until it is mapped.
 * - A row without a gap is proven: its proof exists, says what the row claims, and is of a kind
 *   its surface accepts (a screen needs a Playwright test). A row with a gap is unproven, or
 *   missing when nothing meets it. Strict mode (`STRICT=1`, the release) allows no gap.
 */
import { splitFences } from './lib/docs-scan.ts';
import type { DocsTree } from './lib/docs-tree.ts';
import { criteriaBySection } from './lib/milestones.ts';
import {
	PROOF_FOR,
	type Context,
	type Proof,
	type Requirement,
	type Status
} from './traceability/types.ts';

export const PRD = 'docs/product-requirements.md';
export const MILESTONES = 'docs/milestones.md';
export const TOOLS = 'docs/coach-tools.md';
export const MATRIX = 'docs/traceability.md';

const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/** A PRD section's blocks: each paragraph and each list item, as one line of text. */
export function prdBlocks(prd: string): Map<string, string[]> {
	const sections = new Map<string, string[]>();
	let blocks: string[] | null = null;
	let open = false;
	for (const line of splitFences(prd).prose.split('\n')) {
		const heading = /^##\s+(\d+)\./.exec(line);
		if (heading) {
			blocks = [];
			sections.set(heading[1]!, blocks);
			open = false;
		} else if (!blocks) continue;
		else if (line.trim() === '') open = false;
		else if (open && !/^(-|\d+\.)\s/.test(line)) blocks[blocks.length - 1] += ` ${line.trim()}`;
		else {
			blocks.push(line.trim());
			open = true;
		}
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

function proofError(tree: DocsTree, proof: Proof): string | null {
	const text = tree.read(proof.file);
	if (text === undefined) return `${proof.kind} proof ${proof.file} does not exist`;
	const words = proof.kind === 'model' ? '' : 'title' in proof ? proof.title : proof.text;
	if (proof.kind !== 'model' && words.trim() === '')
		return `${proof.kind} proof ${proof.file} names nothing in the file`;
	return squash(text).includes(squash(words))
		? null
		: `${proof.kind} proof ${proof.file} does not contain "${words}"`;
}

/** Everything wrong with the rows. Empty means the matrix holds. */
export function check(
	rows: readonly Requirement[],
	context: readonly Context[],
	tree: DocsTree,
	strict: boolean
): string[] {
	const errors: string[] = [];
	const blocks = prdBlocks(tree.read(PRD) ?? '');
	const criterion = criteria(tree.read(MILESTONES) ?? '');
	// The generated catalogue heads each tool with its name, plain or in backticks.
	const toolNames = new Set(
		[...(tree.read(TOOLS) ?? '').matchAll(/^#{2,3}\s+`?([a-z_]+)`?\s*$/gm)].map((m) => m[1]!)
	);
	const seen = new Set<string>();
	const covered = new Set<string>();

	for (const row of rows) {
		const fail = (message: string) => errors.push(`${row.id}: ${message}`);
		if (!/^(\d+|M\d+)\.\d+$/.test(row.id)) fail('id is not <section>.<n> or M<n>.<criterion>');
		if (seen.has(row.id)) fail('duplicate id');
		seen.add(row.id);

		const quote = squash(row.quote);
		if (quote.length < 8) fail('quote is too short to identify a requirement');
		else if (row.id.startsWith('M')) {
			const text = criterion.get(row.id);
			if (text === undefined) fail(`${MILESTONES} has no such criterion`);
			else if (!text.includes(quote)) fail(`quote is not in the criterion: "${quote}"`);
		} else {
			const block = (blocks.get(sectionOf(row.id)) ?? []).find((b) => b.includes(quote));
			if (block === undefined)
				fail(`quote is not in one block of PRD §${sectionOf(row.id)}: "${quote}"`);
			else covered.add(`${sectionOf(row.id)}\0${block}`);
		}

		for (const target of row.meets) {
			if (target.startsWith('tool:')) {
				if (!toolNames.has(target.slice(5))) fail(`${TOOLS} has no ${target}`);
			} else if (!tree.exists(target)) fail(`meets ${target}, which does not exist`);
		}
		for (const proof of row.proof) {
			const error = proofError(tree, proof);
			if (error) fail(error);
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

	const used = new Set<Context>();
	for (const [section, list] of blocks) {
		for (const block of list) {
			const entry = context.find((c) => block.startsWith(squash(c.starts)));
			if (entry) used.add(entry);
			else if (!covered.has(`${section}\0${block}`)) {
				errors.push(`PRD §${section}: no row quotes "${block.slice(0, 70)}…"`);
			}
		}
	}
	for (const entry of context) {
		if (!used.has(entry)) errors.push(`context "${entry.starts}" starts no PRD block`);
		if (entry.why.trim() === '') errors.push(`context "${entry.starts}" needs a why`);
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
	sectionTitles: ReadonlyMap<string, string>
): string {
	const total = counts(rows);
	const out: string[] = [
		'# Traceability',
		'',
		'<!-- Generated by `pnpm docs:traceability` from scripts/traceability/rows/. Do not edit. -->',
		'',
		'Every requirement in [product-requirements.md](product-requirements.md) and every numbered',
		'acceptance criterion in [milestones.md](milestones.md), with what meets it and what proves it.',
		'A row is **proven** when a proof of the kind its surface needs exists (a screen needs a',
		'Playwright test), **unproven** when something meets it and nothing yet proves it, and',
		'**missing** when nothing meets it.',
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
