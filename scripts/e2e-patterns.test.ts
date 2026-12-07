/**
 * The e2e mistakes that have already cost fix rounds, found by reading every file in e2e/ before
 * a review does (docs/testing.md, "Patterns the repo checks"). Each rule names file:line.
 *
 * - blocked-chunk: a file that calls `.route(` and then `.abort(`s a request (a lazy chunk, a
 *   component's code, an API call) needs `serviceWorkers: 'block'` somewhere in it. A page the
 *   service worker controls never shows `page.route` the requests the worker answers (and WebKit
 *   applies it to /api only without a worker, e2e/workout-plates.e2e.ts), so the chunk is served
 *   and the test passes on a failure it never made, or waits for one that never comes. A precise check (the
 *   handler matches a chunk or a component) is not possible from the text, so the rule is the
 *   file's, and it reports every `.abort(` line. An `AbortController.abort()` in a file that
 *   routes nothing is not one. The Playwright config is not read: no project sets
 *   `serviceWorkers: 'block'` today, and one that did would silence the rule for every file.
 * - text-anchor: `toHaveText(/^…$/)` and `toContainText(/^…/)` test a RegExp against the element's
 *   raw text, untrimmed (playwright-core, ExpectedTextMatcher.matches: `if (!this._regex) text =
 *   this.normalize(text)`; a string is trimmed and collapsed, a RegExp is not). A button with an
 *   icon slot or a row laid out over lines has white space at either end, so an anchored RegExp
 *   needs `^\s*` at the start and `\s*$` at the end. This is the matcher that failed. The rule
 *   reads RegExp literals only: a pattern built with `new RegExp(` or held in a variable is not
 *   checked, and neither is a `toMatch` on a `textContent()` (the guard cannot tell the value).
 * - button-text-anchor: the same anchors on `getByRole('button' | 'link', { name: /^…$/ })`. This
 *   one is insurance: the role engine trims and collapses an accessible name before it matches
 *   (`normalizeWhiteSpace(getElementAccessibleNameText(…))`, playwright-core 1.63), so `^\s*`
 *   changes nothing today and keeps the pattern honest if a name gains leading text. It reads
 *   `new RegExp(` names whose string starts `^` or ends `$` as well.
 * - bare-sheet: `.locator('.sheet')` finds every sheet below the locator it follows, and a
 *   dialog that holds another sheet (a stepper over an editor) makes it two, which strict mode
 *   refuses. Use `:scope > .sheet`, or `.first()`, `.last()` or `.nth()`. `.toHaveCount(` right
 *   after it is how a test counts the sheets, so it is left alone.
 *
 * What cannot be fixed yet is in ALLOWED, with the line's text, a reason, and how many times the
 * line occurs in the file (`count`, default 1). The list is exact: an entry that no longer matches
 * finds fails, and so does a line that occurs more or fewer times than its entry says, so a
 * second copy of an excused line is reported and not excused with it.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type Rule = 'blocked-chunk' | 'text-anchor' | 'button-text-anchor' | 'bare-sheet';

const RULES: Rule[] = ['blocked-chunk', 'text-anchor', 'button-text-anchor', 'bare-sheet'];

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
	/** How many times the line occurs in the file. Default 1. */
	count?: number;
	reason: string;
}

const IN_FLIGHT = 'row in flight: another slice owns this file';

/**
 * The /api aborts of Chromium-only specs: the worker's fetch handler returns for /api
 * (src/service-worker/index.ts), so Chromium shows `page.route` those requests with the worker
 * on. WebKit applies `page.route` to /api only without a worker (e2e/workout-plates.e2e.ts), which
 * is one reason a spec like these does not run there.
 */
const API_ON_CHROMIUM =
	'aborts an /api request; Chromium-only, where the worker does not take /api';

const ALLOWED: Allowed[] = [
	{
		rule: 'blocked-chunk',
		file: 'e2e/auth.e2e.ts',
		text: "await (await held).abort('failed');",
		reason: `${API_ON_CHROMIUM} (the sign-in options held above), the screen is tested as a visitor meets it`
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/auth.e2e.ts',
		text: "await page.route('**/api/auth/signin/options', (route) => route.abort());",
		reason: `${API_ON_CHROMIUM} (sign-in options: no signal), the screen is tested as a visitor meets it`
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/offline.e2e.ts',
		text: "route.abort('connectionrefused');",
		reason:
			"the spec is the service worker offline: a context route, so the worker's own fetches are cut too; Chromium-only"
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/offline.e2e.ts',
		text: "await context.route('**/api/workouts/**', (route) => route.abort('internetdisconnected'));",
		count: 2,
		reason: `${API_ON_CHROMIUM} (the workout API, from a context route); the spec needs the worker`
	},
	{
		rule: 'blocked-chunk',
		file: 'e2e/perf-journey.e2e.ts',
		text: "for (const route of held) await route.abort('timedout').catch(() => {});",
		reason: `${API_ON_CHROMIUM}: it releases the requests it held after a measured run`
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
	},
	{
		rule: 'text-anchor',
		file: 'e2e/journey-run-muay-thai.serial.e2e.ts',
		text: "await expect(done.getByTestId('finish-minutes')).toHaveText(/^38 min/);",
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/journey-run-muay-thai.serial.e2e.ts',
		text: "await expect(detail.getByTestId('segment-detail').nth(2)).toHaveText(/^3\\. Recovery\\D+1:30$/);",
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-entry.serial.e2e.ts',
		text: "await expect(page.getByTestId('session-status')).toHaveText(/^done\\b/);",
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: "await expect(sheet(page).getByTestId('finish-minutes')).toHaveText(/^\\d+ min/);",
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: '/ sets are still open\\. I’ll keep the one you logged and leave the rest as not done\\.$/',
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: "await expect(sheet(page).getByTestId('fix-reason')).toContainText(/^Not sent\\. /);",
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: 'await expect(minutes).toHaveText(/^\\d+ min/);',
		reason: IN_FLIGHT
	},
	{
		rule: 'text-anchor',
		file: 'e2e/workout-finish.serial.e2e.ts',
		text: 'await expect(minutes).toHaveText(/^55 min/);',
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

const SERVICE_WORKERS_BLOCKED = /serviceWorkers:\s*['"]block['"]/;

const ANCHOR_START = '^\\s*';
const ANCHOR_END = '\\s*$';

/** A RegExp literal at the start of an argument: its source and flags between the slashes. */
const LITERAL = String.raw`(\/(?:\\.|\[(?:\\.|[^\]\n\\])*\]|[^/\n\\[])+\/[a-z]*)`;

/** A text matcher's RegExp literal. */
const TEXT_MATCHER = new RegExp(String.raw`\.(?:toHaveText|toContainText)\(\s*${LITERAL}`, 'g');

/** A role query's name: a RegExp literal, or `new RegExp(` over a string or template literal. */
const BUTTON_NAME = new RegExp(
	String.raw`getByRole\(\s*(['"])(?:button|link)\1\s*,\s*\{[^{}]*?\bname:\s*(?:${LITERAL}|new RegExp\(\s*([\x60'"])((?:\\.|(?!\3)[^\\\n])*)\3)`,
	'g'
);

/** Which end of an anchored pattern lacks its `\s*`; `source` is the pattern as it is written. */
function unanchored(source: string): { start: boolean; end: boolean } {
	const start = source.startsWith('^') && !source.startsWith(ANCHOR_START);
	// An escaped \$ is a dollar sign, not the end.
	const end = /(?<!\\)(?:\\\\)*\$$/.test(source) && !source.endsWith(ANCHOR_END);
	return { start, end };
}

const ANCHOR_FIX = 'anchor with ^\\s* at the start and \\s*$ at the end';

const BARE_SHEET =
	/\.locator\(\s*(['"`])\.sheet\1\s*\)(?!\s*\.(?:first|last|nth)\()(?!\s*\)\s*\.toHaveCount\()/g;

/** Every finding in one file's source. */
function scan(file: string, source: string): Finding[] {
	const text = code(source);
	const lines = source.split('\n');
	const at = (line: number) => lines[line - 1]!.trim();
	const found: Finding[] = [];
	const add = (rule: Rule, index: number, fix: string) => {
		const line = lineOf(text, index);
		found.push({ rule, file, line, text: at(line), fix });
	};

	if (!SERVICE_WORKERS_BLOCKED.test(text) && /\.route\(/.test(text)) {
		for (const abort of text.matchAll(/\.abort\(/g))
			add(
				'blocked-chunk',
				abort.index,
				"add test.use({ serviceWorkers: 'block' }) to the file (or the describe that aborts)"
			);
	}

	for (const match of text.matchAll(TEXT_MATCHER)) {
		const literal = match[1]!;
		const { start, end } = unanchored(literal.slice(1, literal.lastIndexOf('/')));
		if (start || end)
			add(
				'text-anchor',
				match.index + match[0].lastIndexOf(literal),
				`${ANCHOR_FIX}: a RegExp is matched against the raw, untrimmed text`
			);
	}

	for (const match of text.matchAll(BUTTON_NAME)) {
		const literal = match[2];
		// A string or template is read as the pattern it makes: `\\s` there is `\s` here.
		const source = literal
			? literal.slice(1, literal.lastIndexOf('/'))
			: match[4]!.replace(/\\\\/g, '\\');
		const { start, end } = unanchored(source);
		if (start || end)
			add(
				'button-text-anchor',
				match.index + match[0].lastIndexOf(literal ?? match[4]!),
				`${ANCHOR_FIX} (the role engine trims a name, so this is insurance)`
			);
	}

	for (const match of text.matchAll(BARE_SHEET))
		add(
			'bare-sheet',
			match.index,
			"use :scope > .sheet, or .first(): a dialog over a dialog holds two '.sheet's"
		);
	return found;
}

const key = (f: { rule: string; file: string; text: string }) => `${f.rule}\n${f.file}\n${f.text}`;

/**
 * Sets the findings against the allowlist, by rule + file + line text. A key whose findings number
 * more than its entry's count (none, when it has no entry) is all unlisted: a copy of an excused
 * line is not excused. A key with fewer findings than its count, or none, leaves its entry stale.
 */
function settle(
	findings: Finding[],
	allowed: Allowed[]
): { unlisted: Finding[]; stale: Allowed[] } {
	const found = new Map<string, number>();
	for (const f of findings) found.set(key(f), (found.get(key(f)) ?? 0) + 1);
	const counts = new Map(allowed.map((a) => [key(a), a.count ?? 1]));
	return {
		unlisted: findings.filter((f) => found.get(key(f))! > (counts.get(key(f)) ?? 0)),
		stale: allowed.filter((a) => (found.get(key(a)) ?? 0) < (a.count ?? 1))
	};
}

function specFiles(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) return specFiles(full);
		return /\.(?:ts|js|mjs)$/.test(entry.name) ? [full.split(path.sep).join('/')] : [];
	});
}

describe('scan, on a planted violation', () => {
	it('finds every abort in a file that routes and does not block service workers', () => {
		const bad =
			"test('x', async ({ page }) => {\n\tawait page.route(chunk, (r) => r.abort());\n});";
		expect(scan('e2e/x.ts', bad)).toMatchObject([{ rule: 'blocked-chunk', line: 2 }]);
		expect(scan('e2e/x.ts', `test.use({ serviceWorkers: 'block' });\n${bad}`)).toEqual([]);
		expect(scan('e2e/x.ts', `// serviceWorkers: 'block'\n${bad}`)).toHaveLength(1);
		expect(scan('e2e/x.ts', '// route.abort()\nconst a = 1;')).toEqual([]);
		// Each line on its own: a second abort is not covered by an entry for the first.
		const two = `${bad}\nawait context.route(b, (route) => route.abort('failed'));\nawait held.abort();`;
		expect(scan('e2e/x.ts', two).map((f) => f.line)).toEqual([2, 4, 5]);
	});

	it('leaves an AbortController alone, in a file that routes nothing', () => {
		const controller = 'const ac = new AbortController();\nsetTimeout(() => ac.abort(), 100);';
		expect(scan('e2e/x.ts', controller)).toEqual([]);
		expect(
			scan('e2e/x.ts', `${controller}\nawait page.route(a, (r) => r.continue());`)
		).toHaveLength(1);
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

	it('finds a button name built with new RegExp that is anchored without \\s*', () => {
		const find = (name: string, role = 'button') =>
			scan('e2e/x.ts', `page.getByRole('${role}', { name: new RegExp(${name}) });`);
		expect(find('`^${label} `')).toMatchObject([{ rule: 'button-text-anchor', line: 1 }]);
		expect(find('`^${label} `', 'link')).toHaveLength(1);
		expect(find("'^Done$'")).toHaveLength(1);
		expect(find('`^\\\\s*${label} `')).toEqual([]);
		expect(find('`^\\\\s*${label}\\\\s*$`')).toEqual([]);
		expect(find('`${label} `')).toEqual([]);
		expect(find('`^${label} `', 'radio')).toEqual([]);
	});

	it('finds a RegExp anchored without \\s* in toHaveText or toContainText', () => {
		const find = (call: string) => scan('e2e/x.ts', `await expect(el).${call};`);
		expect(find('toHaveText(/^Save$/)')).toMatchObject([{ rule: 'text-anchor', line: 1 }]);
		expect(find('toHaveText(/^\\s*Save$/)')).toHaveLength(1);
		expect(find('toHaveText(/^Save\\s*$/)')).toHaveLength(1);
		expect(find('toContainText(/^Save/)')).toHaveLength(1);
		expect(find('toHaveText(/Save$/i)')).toHaveLength(1);
		expect(find('toHaveText(/^\\s*Save\\s*$/)')).toEqual([]);
		expect(find('toHaveText(/Save/)')).toEqual([]);
		expect(find("toHaveText('Save')")).toEqual([]);
		expect(find('toHaveText(/Costs \\$/)')).toEqual([]);
		expect(find('toHaveText(/^\\d+:\\d\\d$/)')).toHaveLength(1);
		expect(find('toHaveAccessibleName(/^Save$/)')).toEqual([]);
		expect(scan('e2e/x.ts', 'await expect(el).toHaveText(\n\t/^Save$/\n);')).toMatchObject([
			{ rule: 'text-anchor', line: 2 }
		]);
	});

	it('finds a bare .sheet, and not one that is scoped, narrowed or counted', () => {
		const find = (chain: string) => scan('e2e/x.ts', `const s = dialog.locator('.sheet')${chain};`);
		expect(find('')).toHaveLength(1);
		expect(find('.boundingBox()')).toHaveLength(1);
		expect(find('.first()')).toEqual([]);
		expect(find('.nth(1)')).toEqual([]);
		expect(scan('e2e/x.ts', "dialog.locator(':scope > .sheet');")).toEqual([]);
		expect(scan('e2e/x.ts', "dialog.locator('.sheet-title');")).toEqual([]);
		expect(scan('e2e/x.ts', "await expect(dialog.locator('.sheet')).toHaveCount(2);")).toEqual([]);
		expect(scan('e2e/x.ts', "await expect(dialog.locator('.sheet')).toBeVisible();")).toHaveLength(
			1
		);
	});
});

describe('settle, the allowlist', () => {
	const finding = (line: number, text = "const panel = stepper.locator('.sheet');"): Finding => ({
		rule: 'bare-sheet',
		file: 'e2e/x.ts',
		line,
		text,
		fix: ''
	});
	const entry = (count?: number): Allowed => ({
		rule: 'bare-sheet',
		file: 'e2e/x.ts',
		text: "const panel = stepper.locator('.sheet');",
		reason: 'a reason',
		...(count === undefined ? {} : { count })
	});

	it('excuses a line that occurs as often as its entry says', () => {
		expect(settle([finding(3)], [entry()])).toEqual({ unlisted: [], stale: [] });
		expect(settle([finding(3), finding(9)], [entry(2)])).toEqual({ unlisted: [], stale: [] });
	});

	it('reports a copy of an excused line as unlisted, all of them', () => {
		const { unlisted, stale } = settle([finding(3), finding(9)], [entry()]);
		expect(unlisted.map((f) => f.line)).toEqual([3, 9]);
		expect(stale).toEqual([]);
	});

	it('reports a line with no entry, and an entry that matches fewer lines than its count', () => {
		expect(settle([finding(3, 'other')], [entry()]).unlisted).toHaveLength(1);
		expect(settle([finding(3)], [entry(2)])).toMatchObject({ unlisted: [], stale: [entry(2)] });
		expect(settle([], [entry()]).stale).toHaveLength(1);
	});
});

describe('the e2e specs', () => {
	const files = specFiles('e2e');
	const findings = files.flatMap((file) => scan(file, readFileSync(file, 'utf8')));
	const { unlisted, stale } = settle(findings, ALLOWED);

	it('reads the specs', () => {
		expect(files.length).toBeGreaterThan(50);
	});

	it.each(RULES)('%s: no spec repeats it, but where the allowlist says', (rule) => {
		const lines = unlisted
			.filter((f) => f.rule === rule)
			.map((f) => `${f.file}:${f.line}  ${f.text}\n    ${f.fix}`);
		expect(lines, `${rule}: fix these or, with a reason, allow them`).toEqual([]);
	});

	it('has an allowlist whose every entry still matches its lines', () => {
		const lines = stale.map((a) => `${a.file}  ${a.text}  (${a.rule}: ${a.reason})`);
		expect(lines, 'remove or recount an entry once its line is fixed or gone').toEqual([]);
		for (const a of ALLOWED) expect(a.reason, `${a.file}: say why`).not.toBe('');
		const keys = ALLOWED.map(key);
		expect(new Set(keys).size, 'one entry per line text: give it a count').toBe(keys.length);
	});
});
