/**
 * The service worker precaches what offline needs and nothing else (scripts/lib/precache-scope.ts):
 * the shell, the workout pages and /offline with everything they can load, the tabs with the code
 * that renders them, and no other route's code.
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { precacheList } from '../../src/lib/client/sw-precache.ts';
import {
	CACHED_ON_FIRST_USE,
	inlinedStyles,
	latinExtFontProblem,
	OFFLINE_PAGES,
	readBuildGraph,
	shellFiles,
	TAB_PAGES,
	type BuildGraph,
	type ScopeRoute,
	type ViteChunk
} from './precache-scope.ts';

/** Node indexes: 0 root layout, 1 root error, 2 app layout, 3 app error, then one leaf per page. */
const SHELL_PAGES = [...OFFLINE_PAGES, ...TAB_PAGES];
const leafOf = (id: string) => 4 + SHELL_PAGES.indexOf(id as (typeof SHELL_PAGES)[number]);
const OTHER_LEAF = 4 + SHELL_PAGES.length;

const route = (id: string, leaf: number): ScopeRoute => ({
	id,
	page: id.startsWith('/(app)/')
		? { layouts: [0, 2], errors: [1, 3], leaf }
		: { layouts: [0], errors: [1, undefined], leaf }
});

const nodeChunk = (i: number): string => `_app/immutable/nodes/${i}.js`;

/**
 * A small build: every node imports a shared chunk; the app entry imports every node lazily; the
 * workout page and a tab each have a lazy sheet; the root layout has a stylesheet with a font;
 * one route (/design) is outside the scope with its own chunk; real-user monitoring (vitals.ts and
 * its package) is imported lazily by the app layout and the workout page, and is cached on first use;
 * so are zod and the workout schemas, which only the workout's sheet (the sync sheet's Fix) imports.
 */
function graph(): BuildGraph {
	const vite: Record<string, ViteChunk> = {
		'entry/start.js': {
			file: '_app/immutable/entry/start.js',
			isEntry: true,
			imports: ['_payload.js']
		},
		'_payload.js': { file: '_app/immutable/chunks/payload.js' },
		'entry/app.js': {
			file: '_app/immutable/entry/app.js',
			isEntry: true,
			imports: ['_framework.js'],
			dynamicImports: Array.from({ length: OTHER_LEAF + 1 }, (_, i) => `nodes/${i}.js`)
		},
		'_framework.js': { file: '_app/immutable/chunks/framework.js' },
		'_shared.js': { file: '_app/immutable/chunks/shared.js' },
		'src/routes/workout/Sheet.svelte': {
			file: '_app/immutable/chunks/workout-sheet.js',
			imports: ['_sheet-dep.js'],
			dynamicImports: ['src/lib/domain/validation.ts', 'src/lib/domain/workout/schemas.ts'],
			css: ['_app/immutable/assets/workout-sheet.css']
		},
		'src/lib/domain/validation.ts': {
			file: '_app/immutable/chunks/validation.js',
			imports: ['_zod-util.js']
		},
		'src/lib/domain/workout/schemas.ts': {
			file: '_app/immutable/chunks/workout-schemas.js',
			imports: ['_zod-core.js', '_zod-util.js']
		},
		'_zod-core.js': { file: '_app/immutable/chunks/zod-core.js' },
		'_zod-util.js': { file: '_app/immutable/chunks/zod-util.js' },
		'_sheet-dep.js': { file: '_app/immutable/chunks/sheet-dep.js' },
		'src/routes/(app)/train/Plates.svelte': { file: '_app/immutable/chunks/train-plates.js' },
		'_design-only.js': { file: '_app/immutable/chunks/design-only.js' },
		'src/lib/client/vitals.ts': {
			file: '_app/immutable/chunks/vitals.js',
			imports: ['_shared.js'],
			dynamicImports: ['node_modules/web-vitals/dist/web-vitals.js']
		},
		'node_modules/web-vitals/dist/web-vitals.js': { file: '_app/immutable/chunks/web-vitals.js' },
		'src/routes/+layout.css': {
			file: '_app/immutable/assets/0.css',
			assets: ['_app/immutable/assets/mona.woff2']
		}
	};
	for (let i = 0; i <= OTHER_LEAF; i++) {
		vite[`nodes/${i}.js`] = { file: nodeChunk(i), isEntry: true, imports: ['_shared.js'] };
	}
	vite[`nodes/${leafOf('/workout')}.js`]!.dynamicImports = [
		'src/routes/workout/Sheet.svelte',
		'src/lib/client/vitals.ts'
	];
	vite['nodes/2.js']!.dynamicImports = ['src/lib/client/vitals.ts'];
	vite[`nodes/${leafOf('/(app)/train')}.js`]!.dynamicImports = [
		'src/routes/(app)/train/Plates.svelte'
	];
	vite[`nodes/${OTHER_LEAF}.js`]!.imports = ['_shared.js', '_design-only.js'];
	vite['nodes/0.js']!.css = ['_app/immutable/assets/0.css'];

	return {
		vite,
		entry: ['_app/immutable/entry/start.js', '_app/immutable/entry/app.js'],
		routes: [
			...SHELL_PAGES.map((id) => route(id, leafOf(id))),
			route('/design', OTHER_LEAF),
			{ id: '/api/health', page: null }
		],
		nodeFiles: (i) => [nodeChunk(i), ...(i === 0 ? ['_app/immutable/assets/0.css'] : [])],
		inlinedEverywhere: []
	};
}

describe('shellFiles', () => {
	const files = shellFiles(graph());

	it("holds SvelteKit's entry with what it imports, and the shell's layouts and error pages", () => {
		expect(files).toEqual(
			expect.arrayContaining([
				'_app/immutable/entry/start.js',
				'_app/immutable/chunks/payload.js',
				'_app/immutable/entry/app.js',
				'_app/immutable/chunks/framework.js',
				'_app/immutable/chunks/shared.js',
				...[0, 1, 2, 3].map(nodeChunk)
			])
		);
	});

	it('holds every page served offline and every tab', () => {
		expect(files).toEqual(expect.arrayContaining(SHELL_PAGES.map((id) => nodeChunk(leafOf(id)))));
	});

	it('holds what a workout page loads on demand (a sheet, its imports and its styles)', () => {
		expect(files).toEqual(
			expect.arrayContaining([
				'_app/immutable/chunks/workout-sheet.js',
				'_app/immutable/chunks/sheet-dep.js',
				'_app/immutable/assets/workout-sheet.css'
			])
		);
	});

	it('holds the stylesheets and the fonts they use', () => {
		expect(files).toEqual(
			expect.arrayContaining(['_app/immutable/assets/0.css', '_app/immutable/assets/mona.woff2'])
		);
	});

	it('holds the latin-ext fonts too, which the precache list leaves out (sw-precache.ts)', () => {
		const build = graph();
		const latin = '_app/immutable/assets/mona-sans-latin-wght-normal.Pz49MTQZ.woff2';
		const latinExt = '_app/immutable/assets/mona-sans-latin-ext-wght-normal.BqSk0Z3x.woff2';
		build.vite['src/routes/+layout.css']!.assets = [latin, latinExt];
		const walked = shellFiles(build);
		expect(walked).toEqual(expect.arrayContaining([latin, latinExt]));

		const precached = precacheList('https://coach.test/', walked);
		expect(precached).toContain(`/${latin}`);
		expect(precached).not.toContain(`/${latinExt}`);
		expect(precached).toHaveLength(walked.length - 1);
	});

	describe('a stylesheet the root layout inlines into every page', () => {
		const ROOT_SHEET = '_app/immutable/assets/0.css';
		const FONT = '_app/immutable/assets/mona.woff2';
		const build = graph();
		build.inlinedEverywhere = [ROOT_SHEET];
		const walked = shellFiles(build);

		it('is left out, since no page requests it', () => {
			expect(files).toContain(ROOT_SHEET);
			expect(walked).not.toContain(ROOT_SHEET);
			expect(walked).toHaveLength(files.length - 1);
		});

		it('keeps the font it names, and every other stylesheet', () => {
			expect(walked).toContain(FONT);
			expect(walked).toContain('_app/immutable/assets/workout-sheet.css');
		});

		it('leaves the latin-ext fonts in the walk, where latinExtFontProblem looks for them', () => {
			const latinExt = '_app/immutable/assets/mona-sans-latin-ext-wght-normal.BqSk0Z3x.woff2';
			build.vite['src/routes/+layout.css']!.assets = [FONT, latinExt];
			const paths = shellFiles(build);
			expect(paths).not.toContain(ROOT_SHEET);
			expect(latinExtFontProblem('https://precache.invalid/', paths)).toBeUndefined();
		});
	});

	describe('what is cached on first use', () => {
		const VITALS = '_app/immutable/chunks/vitals.js';
		const PACKAGE = '_app/immutable/chunks/web-vitals.js';

		it('is left out where only a dynamic import reaches it, and so is what only it imports', () => {
			expect(files).not.toContain(VITALS);
			expect(files).not.toContain(PACKAGE);
			// What it imports statically stays: the shell imports it too.
			expect(files).toContain('_app/immutable/chunks/shared.js');
		});

		it('lists the real-user monitoring module', () => {
			expect(CACHED_ON_FIRST_USE).toContain('src/lib/client/vitals.ts');
		});

		it('leaves out zod and the workout schemas, which only the sync sheet’s Fix loads', () => {
			expect(CACHED_ON_FIRST_USE).toEqual(
				expect.arrayContaining([
					'src/lib/domain/validation.ts',
					'src/lib/domain/workout/schemas.ts'
				])
			);
			for (const chunk of ['validation', 'workout-schemas', 'zod-core', 'zod-util'])
				expect(files).not.toContain(`_app/immutable/chunks/${chunk}.js`);
			// The sheet itself stays: offline logging opens it.
			expect(files).toContain('_app/immutable/chunks/workout-sheet.js');
		});

		it('fails when precached code imports it statically', () => {
			const build = graph();
			build.vite['_shared.js']!.imports = ['src/lib/client/vitals.ts'];
			expect(() => shellFiles(build)).toThrow(
				'precache: src/lib/client/vitals.ts is listed in CACHED_ON_FIRST_USE but precached code imports it statically'
			);
		});

		it('fails when a server node lists it among its own files', () => {
			const build = graph();
			const nodeFiles = build.nodeFiles;
			build.nodeFiles = (i) => [...nodeFiles(i), ...(i === 1 ? [VITALS] : [])];
			expect(() => shellFiles(build)).toThrow('imports it statically');
		});

		it('fails when the build lacks a listed key, so a rename cannot quietly do nothing', () => {
			const build = graph();
			delete build.vite['src/lib/client/vitals.ts'];
			build.vite['nodes/2.js']!.dynamicImports = [];
			build.vite[`nodes/${leafOf('/workout')}.js`]!.dynamicImports = [];
			expect(() => shellFiles(build)).toThrow(
				'precache: the build has no chunk src/lib/client/vitals.ts, listed in CACHED_ON_FIRST_USE'
			);
		});
	});

	it("leaves out a tab's on-demand code and every other route's", () => {
		expect(files).not.toContain('_app/immutable/chunks/train-plates.js');
		expect(files).not.toContain(nodeChunk(OTHER_LEAF));
		expect(files).not.toContain('_app/immutable/chunks/design-only.js');
	});

	it('lists each file once, sorted', () => {
		expect(files).toEqual([...new Set(files)].sort());
		// 4 entry files, the shared chunk, 4 shell nodes, 9 pages, the sheet with 2 more, a stylesheet and its font.
		expect(files).toHaveLength(23);
	});

	it('fails when the build lacks a page it must keep offline', () => {
		const build = graph();
		build.routes = build.routes.filter((r) => r.id !== '/workout/run');
		expect(() => shellFiles(build)).toThrow('precache: the build has no page /workout/run');
	});
});

/** `src/routes/(app)/offline/+page.ts` → `/(app)/offline`. */
const routeId = (file: string) =>
	`/${path.posix.dirname(path.relative('src/routes', file).split(path.sep).join('/'))}`.replace(
		/\/\.$/,
		''
	);

describe('OFFLINE_PAGES', () => {
	it('is every prerendered page: the pages the service worker serves from the precache', () => {
		const prerendered = readdirSync('src/routes', { recursive: true, encoding: 'utf8' })
			// A page can be prerendered from its +page, +page.server or an enclosing +layout: a layout's
			// directory listed here fails the comparison, as it should.
			.filter((file) => /(^|[\\/])\+(page|layout)(\.server)?\.ts$/.test(file))
			.map((file) => path.join('src/routes', file))
			.filter((file) => /export const prerender = true;/.test(readFileSync(file, 'utf8')))
			.map(routeId);
		expect(prerendered.sort()).toEqual([...OFFLINE_PAGES].sort());
	});
});

describe('latinExtFontProblem', () => {
	const scope = 'https://precache.invalid/';
	const listed = [
		'_app/immutable/entry/start.js',
		'_app/immutable/assets/mona-sans-latin-wght-normal.C1x2y3.woff2',
		'offline'
	];

	it('finds nothing to report while the walk reaches a latin-ext font', () => {
		expect(
			latinExtFontProblem(scope, [
				...listed,
				'_app/immutable/assets/hubot-sans-latin-ext-wght-normal.D4e5f6.woff2'
			])
		).toBeUndefined();
	});

	it('says the walk no longer reaches a latin-ext font when none of its files is one', () => {
		expect(latinExtFontProblem(scope, listed)).toMatch(
			/^the precache walk no longer reaches a latin-ext font .*renamed, removed, or no longer reached/
		);
	});
});

describe('readBuildGraph', () => {
	it('fails when a server node has no imports export, rather than precaching none of its files', async () => {
		const out = mkdtempSync(path.join(tmpdir(), 'precache-scope-'));
		onTestFinished(() => rmSync(out, { recursive: true }));
		mkdirSync(path.join(out, 'client/.vite'), { recursive: true });
		mkdirSync(path.join(out, 'server/nodes'), { recursive: true });
		writeFileSync(path.join(out, 'client/.vite/manifest.json'), '{}');
		writeFileSync(
			path.join(out, 'server/manifest-full.js'),
			'export const manifest = { client: { imports: [], stylesheets: [] }, routes: [] };'
		);
		writeFileSync(
			path.join(out, 'server/nodes/0.js'),
			'export const stylesheets = [];\nexport const fonts = [];\n'
		);
		const build = await readBuildGraph(out);
		expect(() => build.nodeFiles(0)).toThrow('precache: server/nodes/0.js has no imports export');
	});

	describe('the root layout inline_styles', () => {
		/** A build whose node 0 is `source` (a root layout with a stylesheet and a font). */
		async function rootNode(source: string) {
			const out = mkdtempSync(path.join(tmpdir(), 'precache-scope-'));
			onTestFinished(() => rmSync(out, { recursive: true }));
			mkdirSync(path.join(out, 'client/.vite'), { recursive: true });
			mkdirSync(path.join(out, 'server/nodes'), { recursive: true });
			writeFileSync(path.join(out, 'client/.vite/manifest.json'), '{}');
			writeFileSync(
				path.join(out, 'server/manifest-full.js'),
				'export const manifest = { client: { imports: [], stylesheets: [] }, routes: [] };'
			);
			writeFileSync(path.join(out, 'server/nodes/0.js'), source);
			return readBuildGraph(out);
		}
		const node = (inline: string) =>
			[
				"export const component = async () => (await import('../entries/pages/_layout.svelte.js')).default;",
				'export const imports = [];',
				'export const stylesheets = ["_app/immutable/assets/Icon.A.css","_app/immutable/assets/0.B.css"];',
				'export const fonts = [];',
				inline
			].join('\n');

		it('is what the server node inlines, as written by SvelteKit', async () => {
			const build = await rootNode(
				node(
					'export const inline_styles = () => ({\n\t"_app/immutable/assets/Icon.A.css": stylesheet_0,\n\t"_app/immutable/assets/0.B.css": stylesheet_1\n});'
				)
			);
			expect(build.inlinedEverywhere).toEqual([
				'_app/immutable/assets/Icon.A.css',
				'_app/immutable/assets/0.B.css'
			]);
		});

		it('is empty when SvelteKit inlined nothing (it writes no export then)', async () => {
			expect((await rootNode(node(''))).inlinedEverywhere).toEqual([]);
		});

		it('fails when it inlines a file that is not one of its stylesheets', async () => {
			const build = await rootNode(
				node('export const inline_styles = () => ({\n\t"_app/immutable/assets/Other.css": s\n});')
			);
			expect(() => build.inlinedEverywhere).toThrow(
				'precache: server/nodes/0.js inlines _app/immutable/assets/Other.css, not among its stylesheets'
			);
		});

		it('fails when the export is in a form it cannot read, rather than precaching more or less quietly', async () => {
			const build = await rootNode(node('export const inline_styles = async () => styles;'));
			expect(() => build.inlinedEverywhere).toThrow(
				'inline_styles export in a form this cannot read'
			);
		});

		it('fails when node 0 is not the root layout', async () => {
			const build = await rootNode(node('').replace('_layout.svelte.js', 'page.svelte.js'));
			expect(() => build.inlinedEverywhere).toThrow('server/nodes/0.js is not the root layout');
		});
	});

	it('inlinedStyles names the node it fails on', () => {
		expect(() =>
			inlinedStyles(
				'export const inline_styles = () => ({\n"x.css": a\n});',
				[],
				'server/nodes/7.js'
			)
		).toThrow('precache: server/nodes/7.js inlines x.css');
	});
});
