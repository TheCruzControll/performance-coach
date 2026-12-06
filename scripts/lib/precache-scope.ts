/**
 * The build files the service worker precaches (src/service-worker/index.ts): what the app shell,
 * the workout pages and /offline need to work with no network, and nothing else. vite.config.ts
 * computes the list once the client build is written and hands it to the worker; the rest of
 * `_app/immutable` is cached on first use instead (cache-first, hashed so never stale).
 *
 * - The pages the worker serves from the precache (the prerendered /offline and workout pages) get
 *   everything they can load, lazy code included: an offline launch mid-workout opens the logger,
 *   its sheets and the plate calculator with no network, as does /offline's Start.
 * - The five tabs keep the shell offline (a data screen shows the designed offline state in it):
 *   they get the code that renders them, not what they load on demand.
 * - The shell itself (SvelteKit's entry, the root and app layouts and error pages) gets everything.
 *
 * - The root layout's stylesheets that SvelteKit inlines into every page (`inline_styles` of its
 *   server node: the global styles, under `inlineStyleThreshold`) are left out. Each page also
 *   writes a disabled `<link>` for them, so the preload helper never fetches them: the bytes would
 *   only be stored. `pnpm budgets` fails if the root layout stops inlining its styles, and this
 *   rule reads the same list, so the files come back into the precache the moment it does.
 *
 * - What `CACHED_ON_FIRST_USE` lists is left out wherever it is only a dynamic import: it does
 *   nothing useful offline, so one online visit that loads it is all it needs.
 *
 * A route id here that the build does not have fails the build, so renaming a route cannot quietly
 * drop it from offline support. The same goes for a key of `CACHED_ON_FIRST_USE` the build lacks.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { LATIN_EXT_FONT } from '../../src/lib/client/sw-precache.ts';

/** Pages served from the precache, with all they can load (scripts/precache-scope.test.ts: the prerendered pages). */
export const OFFLINE_PAGES = [
	'/(app)/offline',
	'/workout',
	'/workout/run',
	'/workout/session'
] as const;

/** The tabs (AppNav): the code that renders each, without its lazy imports. */
export const TAB_PAGES = [
	'/(app)/today',
	'/(app)/train',
	'/(app)/progress',
	'/(app)/coach/[[thread]]',
	'/(app)/profile'
] as const;

/**
 * Vite manifest keys (source paths) whose chunks are not precached: loaded the first time they are
 * needed and kept by the worker's cache-first rule for `_app/immutable` (src/service-worker/index.ts),
 * so one online visit makes them available offline too. The walk below does not follow a dynamic
 * import of one, nor what only that chunk imports.
 *
 * - `src/lib/client/vitals.ts`: real-user monitoring, lazy-loaded after hydration by the signed-in
 *   shell, the workout shell and onboarding. It reports through a network beacon to /api/vitals, so
 *   it does nothing offline. It dynamic-imports `web-vitals` (about 8.6 KB of the chunks' ~9.9 KB),
 *   which is reached only through it, so the package needs no entry of its own; a key naming the
 *   package would also break on each version bump, as pnpm puts the version in the path.
 *
 * - `src/lib/domain/validation.ts` and `src/lib/domain/workout/schemas.ts`: zod and the training and
 *   workout schemas (about 55 KB), which the client loads only for the sync sheet's Fix, to check a
 *   corrected change before it is re-queued. That import already fails quietly ('the server checks
 *   it anyway'): offline with neither cached, the fix is re-queued unchecked and the server judges
 *   it on the next sync, as it judges every change. Both keys are needed: `validation.ts` alone
 *   reaches zod's util chunk.
 *
 * A key the build does not have fails the build, and so does a listed chunk that precached code
 * imports statically (or that a server node lists): a rename or a new static import then cannot
 * quietly change what the precache holds.
 */
export const CACHED_ON_FIRST_USE = [
	'src/lib/client/vitals.ts',
	'src/lib/domain/validation.ts',
	'src/lib/domain/workout/schemas.ts'
] as const;

/** One chunk of Vite's client manifest (`.vite/manifest.json`, keyed by source). */
export interface ViteChunk {
	file: string;
	isEntry?: boolean;
	imports?: string[];
	dynamicImports?: string[];
	css?: string[];
	assets?: string[];
}

/** A route of SvelteKit's server manifest: its page's node indexes. */
export interface ScopeRoute {
	id: string;
	page: {
		layouts: (number | undefined)[];
		errors: (number | undefined)[];
		leaf: number;
	} | null;
}

/** The parts of a client build the scope is computed from. */
export interface BuildGraph {
	vite: Record<string, ViteChunk>;
	/** SvelteKit's client entry: its scripts and stylesheets (manifest `client`). */
	entry: string[];
	routes: ScopeRoute[];
	/** A node's own files (its script, stylesheets and fonts), from the server's node module. */
	nodeFiles: (index: number) => string[];
	/**
	 * The root layout's stylesheets inlined into every page (its node's `inline_styles`): no page
	 * requests these files, so the precache leaves them out. Fonts they use are still precached.
	 */
	inlinedEverywhere: string[];
}

/** The build files (`_app/immutable/…`, as `$app/manifest` names them) to precache, sorted. */
export function shellFiles(graph: BuildGraph): string[] {
	const keyOf = new Map(Object.entries(graph.vite).map(([key, chunk]) => [chunk.file, key]));
	const routeOf = (id: string) => {
		const route = graph.routes.find((r) => r.id === id);
		if (!route?.page) throw new Error(`precache: the build has no page ${id}`);
		return route.page;
	};
	const unprecached = new Set<string>(CACHED_ON_FIRST_USE);
	for (const key of unprecached) {
		if (!graph.vite[key]) {
			throw new Error(
				`precache: the build has no chunk ${key}, listed in CACHED_ON_FIRST_USE (scripts/lib/precache-scope.ts): was it renamed or removed?`
			);
		}
	}
	const files = (indexes: (number | undefined)[]) =>
		indexes.filter((i) => i !== undefined).flatMap((i) => graph.nodeFiles(i));

	const seen = new Set<string>();
	/** Adds `roots` and what they import; with `lazy`, their dynamic imports too (never a node). */
	const walk = (roots: string[], lazy: boolean) => {
		const queue = [...roots];
		while (queue.length) {
			const file = queue.pop()!;
			if (seen.has(file)) continue;
			seen.add(file);
			const chunk = graph.vite[keyOf.get(file) ?? ''];
			if (!chunk) continue;
			for (const key of chunk.imports ?? []) queue.push(graph.vite[key]!.file);
			queue.push(...(chunk.css ?? []), ...(chunk.assets ?? []));
			if (!lazy) continue;
			// SvelteKit's app entry imports every route node dynamically: those are routes, not code
			// this page loads, so a node only comes in through a route listed above. What is cached
			// on first use is not followed either.
			for (const key of chunk.dynamicImports ?? []) {
				if (!graph.vite[key]!.isEntry && !unprecached.has(key)) queue.push(graph.vite[key]!.file);
			}
		}
	};

	const tabs = TAB_PAGES.map(routeOf);
	walk(
		[
			...graph.entry,
			...OFFLINE_PAGES.map(routeOf).flatMap((page) =>
				files([...page.layouts, ...page.errors, page.leaf])
			),
			...tabs.flatMap((page) => files([...page.layouts, ...page.errors]))
		],
		true
	);
	walk(
		tabs.flatMap((page) => files([page.leaf])),
		false
	);
	// A chunk left out above that the walk reached any other way (a static import, a node's own
	// imports) is in the precache after all: that is a change to make on purpose, not by accident.
	for (const key of unprecached) {
		if (seen.has(graph.vite[key]!.file)) {
			throw new Error(
				`precache: ${key} is listed in CACHED_ON_FIRST_USE but precached code imports it statically: import it dynamically, or take it off the list`
			);
		}
	}
	// After the walk, so the fonts and other assets a stylesheet names are still reached through it.
	for (const file of graph.inlinedEverywhere) seen.delete(file);
	return [...seen].sort();
}

/**
 * The stylesheets a server node module (`.svelte-kit/output/server/nodes/N.js`) inlines into the
 * page, from its `inline_styles` export. SvelteKit writes the export only when something is
 * inlined, so none means an empty list; but a key that is not one of the node's own `stylesheets`
 * means the format changed, and that fails rather than guessing which files no page requests.
 * `pnpm budgets` reads the list through this too, so both rest on the same fact.
 */
export function inlinedStyles(
	source: string,
	stylesheets: readonly string[],
	name: string
): string[] {
	const block = /export const inline_styles = \(\) => \(\{([\s\S]*?)\}\);/.exec(source)?.[1];
	if (block === undefined) {
		if (source.includes('inline_styles')) {
			throw new Error(`precache: ${name} has an inline_styles export in a form this cannot read`);
		}
		return [];
	}
	const keys = [...block.matchAll(/"([^"]+)":/g)].map((m) => m[1]!);
	const unknown = keys.filter((key) => !stylesheets.includes(key));
	if (unknown.length) {
		throw new Error(`precache: ${name} inlines ${unknown.join(', ')}, not among its stylesheets`);
	}
	return keys;
}

/**
 * What `pnpm budgets` reports when no path the precache list is built from (relative to `scope`)
 * is a latin-ext font, else undefined. precacheList (src/lib/client/sw-precache.ts) leaves those
 * fonts out by name, so a rename its rule no longer matched would put them back into the install
 * download unseen. The paths are what the walk above reached, not every asset of the build, so a
 * font the walk stops reaching fails it too.
 */
export function latinExtFontProblem(scope: string, paths: Iterable<string>): string | undefined {
	for (const p of paths) if (LATIN_EXT_FONT.test(new URL(p, scope).pathname)) return undefined;
	return 'the precache walk no longer reaches a latin-ext font (LATIN_EXT_FONT in src/lib/client/sw-precache.ts matches none of its files): were the fonts renamed, removed, or no longer reached? Update the rule';
}

/** Reads the graph from a build's output directory (`.svelte-kit/output`) without running app code. */
export async function readBuildGraph(out: string): Promise<BuildGraph> {
	const vite = JSON.parse(
		readFileSync(path.join(out, 'client/.vite/manifest.json'), 'utf8')
	) as Record<string, ViteChunk>;
	const { manifest } = (await import(
		pathToFileURL(path.resolve(out, 'server/manifest-full.js')).href
	)) as {
		manifest: { client: { imports: string[]; stylesheets: string[] }; routes: ScopeRoute[] };
	};
	const readNode = (index: number) => {
		const source = readFileSync(path.join(out, `server/nodes/${index}.js`), 'utf8');
		// SvelteKit writes all three on every node: a missing one means its format changed, and
		// reading it as empty would quietly shrink the precache instead of failing the build.
		const list = <T>(name: string): T[] => {
			const found = new RegExp(`export const ${name} = (\\[.*?\\]);`).exec(source)?.[1];
			if (found === undefined) {
				throw new Error(`precache: server/nodes/${index}.js has no ${name} export`);
			}
			return JSON.parse(found) as T[];
		};
		return { source, list };
	};
	return {
		vite,
		entry: [...manifest.client.imports, ...manifest.client.stylesheets],
		routes: manifest.routes,
		nodeFiles: (index) => {
			const { list } = readNode(index);
			return [
				...list<string>('imports'),
				...list<string>('stylesheets'),
				...list<{ file: string }>('fonts').map((font) => font.file)
			];
		},
		// Node 0 is the root layout (every page renders it). Read when asked, so a build whose root
		// node cannot be read fails the precache step rather than precaching less quietly.
		get inlinedEverywhere() {
			const { source, list } = readNode(0);
			if (!/import\('\.\.\/entries\/pages\/_layout\.svelte\.js'\)/.test(source)) {
				throw new Error('precache: server/nodes/0.js is not the root layout');
			}
			return inlinedStyles(source, list<string>('stylesheets'), 'server/nodes/0.js');
		}
	};
}
