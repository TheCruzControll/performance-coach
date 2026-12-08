import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BackupKey } from '../backup/key.ts';
import { corosConfig, DEFAULT_MCP_URL } from './config.ts';
import { openToken, sealToken, TokenSealError } from './tokens.ts';

const key = new BackupKey(randomBytes(32));
const other = new BackupKey(randomBytes(32));

const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (error) {
		return error instanceof TokenSealError ? error.code : 'other';
	}
	return 'opened';
};

describe('COROS token sealing', () => {
	it('opens what it sealed, and never stores the token in clear', () => {
		const sealed = sealToken(key, 'refresh', 'rt-secret-value');
		expect(sealed).not.toContain('rt-secret-value');
		expect(openToken(key, 'refresh', sealed)).toBe('rt-secret-value');
	});

	it('uses a fresh IV each time', () => {
		expect(sealToken(key, 'access', 'a')).not.toBe(sealToken(key, 'access', 'a'));
	});

	it('refuses another key, another slot, a changed byte and junk', () => {
		const sealed = sealToken(key, 'access', 'at-value');
		expect(code(() => openToken(other, 'access', sealed))).toBe('wrong_key');
		expect(code(() => openToken(key, 'refresh', sealed))).toBe('tampered');
		const parts = sealed.split('.');
		parts[3] = Buffer.from('xx-value').toString('base64url');
		expect(code(() => openToken(key, 'access', parts.join('.')))).toBe('tampered');
		expect(code(() => openToken(key, 'access', 'not sealed'))).toBe('malformed');
	});
});

describe('corosConfig', () => {
	const base = { COROS_MODE: undefined, COROS_TOKEN_KEY: undefined, COROS_MCP_URL: undefined };

	it('is mock outside production and live in it', () => {
		expect(corosConfig({ ...base, appEnv: 'development' })).toMatchObject({
			mode: 'mock',
			mcpUrl: DEFAULT_MCP_URL
		});
		expect(corosConfig({ ...base, appEnv: 'production' })).toEqual({
			mode: 'unavailable',
			problem: 'COROS_TOKEN_KEY is unset'
		});
	});

	it('names a bad key without echoing it', () => {
		const config = corosConfig({
			...base,
			appEnv: 'production',
			COROS_TOKEN_KEY: 'hunter2-not-a-key'
		});
		expect(config.mode).toBe('unavailable');
		expect(JSON.stringify(config)).not.toContain('hunter2');
	});

	it('goes live with a key, and off when asked', () => {
		const COROS_TOKEN_KEY = randomBytes(32).toString('base64');
		expect(corosConfig({ ...base, appEnv: 'production', COROS_TOKEN_KEY }).mode).toBe('live');
		expect(corosConfig({ ...base, appEnv: 'production', COROS_MODE: 'off' })).toEqual({
			mode: 'off'
		});
	});

	it('refuses a non-https endpoint', () => {
		expect(
			corosConfig({ ...base, appEnv: 'development', COROS_MCP_URL: 'http://evil.test/mcp' }).mode
		).toBe('unavailable');
	});
});
