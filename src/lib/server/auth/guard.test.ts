/**
 * The guard's redirects for a stale session cookie (docs/security.md, Recovery). A recovery
 * session that ran out on its own page goes to sign-in saying so (`?recovery=ended`); every other
 * stale cookie goes where it went before. The session lookup is mocked: this checks where the
 * guard sends the request, not the database.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('./sessions', () => ({ validateSessionToken: vi.fn(async () => null) }));

import { guardRequest } from './guard';

const ORIGIN = 'https://coach.example.test';

type GuardEvent = Parameters<typeof guardRequest>[0];

/**
 * A request as the hook sees it. `cookie` says whether the browser sent a session cookie; with one,
 * the lookup (mocked above) finds it stale.
 */
function event(path: string, routeId: string, { cookie = true, method = 'GET' } = {}): GuardEvent {
	const url = new URL(path, ORIGIN);
	const isApi = path.startsWith('/api/');
	const request = new Request(url, {
		method,
		headers: { origin: ORIGIN, accept: isApi ? 'application/json' : 'text/html' }
	});
	const cookies = {
		get: () => (cookie ? 'stale-token' : undefined),
		set: vi.fn(),
		serialize: (name: string, value: string) => `${name}=${value}`
	};
	return { url, request, cookies, locals: {}, route: { id: routeId } } as unknown as GuardEvent;
}

describe('the guard with a stale session cookie', () => {
	it('sends a recovery session that ran out on its page to sign-in, saying so, and clears the cookie', async () => {
		const response = await guardRequest(event('/recover/passkey', '/recover/passkey'));
		expect(response?.status).toBe(303);
		expect(response?.headers.get('location')).toBe('/?recovery=ended');
		expect(response?.headers.has('set-cookie')).toBe(true);
	});

	it('sends any other page with a stale cookie to sign-in with its own return path, as before', async () => {
		const response = await guardRequest(event('/today', '/(app)/today'));
		expect(response?.status).toBe(303);
		expect(response?.headers.get('location')).toBe('/?next=%2Ftoday');
	});

	it('answers an API call with a stale cookie 401 unauthenticated, as before', async () => {
		const response = await guardRequest(
			event('/api/auth/passkeys/options', '/api/auth/passkeys/options', { method: 'POST' })
		);
		expect(response?.status).toBe(401);
		expect(await response?.json()).toMatchObject({ error: 'unauthenticated' });
	});

	it('sends the recovery page without any cookie to plain sign-in, since its return path is refused', async () => {
		const response = await guardRequest(
			event('/recover/passkey', '/recover/passkey', { cookie: false })
		);
		expect(response?.status).toBe(303);
		expect(response?.headers.get('location')).toBe('/');
	});
});
