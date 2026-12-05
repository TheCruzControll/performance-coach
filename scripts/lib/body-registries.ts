/**
 * The registries of bodies a page loads on demand: Profile's section editors (editors.ts) and each
 * onboarding step's own presentation (bodies.ts, which falls back to the editors). A body's CSS
 * must arrive with the body, never be linked into a page that can load it (the budgets' guard,
 * scripts/check-budgets.ts): SvelteKit links the CSS of every dynamic import the server build can
 * reach, so each registry is left out of the server build. The guard finds the bodies by reading
 * each registry's `import('….svelte')` specifiers, relative or through `#lib/`.
 */
import path from 'node:path';

/** Repo-relative paths of the registries, read by the budgets' guard. */
export const BODY_REGISTRIES = [
	'src/lib/ui/profile/editors.ts',
	'src/routes/onboarding/[[step]]/bodies.ts'
] as const;

/** A dynamic import of a Svelte component: `import('./X.svelte')` or `import('#lib/…/X.svelte')`. */
const BODY_IMPORT = /import\(\s*['"`]((?:\.{1,2}\/|#lib\/)[^'"`]+\.svelte)['"`]\s*\)/g;

/**
 * The Svelte components `source` (the registry at repo path `file`) imports dynamically, as repo
 * paths, which are the keys of Vite's client manifest. Static imports and modules that are not
 * components are not bodies.
 */
export function registryBodies(file: string, source: string): string[] {
	return [...source.matchAll(BODY_IMPORT)].map(([, spec]) =>
		spec!.startsWith('#lib/')
			? path.posix.join('src/lib', spec!.slice('#lib/'.length))
			: path.posix.join(path.posix.dirname(file), spec!)
	);
}
