/**
 * What COROS runs on in this deployment (plan/coros-fitness-sync.md), read from the env once per
 * call. Like backups, a missing or malformed value never stops the server: live COROS is
 * reported unavailable instead, naming the variable, never its value.
 */
import { createHash } from 'node:crypto';
import { BackupKey, parseBackupKey } from '../backup/key.ts';
import type { Env } from '../env.ts';

export const DEFAULT_MCP_URL = 'https://mcpus.coros.com/mcp';

export type CorosConfig =
	| { mode: 'off' }
	| { mode: 'mock'; mcpUrl: string; key: BackupKey }
	| { mode: 'live'; mcpUrl: string; key: BackupKey }
	/** Live was asked for but cannot run; `problem` names the variable. */
	| { mode: 'unavailable'; problem: string };

/** Seals the mock's tokens, which are fixed strings anyway. Never a live token's key. */
const MOCK_KEY = new BackupKey(
	createHash('sha256').update('performance-coach/coros-mock').digest()
);

type CorosEnv = Pick<Env, 'COROS_MODE' | 'COROS_TOKEN_KEY' | 'COROS_MCP_URL' | 'appEnv'>;

export function corosConfig(env: CorosEnv): CorosConfig {
	const mode = env.COROS_MODE ?? (env.appEnv === 'production' ? 'live' : 'mock');
	if (mode === 'off') return { mode };
	const mcpUrl = env.COROS_MCP_URL ?? DEFAULT_MCP_URL;
	if (!URL.canParse(mcpUrl) || new URL(mcpUrl).protocol !== 'https:') {
		return { mode: 'unavailable', problem: 'COROS_MCP_URL is not an https URL' };
	}
	if (mode === 'mock') return { mode, mcpUrl, key: MOCK_KEY };
	if (!env.COROS_TOKEN_KEY) return { mode: 'unavailable', problem: 'COROS_TOKEN_KEY is unset' };
	try {
		return { mode, mcpUrl, key: parseBackupKey(env.COROS_TOKEN_KEY, 'COROS_TOKEN_KEY') };
	} catch (error) {
		return { mode: 'unavailable', problem: (error as Error).message };
	}
}
