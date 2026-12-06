/**
 * Where the service worker's install download goes, printed by `pnpm budgets` under the precache
 * totals (scripts/check-budgets.ts): the largest precached files, each with the src/ modules bundled
 * into it, then the files and bytes of each kind. A change that takes the precache over its budget
 * shows there which files it grew or added.
 */
import path from 'node:path';

/** One file of the precache list, as measured. */
export interface PrecachedFile {
	/** As the worker requests it: `/_app/immutable/chunks/a.js`, `/offline`. */
	pathname: string;
	/** The build file it is read from: a prerendered page's ends in `.html`. */
	file: string;
	/** Its size decoded (before HTTP compression). */
	bytes: number;
}

export const KINDS = ['HTML', 'CSS', 'JS', 'fonts', 'other'] as const;
export type PrecacheKind = (typeof KINDS)[number];

const KIND_OF: Record<string, PrecacheKind> = {
	'.html': 'HTML',
	'.css': 'CSS',
	'.js': 'JS',
	'.woff2': 'fonts',
	'.woff': 'fonts'
};

/** A file's kind, by the extension of the build file it is read from. */
export const kindOf = (file: string): PrecacheKind => KIND_OF[path.extname(file)] ?? 'other';

/** Source modules named per file; the rest are counted. */
export const MODULES_SHOWN = 5;

const fmt = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Markdown lines: the `top` largest files by decoded size with their source modules (`modules` is
 * `.vite/chunk-modules.json`: each chunk's src/ modules, keyed by its file without the leading
 * slash; a stylesheet, font or page has none), then each kind's files and decoded size.
 */
export function precacheBreakdown(
	files: readonly PrecachedFile[],
	modules: Readonly<Record<string, readonly string[]>>,
	top = 25
): string[] {
	const largest = [...files]
		.sort((a, b) => b.bytes - a.bytes || a.pathname.localeCompare(b.pathname))
		.slice(0, top);
	const sources = (pathname: string) => {
		if (!modules[pathname.slice(1)]) return '–';
		// A component is listed once for its script and once for its styles.
		const list = [...new Set(modules[pathname.slice(1)])];
		if (!list.length) return 'none from src/';
		const named = list.slice(0, MODULES_SHOWN).map((m) => `\`${m}\``);
		const more = list.length - named.length;
		return more ? `${named.join(', ')} and ${more} more` : named.join(', ');
	};
	const kinds = KINDS.map((kind) => {
		const of = files.filter((f) => kindOf(f.file) === kind);
		return `| ${kind} | ${of.length} | ${fmt(of.reduce((n, f) => n + f.bytes, 0))} |`;
	});
	return [
		`Largest precached files (${largest.length} of ${files.length}, decoded):`,
		'',
		'| File | Decoded | Source modules |',
		'| --- | ---: | --- |',
		...largest.map((f) => `| \`${f.pathname}\` | ${fmt(f.bytes)} | ${sources(f.pathname)} |`),
		'',
		'Precached by kind (decoded):',
		'',
		'| Kind | Files | Decoded |',
		'| --- | ---: | ---: |',
		...kinds
	];
}
