/**
 * Step-up re-authentication (docs/security.md): a session that has not used a passkey for
 * 5 minutes — a copied cookie, say — cannot add or remove passkeys, create recovery codes or
 * sign devices out until the owner confirms with one of their passkeys. The server refuses; the
 * Security screens (Security for a passkey, from its sheet, and Devices for a device) ask, then
 * retry the action. Chromium runs the real assertion (virtual authenticator); WebKit has none, so
 * there it proves the prompt.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { parse } from 'devalue';
import {
	captureScreen,
	gotoHydrated,
	ORIGIN,
	query,
	SAME_ORIGIN,
	signedOut,
	toastWith,
	trackConsoleErrors
} from './support';
import {
	addVirtualAuthenticator,
	ownerPasskey,
	signInAsOwner,
	skipUnlessChromium,
	toBase64Url
} from './webauthn';

async function audit(page: Page, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await page.waitForTimeout(250);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(
			violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
			`${label} (${theme})`
		).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

const passkeyStored = async (id: string) =>
	(await query('select 1 from passkey_credentials where id = $1', [id])).length === 1;

test('a stale session must confirm with a passkey before removing one, then it goes through', async ({
	page,
	context,
	browserName
}, testInfo) => {
	skipUnlessChromium(testInfo, browserName);
	const errors = trackConsoleErrors(page);
	const sessionId = await signInAsOwner(context, testInfo);
	const authenticator = await addVirtualAuthenticator(page);
	await page.goto('/profile/security');
	// Hydrated first: a tap on the server-rendered button before then does nothing.
	await page.waitForLoadState('networkidle');
	await page.getByTestId('add-passkey').click();
	await expect(toastWith(page, /Passkey added: /)).toBeVisible();
	// It asks for its name at once; closing that keeps the server's.
	const naming = page.getByTestId('rename-sheet');
	await expect(naming.getByRole('heading', { name: 'Name this passkey' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(naming).toBeHidden();
	const passkeyId = toBase64Url((await authenticator.credentials())[0]!.credentialId);
	const row = page.locator(`[data-passkey-id="${passkeyId}"]`);
	await expect(row).toBeVisible();

	// As if this cookie had been copied: its last passkey use is more than 5 minutes old.
	await query(
		`update auth_sessions set reauthenticated_at = now() - interval '6 minutes' where id = $1`,
		[sessionId]
	);

	// The server is the boundary, whatever the client does.
	const direct = await page.request.post('/profile/security?/remove', {
		headers: { origin: ORIGIN, accept: 'text/html' },
		form: { id: passkeyId }
	});
	expect(direct.status()).toBe(403);
	expect(await passkeyStored(passkeyId)).toBe(true);

	// The screen asks for a passkey over the sheet that was refused (Remove, from the passkey's own).
	await row.getByRole('button').click();
	await page.getByTestId('passkey-sheet').getByTestId('remove-passkey').click();
	const remove = page.getByTestId('remove-sheet');
	await remove.getByTestId('confirm-remove').click();
	const sheet = page.getByTestId('reauth-sheet');
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
	await expect(remove).toBeVisible();
	expect(await passkeyStored(passkeyId)).toBe(true);
	await captureScreen(page, testInfo, 'security-reauth');
	await audit(page, 'step-up prompt');

	// Face ID fails: a designed error, and nothing was removed.
	await authenticator.setUserVerified(false);
	await sheet.getByTestId('reauth-continue').click();
	await expect(sheet.getByTestId('reauth-error')).toContainText('Nothing was changed');
	await captureScreen(page, testInfo, 'security-reauth-error');
	await audit(page, 'step-up error');
	expect(await passkeyStored(passkeyId)).toBe(true);

	// Face ID works: the check passes and the removal goes through without another tap.
	await authenticator.setUserVerified(true);
	await sheet.getByTestId('reauth-continue').click();
	await expect(toastWith(page, 'Passkey removed')).toBeVisible();
	await expect(sheet).toBeHidden();
	await expect(toastWith(page, 'Nothing was changed')).toHaveCount(0);
	await expect(row).toHaveCount(0);
	await expect(remove).toBeHidden();
	// Its row has gone with it: the focus lands on Add a passkey.
	await expect(page.getByTestId('add-passkey')).toBeFocused();
	expect(await passkeyStored(passkeyId)).toBe(false);
	expect(
		await query(
			`select reauthenticated_at > now() - interval '1 minute' as fresh from auth_sessions where id = $1`,
			[sessionId]
		)
	).toEqual([{ fresh: true }]);
	// The refusals above are expected responses, not errors.
	expect(errors.filter((e) => !/\b40[13]\b/.test(e))).toEqual([]);
});

const sessionRevoked = (id: string) =>
	query<{ revoked_at: Date | null }>('select revoked_at from auth_sessions where id = $1', [id]);

test('a stale session must confirm with a passkey before signing a device out, over its sheet, then it goes through', async ({
	page,
	context,
	browser,
	browserName
}, testInfo) => {
	skipUnlessChromium(testInfo, browserName);
	const errors = trackConsoleErrors(page);
	// Another device of this test's own, signed in with a passkey ceremony, then this one.
	const other = await browser.newContext({ storageState: signedOut });
	try {
		const otherId = await signInAsOwner(other, testInfo);
		const thisId = await signInAsOwner(context, testInfo);
		// As if this cookie had been copied: its last passkey use is more than 5 minutes old.
		await query(
			`update auth_sessions set reauthenticated_at = now() - interval '6 minutes' where id = $1`,
			[thisId]
		);

		// The server is the boundary, whatever the client does.
		const direct = await page.request.post('/profile/security?/revoke', {
			headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
			form: { id: otherId }
		});
		expect(direct.status()).toBe(403);
		const refused = (await direct.json()) as { type: string; status: number; data: string };
		expect(refused).toMatchObject({ type: 'failure', status: 403 });
		expect(parse(refused.data)).toMatchObject({ action: 'revoke', code: 'reauth_required' });
		expect(await sessionRevoked(otherId)).toEqual([{ revoked_at: null }]);

		// This worker's owner passkey, for the check (after both sign-ins: its counter is current).
		await ownerPasskey(page, testInfo);
		await gotoHydrated(page, '/profile/security/devices');
		const row = page.locator(`[data-session-id="${otherId}"]`);
		await row.getByTestId('open-session').click();
		const device = page.getByTestId('device-sheet');
		await expect(device).toBeVisible();
		const signItOut = device.getByTestId('revoke-session');
		const sheet = page.getByTestId('reauth-sheet');

		// The check opens over the device's sheet; Cancel goes back to it, and nothing was changed.
		await signItOut.click();
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
		await expect(device).toBeVisible();
		await sheet.getByRole('button', { name: 'Cancel' }).click();
		await expect(sheet).toBeHidden();
		await expect(device).toBeVisible();
		await expect(toastWith(page, 'Nothing was changed')).toBeVisible();
		expect(await sessionRevoked(otherId)).toEqual([{ revoked_at: null }]);

		// With both open, Escape closes the check alone.
		await signItOut.click();
		await expect(sheet).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(device).toBeVisible();
		expect(await sessionRevoked(otherId)).toEqual([{ revoked_at: null }]);

		// The passkey works: the sign-out goes through without another tap, once.
		await signItOut.click();
		await expect(sheet).toBeVisible();
		await sheet.getByTestId('reauth-continue').click();
		await expect(toastWith(page, /Signed out /)).toBeVisible();
		await expect(sheet).toBeHidden();
		await expect(device).toBeHidden();
		await expect(row).toHaveCount(0);
		// Its row, the sheet's opener, has gone: the focus lands on the screen's title.
		await expect(page.getByRole('heading', { level: 1, name: 'Devices' })).toBeFocused();
		expect(
			await query(
				'select id, revoked_at is not null as revoked, revoked_reason from auth_sessions where id = any($1::uuid[])',
				[[otherId, thisId]]
			)
		).toEqual(
			expect.arrayContaining([
				{ id: otherId, revoked: true, revoked_reason: 'revoked' },
				{ id: thisId, revoked: false, revoked_reason: null }
			])
		);
		// One audit row for that device, from this session: the retry ran once.
		expect(
			await query(
				`select session_id from auth_events where type = 'session.revoked' and detail->>'revoked' = $1`,
				[otherId]
			)
		).toEqual([{ session_id: thisId }]);
		// The refusals above are expected responses, not errors.
		expect(errors.filter((e) => !/\b40[13]\b/.test(e))).toEqual([]);
	} finally {
		// Closed however the test ends: a failed run must not leave its other device signed in.
		await other.close();
	}
});

test('without a passkey check, signing out a device shows the prompt and changes nothing', async ({
	page,
	playwright,
	browserName
}, testInfo) => {
	testInfo.skip(
		browserName !== 'webkit',
		'Chromium completes the passkey check above; WebKit has no virtual authenticator, so it proves the prompt'
	);
	// WebKit's session came from the test-only route: it has never used a passkey. Another
	// device to sign out, minted the same way for this test alone.
	const api = await playwright.request.newContext({
		baseURL: ORIGIN,
		extraHTTPHeaders: SAME_ORIGIN
	});
	const { sessionId } = (await (await api.post('/api/test-support/session')).json()) as {
		sessionId: string;
	};
	await api.dispose();

	await page.goto('/profile/security/devices');
	// Hydrated first: before then the row opens no sheet.
	await page.waitForLoadState('networkidle');
	const row = page.locator(`[data-session-id="${sessionId}"]`);
	await row.getByTestId('open-session').click();
	const device = page.getByTestId('device-sheet');
	await device.getByTestId('revoke-session').click();
	// The check opens over the device's sheet.
	const sheet = page.getByTestId('reauth-sheet');
	await expect(sheet).toBeVisible();
	await expect(sheet.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
	await expect(sheet).toContainText(
		'Changes to passkeys, codes and devices need one of your passkeys. I won’t ask again for 5 minutes.'
	);
	await expect(sheet.getByTestId('reauth-continue')).toBeVisible();
	await captureScreen(page, testInfo, 'security-reauth');
	await audit(page, 'step-up prompt');

	await sheet.getByRole('button', { name: 'Cancel' }).click();
	await expect(sheet).toBeHidden();
	await expect(toastWith(page, 'Nothing was changed')).toBeVisible();
	await expect(device).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(device).toBeHidden();
	await expect(row).toBeVisible();
	expect(await query('select revoked_at from auth_sessions where id = $1', [sessionId])).toEqual([
		{ revoked_at: null }
	]);
});
