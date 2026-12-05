/**
 * The deployed golden path (e2e/deployed/) runs against deployments, where the e2e database and the
 * test-only routes do not exist (docs/testing.md, "Deployed runs"). None of its files may load
 * Postgres or an ORM, the e2e helpers built on them (e2e/support.ts, e2e/time-travel.ts), or any
 * server module (src/lib/server/, its test-support helpers among them), directly or through what
 * they import; and none may name a test-only route. The walk is scripts/import-graph.ts.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { chains, filesUnder, type ImportEdge, ROOT as root } from './import-graph.ts';

const at = (file: string) => path.join(root, file);
const files = filesUnder(at('e2e/deployed'), (file) => file.endsWith('.ts'));

/** What a browser-only spec has no business loading. */
const offLimits = ({ specifier, file }: ImportEdge) =>
	/^(pg|postgres|drizzle-orm)(\/|$)/.test(specifier) ||
	file === at('e2e/support.ts') ||
	file === at('e2e/time-travel.ts') ||
	(file?.startsWith(at('src/lib/server/')) ?? false);

describe('e2e/deployed/', () => {
	it('holds the golden path and its support', () => {
		expect(files.map((file) => path.relative(root, file))).toEqual([
			'e2e/deployed/journey.deployed.ts',
			'e2e/deployed/support.ts'
		]);
	});

	it('loads no database, no Postgres-backed helper and no server module at runtime', () => {
		const walk = chains(files, offLimits);
		expect(walk.chains).toEqual([]);
		// The walk really follows the support into the authenticator it re-exports.
		expect(walk.visited).toContain('e2e/virtual-authenticator.ts');
	});

	it('names no test-only route', () => {
		for (const file of files) {
			expect(readFileSync(file, 'utf8'), path.relative(root, file)).not.toMatch(/test-support/);
		}
	});

	it('is watched where it matters: e2e/webauthn.ts, beside the authenticator, reaches Postgres', () => {
		expect(chains([at('e2e/webauthn.ts')], offLimits).chains).toContain(
			'e2e/webauthn.ts → e2e/support.ts'
		);
	});
});
