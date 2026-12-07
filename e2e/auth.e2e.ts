/**
 * Passkey authentication, end to end, with REAL WebAuthn ceremonies (Chromium's CDP virtual
 * authenticator; no auth bypass): sign-in, adding/renaming/removing passkeys, recovery-code
 * sign-in that forces a new passkey, session management and sign-out.
 *
 * Every test starts signed out and signs in for itself with its worker's owner passkey
 * (e2e/webauthn.ts), so its session is fresh (no step-up prompt) and its passkeys and sessions
 * are its own: tests stay independent and never revoke the shared session.
 * "Sign out everywhere else" and "never the last passkey" change global state: they live in
 * sessions.exclusive.e2e.ts, which runs last.
 */
import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import {
	expect,
	test,
	type Browser,
	type BrowserContext,
	type Locator,
	type Page,
	type Route,
	type TestInfo
} from '@playwright/test';
import {
	captureScreen,
	expectRecoveryCodesFit,
	gotoHydrated,
	ORIGIN,
	query,
	SAME_ORIGIN,
	sessionCookieName,
	signedOut,
	SIX_GROUP_CODE,
	toastWith,
	trackConsoleErrors
} from './support';
import {
	addVirtualAuthenticator,
	chromiumOnly,
	ownerPasskey,
	signInAsOwner,
	toBase64Url,
	withoutPasskeyAutofill,
	type VirtualAuthenticator
} from './webauthn';

test.skip(...chromiumOnly);
test.use({ storageState: signedOut });

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

async function sessionCookie(context: BrowserContext) {
	const cookies = await context.cookies(ORIGIN);
	return cookies.find((c) => c.name === sessionCookieName());
}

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

/**
 * Signed in (and fresh), register a passkey of this test's own (a real registration ceremony
 * from Profile → Security), and close the name it asks for at once: it keeps the server's.
 * Returns the authenticator holding it.
 */
async function addOwnPasskey(page: Page): Promise<VirtualAuthenticator & { passkeyId: string }> {
	const authenticator = await addVirtualAuthenticator(page);
	await page.goto('/profile/security');
	// Hydrated first: a tap on the server-rendered button before then does nothing.
	await page.waitForLoadState('networkidle');
	await page.getByTestId('add-passkey').click();
	const added = toastWith(page, /Passkey added: /);
	await expect(added).toBeVisible();
	await dismissNaming(page);
	await expect(added).toBeVisible();
	const [credential] = await authenticator.credentials();
	expect(credential, 'the authenticator now holds a passkey').toBeTruthy();
	const passkeyId = toBase64Url(credential!.credentialId);
	await expect(page.locator(`[data-passkey-id="${passkeyId}"]`)).toBeVisible();
	return Object.assign(authenticator, { passkeyId });
}

/**
 * A new passkey asks for its name as soon as it is added ("Name this passkey"); Escape closes it
 * and the passkey keeps the name the server gave it.
 */
async function dismissNaming(page: Page) {
	const naming = page.getByTestId('rename-sheet');
	await expect(naming.getByRole('heading', { name: 'Name this passkey' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(naming).toBeHidden();
}

/**
 * A sheet's title and its × sit inside the sheet once it has settled: a word wider than the
 * screen breaks inside it rather than pushing them off the edge.
 */
async function expectTitleFits(dialog: Locator, title: string) {
	await expect(dialog).toHaveClass(/\bvisible\b/);
	const panel = dialog.locator('.sheet').first();
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const edge = await panel.evaluate((el) => el.getBoundingClientRect().right);
	for (const part of [
		dialog.getByRole('heading', { level: 2, name: title, exact: true }),
		dialog.getByRole('button', { name: 'Close' })
	]) {
		const right = await part.evaluate((el) => el.getBoundingClientRect().right);
		expect(right, `${title}: ends at ${right}px, the sheet at ${edge}px`).toBeLessThanOrEqual(
			edge + 0.5
		);
	}
}

/** A device of its own: a new browser context, signed in with a passkey ceremony. */
async function ownDevice(browser: Browser, testInfo: TestInfo) {
	const context = await browser.newContext();
	const sessionId = await signInAsOwner(context, testInfo);
	return { context, page: await context.newPage(), sessionId };
}

test.describe('passkey authentication (real WebAuthn ceremonies)', () => {
	test('sign-in with a passkey returns to the page that asked for it', async ({
		page,
		context
	}, testInfo) => {
		await ownerPasskey(page, testInfo);
		await withoutPasskeyAutofill(page);

		await page.goto('/profile');
		await expect(page).toHaveURL(/\/\?next=%2Fprofile$/);
		const errors = trackConsoleErrors(page);
		await expect(page.getByRole('heading', { level: 1, name: 'Is this you?' })).toBeVisible();
		await expect(page.getByTestId('passkey-signin')).toHaveText('Sign in with passkey');
		await expect(page.getByRole('link', { name: 'Lost your passkey?' })).toHaveAttribute(
			'href',
			'/recover'
		);
		await page.evaluate(() => document.fonts.ready);
		await captureScreen(page, testInfo, 'sign-in');

		await page.getByTestId('passkey-signin').click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(page.getByTestId('owner-name')).toHaveText('Niko Cruz');

		// An opaque random token in an HttpOnly, SameSite=Lax, host-only cookie; only its hash is stored.
		const cookie = await sessionCookie(context);
		// Over HTTPS (E2E_TLS=1, deployments) it is also Secure, as the __Host- prefix demands.
		expect(cookie).toMatchObject({
			httpOnly: true,
			sameSite: 'Lax',
			path: '/',
			secure: new URL(ORIGIN).protocol === 'https:'
		});
		expect(cookie!.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(
			await query('select method, kind from auth_sessions where token_hash = $1', [
				sha256(cookie!.value)
			])
		).toEqual([{ method: 'passkey', kind: 'owner' }]);
		expect(
			await query('select 1 from auth_sessions where token_hash = $1', [cookie!.value])
		).toEqual([]);
		expect(errors).toEqual([]);
	});

	test('the sign-in screen asks for the passkey only when its button is pressed', async ({
		page,
		context
	}, testInfo) => {
		// A button only, no passkey field (the owner's decision, v2/04): the screen starts no
		// conditional (autofill) request, which Chromium's virtual authenticator would answer at
		// once, signing in without a tap. So this page keeps conditional mediation, and the
		// authenticator holds the owner's passkey: nothing may sign in until the button is pressed.
		const errors = trackConsoleErrors(page);
		await ownerPasskey(page, testInfo);
		// Every WebAuthn request the page makes, by its mediation, kept across navigations.
		const passkeyRequests: string[] = [];
		await page.exposeFunction('notePasskeyRequest', (mediation: string) => {
			passkeyRequests.push(mediation);
		});
		await page.addInitScript(() => {
			const get = navigator.credentials.get.bind(navigator.credentials);
			navigator.credentials.get = (options?: CredentialRequestOptions) => {
				const page = window as unknown as { notePasskeyRequest: (mediation: string) => void };
				void page.notePasskeyRequest(options?.mediation ?? 'optional');
				return get(options);
			};
		});
		const challenges: string[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname === '/api/auth/signin/options') {
				challenges.push(request.method());
			}
		});

		await gotoHydrated(page, '/?next=%2Fprogress');
		await expect(page.getByRole('heading', { level: 1, name: 'Is this you?' })).toBeVisible();
		// No field for the browser to offer a passkey in.
		await expect(page.locator('input')).toHaveCount(0);
		await expect(page.locator('[autocomplete*="webauthn"]')).toHaveCount(0);
		await page.waitForTimeout(1000);
		expect(passkeyRequests, 'no passkey request before the button').toEqual([]);
		expect(challenges, 'no sign-in challenge before the button').toEqual([]);
		await expect(page).toHaveURL(/\/\?next=%2Fprogress$/);

		// The button asks once, modally, and signs in to where the owner was going.
		await page.getByTestId('passkey-signin').click();
		await expect(page).toHaveURL(/\/progress$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
		expect(passkeyRequests, 'one request, and never a conditional one').toHaveLength(1);
		expect(passkeyRequests).not.toContain('conditional');
		expect(challenges).toEqual(['POST']);
		const cookie = await sessionCookie(context);
		expect(
			await query('select method, kind from auth_sessions where token_hash = $1', [
				sha256(cookie!.value)
			])
		).toEqual([{ method: 'passkey', kind: 'owner' }]);
		expect(errors).toEqual([]);
	});

	test('while the passkey is asked for: the screen waits, and Cancel stops it with no error', async ({
		page
	}, testInfo) => {
		// Every spec signs in from the same address: start from a fresh sign-in budget.
		await query(`delete from auth_rate_limits where key like 'signin.%'`);
		// A browser whose passkey prompt stays open (Face ID waiting), until the request is aborted.
		await page.addInitScript(() => {
			navigator.credentials.get = (options?: CredentialRequestOptions) =>
				new Promise<Credential | null>((_, reject) => {
					options?.signal?.addEventListener('abort', () =>
						reject(new DOMException('The request was aborted.', 'AbortError'))
					);
				});
		});
		await gotoHydrated(page, '/');
		const button = page.getByTestId('passkey-signin');
		await button.click();
		await expect(button).toHaveText('Waiting for your passkey');
		await expect(button).toHaveAttribute('aria-busy', 'true');
		await expect(page.getByTestId('signin-screen').locator('p')).toHaveText(
			'Look at your phone. Face ID is asking.',
			{ useInnerText: true }
		);
		const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
		await expect(cancel).toHaveAttribute('data-testid', 'passkey-cancel');
		await expect(page.getByTestId('use-recovery-code')).toHaveCount(0);
		await captureScreen(page, testInfo, 'sign-in-waiting');
		await audit(page, 'sign-in waiting');

		await cancel.click();
		await expect(button).toHaveText('Sign in with passkey');
		await expect(button).toBeEnabled();
		await expect(page.getByTestId('signin-error')).toHaveCount(0);
		await expect(page.getByRole('alert')).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Lost your passkey?' })).toBeVisible();
		// Cancel is gone: the focus is back on the button, so the next press tries again.
		await expect(button).toBeFocused();
	});

	test('a Cancel pressed before the browser asks: a failure the server reports after it still gets its line', async ({
		page
	}) => {
		// The sign-in options request is held: the screen waits, and no browser prompt has started.
		let arrived!: (route: Route) => void;
		const held = new Promise<Route>((resolve) => (arrived = resolve));
		await page.route('**/api/auth/signin/options', (route) => arrived(route));
		await gotoHydrated(page, '/');
		await page.getByTestId('passkey-signin').click();
		await expect(page.getByTestId('passkey-cancel')).toBeVisible();
		await page.getByTestId('passkey-cancel').click();

		// The request then fails: that failure is not the owner's Cancel, so its line is shown.
		await (await held).abort('failed');
		const error = page.getByTestId('signin-error');
		await expect(error).toBeVisible();
		await expect(error).toHaveAttribute('role', 'alert');
		await expect(error).toHaveText('Can’t reach the server. Check your connection and try again.');
	});

	test('a refused passkey shows a designed, accessible error', async ({ page }, testInfo) => {
		const authenticator = await ownerPasskey(page, testInfo);
		await withoutPasskeyAutofill(page);
		await authenticator.setUserVerified(false); // Face ID fails: user verification is required
		// Hydrated first: a tap before then does nothing.
		await gotoHydrated(page, '/');
		const button = page.getByTestId('passkey-signin');
		await button.click();
		// One red line in the lede's place, announced, and the way on is Try again.
		const error = page.getByTestId('signin-error');
		await expect(error).toBeVisible();
		await expect(error).toHaveAttribute('role', 'alert');
		await expect(page.getByRole('alert')).toHaveCount(1);
		await expect(button).toHaveText('Try again');
		await expect(button).toBeFocused();
		await expect(page.getByRole('link', { name: 'Use a recovery code instead' })).toHaveAttribute(
			'href',
			'/recover'
		);
		await expect(page).toHaveURL(/\/$/);
		await captureScreen(page, testInfo, 'sign-in-error');
		await audit(page, 'sign-in error');

		// Face ID works again: the same screen signs in.
		await authenticator.setUserVerified(true);
		await button.click();
		await expect(page).toHaveURL(/\/today$/);
	});

	test('a sign-in that has to wait says why in one red line, and works again', async ({
		page
	}, testInfo) => {
		// Every spec signs in from the same address: start from a fresh sign-in budget.
		await query(`delete from auth_rate_limits where key like 'signin.%'`);
		await ownerPasskey(page, testInfo);
		await withoutPasskeyAutofill(page);
		await gotoHydrated(page, '/');
		const button = page.getByTestId('passkey-signin');
		const error = page.getByTestId('signin-error');

		// The server's sign-in limit (per minute).
		await page.route('**/api/auth/signin/options', (route) =>
			route.fulfill({ status: 429, json: { error: 'rate_limited' } })
		);
		await button.click();
		await expect(error).toHaveText('Too many tries. Wait a minute, then try again.');
		await expect(error).toHaveAttribute('role', 'alert');
		await expect(button).toHaveText('Try again');
		await expect(button).toBeFocused();
		await expect(page.getByTestId('use-recovery-code')).toHaveText('Use a recovery code instead');
		await captureScreen(page, testInfo, 'sign-in-rate-limited');
		await audit(page, 'sign-in rate limited');

		// No signal.
		await page.unroute('**/api/auth/signin/options');
		await page.route('**/api/auth/signin/options', (route) => route.abort());
		await button.click();
		await expect(error).toHaveText('Can’t reach the server. Check your connection and try again.');
		await expect(page.getByRole('alert')).toHaveCount(1);

		// A server that answers: the same button signs in.
		await page.unroute('**/api/auth/signin/options');
		await button.click();
		await expect(page).toHaveURL(/\/today$/);
	});

	test('add, rename and remove a passkey; a removed passkey no longer signs in', async ({
		page,
		context
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await signInAsOwner(context, testInfo);
		const key = await addOwnPasskey(page);
		const row = page.locator(`[data-passkey-id="${key.passkeyId}"]`);
		// The passkey is a row of Security's list, with when it last signed in, that opens its sheet.
		const opener = row.getByRole('button');
		await expect(opener).toHaveAttribute('aria-haspopup', 'dialog');
		await expect(opener).toContainText('Not used yet');
		await captureScreen(page, testInfo, 'security');

		// Its sheet says what it is and when it was added, then Rename it and Remove it.
		const sheet = page.getByTestId('passkey-sheet');
		await opener.click();
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText('Not used to sign in yet.');
		await expect(sheet.getByTestId('rename-passkey')).toBeVisible();
		await expect(sheet.getByTestId('remove-passkey')).toBeVisible();
		await captureScreen(page, testInfo, 'security-passkey');
		await audit(page, 'a passkey’s sheet');

		// Rename it hands over: the passkey's sheet closes as the name's opens.
		await sheet.getByTestId('rename-passkey').click();
		const rename = page.getByTestId('rename-sheet');
		await expect(rename).toBeVisible();
		await expect(sheet).toBeHidden();
		await expect(rename.getByRole('heading', { name: 'Name this passkey' })).toBeVisible();
		await rename.getByTestId('passkey-nickname').fill('  Gym locker   key ');
		await rename.getByTestId('save-nickname').click();
		await expect(toastWith(page, 'Passkey renamed')).toBeVisible();
		await expect(rename).toBeHidden();
		await expect(opener).toHaveAccessibleName(/^Gym locker key/);
		// The name's opener went with the passkey's sheet: the focus lands on the passkey's row.
		await expect(opener).toBeFocused();
		expect(
			await query('select nickname from passkey_credentials where id = $1', [key.passkeyId])
		).toEqual([{ nickname: 'Gym locker key' }]);

		// Remove it hands over too; Keep it changes nothing and lands on the row.
		await opener.click();
		await expect(sheet.getByRole('heading', { name: 'Gym locker key' })).toBeVisible();
		await sheet.getByTestId('remove-passkey').click();
		const remove = page.getByTestId('remove-sheet');
		await expect(remove).toContainText('Remove Gym locker key?');
		await expect(sheet).toBeHidden();
		await remove.getByTestId('keep-passkey').click();
		await expect(remove).toBeHidden();
		await expect(opener).toBeFocused();
		expect(
			await query('select 1 from passkey_credentials where id = $1', [key.passkeyId])
		).toHaveLength(1);

		await opener.click();
		await sheet.getByTestId('remove-passkey').click();
		await expect(remove).toContainText('Remove Gym locker key?');
		await captureScreen(page, testInfo, 'security-remove-passkey');
		await audit(page, 'removing a passkey');
		await remove.getByTestId('confirm-remove').click();
		await expect(toastWith(page, 'Passkey removed')).toBeVisible();
		await expect(row).toHaveCount(0);
		// Its row has gone: the focus lands on Add a passkey.
		await expect(page.getByTestId('add-passkey')).toBeFocused();
		expect(await query('select 1 from passkey_credentials where id = $1', [key.passkeyId])).toEqual(
			[]
		);

		// The authenticator still holds it, but the server no longer accepts it.
		await context.clearCookies();
		await withoutPasskeyAutofill(page);
		await gotoHydrated(page, '/');
		await page.getByTestId('passkey-signin').click();
		await expect(page.getByTestId('signin-error')).toContainText(
			'That passkey doesn’t open this coach. Try the one saved on this phone.',
			{ useInnerText: true }
		);
		expect(errors.filter((e) => !/401/.test(e))).toEqual([]);
	});

	test('a new passkey asks for its name as it is added, and a 64-letter name fits its sheets at 320 px', async ({
		page,
		context
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await signInAsOwner(context, testInfo);
		const authenticator = await addVirtualAuthenticator(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await gotoHydrated(page, '/profile/security');
		const add = page.getByTestId('add-passkey');
		await add.click();
		await expect(toastWith(page, /Passkey added: /)).toBeVisible();
		const passkeyId = toBase64Url((await authenticator.credentials())[0]!.credentialId);
		const nickname = () =>
			query<{ nickname: string }>('select nickname from passkey_credentials where id = $1', [
				passkeyId
			]);

		// "Name this passkey" opens at once, holding the name the server gave it.
		const naming = page.getByTestId('rename-sheet');
		await expect(naming.getByRole('heading', { name: 'Name this passkey' })).toBeVisible();
		const [given] = await nickname();
		await expect(naming.getByTestId('passkey-nickname')).toHaveValue(given!.nickname);
		await captureScreen(page, testInfo, 'security-name-new-passkey');
		await audit(page, 'naming a new passkey');

		// A name of 64 letters with no space, the most the server takes.
		const long = 'W'.repeat(64);
		await naming.getByTestId('passkey-nickname').fill(long);
		await naming.getByTestId('save-nickname').click();
		await expect(toastWith(page, 'Passkey renamed')).toBeVisible();
		await expect(naming).toBeHidden();
		// Add a passkey opened it: the focus goes back there.
		await expect(add).toBeFocused();
		expect(await nickname()).toEqual([{ nickname: long }]);

		// It wraps inside its row, and inside its sheets: their titles and × stay on the screen.
		const row = page.locator(`[data-passkey-id="${passkeyId}"]`);
		const edge = await row.evaluate((el) => el.getBoundingClientRect().right);
		expect(edge).toBeLessThanOrEqual(320);
		await row.getByRole('button').click();
		const sheet = page.getByTestId('passkey-sheet');
		await expectTitleFits(sheet, long);
		await captureScreen(page, testInfo, 'security-passkey-long-name-320');
		await sheet.getByTestId('remove-passkey').click();
		const remove = page.getByTestId('remove-sheet');
		await expectTitleFits(remove, `Remove ${long}?`);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
		).toBe(true);

		// Removed again, so the owner's passkeys are as they were.
		await remove.getByTestId('confirm-remove').click();
		await expect(toastWith(page, 'Passkey removed')).toBeVisible();
		await expect(row).toHaveCount(0);
		expect(await nickname()).toEqual([]);
		expect(errors).toEqual([]);
	});

	test('a recovery code burns, forces a new passkey, then works as a full session', async ({
		page,
		context,
		browser
	}, testInfo) => {
		// Fresh codes from Security's Recovery codes screen (shown once), as the owner would after setup.
		await signInAsOwner(context, testInfo);
		await gotoHydrated(page, '/profile/security/codes');
		await page.getByTestId('regenerate-codes').click();
		// "Make new codes?" asks with two rows that touch, a hairline between them, as Remove's.
		const make = page.getByTestId('regenerate-sheet');
		await expect(make).toHaveClass(/\bvisible\b/);
		await expect
			.poll(() =>
				make
					.locator('.sheet')
					.first()
					.evaluate((el) => el.getAnimations().length)
			)
			.toBe(0);
		const edges = (id: string) =>
			make.getByTestId(id).evaluate((el) => {
				const { top, bottom } = el.getBoundingClientRect();
				return { top, bottom };
			});
		const [yes, keep] = [await edges('confirm-regenerate'), await edges('keep-codes')];
		expect(keep.top - yes.bottom, 'no gap between the rows').toBeCloseTo(0, 0);
		await page.getByTestId('confirm-regenerate').click();
		const fresh = page.getByTestId('new-codes');
		await expect(fresh).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Your new codes' })).toBeFocused();
		const codes = await fresh.getByTestId('recovery-code').locator('.value').allTextContents();
		expect(codes).toHaveLength(10);
		for (const code of codes) expect(code).toMatch(SIX_GROUP_CODE);
		await captureScreen(page, testInfo, 'security-new-codes');
		await expectRecoveryCodesFit(page);
		await audit(page, 'new recovery codes');
		// A reload or a closed tab while they show asks first (the browser's own prompt), and once
		// they are saved it no longer does.
		const leaveAsks = () =>
			page.evaluate(() => {
				const leaving = new Event('beforeunload', { cancelable: true });
				dispatchEvent(leaving);
				return leaving.defaultPrevented;
			});
		expect(await leaveAsks(), 'a reload asks while the codes show').toBe(true);
		await fresh.getByTestId('codes-done').click();
		await expect(page.getByTestId('codes-remaining')).toContainText('10');
		await expect(page.getByTestId('codes-remaining')).toBeFocused();
		expect(await leaveAsks(), 'a reload asks nothing once they are saved').toBe(false);

		// Another device, signed out, with no passkey for this account.
		const device = await browser.newContext({ storageState: signedOut });
		const other = await device.newPage();
		const authenticator = await addVirtualAuthenticator(other);
		await other.goto('/');
		await other.getByTestId('use-recovery-code').click();
		await expect(other).toHaveURL(/\/recover$/);
		await captureScreen(other, testInfo, 'recover');
		await audit(other, 'recover');

		// No codes left: the link opens the screen that says so, and its way back is the code form.
		await other.getByTestId('no-codes-link').click();
		await expect(other).toHaveURL(/\/recover\?no-codes$/);
		await expect(other.getByRole('heading', { level: 1, name: 'No codes left' })).toBeVisible();
		await other.getByTestId('back-to-recover').click();
		await expect(other).toHaveURL(/\/recover$/);

		await other.getByTestId('recovery-code-input').fill('AAAA-BBBB-CCCC-DDDD');
		await other.getByTestId('recovery-submit').click();
		await expect(other.getByRole('alert')).toContainText('That code didn’t work');
		await captureScreen(other, testInfo, 'recover-error');

		// Forgiving input: lower case, no dashes.
		await other.getByTestId('recovery-code-input').fill(codes[0]!.toLowerCase().replace(/-/g, ''));
		await other.getByTestId('recovery-submit').click();
		await expect(other).toHaveURL(/\/recover\/passkey$/);
		await expect(other.getByTestId('codes-left')).toContainText('Nine recovery codes left');
		await captureScreen(other, testInfo, 'recover-passkey');
		await audit(other, 'recover passkey');

		// Until a new passkey exists, the recovery session reaches nothing else.
		await other.goto('/today');
		await expect(other).toHaveURL(/\/recover\/passkey$/);
		const vitals = await other.request.post('/api/vitals', { headers: SAME_ORIGIN, data: [] });
		expect(vitals.status()).toBe(403);
		expect(await vitals.json()).toMatchObject({ error: 'passkey_required' });

		await other.getByTestId('create-recovery-passkey').click();
		await expect(other).toHaveURL(/\/profile\/security\?recovered=1$/);
		// "You’re back in" is the whole screen, once: no list and no back link under it.
		const backIn = other.getByTestId('recovered-notice');
		await expect(backIn).toBeVisible();
		await expect(other.getByRole('heading', { level: 1, name: 'You’re back in' })).toBeVisible();
		await expect(backIn).toContainText(
			'Your new passkey is set up. Remove the passkey you lost, and sign out any device you don’t recognise.'
		);
		await expect(other.getByTestId('passkeys')).toHaveCount(0);
		await expect(other.getByTestId('back-to-profile')).toHaveCount(0);
		expect(await authenticator.credentials()).toHaveLength(1);
		await captureScreen(other, testInfo, 'security-recovered');
		await audit(other, 'back in after recovery');
		// Its one button opens the list in its place, so a reload never shows it again.
		await other.getByTestId('recovered-continue').click();
		await expect(other).toHaveURL(/\/profile\/security$/);
		await expect(other.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
		await expect(backIn).toHaveCount(0);
		await other.reload();
		await expect(other.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
		await expect(other.getByTestId('passkeys')).toBeVisible();
		await expect(backIn).toHaveCount(0);
		await other.goto('/today');
		await expect(other.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

		// The code is burned for good.
		const used = await query<{ n: number }>(
			'select count(*)::int as n from recovery_codes where used_at is not null'
		);
		expect(used[0]!.n).toBe(1);
		const again = await browser.newContext({ storageState: signedOut });
		const third = await again.newPage();
		await third.goto('/recover');
		await third.getByTestId('recovery-code-input').fill(codes[0]!);
		await third.getByTestId('recovery-submit').click();
		await expect(third.getByRole('alert')).toContainText('That code didn’t work');

		// A code in someone else's hands: the owner sees that recovery sign-in, flagged, and ends it.
		await third.getByTestId('recovery-code-input').fill(codes[1]!);
		await third.getByTestId('recovery-submit').click();
		await expect(third).toHaveURL(/\/recover\/passkey$/);
		const [recovery] = await query<{ id: string }>(
			'select id from auth_sessions where token_hash = $1',
			[sha256((await sessionCookie(again))!.value)]
		);
		// Security's devices row says so in words while it is live, and leads to it.
		await page.goto('/profile/security');
		await expect(page.getByTestId('devices-link')).toContainText('Recovery sign-in');
		await gotoHydrated(page, '/profile/security/devices');
		const row = page.locator(`[data-session-id="${recovery!.id}"]`);
		await expect(row).toContainText('Recovery sign-in');
		await row.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'security-recovery-session');
		await audit(page, 'devices with a recovery sign-in');
		await row.getByTestId('open-session').click();
		const deviceSheet = page.getByTestId('device-sheet');
		await expect(deviceSheet).toContainText('with a recovery code');
		await expect(deviceSheet).toContainText(
			'It can only add a passkey, for 15 minutes. Not you? Sign it out and make new codes.'
		);
		await audit(page, 'a recovery sign-in’s sheet');
		await deviceSheet.getByTestId('revoke-session').click();
		await expect(toastWith(page, /Signed out /)).toBeVisible();
		await expect(row).toHaveCount(0);
		await expect(page).toHaveURL(/\/profile\/security\/devices$/);
		expect(
			await query('select revoked_reason from auth_sessions where id = $1', [recovery!.id])
		).toEqual([{ revoked_reason: 'revoked' }]);
		// The revoked session's cookie is stale: the new-passkey page sends the owner to sign-in (S9).
		await third.goto('/recover/passkey');
		await expect(third).toHaveURL(/\/\?recovery=ended$/);
		await expect(third.getByTestId('recovery-ended')).toBeVisible();
		await expect(third.getByTestId('signin-screen')).toBeVisible();
		await again.close();
		await device.close();
	});

	test('sessions: this device is marked and another device can be signed out', async ({
		browser
	}, testInfo) => {
		const a = await ownDevice(browser, testInfo);
		const b = await ownDevice(browser, testInfo);

		// Security's row leads to Devices: this device first, marked in words, with no way to
		// sign it out there (Sign out does that).
		await a.page.goto('/profile/security');
		await a.page.getByTestId('devices-link').click();
		await expect(a.page).toHaveURL(/\/profile\/security\/devices$/);
		await expect(a.page.getByRole('heading', { level: 1, name: 'Devices' })).toBeVisible();
		// Hydrated first: a row opens its sheet only once the page has started.
		await a.page.waitForLoadState('networkidle');
		const aRow = a.page.locator(`[data-session-id="${a.sessionId}"]`);
		await expect(a.page.getByTestId('session-row').first()).toHaveAttribute(
			'data-session-id',
			a.sessionId
		);
		await expect(aRow).toHaveAttribute('data-current', 'true');
		await expect(aRow).toContainText('This device');
		await expect(aRow).toContainText('Active now');
		await expect(aRow.getByRole('button')).toHaveCount(0);
		const bRow = a.page.locator(`[data-session-id="${b.sessionId}"]`);
		await expect(bRow).toHaveAttribute('data-current', 'false');
		// The server words "how long ago"; the date is the browser's, in this device's time zone
		// ("6 Nov").
		await expect(bRow.getByTestId('open-session')).toContainText('just now');
		const signedInOn = async (sessionId: string) => {
			const [row] = await query<{ created_at: Date }>(
				'select created_at from auth_sessions where id = $1',
				[sessionId]
			);
			return a.page.evaluate((at) => {
				const d = new Date(at);
				const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getMonth()];
				return `${d.getDate()} ${month}`;
			}, row!.created_at.toISOString());
		};
		// B signed in with this worker's owner passkey: its sheet names it.
		const [passkey] = await query<{ nickname: string }>(
			`select p.nickname from auth_sessions s join passkey_credentials p on p.id = s.credential_id
			 where s.id = $1`,
			[b.sessionId]
		);
		const named = /\bpasskey$/i.test(passkey!.nickname)
			? `the ${passkey!.nickname}`
			: `the ${passkey!.nickname} passkey`;
		await captureScreen(a.page, testInfo, 'security-devices');
		await audit(a.page, 'devices');
		await bRow.getByTestId('open-session').click();
		const sheet = a.page.getByTestId('device-sheet');
		await expect(sheet).toBeVisible();
		await expect(sheet).toContainText(
			`Signed in ${await signedInOn(b.sessionId)} with ${named}. Last active just now.`
		);
		await captureScreen(a.page, testInfo, 'security-device');
		await audit(a.page, 'a device’s sheet');
		await sheet.getByTestId('revoke-session').click();
		await expect(toastWith(a.page, /Signed out /)).toBeVisible();
		await expect(sheet).toBeHidden();
		await expect(bRow).toHaveCount(0);
		await expect(a.page).toHaveURL(/\/profile\/security\/devices$/);
		expect(
			await query('select revoked_reason from auth_sessions where id = $1', [b.sessionId])
		).toEqual([{ revoked_reason: 'revoked' }]);

		// Recent activity is a screen of its own too, newest first.
		await a.page.goto('/profile/security');
		await a.page.getByTestId('activity-link').click();
		await expect(a.page).toHaveURL(/\/profile\/security\/activity$/);
		await expect(a.page.getByRole('heading', { level: 1, name: 'Recent activity' })).toBeVisible();
		await expect(a.page.getByTestId('activity').getByRole('listitem').first()).toHaveText(
			/\bjust now\s*$/
		);
		await captureScreen(a.page, testInfo, 'security-activity');
		await audit(a.page, 'recent activity');

		// B is signed out on its next request; A is not.
		await b.page.goto('/today');
		await expect(b.page).toHaveURL(/\/\?next=%2Ftoday$/);
		await a.page.goto('/today');
		await expect(a.page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		await a.context.close();
		await b.context.close();
	});

	test('sign-out clears the session cookie, account caches and IndexedDB, keeps preferences', async ({
		browser
	}, testInfo) => {
		const { context, page, sessionId } = await ownDevice(browser, testInfo);
		await page.goto('/profile/appearance');
		await page.waitForLoadState('networkidle'); // hydrated: a tap before then changes nothing
		await page.getByTestId('theme-control').getByRole('radio', { name: 'Light' }).click();
		await expect
			.poll(() =>
				page.evaluate(() => JSON.parse(localStorage.getItem('pc:prefs:v1') ?? '{}').theme)
			)
			.toBe('light');
		// The app shell is installed and its worker activated (the activate step, which drops other
		// `pc-` caches, is over). Not "this page is controlled": signInAsOwner's page installed the
		// worker, and a page whose navigation starts before the worker is active and commits after
		// its clients.claim() stays uncontrolled until its next load. Sign-out needs no controller.
		await expect
			.poll(
				() =>
					page.evaluate(
						async () => (await navigator.serviceWorker.getRegistration())?.active?.state
					),
				{ message: 'the service worker is activated', timeout: 15_000 }
			)
			.toBe('activated');
		// Account data a device can hold: cached responses and the offline store (M4).
		await page.evaluate(async () => {
			const cache = await caches.open('pc-account-data');
			await cache.put('/api/private', new Response('{"secret":true}'));
			await new Promise<void>((resolve, reject) => {
				const open = indexedDB.open('pc-offline', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('sets');
				open.onsuccess = () => {
					open.result.close();
					resolve();
				};
				open.onerror = () => reject(open.error);
			});
		});
		expect(await page.evaluate(() => caches.keys())).toContain('pc-account-data');

		await page.goto('/profile/security');
		const [response] = await Promise.all([
			page.waitForResponse((r) => r.url().endsWith('/api/auth/signout')),
			page.getByTestId('sign-out').click()
		]);
		expect(response.status()).toBe(200);
		expect((await response.allHeaders())['clear-site-data']).toBe('"cache"');
		await expect(page).toHaveURL(/\/\?signedOut=1$/);
		await expect(page.getByTestId('signed-out-notice')).toBeVisible();
		await expect(page.getByTestId('signed-out-notice')).toHaveText(
			'Signed out · Nothing of yours is left on this phone. Your passkey opens it again.',
			{ useInnerText: true }
		);
		await captureScreen(page, testInfo, 'signed-out');

		expect(await sessionCookie(context)).toBeUndefined();
		const left = await page.evaluate(async () => ({
			caches: await caches.keys(),
			databases: (await indexedDB.databases()).map((d) => d.name),
			theme: JSON.parse(localStorage.getItem('pc:prefs:v1') ?? '{}').theme
		}));
		expect(left.caches.every((k) => k.startsWith('pc-shell-'))).toBe(true);
		expect(left.caches).toHaveLength(1); // the versioned app shell survives (offline still works)
		expect(left.databases).toEqual([]);
		expect(left.theme).toBe('light');
		expect(
			await query('select revoked_reason from auth_sessions where id = $1', [sessionId])
		).toEqual([{ revoked_reason: 'signout' }]);

		await page.goto('/today');
		await expect(page).toHaveURL(/\/\?next=%2Ftoday$/);
		await context.close();
	});
});
