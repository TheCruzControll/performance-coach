/**
 * `pnpm budgets` shows where the precache's bytes go (scripts/lib/precache-breakdown.ts): the
 * largest files with their source modules, then the totals by kind.
 */
import { describe, expect, it } from 'vitest';
import {
	kindOf,
	MODULES_SHOWN,
	precacheBreakdown,
	type PrecachedFile
} from './precache-breakdown.ts';

const OUT = '.svelte-kit/output';
const KB = 1024;

const FILES: PrecachedFile[] = [
	{ pathname: '/offline', file: `${OUT}/prerendered/pages/offline.html`, bytes: 40 * KB },
	{
		pathname: '/_app/immutable/chunks/framework.js',
		file: `${OUT}/client/_app/immutable/chunks/framework.js`,
		bytes: 100 * KB
	},
	{
		pathname: '/_app/immutable/chunks/zod.js',
		file: `${OUT}/client/_app/immutable/chunks/zod.js`,
		bytes: 30 * KB
	},
	{
		pathname: '/_app/immutable/chunks/sheet.js',
		file: `${OUT}/client/_app/immutable/chunks/sheet.js`,
		bytes: 2 * KB
	},
	{
		pathname: '/_app/immutable/assets/mona-sans-latin-wght-normal.Pz49MTQZ.woff2',
		file: `${OUT}/client/_app/immutable/assets/mona-sans-latin-wght-normal.Pz49MTQZ.woff2`,
		bytes: 40_755
	},
	{
		pathname: '/_app/immutable/assets/0.css',
		file: `${OUT}/client/_app/immutable/assets/0.css`,
		bytes: 16 * KB
	},
	{ pathname: '/manifest.webmanifest', file: `${OUT}/client/manifest.webmanifest`, bytes: 512 }
];

const FRAMEWORK = Array.from({ length: MODULES_SHOWN + 2 }, (_, i) => `src/lib/boot/m${i}.ts`);
const MODULES = {
	'_app/immutable/chunks/framework.js': FRAMEWORK,
	'_app/immutable/chunks/zod.js': [],
	// A component's script and styles are two modules of one file.
	'_app/immutable/chunks/sheet.js': [
		'src/routes/workout/Sheet.svelte',
		'src/routes/workout/Sheet.svelte'
	]
};

describe('precacheBreakdown', () => {
	const lines = precacheBreakdown(FILES, MODULES, 3);

	it('lists the largest files first, with the src/ modules bundled into each', () => {
		expect(lines.slice(0, 7)).toEqual([
			'Largest precached files (3 of 7, decoded):',
			'',
			'| File | Decoded | Source modules |',
			'| --- | ---: | --- |',
			`| \`/_app/immutable/chunks/framework.js\` | 100.0 KB | ${FRAMEWORK.slice(0, MODULES_SHOWN)
				.map((m) => `\`${m}\``)
				.join(', ')} and 2 more |`,
			'| `/offline` | 40.0 KB | – |',
			'| `/_app/immutable/assets/mona-sans-latin-wght-normal.Pz49MTQZ.woff2` | 39.8 KB | – |'
		]);
	});

	it('says when a chunk holds no module of src/, and names each module of a small one once', () => {
		const all = precacheBreakdown(FILES, MODULES);
		expect(all).toContain('| `/_app/immutable/chunks/zod.js` | 30.0 KB | none from src/ |');
		expect(all).toContain(
			'| `/_app/immutable/chunks/sheet.js` | 2.0 KB | `src/routes/workout/Sheet.svelte` |'
		);
	});

	it('then totals every file by kind, each kind listed even with no file', () => {
		expect(lines.slice(7)).toEqual([
			'',
			'Precached by kind (decoded):',
			'',
			'| Kind | Files | Decoded |',
			'| --- | ---: | ---: |',
			'| HTML | 1 | 40.0 KB |',
			'| CSS | 1 | 16.0 KB |',
			'| JS | 3 | 132.0 KB |',
			'| fonts | 1 | 39.8 KB |',
			'| other | 1 | 0.5 KB |'
		]);
		expect(precacheBreakdown([], {}).slice(-5)).toEqual([
			'| HTML | 0 | 0.0 KB |',
			'| CSS | 0 | 0.0 KB |',
			'| JS | 0 | 0.0 KB |',
			'| fonts | 0 | 0.0 KB |',
			'| other | 0 | 0.0 KB |'
		]);
	});
});

describe('kindOf', () => {
	it('reads the build file, so a prerendered page is HTML and an icon sprite is other', () => {
		expect(kindOf(`${OUT}/prerendered/pages/workout/run.html`)).toBe('HTML');
		expect(kindOf('_app/immutable/assets/sprite.jfMKNl4w.svg')).toBe('other');
		expect(kindOf('_app/immutable/assets/hubot-sans-latin-wght-normal.4x4LLvEw.woff2')).toBe(
			'fonts'
		);
	});
});
