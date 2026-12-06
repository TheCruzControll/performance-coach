/**
 * Performance budgets, enforced against the client build output (run after `pnpm build`).
 *
 *   pnpm build && pnpm budgets
 *
 * For every page route it computes the JavaScript the browser must load before the page is
 * interactive, the CSS it renders with, and the fonts the server preloads (same policy as
 * hooks.server.ts). Budgets are documented in docs/performance.md.
 *
 * Initial JS is the complete *static* import graph of the app entry and the route's layout and
 * page nodes, read from Vite's manifest — not only the modulepreload list SvelteKit emits, which
 * could miss a chunk that is also reachable through a dynamic import (it is then fetched late,
 * as a waterfall; such a chunk fails the run). It also counts what a route's universal `load` imports
 * dynamically (`+page.ts` / `+layout.ts`): the load awaits it before the page hydrates, so it is
 * initial too — the largest such import counts.
 *
 * Route CSS counts every stylesheet the page renders with, whether SvelteKit inlines it into the
 * HTML or links it; the report shows how much of it is still linked (a render-blocking request).
 */
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { CATALOGUE_HEADER } from '../src/lib/domain/exercises/format.ts';
import {
	CHUNK_MODULES,
	coachIsolation,
	missingSignatures,
	scanForSecrets,
	scanForServerOnly,
	UNSCANNED_FILE
} from './client-secret-scan.ts';
import { BODY_REGISTRIES, registryBodies } from './lib/body-registries.ts';
import { precacheBreakdown, type PrecachedFile } from './lib/precache-breakdown.ts';
import { inlinedStyles, latinExtFontProblem } from './lib/precache-scope.ts';
import { PRELOADED_FONT_PATTERN } from '../src/lib/ui/fonts.ts';
import { icons } from '../src/lib/ui/icons/icons.ts';
import { precacheList } from '../src/lib/client/sw-precache.ts';

export const BUDGETS = {
	/** Initial JS per route (gzip), including the shared shell. */
	routeJsKb: 62,
	/**
	 * CSS a route renders with (gzip): render-blocking, so budgeted per route. Raised from 14 for
	 * Instrument v2's spacing and radius scale (docs/performance.md, CSS budget).
	 */
	routeCssKb: 14.5,
	/** Font files preloaded on any route. */
	preloadedFonts: 2,
	/**
	 * Files the service worker downloads at install (src/service-worker/index.ts precache). Set
	 * with room above the 275 files #458 measured, like the route budgets (owner, 2026-11-11).
	 */
	precacheFiles: 300,
	/** Their decoded size: the install download before HTTP compression (995 KB at #458). */
	precacheKb: 1100
} as const;

const OUT = '.svelte-kit/output';
const CLIENT = `${OUT}/client`;

interface FontRef {
	file: string;
	filename: string;
}
interface NodeInfo {
	imports: string[];
	stylesheets: string[];
	fonts: FontRef[];
	/** The stylesheets SvelteKit inlines into the page instead of linking them. */
	inlineStyles: string[];
	/** The node's component, e.g. `(app)/_layout` (null for a node without one). */
	component: string | null;
}
interface Route {
	id: string;
	page: { layouts: (number | undefined)[]; leaf: number } | null;
}
interface ViteChunk {
	file: string;
	/** The chunk's name: for a chunk group's chunk, the group's name. */
	name?: string;
	src?: string;
	imports?: string[];
	dynamicImports?: string[];
	css?: string[];
}

if (!existsSync(`${OUT}/server/manifest-full.js`)) {
	console.error('budgets: no build output found. Run `pnpm build` (or `pnpm build:node`) first.');
	process.exit(1);
}

const gzipCache = new Map<string, number>();
function gzipBytes(file: string): number {
	let size = gzipCache.get(file);
	if (size === undefined) {
		size = gzipSync(readFileSync(path.join(CLIENT, file)), { level: 9 }).length;
		gzipCache.set(file, size);
	}
	return size;
}

const kb = (bytes: number) => bytes / 1024;
const fmt = (bytes: number) => `${kb(bytes).toFixed(1)} KB`;

// Read node metadata as data (do not execute app code).
function readNode(index: number): NodeInfo & { universal: string | null } {
	const source = readFileSync(`${OUT}/server/nodes/${index}.js`, 'utf8');
	const grab = <T>(name: string): T => {
		const match = new RegExp(`export const ${name} = (\\[.*?\\]);`).exec(source);
		return (match ? JSON.parse(match[1]!) : []) as T;
	};
	const universal = /export const universal_id = ("[^"]*");/.exec(source);
	const component = /import\('\.\.\/entries\/pages\/(.+?)\.svelte\.js'\)/.exec(source);
	const stylesheets = grab<string[]>('stylesheets');
	return {
		imports: grab('imports'),
		stylesheets,
		fonts: grab('fonts'),
		// The same reader the precache scope uses for the root layout (scripts/lib/precache-scope.ts).
		inlineStyles: inlinedStyles(source, stylesheets, `server/nodes/${index}.js`),
		component: component?.[1] ?? null,
		universal: universal ? (JSON.parse(universal[1]!) as string) : null
	};
}

// Vite's client manifest: the full static import graph (keys are source paths or `_chunk.js`).
const vite = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
	string,
	ViteChunk
>;
const keyOf = new Map(Object.entries(vite).map(([key, chunk]) => [chunk.file, key]));

/** Every chunk statically imported from `files` (inclusive). */
function staticClosure(files: Iterable<string>): Set<string> {
	const seen = new Set<string>();
	const queue = [...files];
	while (queue.length) {
		const file = queue.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		const key = keyOf.get(file);
		for (const dep of (key && vite[key]?.imports) || []) queue.push(vite[dep]!.file);
	}
	return seen;
}

/**
 * What a universal load awaits through a helper of its own module, not through a literal `import()`
 * in its source (which `loadImports` reads). The reviews route's `?part=` pages: the load awaits
 * `importParts` (review-body.ts) before the page hydrates, so its literal import is part of the
 * route's awaited JS as the view's own is. It stays in review-body.ts, beside the body's, which the
 * hydrating load starts and does not await, so that the figure does not count that one.
 */
const AWAITED_THROUGH = [
	{
		load: 'src/routes/(app)/progress/reviews/[[key]]/+page.ts',
		module: './review-body.ts',
		name: 'importParts'
	}
] as const;

/**
 * The chunks a universal load imports dynamically (string-literal `import('./…')` in its
 * source, resolved through the manifest). Each is a set of extra files the page waits for.
 */
function loadImports(universalId: string | null): string[] {
	if (!universalId || !existsSync(universalId)) return [];
	const found: string[] = [];
	const add = (from: string, source: string, pattern: RegExp) => {
		for (const [, spec] of source.matchAll(pattern)) {
			const key = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec!));
			if (vite[key]) found.push(vite[key].file);
		}
	};
	const source = readFileSync(universalId, 'utf8');
	add(universalId, source, /import\(\s*['"`](\.{1,2}\/[^'"`]+)['"`]\s*\)/g);
	for (const helper of AWAITED_THROUGH.filter((h) => h.load === universalId)) {
		const module = path.posix.join(path.posix.dirname(universalId), helper.module);
		const text = existsSync(module) ? readFileSync(module, 'utf8') : '';
		// The helper's own body, up to the next top-level declaration: its literal dynamic import.
		const body = new RegExp(
			`export const ${helper.name}\\b[\\s\\S]*?(?=\\n(?:export|const)\\b|\\n/\\*\\*|$)`
		).exec(text);
		const literal = /import\(\s*['"`](\.{1,2}\/[^'"`]+)['"`]\s*\)/g;
		if (!body || !literal.test(body[0]))
			throw new Error(`${helper.name} in ${module} has no literal import: update AWAITED_THROUGH`);
		add(module, body[0], /import\(\s*['"`](\.{1,2}\/[^'"`]+)['"`]\s*\)/g);
	}
	return found;
}

const { manifest } = (await import(pathToFileURL(`${OUT}/server/manifest-full.js`).href)) as {
	manifest: {
		client: { imports: string[]; stylesheets: string[]; fonts: FontRef[] };
		nodes: unknown[];
		routes: Route[];
	};
};
const { client, routes } = manifest;
const nodes = manifest.nodes.map((_, i) => readNode(i));

interface Row {
	route: string;
	js: number;
	/** Of `js`: the largest import its universal load awaits before hydrating. */
	loadJs: number;
	css: number;
	/** Of `css`: the stylesheets linked rather than inlined (each a request before first paint). */
	linked: string[];
	fonts: string[];
	/** Statically imported chunks SvelteKit does not modulepreload (fetched as a waterfall). */
	late: string[];
	ok: boolean;
}

const rows: Row[] = [];
for (const route of routes) {
	if (!route.page) continue;
	const nodeIds = [...route.page.layouts, route.page.leaf].filter(
		(n): n is number => n !== undefined
	);
	const preloaded = new Set(client.imports);
	const css = new Set(client.stylesheets);
	const inlined = new Set<string>();
	const fonts = new Set(
		client.fonts.filter((f) => PRELOADED_FONT_PATTERN.test(f.filename)).map((f) => f.file)
	);
	const universals: (string | null)[] = [];
	for (const id of nodeIds) {
		const node = nodes[id]!;
		node.imports.forEach((f) => preloaded.add(f));
		node.stylesheets.forEach((f) => css.add(f));
		node.inlineStyles.forEach((f) => inlined.add(f));
		node.fonts
			.filter((f) => PRELOADED_FONT_PATTERN.test(f.filename))
			.forEach((f) => fonts.add(f.file));
		universals.push(node.universal);
	}
	const js = staticClosure(preloaded);
	const sum = (files: Iterable<string>) => [...files].reduce((n, f) => n + gzipBytes(f), 0);
	const loadJs = Math.max(
		0,
		...universals
			.flatMap(loadImports)
			.map((file) => sum([...staticClosure([file])].filter((f) => !js.has(f))))
	);
	const jsBytes = sum(js) + loadJs;
	const cssBytes = sum(css);
	rows.push({
		route: route.id,
		js: jsBytes,
		loadJs,
		css: cssBytes,
		linked: [...css].filter((f) => !inlined.has(f)),
		fonts: [...fonts],
		late: [...js].filter((f) => !preloaded.has(f)),
		ok:
			kb(jsBytes) <= BUDGETS.routeJsKb &&
			kb(cssBytes) <= BUDGETS.routeCssKb &&
			fonts.size <= BUDGETS.preloadedFonts
	});
}

/**
 * Every chunk of a route's initial JS is modulepreloaded by its HTML. One that is not is fetched
 * only once a module importing it runs: a round trip after the rest, before the page hydrates.
 * SvelteKit dropped a chunk it reached through a dynamic import first (seven on /today);
 * patches/@sveltejs__kit@*.patch fixes its find_deps.
 */
const lateProblems = rows
	.filter((r) => r.late.length)
	.map(
		(r) =>
			`${r.route}: ${r.late.map((f) => `${path.basename(f)} (${fmt(gzipBytes(f))})`).join(', ')}`
	);

const allCss = readdirSync(`${CLIENT}/_app/immutable/assets`).filter((f) => f.endsWith('.css'));
const totalCss = allCss.reduce((sum, f) => sum + gzipBytes(`_app/immutable/assets/${f}`), 0);

/**
 * CSS output guard: every rule that ships a vendor-prefixed property must also ship the
 * standard one. Lightning CSS drops an unprefixed declaration that is followed by its prefixed
 * twin, so `backdrop-filter: …; -webkit-backdrop-filter: …` in source silently ships only the
 * prefixed form and Chromium/Firefox lose the effect. Source declares only the standard
 * property; the minifier adds prefixes for the build targets.
 */
const PREFIXED = ['backdrop-filter', 'mask', 'mask-image', 'user-select', 'text-size-adjust'];
const prefixProblems: string[] = [];
for (const file of allCss) {
	const css = readFileSync(path.join(CLIENT, '_app/immutable/assets', file), 'utf8');
	for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
		for (const property of PREFIXED) {
			const prefixed = new RegExp(`(^|;)\\s*-webkit-${property}\\s*:`).test(body!);
			const standard = new RegExp(`(^|;)\\s*${property}\\s*:`).test(body!);
			if (prefixed && !standard) {
				prefixProblems.push(`${file}: \`${selector!.trim()}\` has -webkit-${property} only`);
			}
		}
	}
}
const sw = existsSync(`${CLIENT}/service-worker.js`) ? gzipBytes('service-worker.js') : 0;

/**
 * Service-worker install download: the precache list the worker builds (precacheList, from the
 * build files the precache-shell plugin in vite.config.ts picked, the static files and the
 * prerendered pages), measured file by file. The worker must carry every picked file, so a build
 * that lost the list fails rather than reporting a smaller download than it makes. Under the totals
 * the report lists the largest files and the totals by kind (scripts/lib/precache-breakdown.ts).
 */
const PRECACHE_SHELL = `${CLIENT}/.vite/precache-shell.json`;
const precacheProblems: string[] = [];
const shellList = existsSync(PRECACHE_SHELL)
	? (JSON.parse(readFileSync(PRECACHE_SHELL, 'utf8')) as string[])
	: [];
if (!shellList.length) precacheProblems.push(`no build files to precache (${PRECACHE_SHELL})`);
const swSource = existsSync(`${CLIENT}/service-worker.js`)
	? readFileSync(`${CLIENT}/service-worker.js`, 'utf8')
	: '';
const notCarried = shellList.filter((file) => !swSource.includes(file));
if (notCarried.length) {
	precacheProblems.push(
		`the service worker does not carry ${notCarried.length} of the picked files (${notCarried.slice(0, 3).join(', ')})`
	);
}
const staticFiles = readdirSync('static', { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile())
	.map((entry) => path.posix.join(path.relative('static', entry.parentPath), entry.name));
const { manifest: served } = (await import(pathToFileURL(`${OUT}/server/manifest.js`).href)) as {
	manifest: { prerendered_routes: Set<string> };
};
const PRECACHE_SCOPE = 'https://precache.invalid/';
const listed = [...shellList, ...staticFiles, ...served.prerendered_routes];
const precached = precacheList(PRECACHE_SCOPE, listed);
// precacheList leaves the latin-ext fonts out by name: a rename its rule no longer matched would
// put them back into the download unseen, so a list in which it matches no file fails.
const latinExtProblem = latinExtFontProblem(PRECACHE_SCOPE, listed);
if (latinExtProblem) precacheProblems.push(latinExtProblem);
const precacheFile = (pathname: string) =>
	served.prerendered_routes.has(pathname)
		? `${OUT}/prerendered/pages${pathname}.html`
		: path.join(CLIENT, pathname);
/** Each precached file's decoded size, for the breakdown under the totals. */
const precachedFiles: PrecachedFile[] = [];
let precacheBytes = 0;
let precacheGzip = 0;
for (const pathname of precached) {
	const file = precacheFile(pathname);
	if (!existsSync(file)) {
		precacheProblems.push(`${pathname}: not in the build`);
		continue;
	}
	const bytes = readFileSync(file);
	precachedFiles.push({ pathname, file, bytes: bytes.length });
	precacheBytes += bytes.length;
	precacheGzip += gzipSync(bytes, { level: 9 }).length;
}
if (precached.length > BUDGETS.precacheFiles) {
	precacheProblems.push(`${precached.length} files, over ${BUDGETS.precacheFiles}`);
}
if (kb(precacheBytes) > BUDGETS.precacheKb) {
	precacheProblems.push(`${fmt(precacheBytes)} decoded, over ${BUDGETS.precacheKb} KB`);
}
/** Each chunk's src/ modules (vite.config.ts writes it): the breakdown and coach isolation read it. */
const chunkModules = JSON.parse(readFileSync(`${CLIENT}/${CHUNK_MODULES}`, 'utf8')) as Record<
	string,
	string[]
>;

/**
 * Layout inlining: the root layout's stylesheets (the global styles: tokens, fonts, layout.css)
 * and the (app) layout's (AppShell with the nav, and the icons) are inlined into every page
 * while each is shorter than SvelteKit's inlineStyleThreshold (vite.config.ts). One that grows
 * past it becomes a render-blocking request on every route (every app route for the shell),
 * phone included; the gzip budget counts it either way, so it would not notice. The server node
 * lists what it inlined (`inline_styles`); page-agnostic shell rules belong in
 * src/lib/ui/styles/layout.css.
 */
const INLINE_STYLE_THRESHOLD = Number(
	/inlineStyleThreshold:\s*(\d+)/.exec(readFileSync('vite.config.ts', 'utf8'))?.[1]
);
const ROOT_LAYOUT = '_layout';
const SHELL_LAYOUT = '(app)/_layout';
const rootNode = nodes.find((node) => node.component === ROOT_LAYOUT);
const shellNode = nodes.find((node) => node.component === SHELL_LAYOUT);
const lengthOf = (file: string) => readFileSync(path.join(CLIENT, file), 'utf8').length;
const count = (n: number) => n.toLocaleString('en');
const shellProblems: string[] = [];
if (!Number.isFinite(INLINE_STYLE_THRESHOLD)) {
	shellProblems.push('no inlineStyleThreshold in vite.config.ts: update this guard');
}
for (const [name, node] of [
	[ROOT_LAYOUT, rootNode],
	[SHELL_LAYOUT, shellNode]
] as const) {
	if (!node) shellProblems.push(`no ${name} node in the build: update this guard`);
	for (const file of node?.stylesheets ?? []) {
		if (!node!.inlineStyles.includes(file)) {
			shellProblems.push(
				`${name}: ${path.basename(file)} is ${count(lengthOf(file))} characters, not under ${count(INLINE_STYLE_THRESHOLD)}, ` +
					'so it is linked instead of inlined: trim it, or move what only some pages need to their components'
			);
		}
	}
}
const rootSheetLength = Math.max(0, ...(rootNode?.stylesheets ?? []).map(lengthOf));
const shellSheet = shellNode?.stylesheets.find((file) =>
	path.basename(file).startsWith('AppShell.')
);
if (shellNode && !shellSheet) shellProblems.push(`no AppShell stylesheet in ${SHELL_LAYOUT}`);

/**
 * @simplewebauthn/browser placement: it must never be part of a route's initial JS, and only the
 * sign-in, setup, recovery and Security screens may load it at all (on demand, through
 * src/lib/client/passkeys.ts). Chunks are identified by string literals the library ships, and
 * "may load" follows every static and dynamic import reachable from a route's initial chunks.
 */
const WEBAUTHN_ROUTES = new Set([
	'/',
	'/setup',
	'/recover/passkey',
	'/(app)/profile/security',
	// Devices can ask for a passkey before signing a device out (step-up, on demand).
	'/(app)/profile/security/devices',
	// Recovery codes can ask for a passkey before making new codes (step-up, on demand).
	'/(app)/profile/security/codes'
]);
// String literals only the library ships (our own code mentions its error *codes*, not these).
const WEBAUTHN_SIGNATURES = [
	'Authentication ceremony was sent an abort signal',
	'Registration ceremony was sent an abort signal'
];
const IMPORT_SPECIFIER = /["'`](\.{1,2}\/[^"'`]+?\.js)["'`]/g;
const chunkSource = new Map<string, string>();
const read = (file: string) => {
	let source = chunkSource.get(file);
	if (source === undefined) {
		source = existsSync(path.join(CLIENT, file))
			? readFileSync(path.join(CLIENT, file), 'utf8')
			: '';
		chunkSource.set(file, source);
	}
	return source;
};
const isWebAuthnChunk = (file: string) =>
	WEBAUTHN_SIGNATURES.some((sig) => read(file).includes(sig));
function reachable(entries: Iterable<string>): Set<string> {
	const seen = new Set<string>();
	const queue = [...entries];
	while (queue.length) {
		const file = queue.pop()!;
		if (seen.has(file)) continue;
		seen.add(file);
		// The app entry lists every route's node for the router: not something this route loads.
		if (file.startsWith('_app/immutable/entry/')) continue;
		for (const [, spec] of read(file).matchAll(IMPORT_SPECIFIER)) {
			queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), spec!)));
		}
	}
	return seen;
}
const webauthnProblems: string[] = [];
const webauthnRoutes: string[] = [];
for (const route of routes) {
	if (!route.page) continue;
	const initial = new Set(client.imports);
	for (const id of [...route.page.layouts, route.page.leaf]) {
		if (id !== undefined) nodes[id]!.imports.forEach((f) => initial.add(f));
	}
	for (const f of staticClosure(initial)) initial.add(f);
	if ([...initial].some(isWebAuthnChunk)) {
		webauthnProblems.push(`${route.id}: @simplewebauthn/browser is in the initial JS`);
	}
	if ([...reachable(initial)].some(isWebAuthnChunk)) {
		webauthnRoutes.push(route.id);
		if (!WEBAUTHN_ROUTES.has(route.id)) {
			webauthnProblems.push(`${route.id}: can load @simplewebauthn/browser`);
		}
	}
}
for (const id of WEBAUTHN_ROUTES) {
	if (!webauthnRoutes.includes(id))
		webauthnProblems.push(`${id}: cannot load @simplewebauthn/browser`);
}

/**
 * Validation placement: zod and the training-profile schemas (src/lib/domain/profile/schemas.ts)
 * load on demand (src/lib/client/profile-form.ts) and are never part of a route's initial JS,
 * including what its universal `load` awaits. Chunks are identified by string literals: zod's
 * base type name, and messages only the schemas file contains (keep them out of UI copy). When
 * the build has a chunk for the schemas, each literal must still be found in it or its imports.
 */
const VALIDATION_SIGNATURES = [
	'$ZodType',
	'Pick an event or a general goal',
	'Clear your lifts, or untick'
];
const isValidationChunk = (file: string) =>
	VALIDATION_SIGNATURES.some((sig) => read(file).includes(sig));
const validationProblems: string[] = [];
for (const route of routes) {
	if (!route.page) continue;
	const ids = [...route.page.layouts, route.page.leaf].filter((n): n is number => n !== undefined);
	const initial = staticClosure([
		...client.imports,
		...ids.flatMap((id) => nodes[id]!.imports),
		...ids.flatMap((id) => loadImports(nodes[id]!.universal))
	]);
	if ([...initial].some(isValidationChunk)) {
		validationProblems.push(`${route.id}: zod or the profile schemas are in the initial JS`);
	}
}
const schemasChunk = vite['src/lib/domain/profile/schemas.ts']?.file;
if (schemasChunk) {
	const shipped = [...staticClosure([schemasChunk])].map(read).join('\n');
	for (const sig of VALIDATION_SIGNATURES.filter((s) => !shipped.includes(s))) {
		validationProblems.push(`"${sig}" is not in the schemas chunk: update VALIDATION_SIGNATURES`);
	}
}

/**
 * Profile sections and onboarding steps: a page renders with the CSS of what it imports up front
 * (the screen, its frame and Save bar), never with a body's: a section's editor, or a step's own
 * presentation. Each body loads on demand from its registry and its styles arrive with it, before
 * it mounts, so adding a section or a step's presentation costs no page anything. SvelteKit links
 * into a page the CSS of every dynamic import its server build can reach (`eager_css` in
 * @sveltejs/kit's build_server.js), so the server build leaves each registry out
 * (SectionScreen.svelte, onboarding's Step.svelte). The bodies are the registries' component
 * imports (scripts/lib/body-registries.ts: Profile's editors.ts and onboarding's bodies.ts); a
 * section page is any route whose page can load one.
 */
const editorKeys = BODY_REGISTRIES.flatMap((file) =>
	registryBodies(file, readFileSync(file, 'utf8'))
);
/** Manifest keys reachable from `keys` through static and dynamic imports (inclusive). */
function loadable(keys: Iterable<string>): Set<string> {
	const seen = new Set<string>();
	const queue = [...keys];
	while (queue.length) {
		const key = queue.pop()!;
		if (seen.has(key)) continue;
		seen.add(key);
		queue.push(...(vite[key]?.imports ?? []), ...(vite[key]?.dynamicImports ?? []));
	}
	return seen;
}
const keysOf = (files: Iterable<string>) =>
	[...files].map((file) => keyOf.get(file)).filter((key): key is string => key !== undefined);
const cssOf = (keys: Iterable<string>) => new Set([...keys].flatMap((key) => vite[key]?.css ?? []));
const sectionProblems: string[] = [
	...BODY_REGISTRIES.filter((file) => !registryBodies(file, readFileSync(file, 'utf8')).length).map(
		(file) => `no body found in ${file}: update this guard`
	),
	...editorKeys.filter((key) => !vite[key]).map((key) => `${key} is not in the build`)
];
const editorCss = cssOf(loadable(editorKeys));
const sectionRoutes: string[] = [];
/** The stylesheets only an editor brings to some section page: none of them may be linked. */
const keptOut = new Set<string>();
for (const route of routes) {
	if (!route.page) continue;
	const ids = [...route.page.layouts, route.page.leaf].filter((n): n is number => n !== undefined);
	const canLoad = loadable(keysOf(nodes[route.page.leaf]!.imports));
	if (!editorKeys.some((key) => canLoad.has(key))) continue;
	sectionRoutes.push(route.id);
	const upFront = cssOf(
		keysOf(staticClosure([...client.imports, ...ids.flatMap((id) => nodes[id]!.imports)]))
	);
	const linked = new Set([...client.stylesheets, ...ids.flatMap((id) => nodes[id]!.stylesheets)]);
	for (const file of [...editorCss].filter((f) => !upFront.has(f))) {
		keptOut.add(file);
		if (linked.has(file)) {
			sectionProblems.push(`${route.id}: links an editor's ${path.basename(file)}`);
		}
	}
}
if (!sectionRoutes.length) sectionProblems.push('no route can load a section editor');

/**
 * Server-only packages: the exercise catalogue (src/lib/domain/exercises) is in no client file at
 * all, initial or loaded later, the service worker included. Every catalogue table starts with
 * CATALOGUE_HEADER, the literal format.ts reserves as its bundle signature. This is the second
 * line of defence behind the server-only lint rule (eslint.config.js), and it also sees dynamic
 * imports, which the rule does not.
 */
const catalogueChunks = readdirSync(CLIENT, { recursive: true, encoding: 'utf8' })
	.map((file) => file.split(path.sep).join('/'))
	.filter((file) => file.endsWith('.js') && read(file).includes(CATALOGUE_HEADER));

/**
 * Icon placement: every icon draws from the SVG sprite (src/lib/ui/icons/sprite.svg, through
 * <use>), so no client chunk may contain icon path data, and the sprite must ship as its own
 * file (a data: URL would put it back in JS, and Chrome does not draw data: URLs in <use>). Each
 * path in icons.ts is looked for as a quoted string, as a module or template would carry it.
 */
const iconsDrawing = new Map<string, string[]>();
for (const [name, paths] of Object.entries(icons)) {
	for (const d of paths.map((p) => p.replace(/^fill:/, ''))) {
		iconsDrawing.set(d, [...(iconsDrawing.get(d) ?? []), name]);
	}
}
// A quote, the path (optionally `fill:`-prefixed), then a quote (escaped inside a string).
const ICON_PATH_LITERAL = new RegExp(
	String.raw`["'${'`'}](?:fill:)?(${[...iconsDrawing.keys()]
		.sort((a, b) => b.length - a.length)
		.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
		.join('|')})\\?["'${'`'}]`,
	'g'
);
const iconProblems: string[] = [];
const clientJs = readdirSync(`${CLIENT}/_app/immutable`, { recursive: true, encoding: 'utf8' })
	.filter((f) => f.endsWith('.js'))
	.map((f) => `_app/immutable/${f}`);
for (const file of clientJs) {
	const names = new Set(
		[...read(file).matchAll(ICON_PATH_LITERAL)].flatMap((m) => iconsDrawing.get(m[1]!) ?? [])
	);
	if (names.size) iconProblems.push(`${file}: path data of ${[...names].join(', ')}`);
}
if (!readdirSync(`${CLIENT}/_app/immutable/assets`).some((f) => /^sprite\.[\w-]+\.svg$/.test(f))) {
	iconProblems.push('the icon sprite is not a file in the build (inlined as a data: URL?)');
}

/**
 * Client secrets: no Anthropic SDK code, provider-format credential (scripts/secrets-patterns.ts),
 * build-time ANTHROPIC_API_KEY (CI builds with a canary) or server-only code (the Blob SDK, a
 * src/lib/server/ path, a server-only variable name), each reported per file, in any file of
 * either build the browser can fetch: `pnpm build` leaves the
 * Vercel output and `pnpm build:node` the Node one, and .svelte-kit/output holds the last.
 * Positive control: once the coach's composition root (agent/coach.ts) loads the provider, the
 * server build carries every signature, so a signature the SDK no longer ships fails here instead
 * of letting the scan go blind. Before then no route reaches the provider, and SvelteKit leaves an
 * unreachable module out of the server build.
 */
const CLIENT_OUTPUTS = [
	CLIENT,
	`${OUT}/prerendered`,
	'build/client',
	'build/prerendered',
	'.vercel/output/static'
].filter((dir) => existsSync(dir));
const BUILD_KEY = process.env.ANTHROPIC_API_KEY;
const filesIn = (dir: string) =>
	readdirSync(dir, { recursive: true, encoding: 'utf8', withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.join(entry.parentPath, entry.name));
const secretProblems: string[] = [];
if (process.env.GITHUB_ACTIONS === 'true' && !BUILD_KEY) {
	secretProblems.push('ANTHROPIC_API_KEY (the CI canary) is not set for the build and budgets');
}
let scannedFiles = 0;
for (const file of CLIENT_OUTPUTS.flatMap(filesIn).filter((f) => !UNSCANNED_FILE.test(f))) {
	scannedFiles++;
	const text = readFileSync(file, 'utf8');
	for (const what of [...scanForSecrets(text, BUILD_KEY), ...scanForServerOnly(text)]) {
		secretProblems.push(`${file}: ${what}`);
	}
}
const PROVIDER_ROOT = 'src/lib/server/agent/coach.ts';
const SDK_DIST = 'node_modules/@anthropic-ai/sdk';
let control = 'not reachable yet';
if (existsSync(PROVIDER_ROOT)) {
	const text = (dir: string, keep: RegExp) =>
		existsSync(dir)
			? filesIn(dir)
					.filter((f) => keep.test(f))
					.map((f) => readFileSync(f, 'utf8'))
					.join('\n')
			: '';
	const missing = missingSignatures(text(`${OUT}/server`, /\.js$/), text(SDK_DIST, /\.mjs$/));
	control = missing.length ? 'FAIL' : 'pass';
	for (const sig of missing) {
		secretProblems.push(`"${sig}" is not in the server build: update SDK_SIGNATURES`);
	}
}

/** Coach isolation: no /workout route can load a coach module (scripts/client-secret-scan.ts). */
const isolation = coachIsolation(
	routes
		.filter((route) => route.page)
		.map((route) => ({
			id: route.id,
			keys: keysOf(
				[...route.page!.layouts, route.page!.leaf]
					.filter((n): n is number => n !== undefined)
					.flatMap((id) => nodes[id]!.imports)
			)
		})),
	vite,
	chunkModules
);

/**
 * The root error page on every start-up: SvelteKit imports it before it hydrates any page, so
 * whatever it imports statically is a step on every route's start-up, however rarely an error
 * shows. Apart from its own small chunk it may bring no script or stylesheet a route does not
 * already load: its content loads on demand (src/routes/error-page.ts).
 */
const ROOT_ERROR = '_error';
const rootError = nodes.find((node) => node.component === ROOT_ERROR);
const rootErrorProblems: string[] = [];
const rootErrorFile = rootError?.imports[0];
if (!rootError || !rootErrorFile) {
	rootErrorProblems.push(`no ${ROOT_ERROR} node in the build: update this guard`);
} else {
	const errorJs = staticClosure(rootError.imports);
	const errorCss = cssOf(keysOf(errorJs));
	for (const route of routes) {
		if (!route.page) continue;
		const ids = [...route.page.layouts, route.page.leaf].filter(
			(n): n is number => n !== undefined
		);
		const js = staticClosure([...client.imports, ...ids.flatMap((id) => nodes[id]!.imports)]);
		const css = cssOf(keysOf(js));
		const extra = [
			...[...errorJs].filter((f) => f !== rootErrorFile && !js.has(f)),
			...[...errorCss].filter((f) => !css.has(f))
		];
		if (extra.length) {
			rootErrorProblems.push(`${route.id}: ${extra.map((f) => path.basename(f)).join(', ')}`);
		}
	}
}

/**
 * start.js imports SvelteKit's payload module and the preload helper alone (the `payload` chunk
 * group in vite.config.ts): it runs its imports before it sets the payload, then imports the
 * client, whose modules read the payload while they initialise ($app/env's version). A chunk
 * group that pulled the payload module in with them would run them early, with an empty payload.
 */
const PAYLOAD_GROUP = 'payload';
const startEntry = Object.entries(vite).find(([key]) =>
	key.endsWith('/@sveltejs/kit/src/runtime/client/entry.js')
)?.[1];
const startImports = startEntry?.imports ?? [];
const payloadProblem = !startEntry
	? 'no SvelteKit start entry in the build: update this guard'
	: startImports.length !== 1 ||
		  vite[startImports[0]!]?.name !== PAYLOAD_GROUP ||
		  vite[startImports[0]!]?.imports?.length
		? `${path.basename(startEntry.file)} imports ${startImports.map((k) => `${path.basename(vite[k]!.file)} (${vite[k]!.name})`).join(', ')}`
		: '';

const lines = [
	'| Route | Initial JS (gzip) | of which awaited by `load` | Route CSS (gzip) | of which linked, not inlined | Preloaded fonts | Status |',
	'| --- | ---: | ---: | ---: | ---: | ---: | :---: |',
	...rows
		.sort((a, b) => b.js - a.js)
		.map(
			(r) =>
				`| \`${r.route}\` | ${fmt(r.js)} | ${r.loadJs ? fmt(r.loadJs) : '–'} | ${fmt(r.css)} | ${r.linked.length ? `${fmt(r.linked.reduce((n, f) => n + gzipBytes(f), 0))} (${r.linked.map((f) => path.basename(f)).join(', ')})` : '–'} | ${r.fonts.length} | ${r.ok ? 'pass' : 'FAIL'} |`
		),
	'',
	`Total CSS in the build (gzip, not all of it on any one route): ${fmt(totalCss)} across ${allCss.length} files`,
	`Service worker (gzip): ${fmt(sw)}`,
	`Service-worker install download (precache): ${precached.length} files, ${fmt(precacheBytes)} decoded (${fmt(precacheGzip)} gzip); budget ≤ ${BUDGETS.precacheFiles} files, ≤ ${BUDGETS.precacheKb} KB decoded: ${precacheProblems.length ? 'FAIL' : 'pass'}`,
	'',
	...precacheBreakdown(precachedFiles, chunkModules),
	'',
	`Budgets: initial JS ≤ ${BUDGETS.routeJsKb} KB · route CSS ≤ ${BUDGETS.routeCssKb} KB · preloaded fonts ≤ ${BUDGETS.preloadedFonts}`,
	`Initial JS modulepreloaded in full (no chunk fetched only once its importer runs): ${lateProblems.length ? 'FAIL' : 'pass'}`,
	`CSS output guard (standard property kept next to every -webkit- prefix): ${prefixProblems.length ? 'FAIL' : 'pass'}`,
	`Root error page (imported before every hydration): its own ${rootErrorFile ? fmt(gzipBytes(rootErrorFile)) : '?'} chunk, no script or stylesheet a route does not load: ${rootErrorProblems.length ? 'FAIL' : 'pass'}`,
	`SvelteKit start entry imports only the payload chunk (it runs it before setting the payload): ${payloadProblem ? 'FAIL' : 'pass'}`,
	`Layout stylesheets inlined into every page (root layout ${count(rootSheetLength)} and AppShell ${shellSheet ? count(lengthOf(shellSheet)) : '?'} of ${count(INLINE_STYLE_THRESHOLD)} characters): ${shellProblems.length ? 'FAIL' : 'pass'}`,
	`@simplewebauthn/browser: on demand only, never in initial JS; loadable from ${webauthnRoutes
		.sort()
		.map((r) => `\`${r}\``)
		.join(', ')}: ${webauthnProblems.length ? 'FAIL' : 'pass'}`,
	`Validation (zod, profile schemas): on demand only, never in initial JS: ${validationProblems.length ? 'FAIL' : 'pass'}`,
	`Profile sections and onboarding steps: no editor's or step body's CSS on a page that loads one (${sectionRoutes.map((r) => `\`${r}\``).join(', ')}; ${editorKeys.length} bodies, ${keptOut.size} of their stylesheets left to load with them): ${sectionProblems.length ? 'FAIL' : 'pass'}`,
	`Exercise catalogue (server-only): in no client chunk: ${catalogueChunks.length ? 'FAIL' : 'pass'}`,
	`Icon paths in JS (every icon draws from the SVG sprite): ${iconProblems.length ? 'FAIL' : 'pass'}`,
	`Client secrets (Anthropic SDK, provider-format keys, the build-time key, server-only code) in ${scannedFiles} files of ${CLIENT_OUTPUTS.map((d) => `\`${d}\``).join(', ')}: ${secretProblems.length ? 'FAIL' : 'pass'}; positive control (every SDK signature in the server build): ${control}`,
	`Coach isolation (no coach module loadable from ${isolation.checked.map((r) => `\`${r}\``).join(', ')}): ${isolation.problems.length ? 'FAIL' : 'pass'}`
];
console.log(lines.join('\n'));

if (process.env.GITHUB_STEP_SUMMARY) {
	appendFileSync(
		process.env.GITHUB_STEP_SUMMARY,
		`## Performance budgets\n\n${lines.join('\n')}\n`
	);
}

if (lateProblems.length > 0) {
	console.error(
		`\nInitial JS fetched late (not modulepreloaded by the page):\n  - ${lateProblems.join('\n  - ')}`
	);
}

if (prefixProblems.length > 0) {
	console.error(`\nCSS output guard failed:\n  - ${prefixProblems.join('\n  - ')}`);
}

if (shellProblems.length > 0) {
	console.error(`\nLayout inlining failed:\n  - ${shellProblems.join('\n  - ')}`);
}

if (rootErrorProblems.length > 0) {
	console.error(
		`\nRoot error page start-up failed (it imports what these routes do not load):\n  - ${rootErrorProblems.join('\n  - ')}`
	);
}

if (payloadProblem) {
	console.error(`\nSvelteKit start entry failed: ${payloadProblem}`);
}

if (webauthnProblems.length > 0) {
	console.error(`\nWebAuthn library placement failed:\n  - ${webauthnProblems.join('\n  - ')}`);
}

if (validationProblems.length > 0) {
	console.error(`\nValidation placement failed:\n  - ${validationProblems.join('\n  - ')}`);
}

if (sectionProblems.length > 0) {
	console.error(`\nProfile section CSS failed:\n  - ${sectionProblems.join('\n  - ')}`);
}

if (catalogueChunks.length > 0) {
	console.error(
		`\nThe exercise catalogue reached the browser (its header is in):\n  - ${catalogueChunks.join('\n  - ')}`
	);
}

if (iconProblems.length > 0) {
	console.error(`\nIcon placement failed:\n  - ${iconProblems.join('\n  - ')}`);
}

if (precacheProblems.length > 0) {
	console.error(`\nService-worker precache failed:\n  - ${precacheProblems.join('\n  - ')}`);
}

if (secretProblems.length > 0) {
	console.error(`\nClient secrets failed:\n  - ${secretProblems.join('\n  - ')}`);
}

if (isolation.problems.length > 0) {
	console.error(`\nCoach isolation failed:\n  - ${isolation.problems.join('\n  - ')}`);
}

const failed = rows.filter((r) => !r.ok);
if (
	failed.length > 0 ||
	lateProblems.length > 0 ||
	prefixProblems.length > 0 ||
	shellProblems.length > 0 ||
	rootErrorProblems.length > 0 ||
	payloadProblem ||
	webauthnProblems.length > 0 ||
	validationProblems.length > 0 ||
	sectionProblems.length > 0 ||
	catalogueChunks.length > 0 ||
	iconProblems.length > 0 ||
	precacheProblems.length > 0 ||
	secretProblems.length > 0 ||
	isolation.problems.length > 0
) {
	const what = [
		...failed.map((r) => r.route),
		...(lateProblems.length ? ['initial JS fetched late'] : []),
		...(prefixProblems.length ? ['CSS prefixes'] : []),
		...(shellProblems.length ? ['layout inlining'] : []),
		...(rootErrorProblems.length ? ['root error page'] : []),
		...(payloadProblem ? ['SvelteKit start entry'] : []),
		...(webauthnProblems.length ? ['WebAuthn library placement'] : []),
		...(validationProblems.length ? ['validation placement'] : []),
		...(sectionProblems.length ? ['profile section CSS'] : []),
		...(catalogueChunks.length ? ['catalogue placement'] : []),
		...(iconProblems.length ? ['icon paths in JS'] : []),
		...(precacheProblems.length ? ['service-worker precache'] : []),
		...(secretProblems.length ? ['client secrets'] : []),
		...(isolation.problems.length ? ['coach isolation'] : [])
	];
	console.error(`\nbudgets: FAILED (${what.join(', ')})`);
	process.exit(1);
}
console.log('\nbudgets: all within budget');
