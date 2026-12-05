/**
 * The CDP virtual authenticator (WebAuthn domain) on its own, with no database and no test route,
 * so the deployed golden path (e2e/deployed/) can use it: e2e/webauthn.ts re-exports it beside the
 * helpers that read Postgres. It behaves like a platform passkey provider: CTAP2, internal
 * transport, resident keys and user verification (Face ID / Touch ID), with presence answered
 * automatically. Chromium only: WebKit has no virtual authenticator.
 */
import type { BrowserContext, CDPSession, Page } from '@playwright/test';

/** A passkey as the virtual authenticator holds it (base64 ids, PKCS#8 private key). */
export interface StoredPasskey {
	credentialId: string;
	isResidentCredential: boolean;
	rpId?: string;
	privateKey: string;
	userHandle?: string;
	signCount: number;
}

export interface VirtualAuthenticator {
	cdp: CDPSession;
	authenticatorId: string;
	/** Credentials currently stored in the authenticator (passkeys it holds). */
	credentials(): Promise<StoredPasskey[]>;
	/** Make the next ceremonies fail user verification (or succeed again). */
	setUserVerified(verified: boolean): Promise<void>;
	remove(): Promise<void>;
}

export async function addVirtualAuthenticator(
	page: Page,
	context: BrowserContext = page.context()
): Promise<VirtualAuthenticator> {
	const cdp = await context.newCDPSession(page);
	await cdp.send('WebAuthn.enable', { enableUI: false });
	const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
		options: {
			protocol: 'ctap2',
			transport: 'internal',
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true
		}
	});
	return {
		cdp,
		authenticatorId,
		async credentials() {
			const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
			return credentials;
		},
		async setUserVerified(isUserVerified: boolean) {
			await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified });
		},
		async remove() {
			await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
		}
	};
}
