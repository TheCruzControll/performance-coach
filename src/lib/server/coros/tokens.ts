/**
 * COROS tokens at rest (plan/coros-fitness-sync.md): AES-256-GCM under COROS_TOKEN_KEY, through
 * the backup key's cipher (backup/key.ts), so there is one key parser and one cipher.
 *
 * A sealed token is `v1.<key id>.<iv>.<ciphertext>.<tag>`, base64url parts. The AAD binds the
 * format, the key id and the column it is stored in, so an access token's ciphertext cannot be
 * moved into the refresh column and opened there. Opening with another key fails before any
 * decryption.
 */
import { randomBytes } from 'node:crypto';
import type { BackupKey } from '../backup/key.ts';

/** The column a token is sealed for. */
export type TokenSlot = 'access' | 'refresh';

const VERSION = 'v1';
const IV_BYTES = 12;

export class TokenSealError extends Error {
	readonly code: 'malformed' | 'wrong_key' | 'tampered';
	constructor(code: TokenSealError['code']) {
		super(`A sealed COROS token could not be opened: ${code}`);
		this.name = 'TokenSealError';
		this.code = code;
	}
}

const aad = (key: BackupKey, slot: TokenSlot) =>
	Buffer.from(`coros-token/${VERSION}/${key.id}/${slot}`, 'utf8');

export function sealToken(key: BackupKey, slot: TokenSlot, token: string): string {
	const iv = randomBytes(IV_BYTES);
	const cipher = key.cipher(iv);
	cipher.setAAD(aad(key, slot));
	const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
	const parts = [iv, body, cipher.getAuthTag()].map((b) => b.toString('base64url'));
	return [VERSION, key.id, ...parts].join('.');
}

export function openToken(key: BackupKey, slot: TokenSlot, sealed: string): string {
	const [version, keyId, iv, body, tag, ...rest] = sealed.split('.');
	if (version !== VERSION || !keyId || !iv || body === undefined || !tag || rest.length > 0) {
		throw new TokenSealError('malformed');
	}
	if (keyId !== key.id) throw new TokenSealError('wrong_key');
	const decipher = key.decipher(Buffer.from(iv, 'base64url'));
	decipher.setAAD(aad(key, slot));
	decipher.setAuthTag(Buffer.from(tag, 'base64url'));
	try {
		return Buffer.concat([
			decipher.update(Buffer.from(body, 'base64url')),
			decipher.final()
		]).toString('utf8');
	} catch {
		throw new TokenSealError('tampered');
	}
}
