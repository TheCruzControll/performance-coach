/**
 * The live COROS gateway: OAuth 2.0 with dynamic registration and PKCE against the MCP's origin,
 * and the MCP over plain JSON-RPC POSTs. What scripts/coros-capture.ts found (2026-12): the MCP is
 * stateless (no session header), answers `application/json`, and puts each tool's text in
 * `content[0].text` as a JSON string literal, so it is decoded twice.
 */
import { z } from 'zod';
import {
	CorosAuthError,
	CorosError,
	type AuthorizeRequest,
	type CorosGateway,
	type TokenSet
} from './gateway.ts';

const PROTOCOL = '2025-06-18';
const SCOPE = 'openid mcp.tools offline_access';
const TIMEOUT_MS = 20_000;

const tokenResponse = z.object({
	access_token: z.string().min(1),
	refresh_token: z.string().min(1),
	expires_in: z.number().positive()
});
const registerResponse = z.object({ client_id: z.string().min(1) });
const rpcResponse = z.object({
	result: z
		.object({
			content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
			isError: z.boolean().optional()
		})
		.optional(),
	error: z.object({ code: z.number(), message: z.string() }).optional()
});

type Fetch = typeof fetch;

/** A tool's text: a JSON string literal when COROS double-encodes it, else the text itself. */
export function decodeToolText(text: string): string {
	if (!text.startsWith('"')) return text;
	try {
		const decoded: unknown = JSON.parse(text);
		return typeof decoded === 'string' ? decoded : text;
	} catch {
		return text;
	}
}

export function createLiveGateway(mcpUrl: string, fetchImpl: Fetch = fetch): CorosGateway {
	const origin = new URL(mcpUrl).origin;
	let rpcId = 0;

	async function post(url: string, init: RequestInit): Promise<Response> {
		try {
			return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
		} catch {
			throw new CorosError('network');
		}
	}

	async function tokens(body: Record<string, string>, now: Date): Promise<TokenSet> {
		const res = await post(`${origin}/oauth2/token`, {
			method: 'POST',
			headers: { 'content-type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ ...body, resource: origin })
		});
		const json: unknown = await res.json().catch(() => null);
		if (res.status === 400 || res.status === 401) {
			const error = z.object({ error: z.string() }).safeParse(json);
			throw new CorosAuthError(error.success ? error.data.error.slice(0, 40) : 'token_refused');
		}
		if (!res.ok) throw new CorosError('token_http', String(res.status));
		const parsed = tokenResponse.safeParse(json);
		if (!parsed.success) throw new CorosError('token_shape');
		return {
			accessToken: parsed.data.access_token,
			refreshToken: parsed.data.refresh_token,
			expiresAt: new Date(now.getTime() + parsed.data.expires_in * 1000)
		};
	}

	return {
		kind: 'live',

		async register(redirectUri) {
			const res = await post(`${origin}/connect/register`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					client_name: 'Performance Coach',
					redirect_uris: [redirectUri],
					grant_types: ['authorization_code', 'refresh_token'],
					response_types: ['code'],
					token_endpoint_auth_method: 'none',
					scope: SCOPE
				})
			});
			if (!res.ok) throw new CorosError('register_http', String(res.status));
			const parsed = registerResponse.safeParse(await res.json().catch(() => null));
			if (!parsed.success) throw new CorosError('register_shape');
			return parsed.data.client_id;
		},

		authorizeUrl({ clientId, redirectUri, state, codeChallenge }: AuthorizeRequest) {
			const url = new URL(`${origin}/oauth2/authorize`);
			url.search = new URLSearchParams({
				response_type: 'code',
				client_id: clientId,
				redirect_uri: redirectUri,
				scope: SCOPE,
				state,
				code_challenge: codeChallenge,
				code_challenge_method: 'S256',
				resource: origin
			}).toString();
			return url.toString();
		},

		exchangeCode({ clientId, redirectUri, code, codeVerifier, now }) {
			return tokens(
				{
					grant_type: 'authorization_code',
					code,
					redirect_uri: redirectUri,
					client_id: clientId,
					code_verifier: codeVerifier
				},
				now
			);
		},

		refresh({ clientId, refreshToken, now }) {
			return tokens(
				{ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId },
				now
			);
		},

		async callTool(accessToken, name, args) {
			const res = await post(mcpUrl, {
				method: 'POST',
				headers: {
					authorization: `Bearer ${accessToken}`,
					'content-type': 'application/json',
					accept: 'application/json, text/event-stream',
					'mcp-protocol-version': PROTOCOL
				},
				body: JSON.stringify({
					jsonrpc: '2.0',
					id: ++rpcId,
					method: 'tools/call',
					params: { name, arguments: args }
				})
			});
			if (res.status === 401 || res.status === 403) throw new CorosAuthError('unauthorized');
			if (!res.ok) throw new CorosError('mcp_http', String(res.status));
			const parsed = rpcResponse.safeParse(await res.json().catch(() => null));
			if (!parsed.success) throw new CorosError('mcp_shape');
			const { result, error } = parsed.data;
			if (error || !result || result.isError) throw new CorosError('tool_failed', name);
			const text = result.content.find((c) => c.type === 'text')?.text;
			if (text === undefined) throw new CorosError('tool_empty', name);
			return decodeToolText(text);
		}
	};
}
