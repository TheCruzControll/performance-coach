/**
 * Everything the app asks of COROS, behind one interface (plan/coros-fitness-sync.md), as the
 * coach's LLM sits behind its provider: `live.ts` talks to COROS's OAuth server and MCP, and
 * `mock.ts` answers deterministically with no network, for development, tests and e2e.
 *
 * Errors are typed by what the caller does next. CorosAuthError means the tokens are no good
 * (reconnect); anything else is CorosError (try again later). Neither message ever holds a token.
 */

/** A token response, in our terms. `expiresAt` is computed from `expires_in` on receipt. */
export interface TokenSet {
	accessToken: string;
	refreshToken: string;
	expiresAt: Date;
}

export interface AuthorizeRequest {
	clientId: string;
	redirectUri: string;
	state: string;
	codeChallenge: string;
}

export interface CorosGateway {
	readonly kind: 'live' | 'mock';
	/** Register an OAuth client for `redirectUri` (dynamic registration); returns its id. */
	register(redirectUri: string): Promise<string>;
	/** Where to send the owner to sign in. */
	authorizeUrl(request: AuthorizeRequest): string;
	exchangeCode(input: {
		clientId: string;
		redirectUri: string;
		code: string;
		codeVerifier: string;
		now: Date;
	}): Promise<TokenSet>;
	refresh(input: { clientId: string; refreshToken: string; now: Date }): Promise<TokenSet>;
	/** Call an MCP tool; returns its text answer, decoded. */
	callTool(accessToken: string, name: string, args: Record<string, unknown>): Promise<string>;
}

/** The tokens are rejected: the owner has to connect COROS again. */
export class CorosAuthError extends Error {
	readonly code: string;
	constructor(code: string) {
		super(`COROS refused the sign-in: ${code}`);
		this.name = 'CorosAuthError';
		this.code = code;
	}
}

/** COROS could not answer now (network, 5xx, a tool error). Short code only. */
export class CorosError extends Error {
	readonly code: string;
	constructor(code: string, detail?: string) {
		super(detail ? `COROS failed: ${code} (${detail})` : `COROS failed: ${code}`);
		this.name = 'CorosError';
		this.code = code;
	}
}
