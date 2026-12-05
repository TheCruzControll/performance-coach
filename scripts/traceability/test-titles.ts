/**
 * The tests a test file declares, read from its syntax rather than its text, so a title in a
 * comment, an identifier or a route string declares nothing.
 *
 * - A test is a call to `test`, `it` or an import alias of either (`test as setup`), plain or with
 *   `.only`, `.concurrent`, `.sequential`, `.each(table)`, or a condition the run decides
 *   (`.skipIf(c)`, `.runIf(c)`; a live test runs when its gate is open), whose first
 *   argument is a string or template literal, or a `const` the file sets to one: its title. A
 *   template keeps its fixed parts, the text between its `${}`.
 * - A `describe` (`describe(`, `test.describe(`, and their variants) is kept as the path around the
 *   tests inside it. It is not a test: it asserts nothing.
 * - `.skip`, `.fixme`, `.todo`, `.fail` and `.fails` (expected to fail) mark a test, and every
 *   test inside such a describe, as not run.
 * - `cases`: scripts/explain declares its query and page-load cases as data, tuples
 *   `[name, …]` (its `Case` and `Load` types) that the file's `it.each(cases)('%s', …)` runs as
 *   tests titled by their names. So in a file that calls `.each(`, an array literal that starts
 *   with a string and holds something other than strings (a list of index names is not a case) is
 *   a test titled by that string.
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

export function declaredTests(text: string, { cases = false } = {}): DeclaredTest[] {
	const source = ts.createSourceFile('test.ts', text, ts.ScriptTarget.Latest, false);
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
	const consts = new Map<string, string[]>();
	const collect = (node: ts.Node): void => {
		if (ts.isVariableDeclarationList(node) && node.flags & ts.NodeFlags.Const) {
			for (const d of node.declarations) {
				const value = ts.isIdentifier(d.name) && literal(d.initializer, consts);
				if (value) consts.set((d.name as ts.Identifier).text, value);
			}
		}
		ts.forEachChild(node, collect);
	};
	collect(source);
	const asCases = cases && text.includes('.each(');
	const out: DeclaredTest[] = [];
	const visit = (node: ts.Node, within: string[][], skipped: boolean): void => {
		if (ts.isCallExpression(node)) {
			const names = chain(node.expression);
			const title = literal(node.arguments[0], consts);
			if (names && title) {
				const [root, ...members] = names as [string, ...string[]];
				const off = skipped || members.some((m) => NOT_RUN.has(m));
				if (root === 'describe' || members.includes('describe')) {
					out.push({ title, within, kind: 'describe', skipped: off });
					for (const arg of node.arguments.slice(1)) visit(arg, [...within, title], off);
					return;
				}
				if (roots.has(root) && members.every((m) => RUNS.has(m) || NOT_RUN.has(m)))
					out.push({ title, within, kind: 'test', skipped: off });
			}
		}
		if (asCases && ts.isArrayLiteralExpression(node)) {
			const title = literal(node.elements[0], consts);
			const data = node.elements.slice(1);
			if (title && data.length > 0 && !data.every((e) => literal(e, new Map())))
				out.push({ title, within, kind: 'test', skipped });
		}
		ts.forEachChild(node, (child) => visit(child, within, skipped));
	};
	visit(source, [], false);
	return out;
}
