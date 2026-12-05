/**
 * Making new recovery codes (Security → Recovery codes) needs a recent passkey check (docs/security.md,
 * step-up), and it replaces every code the owner has: an account-wide change that every other
 * session's recovery depends on, so it runs last and alone (project `exclusive`, like
 * sessions.exclusive.e2e.ts). A stale session is refused by the server, then asked to confirm over
 * the sheet it asked from; the refusal changes nothing, and the confirmation replaces the set once.
 * Chromium runs the real assertion (virtual authenticator); the codes are checked in Postgres.
 */
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import {
	captureScreen,
	gotoHydrated,
	ORIGIN,
	query,
	toastWith,
	trackConsoleErrors
} from './support';
import { ownerPasskey, signInAsOwner, skipUnlessChromium } from './webauthn';

/** The owner's codes as Postgres keeps them: a hash each, never the code. */
const storedCodes = () =>
	query<{ id: number; code_hash: string; used_at: Date | null }>(
		'select id, code_hash, used_at from recovery_codes order by id'
	);

/** How a code is hashed by the server (src/lib/server/auth/recovery-codes.ts, normalised first). */
const hashOf = (code: string) =>
	createHash('sha256')
		.update(`recovery:${code.replace(/-/g, '')}`, 'utf8')
		.digest('hex');

/** The audit rows of that kind for this session: one per set made. */
const regenerations = (sessionId: string) =>
	query<{ session_id: string }>(
		`select session_id from auth_events where type = 'recovery.regenerated' and session_id = $1`,
		[sessionId]
	);

test('a stale session must confirm with a passkey before making new codes, then the set is replaced once', async ({
	page,
	context,
	browserName
}, testInfo) => {
	skipUnlessChromium(testInfo, browserName);
	const errors = trackConsoleErrors(page);
	const sessionId = await signInAsOwner(context, testInfo);
	const before = await storedCodes();
	expect(before).toHaveLength(10);

	// As if this cookie had been copied: its last passkey use is more than 5 minutes old.
	await query(
		`update auth_sessions set reauthenticated_at = now() - interval '6 minutes' where id = $1`,
		[sessionId]
	);

	// The server is the boundary, whatever the client does: refused, and nothing changes.
	const direct = await page.request.post('/profile/security?/regenerate', {
		headers: { origin: ORIGIN, accept: 'text/html' },
		form: {}
	});
	expect(direct.status()).toBe(403);
	expect(await storedCodes()).toEqual(before);
	expect(await regenerations(sessionId)).toEqual([]);

	// The screen asks over the sheet that was refused: the check opens over "Make new codes?".
	await ownerPasskey(page, testInfo);
	await gotoHydrated(page, '/profile/security/codes');
	await page.getByTestId('regenerate-codes').click();
	const make = page.getByTestId('regenerate-sheet');
	await expect(make).toBeVisible();
	await page.getByTestId('confirm-regenerate').click();
	const check = page.getByTestId('reauth-sheet');
	await expect(check).toBeVisible();
	await expect(check.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
	await expect(make).toBeVisible();
	await captureScreen(page, testInfo, 'security-codes-reauth');

	// Cancel goes back to the sheet that asked: nothing was made, and the old set still stands.
	await check.getByRole('button', { name: 'Cancel' }).click();
	await expect(check).toBeHidden();
	await expect(make).toBeVisible();
	await expect(toastWith(page, 'Nothing was changed')).toBeVisible();
	expect(await storedCodes()).toEqual(before);
	expect(await regenerations(sessionId)).toEqual([]);

	// Asked again and confirmed: the passkey check passes, and the set is made without another tap.
	await page.getByTestId('confirm-regenerate').click();
	await expect(check).toBeVisible();
	const made = page.waitForResponse(
		(r) => r.request().method() === 'POST' && r.url().includes('?/regenerate') && r.status() === 200
	);
	await check.getByTestId('reauth-continue').click();
	// The answer that carries the codes is never stored by a cache.
	expect((await made).headers()['cache-control']).toContain('no-store');
	const fresh = page.getByTestId('new-codes');
	await expect(fresh).toBeVisible();
	await expect(check).toBeHidden();
	await expect(make).toBeHidden();
	const shown = await fresh.getByTestId('recovery-code').locator('.value').allTextContents();
	expect(shown).toHaveLength(10);

	// The set is replaced: none of the old hashes is left, the new ones are unused, and the codes
	// on screen are exactly the ones stored.
	const after = await storedCodes();
	expect(after).toHaveLength(10);
	const old = new Set(before.map((row) => row.code_hash));
	expect(after.some((row) => old.has(row.code_hash))).toBe(false);
	expect(after.every((row) => row.used_at === null)).toBe(true);
	const stored = new Set(after.map((row) => row.code_hash));
	for (const code of shown) expect(stored.has(hashOf(code)), code).toBe(true);

	// One audit row for that set, from this session: the retry ran once, the refusal left none.
	expect(await regenerations(sessionId)).toEqual([{ session_id: sessionId }]);

	// "I've saved them": the codes leave, and the count takes the focus.
	await fresh.getByTestId('codes-done').click();
	await expect(page.getByTestId('codes-remaining')).toBeFocused();

	// Backing out after the request has gone still shows the set it made: the old codes are void
	// either way, so the owner must see the new ones.
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/profile/security?/regenerate', async (route) => {
		await held;
		await route.continue();
	});
	await page.getByTestId('regenerate-codes').click();
	await page.getByTestId('confirm-regenerate').click();
	await page.keyboard.press('Escape');
	await expect(make).toBeHidden();
	release();
	await expect(fresh).toBeVisible();
	const second = await fresh.getByTestId('recovery-code').locator('.value').allTextContents();
	expect(second).toHaveLength(10);
	const last = new Set((await storedCodes()).map((row) => row.code_hash));
	for (const code of second) expect(last.has(hashOf(code)), code).toBe(true);
	await page.unroute('**/profile/security?/regenerate');

	// The refusals above are expected responses, not errors.
	expect(errors.filter((e) => !/\b40[13]\b/.test(e))).toEqual([]);
});
