/**
 * Offline at /offline, as the server renders it (the prerendered page): Today's title and the one
 * quiet line, with the saved sessions left to the browser. The server build must not reach
 * OfflineToday.svelte, or SvelteKit inlines its five stylesheets into the page (6 KB) and the
 * precache holds them a second time (docs/performance.md). The render never loads the module
 * either way, so the guard is read from the source: the one import() of it sits in the false
 * branch of `import.meta.env.SSR ?`, which the server build drops.
 */
import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import ErrorView from './ErrorView.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('http://app/offline') } }));
vi.mock('$app/navigation', () => ({
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	onNavigate: vi.fn()
}));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path.replace('/(app)', '') }));

describe('ErrorView offline at /offline, server-rendered', () => {
	const body = render(ErrorView, {
		props: { kind: 'offline', inShell: true, screen: 'Today' }
	}).body;

	it('renders the title and the quiet line, with no saved-session markup', () => {
		expect(body).toContain('data-testid="offline-state"');
		expect(body).toMatch(/class="error-view in-shell today[ "]/);
		expect(body).not.toContain('offline-today');
		expect(body).not.toContain('Start workout');
	});
});

describe('ErrorView.svelte', () => {
	const source = readFileSync('src/routes/ErrorView.svelte', 'utf8');

	it('imports OfflineToday.svelte only through import(), behind import.meta.env.SSR', () => {
		const mentions = source.match(/['"]\.\/OfflineToday\.svelte['"]/g) ?? [];
		expect(mentions).toHaveLength(1);
		expect(source).toMatch(
			/import\.meta\.env\.SSR\s*\?\s*new Promise<never>\(\(\) => \{\}\)\s*:\s*import\('\.\/OfflineToday\.svelte'\)/
		);
		expect(source).not.toMatch(/import\s+[^'"]*from\s+['"]\.\/OfflineToday\.svelte['"]/);
	});
});
