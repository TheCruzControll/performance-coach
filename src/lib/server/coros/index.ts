/**
 * The COROS gateway this deployment uses, from its config (config.ts): live, mock, or none.
 */
import { corosConfig, type CorosConfig } from './config.ts';
import type { CorosGateway } from './gateway.ts';
import { createLiveGateway } from './live.ts';
import { createMockGateway } from './mock.ts';
import type { Env } from '../env.ts';

export { corosConfig, type CorosConfig } from './config.ts';
export { CorosAuthError, CorosError, type CorosGateway, type TokenSet } from './gateway.ts';
export { openToken, sealToken, TokenSealError } from './tokens.ts';

/** A usable COROS: the gateway and the key its tokens are sealed with. */
export type CorosRuntime = Extract<CorosConfig, { mode: 'live' | 'mock' }> & {
	gateway: CorosGateway;
};

/** Null when COROS is off or unavailable here (the config says why). */
export function corosRuntime(env: Env): CorosRuntime | null {
	const config = corosConfig(env);
	if (config.mode === 'live') return { ...config, gateway: createLiveGateway(config.mcpUrl) };
	if (config.mode === 'mock') return { ...config, gateway: createMockGateway() };
	return null;
}
