/**
 * Actions with account-wide effects, run last and alone (project `exclusive`): signing out every
 * other session would end the sessions parallel specs use, and the last-passkey rule needs the
 * account down to one passkey. Real WebAuthn ceremonies (Chromium virtual authenticator); each
 * test signs in for itself, so its session is fresh and needs no step-up prompt.
 */
import { expect, test, type Browser, type TestInfo } from '@playwright/test';
import { captureScreen, gotoHydrated, ORIGIN, query, toastWith } from './support';
import { chromiumOnly, signInAsOwner } from './webauthn';

test.skip(...chromiumOnly);

/** Another device, signed in with a passkey ceremony of its own. */
async function otherDevice(browser: Browser, testInfo: TestInfo) {
	const context = await browser.newContext();
	const sessionId = await signInAsOwner(context, testInfo);
	return { context, page: await context.newPage(), sessionId };
}

test('sign out everywhere else ends every other session, not this one', async ({
	page,
	context,
	browser
}, testInfo) => {
	const phone = await otherDevice(browser, testInfo);
	const laptop = await otherDevice(browser, testInfo);

	await signInAsOwner(context, testInfo);
	// Hydrated first: the red row submits its form only once the page has started.
	await gotoHydrated(page, '/profile/security/devices');
	const rows = page.getByTestId('session-row');
	expect(await rows.count()).toBeGreaterThanOrEqual(3);
	await expect(page.getByTestId('revoke-others')).toHaveText(
		`Sign out the ${(await rows.count()) - 1} other devices`
	);
	await page.getByTestId('revoke-others').click();
	await expect(toastWith(page, /Signed out \d+ other devices?/)).toBeVisible();
	await expect(rows).toHaveCount(1);
	await expect(rows.first()).toHaveAttribute('data-current', 'true');
	await expect(page.getByTestId('revoke-others')).toHaveCount(0);
	await captureScreen(page, testInfo, 'security-signed-out-elsewhere');

	for (const device of [phone, laptop]) {
		// No authenticator on this page (signInAsOwner signed in on a page of its own), so nothing
		// can sign it straight back in.
		await device.page.goto('/today');
		await expect(device.page).toHaveURL(/\/\?next=%2Ftoday$/);
		await expect(device.page.getByTestId('signin-screen')).toBeVisible();
		expect(
			await query('select revoked_reason from auth_sessions where id = $1', [device.sessionId])
		).toEqual([{ revoked_reason: 'signed_out_elsewhere' }]);
		await device.context.close();
	}
	await page.goto('/today');
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
});

test('the last passkey can never be removed', async ({ page, context }, testInfo) => {
	await signInAsOwner(context, testInfo);
	// Hydrated first: a passkey's row opens its sheet only once the page has started.
	await gotoHydrated(page, '/profile/security');
	const rows = page.getByTestId('passkey-row');
	const sheet = page.getByTestId('passkey-sheet');
	// Remove passkeys until one is left (other specs added several), each from its own sheet.
	while ((await rows.count()) > 1) {
		const before = await rows.count();
		await rows.last().getByRole('button').click();
		await sheet.getByTestId('remove-passkey').click();
		await page.getByTestId('remove-sheet').getByTestId('confirm-remove').click();
		await expect(rows).toHaveCount(before - 1);
	}
	// The only passkey's sheet has no Remove, and says why.
	await rows.first().getByRole('button').click();
	await expect(sheet).toBeVisible();
	await expect(sheet.getByTestId('rename-passkey')).toBeVisible();
	await expect(sheet.getByTestId('remove-passkey')).toHaveCount(0);
	await expect(sheet.getByTestId('only-passkey')).toContainText(
		'Your only passkey can’t be removed.'
	);
	await captureScreen(page, testInfo, 'security-single-passkey');

	// The server refuses too, whatever the client does.
	const [remaining] = await query<{ id: string }>('select id from passkey_credentials');
	const res = await page.request.post('/profile/security?/remove', {
		headers: { origin: ORIGIN, accept: 'text/html' },
		form: { id: remaining!.id }
	});
	expect(res.status()).toBe(409);
	expect(await query('select count(*)::int as n from passkey_credentials')).toEqual([{ n: 1 }]);
});
