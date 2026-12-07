/**
 * The e2e mistakes that have already cost fix rounds, found by reading every file in e2e/ before
 * a review does (docs/testing.md, "E2E patterns"). Each rule names file:line.
 *
 * - blocked-chunk: a file that aborts a request (`route.abort(`: a lazy chunk, a component's
 *   code, an API call) needs `serviceWorkers: 'block'` somewhere in it, or in the Playwright
 *   config. A page the service worker controls never shows `page.route` the requests the worker
 *   answers (WebKit shows it none at all), so the chunk is served and the test passes on a
 *   failure it never made, or waits for one that never comes. A precise check (the handler
 *   matches a chunk or a component) is not possible from the text, so the rule is the whole
 *   file's.
 * - button-text-anchor: `getByRole('button' | 'link', { name: /^…$/ })` is matched against the
 *   accessible name untrimmed, and a row with an icon slot has a space after its words, so an
 *   anchor needs `^\s*` at the start and `\s*$` at the end.
 * - bare-sheet: `.locator('.sheet')` finds every sheet below the locator it follows, and a
 *   dialog that holds another sheet (a stepper over an editor) makes it two, which strict mode
 *   refuses. Use `:scope > .sheet`, or `.first()`, `.last()` or `.nth()`.
 *
 * What cannot be fixed yet is in ALLOWED, with the line's text and a reason. The list is exact:
 * an entry that no longer matches a finding fails too, so it is removed with the line it excused.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Rule = 'blocked-chunk' | 'button-text-anchor' | 'bare-sheet';

interface Finding {
	rule: Rule;
	file: string;
	line: number;
	/** The source line, trimmed. */
	text: string;
	/** What to do instead. */
	fix: string;
}

interface Allowed {
	rule: Rule;
	file: string;
	/** The line's text, trimmed, exactly. */
	text: string;
	reason: string;
}

const IN_FLIGHT = 'row in flight: another slice owns this file';

const ALLOWED: Allowed[] = [
	{
		rule: 'blocked-chunk',
		file: 'e2e/auth.e2e.ts',
		text: "await (await held).abort('failed');",
		reason:
			'aborts an /api request, which the service worker never handles (src/service-worker/index.ts): no chunk, and the sign-in screen is tested as a visitor meets it'
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/offline.e2e.ts',
		text: "route.abort('connectionrefused');",
		reason: 'the spec is the service worker offline: it must run with the worker'
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/perf-journey.e2e.ts',
		text: "for (const route of held) await route.abort('timedout').catch(() => {});",
		reason: 'releases held /api requests after a measured run, which the worker never handles'
	},
	{
		rule: 'bare-sheet',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: "const panel = stepper.locator('.sheet');",
		reason: IN_FLIGHT
	},
	{
		rule: 'bare-sheet',
		file: 'e2e/workout-other.serial.e2e.ts',
		text: "const panel = await boxOf(kinds.locator('.sheet'));",
		reason: IN_FLIGHT
	},
	{
		rule: 'bare-sheet',
		file: 'e2e/workout-pain.serial.e2e.ts',
		text: "const box = await pain(page).locator('.sheet').boundingBox();",
		reason: IN_FLIGHT
	}
];

/** A comment line says what it forbids; only code is read. Keeps every line's number. */
function code(source: string): string {
	return source
		.split('\n')
		.map((line) => (/^\s*(\/\/|\/\*|\*)/.test(line) ? '' : line))
		.join('\n');
}

const lineOf = (text: string, index: number) => text.slice(0, index).split('\n').length;

/** Whether the config the file runs under blocks service workers for every spec. */
function configBlocks(): boolean {
	return ['playwright.config.ts', 'e2e/projects.ts'].some((file) =>
		/serviceWorkers:\s*['"]block['"]/.test(code(readFileSync(file, 'utf8')))
	);
}

const ANCHOR_START = '^\\s*';
const ANCHOR_END = '\\s*$';

/** A role query's name regex: its literal, between the slashes. */
const BUTTON_NAME =
	/getByRole\(\s*(['"])(?:button|link)\1\s*,\s*\{[^{}]*?\bname:\s*(\/(?:\\.|\[(?:\\.|[^\]\n\\])*\]|[^/\n\\[])+\/[a-z]*)/g;

const BARE_SHEET = /\.locator\(\s*(['"`])\.sheet\1\s*\)(?!\s*\.(?:first|last|nth)\()/g;

/** Every finding in one file's source. `blocked` is whether the config already blocks workers. */
function scan(file: string, source: string, blocked = false): Finding[] {
	const text = code(source);
	const lines = source.split('\n');
	const at = (line: number) => lines[line - 1]!.trim();
	const found: Finding[] = [];

	const abort = /\.abort\(/.exec(text);
	if (abort && !blocked && !/serviceWorkers:\s*['"]block['"]/.test(text)) {
		const line = lineOf(text, abort.index);
		found.push({
			rule: 'blocked-chunk',
			file,
			line,
			text: at(line),
			fix: "add test.use({ serviceWorkers: 'block' }) to the file (or the describe that aborts)"
		});
	}

	for (const match of text.matchAll(BUTTON_NAME)) {
		const literal = match[2]!;
		const source = literal.slice(1, literal.lastIndexOf('/'));
		const noStart = source.startsWith('^') && !source.startsWith(ANCHOR_START);
		// An escaped \$ is a dollar sign, not the end.
		const noEnd = /(?<!\\)(?:\\\\)*\$$/.test(source) && !source.endsWith(ANCHOR_END);
		if (!noStart && !noEnd) continue;
		const line = lineOf(text, match.index + match[0].lastIndexOf(literal));
		found.push({
			rule: 'button-text-anchor',
			file,
			line,
			text: at(line),
			fix: 'anchor with ^\\s* at the start and \\s*$ at the end: the name is not trimmed'
		});
	}

	for (const match of text.matchAll(BARE_SHEET)) {
		const line = lineOf(text, match.index);
		found.push({
			rule: 'bare-sheet',
			file,
			line,
			text: at(line),
			fix: "use :scope > .sheet, or .first(): a dialog over a dialog holds two '.sheet's"
		});
	}
	return found;
}

function specFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return specFiles(full);
		return /\.(?:ts|js|mjs)$/.test(entry.name) ? [full.split(path.sep).join('/')] : [];
	});
}

describe('scan, on a planted violation', () => {
	it('finds an abort in a file that does not block service workers, and only that file', () => {
		const bad =
			"test('x', async ({ page }) => {\n\tawait page.route(chunk, (r) => r.abort());\n});";
		expect(scan('e2e/x.ts', bad)).toMatchObject([{ rule: 'blocked-chunk', line: 2 }]);
		expect(scan('e2e/x.ts', `test.use({ serviceWorkers: 'block' });\n${bad}`)).toEqual([]);
		expect(scan('e2e/x.ts', bad, true)).toEqual([]);
		expect(scan('e2e/x.ts', `// serviceWorkers: 'block'\n${bad}`)).toHaveLength(1);
		expect(scan('e2e/x.ts', '// route.abort()\nconst a = 1;')).toEqual([]);
	});

	it('finds a button or link name anchored without \\s* at either end', () => {
		const find = (name: string, role = 'button') =>
			scan('e2e/x.ts', `page.getByRole('${role}', { name: ${name} });`);
		expect(find('/^Edit set/')).toHaveLength(1);
		expect(find('/^\\s*Edit set\\s*$/')).toEqual([]);
		expect(find('/^\\s*Edit set$/')).toHaveLength(1);
		expect(find('/^Edit set\\s*$/', 'link')).toHaveLength(1);
		expect(find('/Edit set$/')).toHaveLength(1);
		expect(find('/Edit set/')).toEqual([]);
		expect(find('/Costs \\$/')).toEqual([]);
		expect(find('/^\\s*(Add|Remove)\\s*$/i')).toEqual([]);
		expect(scan('e2e/x.ts', "page.getByRole('textbox', { name: /^Note$/ });")).toEqual([]);
		expect(
			scan(
				'e2e/x.ts',
				"page\n\t.getByRole('button', {\n\t\tname: /^Done$/,\n\t\texact: true\n\t});"
			)
		).toMatchObject([{ rule: 'button-text-anchor', line: 3 }]);
	});

	it('finds a bare .sheet, and not one that is scoped or narrowed', () => {
		const find = (chain: string) => scan('e2e/x.ts', `const s = dialog.locator('.sheet')${chain};`);
		expect(find('')).toHaveLength(1);
		expect(find('.boundingBox()')).toHaveLength(1);
		expect(find('.first()')).toEqual([]);
		expect(find('.nth(1)')).toEqual([]);
		expect(scan('e2e/x.ts', "dialog.locator(':scope > .sheet');")).toEqual([]);
		expect(scan('e2e/x.ts', "dialog.locator('.sheet-title');")).toEqual([]);
	});
});

describe('the e2e specs', () => {
	const files = specFiles('e2e');
	const blocked = configBlocks();
	const findings = files.flatMap((file) => scan(file, readFileSync(file, 'utf8'), blocked));
	const key = (f: { rule: string; file: string; text: string }) =>
		`${f.rule}\n${f.file}\n${f.text}`;
	const allowedKeys = new Set(ALLOWED.map(key));

	it('reads the specs', () => {
		expect(files.length).toBeGreaterThan(50);
	});

	it.each<Rule>(['blocked-chunk', 'button-text-anchor', 'bare-sheet'])(
		'%s: no spec repeats it, but where the allowlist says',
		(rule) => {
			const unlisted = findings
				.filter((f) => f.rule === rule && !allowedKeys.has(key(f)))
				.map((f) => `${f.file}:${f.line}  ${f.text}\n    ${f.fix}`);
			expect(unlisted, `${rule}: fix these or, with a reason, allow them`).toEqual([]);
		}
	);

	it('has an allowlist whose every entry still matches a line', () => {
		const found = new Set(findings.map(key));
		const stale = ALLOWED.filter((a) => !found.has(key(a))).map(
			(a) => `${a.file}  ${a.text}  (${a.rule}: ${a.reason})`
		);
		expect(stale, 'remove an entry once its line is fixed or gone').toEqual([]);
		for (const a of ALLOWED) expect(a.reason, `${a.file}: say why`).not.toBe('');
	});
});
