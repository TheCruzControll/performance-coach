/**
 * The owner's first-run setup, for real: a WebAuthn registration through a CDP virtual
 * authenticator (Chromium), recovery codes shown once, then the signed-in browser state every
 * Chromium spec starts from. Also audits the setup screens, on the iPhone and in a desktop
 * window, and checks the setup link's rate limit (both exist only until this runs), and registers
 * the owner passkeys specs sign in with (one per worker, e2e/webauthn.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test as setup, type Page, type TestInfo } from '@playwright/test';
import { RATE_LIMITS } from '../src/lib/server/auth/policy';
import { DESKTOP, expectAuthColumn } from './desktop';
import {
	captureScreen,
	expectRecoveryCodesFit,
	gotoHydrated,
	query,
	SIX_GROUP_CODE,
	toastWith,
	trackConsoleErrors
} from './support';
import { addVirtualAuthenticator, saveOwnerPasskeys, type StoredPasskey } from './webauthn';

const STATE = 'e2e/.auth/chromium.json';

// Runs first, while setup is still open: only then does /setup check tokens (and count them).
/**
 * Every load of the setup link, its options call and its verify count against one limit, and a
 * retried test spends its hits twice: each test starts with the whole budget, so one retry can
 * never refuse the owner's own setup.
 */
setup.beforeEach(async () => {
	await query(`delete from auth_rate_limits where key like 'setup:%'`);
});

setup('a rate-limited setup link is a 404 too, never a server error', async ({ request }) => {
	const token = process.env.E2E_SETUP_TOKEN;
	expect(token, 'global setup mints the setup token').toBeTruthy();
	const { limit } = RATE_LIMITS.setup;
	try {
		// Spend this client's budget on wrong tokens; past it even the right token is refused,
		// with the same 404 as any other refusal (nothing tells a guesser they were limited).
		const responses = [];
		for (let i = 0; i < limit + 2; i++) {
			responses.push(
				await request.get(`/setup?token=${i < limit ? 'not-the-token-but-long-enough' : token}`)
			);
		}
		expect(responses.map((res) => res.status())).toEqual(Array(limit + 2).fill(404));
		const requestIds = responses.map((res) => res.headers()['x-request-id']);

		// The limiter did refuse the last two (its first refusal is audited) …
		const limited = await query<{ request_id: string }>(
			`select request_id from auth_events where type = 'rate_limited' and request_id = any($1)`,
			[requestIds]
		);
		expect(limited.map((row) => row.request_id)).toEqual([requestIds[limit]]);
		// … and no refusal was recorded as a server incident.
		const incidents = await query(
			'select kind, status from app_errors where request_id = any($1)',
			[requestIds]
		);
		expect(incidents).toEqual([]);
	} finally {
		// As if the window had passed: the owner's real setup below starts with a full budget.
		await query(`delete from auth_rate_limits where key like 'setup:%'`);
	}
});

async function auditBothThemes(page: Page, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await page.waitForTimeout(300);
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
 * The same page in a desktop window (docs/design-system.md, Responsive layout → Screens): resized
 * to 1440 × 900, so no request is made and the setup link's limit counts nothing more. The screen
 * sits in one 480 px column, centred, with every control above the fold; it is captured and
 * audited, and the iPhone viewport is back before the next step.
 */
async function atDesktopWidth(page: Page, testInfo: TestInfo, name: string, label: string) {
	const phone = page.viewportSize()!;
	await page.setViewportSize(DESKTOP.viewport);
	try {
		await page.evaluate(() => document.fonts.ready);
		// Setup's title and the codes' are 40/44 (the page size).
		await expectAuthColumn(page, [], 40);
		await captureScreen(page, testInfo, name);
		await auditBothThemes(page, `${label} at 1440 × 900`);
	} finally {
		await page.setViewportSize(phone);
	}
	expect(page.viewportSize(), 'the iPhone viewport is back').toEqual(phone);
	expect(await page.evaluate(() => innerWidth)).toBe(phone.width);
}

/**
 * /setup reached from inside the app, not by a full page load: a click on a link to it, from the
 * sign-in page. The codes' Back is then a step in this document's history, which SvelteKit can
 * stop (the leave sheet); a Back across two page loads is the browser's own, and cannot be.
 * Each load of the link counts against the setup limit, as a full load does.
 */
async function openSetupInApp(page: Page, token: string | undefined) {
	// Hydrated first: before the router is ready, the click is a full page load like any other.
	await gotoHydrated(page, '/');
	await page.evaluate((href) => {
		const link = Object.assign(document.createElement('a'), { href, textContent: 'setup' });
		document.body.append(link);
		link.click();
		link.remove();
	}, `/setup?token=${token}`);
	await expect(page.getByTestId('setup-screen')).toBeVisible();
}

/** Codes for the throwaway page below: unique (the list is keyed), and never stored. */
const STUBBED_CODES = Array.from(
	{ length: 10 },
	(_, i) => `AAAA-AAAA-AAAA-AAAA-AAAA-${String(i).padStart(4, '0')}`
);

// Before the real setup: a throwaway page shows the codes screen with its verify call stubbed, so
// no owner, passkey or session is made, and Back and leaving anyway are checked where they cannot
// cost the owner's setup. Its options call is the real one.
setup('leaving the codes unsaved asks first, and leave anyway goes on', async ({ context }) => {
	const token = process.env.E2E_SETUP_TOKEN;
	expect(token, 'global setup mints the setup token').toBeTruthy();
	const page = await context.newPage();
	try {
		await addVirtualAuthenticator(page);
		await page.route('**/api/auth/setup/verify', (route) =>
			route.fulfill({ json: { recoveryCodes: STUBBED_CODES } })
		);
		await openSetupInApp(page, token);
		await page.getByTestId('owner-name').fill('Throwaway');
		await page.getByTestId('create-passkey').click();
		await expect(page.getByTestId('setup-codes')).toBeVisible();

		// Back with the codes unsaved: the sheet asks, and the page stays on the codes.
		await page.goBack();
		await expect(page.getByTestId('leave-codes-sheet')).toBeVisible();
		await expect(page.getByTestId('setup-codes')).toBeVisible();
		await expect(page.getByTestId('leave-anyway')).toBeVisible();

		// Leave anyway: the navigation the owner asked for goes on, the codes are gone with the page.
		await page.getByTestId('leave-anyway').click();
		await expect(page).toHaveURL(/\/$/);
		await expect(page.getByTestId('setup-codes')).toHaveCount(0);
	} finally {
		await page.close();
	}
});

// A browser without WebAuthn: the setup screen says so and offers the link for Safari. Nothing is
// made here, so the setup stays open for the owner.
setup(
	'a browser without passkeys: setup says so, and copies the link for Safari',
	async ({ context }) => {
		const token = process.env.E2E_SETUP_TOKEN;
		expect(token, 'global setup mints the setup token').toBeTruthy();
		const page = await context.newPage();
		try {
			await page.addInitScript(() => {
				delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential;
			});
			await openSetupInApp(page, token);
			await expect(
				page.getByRole('heading', { level: 1, name: 'Not in this browser' })
			).toBeVisible();
			await expect(page.getByTestId('owner-name')).toHaveCount(0);
			await expect(page.getByTestId('create-passkey')).toHaveCount(0);
			await auditBothThemes(page, 'setup without passkeys');
			await context.grantPermissions(['clipboard-read', 'clipboard-write']);
			await page.getByTestId('copy-safari-link').click();
			await expect(toastWith(page, 'Link copied')).toBeVisible();
			expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
		} finally {
			await page.close();
		}
	}
);

setup(
	'owner completes first-run setup with a real passkey',
	async ({ page, context }, testInfo) => {
		// Both setup screens are checked, captured and audited at two sizes.
		setup.slow();
		const token = process.env.E2E_SETUP_TOKEN;
		expect(token, 'global setup mints the setup token').toBeTruthy();
		const errors = trackConsoleErrors(page);

		// Without the right token the setup URL does not exist: the designed 404, the same for all.
		for (const url of ['/setup', '/setup?token=not-the-token-but-long-enough']) {
			expect((await page.request.get(url)).status(), url).toBe(404);
		}
		// The designed 404 is the page's own: a page of its own, so its failed load is not an error here.
		const closedPage = await context.newPage();
		try {
			const closed = await closedPage.goto('/setup');
			expect(closed?.status()).toBe(404);
			await expect(
				closedPage.getByRole('heading', { level: 1, name: 'This coach has an owner' })
			).toBeVisible();
			await expect(closedPage.getByTestId('setup-go-signin')).toHaveText('Go to sign in');
			await expect(closedPage.getByTestId('setup-go-signin')).toHaveAttribute('href', '/');
			await auditBothThemes(closedPage, 'setup closed');
		} finally {
			await closedPage.close();
		}

		const authenticator = await addVirtualAuthenticator(page);
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await openSetupInApp(page, token);
		await expect(page.getByRole('heading', { level: 1, name: 'Make it yours' })).toBeVisible();
		await captureScreen(page, testInfo, 'setup');
		await auditBothThemes(page, 'setup');
		await atDesktopWidth(page, testInfo, 'setup-desktop', 'setup');

		// The name is required (designed inline error).
		await page.getByTestId('create-passkey').click();
		await expect(page.getByText('Enter your name first.')).toBeVisible();
		await page.getByTestId('owner-name').fill('Niko Cruz');
		await page.getByTestId('create-passkey').click();

		// Recovery codes, shown exactly once. The button is the acknowledgement: it is enabled at once.
		await expect(page.getByTestId('setup-codes')).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Keep these safe' })).toBeVisible();
		const codes = await page.getByTestId('recovery-code').locator('.value').allTextContents();
		expect(codes).toHaveLength(10);
		for (const code of codes) expect(code).toMatch(SIX_GROUP_CODE);
		await expect(page.getByTestId('setup-done')).toBeEnabled();
		await captureScreen(page, testInfo, 'setup-recovery-codes');
		await auditBothThemes(page, 'recovery codes');
		await atDesktopWidth(page, testInfo, 'recovery-codes-desktop', 'recovery codes');
		await expectRecoveryCodesFit(page, { wholePage: true });

		const [download] = await Promise.all([
			page.waitForEvent('download'),
			page.getByTestId('download-codes').click()
		]);
		expect(download.suggestedFilename()).toBe('performance-coach-recovery-codes.txt');
		const text = await download
			.createReadStream()
			.then((stream) => new Response(stream as unknown as ReadableStream).text());
		for (const code of codes) expect(text).toContain(code);

		await page.getByTestId('copy-codes').click();
		await expect(page.getByText('Recovery codes copied')).toBeVisible();
		expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(codes[0]);

		// Back before the codes are saved: the sheet asks, and "Go back and save them" keeps them.
		await page.goBack();
		await expect(page.getByTestId('leave-codes-sheet')).toBeVisible();
		await auditBothThemes(page, 'leave sheet');
		await page.getByTestId('leave-stay').click();
		await expect(page.getByTestId('leave-codes-sheet')).toBeHidden();
		await expect(page.getByTestId('recovery-code')).toHaveCount(10);
		await expect(page.getByTestId('setup-codes')).toBeVisible();

		await page.getByTestId('setup-done').click();
		await expect(page).toHaveURL(/\/today$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

		// The authenticator holds a discoverable passkey for this RP; the server stored hashes only.
		const credentials = await authenticator.credentials();
		expect(credentials).toHaveLength(1);
		expect(credentials[0]).toMatchObject({ rpId: 'localhost' });
		const [owner] = await query<{ display_name: string; setup: boolean }>(
			'select display_name, setup_completed_at is not null as setup from owners'
		);
		expect(owner).toEqual({ display_name: 'Niko Cruz', setup: true });
		const stored = await query<{ code_hash: string }>('select code_hash from recovery_codes');
		expect(stored).toHaveLength(10);
		expect(JSON.stringify(stored)).not.toContain(codes[0]);

		// Setup is gone for good, even with the right token.
		expect((await page.request.get(`/setup?token=${token}`)).status()).toBe(404);

		// One more owner passkey per worker, each on a device of its own, added while this session
		// is fresh (setup just verified a passkey, so no step-up) and kept with its private key.
		const ownerPasskeys: StoredPasskey[] = [];
		for (let i = 0; i < testInfo.config.workers; i++) {
			const device = await context.newPage();
			const key = await addVirtualAuthenticator(device);
			await device.goto('/profile/security');
			// Hydrated first: a tap on the server-rendered button before then does nothing.
			await device.waitForLoadState('networkidle');
			await device.getByTestId('add-passkey').click();
			await expect(toastWith(device, /Passkey added: /)).toBeVisible();
			ownerPasskeys.push(...(await key.credentials()));
			await device.close();
		}
		expect(ownerPasskeys).toHaveLength(testInfo.config.workers);
		saveOwnerPasskeys(ownerPasskeys);

		expect(errors).toEqual([]);
		await context.storageState({ path: STATE });
	}
);
