/**
 * Security → Devices in a desktop window (1440 × 900): Profile's columns with Security open, and a
 * device's sheet as the 480 px dialog centred in the window, whose one red row really ends that
 * device's session in Postgres and leaves this one signed in. Real WebAuthn ceremonies (Chromium's
 * virtual authenticator): the test signs in for itself, so its session is fresh (no step-up) and
 * the only sessions it ends are its own. The phone's flow: auth.e2e.ts ("sessions: …").
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { boxOf, DESKTOP, expectMainCentred, expectNoSideScroll, tokenPx } from './desktop';
import {
	captureScreen,
	gotoHydrated,
	query,
	signedOut,
	toastWith,
	trackConsoleErrors
} from './support';
import { chromiumOnly, signInAsOwner } from './webauthn';

test.skip(...chromiumOnly);
test.use({ ...DESKTOP, storageState: signedOut });

test('a device’s sheet opens as the centred dialog, and Sign it out ends that session alone', async ({
	page,
	context,
	browser
}, testInfo) => {
	// Another device of this test's own, signed in with a passkey ceremony.
	const other = await browser.newContext({ storageState: signedOut });
	const otherId = await signInAsOwner(other, testInfo);
	const thisId = await signInAsOwner(context, testInfo);

	await gotoHydrated(page, '/profile/security/devices');
	await expect(page.getByRole('heading', { level: 1, name: 'Devices' })).toBeVisible();
	await expectMainCentred(page, await tokenPx(page, '--content-profile'));
	await expect(
		page.getByRole('navigation', { name: 'Profile' }).getByTestId('security-link')
	).toHaveAttribute('aria-current', 'page');
	await expect(page.getByTestId('back-to-security')).toBeHidden();
	await expectNoSideScroll(page);
	await expect(page.locator(`[data-session-id="${thisId}"]`)).toHaveAttribute(
		'data-current',
		'true'
	);

	const row = page.locator(`[data-session-id="${otherId}"]`);
	const opener = row.getByTestId('open-session');
	await opener.click();
	const dialog = page.getByTestId('device-sheet');
	await expect(dialog).toHaveClass(/\bvisible\b/);
	const panel = dialog.locator('.sheet').first();
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const [box, window] = [await boxOf(panel), await boxOf(dialog)];
	expect(Math.abs(box.width - 480), `the dialog is ${box.width}px wide`).toBeLessThanOrEqual(1);
	expect(Math.abs(box.x + box.width / 2 - (window.x + window.width / 2))).toBeLessThanOrEqual(2);
	await expect(dialog).toContainText(/Signed in .+ with .+\. Last active .+\./);
	await captureScreen(page, testInfo, 'security-device-desktop');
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
			`a device’s dialog (${theme})`
		).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);

	// Escape closes it and gives the focus back to its row.
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	await expect(opener).toBeFocused();

	await opener.click();
	await dialog.getByTestId('revoke-session').click();
	await expect(toastWith(page, /Signed out /)).toBeVisible();
	await expect(dialog).toBeHidden();
	await expect(row).toHaveCount(0);
	await expect(page).toHaveURL(/\/profile\/security\/devices$/);
	expect(
		await query('select id, revoked_reason from auth_sessions where id = any($1::uuid[])', [
			[otherId, thisId]
		])
	).toEqual(
		expect.arrayContaining([
			{ id: otherId, revoked_reason: 'revoked' },
			{ id: thisId, revoked_reason: null }
		])
	);

	// That device is signed out on its next request; this one is not.
	const otherPage = await other.newPage();
	await otherPage.goto('/today');
	await expect(otherPage).toHaveURL(/\/\?next=%2Ftoday$/);
	await page.goto('/profile/security/activity');
	await expect(page.getByRole('heading', { level: 1, name: 'Recent activity' })).toBeVisible();
	await other.close();
});

test('a device that ended elsewhere while its sheet was open: the sheet closes with the server’s words, and the focus lands on Devices', async ({
	page,
	context,
	browser
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	const other = await browser.newContext({ storageState: signedOut });
	try {
		const otherId = await signInAsOwner(other, testInfo);
		const thisId = await signInAsOwner(context, testInfo);

		await gotoHydrated(page, '/profile/security/devices');
		const row = page.locator(`[data-session-id="${otherId}"]`);
		await row.getByTestId('open-session').click();
		const dialog = page.getByTestId('device-sheet');
		await expect(dialog).toBeVisible();

		// It ends while the sheet is open (signed out from elsewhere), then Sign it out is tapped.
		await query(
			`update auth_sessions set revoked_at = now(), revoked_reason = 'signed_out_elsewhere' where id = $1`,
			[otherId]
		);
		await dialog.getByTestId('revoke-session').click();

		// The server's words, one red toast; never "Signed out".
		await expect(toastWith(page, 'That session has already ended.')).toBeVisible();
		await expect(toastWith(page, /Signed out /)).toHaveCount(0);
		await expect(dialog).toBeHidden();
		await expect(row).toHaveCount(0);
		await expect(page).toHaveURL(/\/profile\/security\/devices$/);
		// Its row has gone, so the focus lands on the screen's title.
		await expect(page.getByRole('heading', { level: 1, name: 'Devices' })).toBeFocused();

		// Nothing was ended by this request: no revocation was audited, and this device stays in.
		expect(
			await query('select revoked_reason from auth_sessions where id = $1', [otherId])
		).toEqual([{ revoked_reason: 'signed_out_elsewhere' }]);
		expect(
			await query(
				`select 1 from auth_events where type = 'session.revoked' and detail->>'revoked' = $1`,
				[otherId]
			)
		).toEqual([]);
		expect(await query('select revoked_at from auth_sessions where id = $1', [thisId])).toEqual([
			{ revoked_at: null }
		]);
		// The refused request's 404 is an expected response, not an error.
		expect(errors.filter((e) => !/\b404\b/.test(e))).toEqual([]);
	} finally {
		await other.close();
	}
});
