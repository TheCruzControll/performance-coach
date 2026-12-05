/**
 * The tests a test file declares, read from its syntax rather than its text, so a title in a
 * comment, an identifier or a route string declares nothing.
 *
 * - A test is a call to `test`, `it` or an import alias of either (`test as setup`), plain or with
 *   `.only`, `.concurrent`, `.sequential`, `.each(table)`, or a condition the run decides
 *   (`.skipIf(c)`, `.runIf(c)`; a live test runs when its gate is open), whose first
 *   argument is a string or template literal, or a `const` the file sets to one: its title. A
 *   template keeps its fixed parts, the text between its `${}`. A `const` may also be one the
 *   file imports by name from a module of its own (`import { STORY } from './season-story'`),
 *   where it is an `export const` set to a string or template: `imported` gives that module's
 *   text, and a module it does not give declares nothing.
 * - A `describe` (`describe(`, `test.describe(`, and their variants) is kept as the path around the
 *   tests inside it. It is not a test: it asserts nothing.
 * - `.skip`, `.fixme`, `.todo`, `.fail` and `.fails` (expected to fail) mark a test, and every
 *   test inside such a describe, as not run. So does a bare `test.skip()`, `test.fixme()` or
 *   `test.fail()` (no argument, or `true` first) that is a statement of the test's own body, of a
 *   describe's body (every test in it) or of the file (every test in it). One with a condition, or
 *   inside an `if`, a loop or another function, is the run's to decide, and the test runs.
 * - `cases`: scripts/explain declares its query and page-load cases as data, tuples
 *   `[name, …]` (its `Case` and `Load` types) that `it.each(table)('%s', …)` runs as tests titled
 *   by their names. A case is a tuple of the array the table evaluates to, followed through the
 *   `const` that holds it, a spread, a function's `return`, `.map` and `.flatMap`, and a
 *   parameter to the arguments the file passes it (screens.cases.ts's `timed` runner). Any other
 *   array, however much it looks like a case, is not one.
 */
import ts from 'typescript';

export interface DeclaredTest {
	/** The title's fixed parts: the whole title, or a template's text between its `${}`. */
	title: readonly string[];
	/** The fixed parts of each describe around it, outermost first. */
	within: readonly (readonly string[])[];
	kind: 'test' | 'describe';
	/** Declared with `.skip`, `.fixme`, `.todo` or the like, or inside a describe that is. */
	skipped: boolean;
}

const NOT_RUN = new Set(['skip', 'fixme', 'todo', 'fail', 'fails']);
const RUNS = new Set(['only', 'concurrent', 'sequential', 'each', 'skipIf', 'runIf']);
/** The modifiers that, called bare in a body, switch off what the body declares. */
const SWITCHES_OFF = new Set(['skip', 'fixme', 'fail']);

type Fn = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;
const isFn = (node: ts.Node): node is Fn =>
	ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node);

/** `test.describe.serial` as ['test', 'describe', 'serial']; `it.each(table)` as ['it', 'each']. */
function chain(node: ts.Expression): string[] | null {
	if (ts.isIdentifier(node)) return [node.text];
	if (ts.isPropertyAccessExpression(node)) {
		const head = chain(node.expression);
		return head && [...head, node.name.text];
	}
	if (ts.isCallExpression(node)) {
		const head = chain(node.expression);
		return head && ['each', 'skipIf', 'runIf'].includes(head.at(-1)!) ? head : null;
	}
	return null;
}

function literal(node: ts.Node | undefined, consts: Map<string, string[]>): string[] | null {
	if (!node) return null;
	if (ts.isIdentifier(node)) return consts.get(node.text) ?? null;
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
	if (ts.isTemplateExpression(node)) {
		return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].filter(
			(part) => part.trim() !== ''
		);
	}
	return null;
}

const unwrap = (node: ts.Expression): ts.Expression =>
	ts.isParenthesizedExpression(node) ||
	ts.isAsExpression(node) ||
	ts.isSatisfiesExpression(node) ||
	ts.isNonNullExpression(node)
		? unwrap(node.expression)
		: node;

/** What a function returns: its expression body, or the value of each `return` of its own. */
function returned(fn: Fn): ts.Expression[] {
	if (!fn.body) return [];
	if (!ts.isBlock(fn.body)) return [fn.body];
	const out: ts.Expression[] = [];
	const walk = (node: ts.Node): void => {
		if (ts.isReturnStatement(node) && node.expression) out.push(node.expression);
		else if (!ts.isFunctionLike(node)) ts.forEachChild(node, walk);
	};
	ts.forEachChild(fn.body, walk);
	return out;
}

/** Whether a body's own statements hold a bare `test.skip()`, `test.fixme()` or `test.fail()`. */
function switchedOff(statements: readonly ts.Statement[], roots: Set<string>): boolean {
	return statements.some((statement) => {
		if (!ts.isExpressionStatement(statement)) return false;
		const call = ts.isAwaitExpression(statement.expression)
			? statement.expression.expression
			: statement.expression;
		if (!ts.isCallExpression(call)) return false;
		const names = chain(call.expression);
		const first = call.arguments[0];
		return (
			names?.length === 2 &&
			roots.has(names[0]!) &&
			SWITCHES_OFF.has(names[1]!) &&
			(first === undefined || first.kind === ts.SyntaxKind.TrueKeyword)
		);
	});
}

/** The statements of a test's or a describe's callback. */
const callbackBody = (call: ts.CallExpression): readonly ts.Statement[] =>
	call.arguments.flatMap((arg) =>
		isFn(arg) && arg.body && ts.isBlock(arg.body) ? [...arg.body.statements] : []
	);

/** A module's own `export const NAME = 'title'` (or a template), by name. */
function exportedTitles(text: string): Map<string, string[]> {
	const source = ts.createSourceFile('module.ts', text, ts.ScriptTarget.Latest, true);
	const own = new Map<string, string[]>();
	for (const statement of source.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		if (!(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
		const exported = statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
		if (!exported) continue;
		for (const d of statement.declarationList.declarations) {
			const value = ts.isIdentifier(d.name) && literal(d.initializer, own);
			if (value) own.set((d.name as ts.Identifier).text, value);
		}
	}
	return own;
}

export function declaredTests(
	text: string,
	{
		cases = false,
		imported
	}: {
		cases?: boolean;
		/** The text of the module a relative import names (`./season-story`), if there is one. */
		imported?: (specifier: string) => string | undefined;
	} = {}
): DeclaredTest[] {
	const source = ts.createSourceFile('test.ts', text, ts.ScriptTarget.Latest, true);
	const roots = new Set(['test', 'it']);
	for (const statement of source.statements) {
		const bindings = ts.isImportDeclaration(statement)
			? statement.importClause?.namedBindings
			: undefined;
		if (!bindings || !ts.isNamedImports(bindings)) continue;
		for (const element of bindings.elements) {
			if (element.propertyName && roots.has(element.propertyName.text))
				roots.add(element.name.text);
		}
	}
	// By name across the file: each `const` string, each binding's value, each named function, and
	// each call of a named function.
	const consts = new Map<string, string[]>();
	// A title the file imports by name from a module of its own: `import { STORY } from './story'`.
	for (const statement of source.statements) {
		if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
			continue;
		const bindings = statement.importClause?.namedBindings;
		const specifier = statement.moduleSpecifier.text;
		if (!bindings || !ts.isNamedImports(bindings) || !specifier.startsWith('.')) continue;
		const module = imported?.(specifier);
		if (module === undefined) continue;
		const titles = exportedTitles(module);
		for (const element of bindings.elements) {
			const value = titles.get((element.propertyName ?? element.name).text);
			if (value) consts.set(element.name.text, value);
		}
	}
	const values = new Map<string, ts.Expression[]>();
	const functions = new Map<string, Fn[]>();
	const calls = new Map<string, ts.CallExpression[]>();
	const add = <T>(map: Map<string, T[]>, name: string, item: T) =>
		map.set(name, [...(map.get(name) ?? []), item]);
	const collect = (node: ts.Node): void => {
		if (ts.isVariableDeclarationList(node) && node.flags & ts.NodeFlags.Const) {
			for (const d of node.declarations) {
				const value = ts.isIdentifier(d.name) && literal(d.initializer, consts);
				if (value) consts.set((d.name as ts.Identifier).text, value);
			}
		}
		if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
			const value = unwrap(node.initializer);
			if (isFn(value)) add(functions, node.name.text, value);
			else add(values, node.name.text, value);
		}
		if (ts.isFunctionDeclaration(node) && node.name) add(functions, node.name.text, node);
		if (ts.isCallExpression(node) && ts.isIdentifier(node.expression))
			add(calls, node.expression.text, node);
		ts.forEachChild(node, collect);
	};
	collect(source);

	/** The arguments the file's calls pass for `id`, a parameter of the function around it. */
	const argumentsFor = (id: ts.Identifier): ts.Expression[] => {
		for (let node: ts.Node | undefined = id.parent; node; node = node.parent) {
			if (!isFn(node)) continue;
			const index = node.parameters.findIndex(
				(p) => ts.isIdentifier(p.name) && p.name.text === id.text
			);
			if (index < 0) continue;
			const name = ts.isFunctionDeclaration(node)
				? node.name?.text
				: ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)
					? node.parent.name.text
					: undefined;
			return (name ? (calls.get(name) ?? []) : []).flatMap((call) =>
				call.arguments[index] ? [call.arguments[index]] : []
			);
		}
		return [];
	};

	/**
	 * The title of the tuple `element`, or none when it is not a `[title, …]` tuple. Inside a
	 * `.map(([name, …]) => [title, …])`, a title that is or interpolates `name` keeps the titles of
	 * the cases it maps (`sources`).
	 */
	const tupleTitles = (
		element: ts.Expression,
		own?: { name: string; sources: string[][] }
	): string[][] => {
		const tuple = unwrap(element);
		if (!ts.isArrayLiteralExpression(tuple) || tuple.elements.length < 2) return [];
		const first = tuple.elements[0]!;
		const named = (node: ts.Node) => own && ts.isIdentifier(node) && node.text === own.name;
		if (named(first)) return own!.sources;
		const title = literal(first, consts);
		if (!title) return [];
		if (
			own &&
			ts.isTemplateExpression(first) &&
			first.templateSpans.some((s) => named(s.expression))
		)
			return own.sources.map((parts) => [...parts, ...title]);
		return [title];
	};

	/** The titles of the cases `table` evaluates to. `open` guards against a cycle. */
	const caseTitles = (table: ts.Expression, open = new Set<ts.Node>()): string[][] => {
		const node = unwrap(table);
		if (open.has(node)) return [];
		open.add(node);
		const next = (n: ts.Expression) => caseTitles(n, open);
		let titles: string[][] = [];
		if (ts.isIdentifier(node)) {
			titles = [...(values.get(node.text) ?? []), ...argumentsFor(node)].flatMap(next);
		} else if (ts.isArrayLiteralExpression(node)) {
			titles = node.elements.flatMap((e) =>
				ts.isSpreadElement(e) ? next(e.expression) : tupleTitles(e)
			);
		} else if (ts.isCallExpression(node)) {
			const callee = unwrap(node.expression);
			const method = ts.isPropertyAccessExpression(callee) ? callee.name.text : '';
			const callback = node.arguments[0] && unwrap(node.arguments[0]);
			if (ts.isPropertyAccessExpression(callee) && (method === 'map' || method === 'flatMap')) {
				if (callback && isFn(callback) && method === 'flatMap')
					titles = returned(callback).flatMap(next);
				else if (callback && isFn(callback)) {
					const pattern = callback.parameters[0]?.name;
					const head =
						pattern && ts.isArrayBindingPattern(pattern) ? pattern.elements[0] : undefined;
					const own =
						head && ts.isBindingElement(head) && ts.isIdentifier(head.name)
							? { name: head.name.text, sources: next(callee.expression) }
							: undefined;
					titles = returned(callback).flatMap((r) => tupleTitles(r, own));
				}
			} else {
				const fns = isFn(callee)
					? [callee]
					: ts.isIdentifier(callee)
						? (functions.get(callee.text) ?? [])
						: [];
				titles = fns.flatMap((fn) => returned(fn).flatMap(next));
			}
		}
		open.delete(node);
		return titles;
	};

	/** Column `k` of a table of tuples: each `[…, 'title', …]` row's literal at that place. */
	const column = (table: ts.Expression, k: number): string[][] => {
		const node = unwrap(table);
		if (ts.isIdentifier(node)) return (values.get(node.text) ?? []).flatMap((v) => column(v, k));
		if (!ts.isArrayLiteralExpression(node)) return [];
		return node.elements.flatMap((element) => {
			const tuple = unwrap(element);
			const title = ts.isArrayLiteralExpression(tuple) && literal(tuple.elements[k], consts);
			return title ? [title] : [];
		});
	};
	/**
	 * The titles a helper's `it(name, …)` runs under, `name` being the helper's parameter: what each
	 * call of the helper passes, a string or the place a `for (const [name, …] of TABLE)` binds.
	 */
	const passedTitles = (id: ts.Identifier): string[][] =>
		argumentsFor(id).flatMap((argument) => {
			const passed = unwrap(argument);
			const title = literal(passed, consts);
			if (title) return [title];
			if (!ts.isIdentifier(passed)) return [];
			for (let node: ts.Node | undefined = passed.parent; node; node = node.parent) {
				if (!ts.isForOfStatement(node) || !ts.isVariableDeclarationList(node.initializer)) continue;
				const pattern = node.initializer.declarations[0]?.name;
				if (!pattern || !ts.isArrayBindingPattern(pattern)) continue;
				const k = pattern.elements.findIndex(
					(e) => ts.isBindingElement(e) && ts.isIdentifier(e.name) && e.name.text === passed.text
				);
				if (k >= 0) return column(node.expression, k);
			}
			return [];
		});

	const out: DeclaredTest[] = [];
	const visit = (node: ts.Node, within: string[][], skipped: boolean): void => {
		if (ts.isCallExpression(node)) {
			const names = chain(node.expression);
			const title = literal(node.arguments[0], consts);
			const first = node.arguments[0] && unwrap(node.arguments[0]);
			if (names && !title && first && ts.isIdentifier(first) && roots.has(names[0]!)) {
				const members = names.slice(1);
				if (members.every((m) => RUNS.has(m) || NOT_RUN.has(m))) {
					const off =
						skipped ||
						members.some((m) => NOT_RUN.has(m)) ||
						switchedOff(callbackBody(node), roots);
					for (const parts of passedTitles(first))
						out.push({ title: parts, within, kind: 'test', skipped: off });
				}
			}
			if (names && title) {
				const [root, ...members] = names as [string, ...string[]];
				const off =
					skipped || members.some((m) => NOT_RUN.has(m)) || switchedOff(callbackBody(node), roots);
				if (root === 'describe' || members.includes('describe')) {
					out.push({ title, within, kind: 'describe', skipped: off });
					for (const arg of node.arguments.slice(1)) visit(arg, [...within, title], off);
					return;
				}
				if (roots.has(root) && members.every((m) => RUNS.has(m) || NOT_RUN.has(m))) {
					out.push({ title, within, kind: 'test', skipped: off });
					const table = ts.isCallExpression(node.expression) && node.expression.arguments[0];
					if (cases && members.at(-1) === 'each' && table) {
						for (const parts of caseTitles(table))
							out.push({ title: parts, within, kind: 'test', skipped: off });
					}
				}
			}
		}
		ts.forEachChild(node, (child) => visit(child, within, skipped));
	};
	visit(source, [], switchedOff(source.statements, roots));
	return out;
}
