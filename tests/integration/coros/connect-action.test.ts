/** Exercise SvelteKit's redirect validation as well as the service. Only registration is stubbed. */
import { randomBytes } from 'node:crypto';
import { isRedirect } from '@sveltejs/kit';
import { afterEach, expect, it, vi } from 'vitest';
import { createCorosRepository } from '../../../src/lib/server/db';
import { resetEnvCache } from '../../../src/lib/server/env';
import { actions } from '../../../src/routes/(app)/profile/coros/+page.server';
import { withCommitted } from '../helpers';
import { makeOwner } from '../profile/fixtures';

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	resetEnvCache();
});

it.each(['https://mcpus.coros.com', 'https://regional.example.test'])(
	'redirects Connect to the configured authorization server at %s',
	async (origin) => {
		vi.stubEnv('COROS_MODE', 'live');
		vi.stubEnv('COROS_TOKEN_KEY', randomBytes(32).toString('base64'));
		vi.stubEnv('COROS_MCP_URL', origin + '/mcp');
		resetEnvCache();
		const register = vi.fn(async () => Response.json({ client_id: 'registered-client' }));
		vi.stubGlobal('fetch', register);
		await withCommitted(async (db) => {
			const ownerId = await makeOwner(db);
			const url = new URL('https://coach.example.test/profile/coros?/connect');
			const connect = actions.connect!;
			const event = { url, locals: { session: { kind: 'owner', ownerId } } } as Parameters<
				typeof connect
			>[0];
			const result: unknown = await Promise.resolve(connect(event)).catch(
				(error: unknown) => error
			);
			if (!isRedirect(result)) throw result;
			expect(result.status).toBe(303);
			expect(register).toHaveBeenCalledWith(
				origin + '/connect/register',
				expect.objectContaining({ method: 'POST' })
			);
			const target = new URL(result.location);
			expect(target.origin + target.pathname).toBe(origin + '/oauth2/authorize');
			expect(target.searchParams.get('client_id')).toBe('registered-client');
			expect(target.searchParams.get('redirect_uri')).toBe(url.origin + '/api/coros/callback');
			const pending = await createCorosRepository(db).takePending(ownerId, new Date());
			expect(target.searchParams.get('state')).toBe(pending?.state);
			expect(target.searchParams.get('code_challenge_method')).toBe('S256');
			expect(target.searchParams.has('code_verifier')).toBe(false);
		});
	}
);
