/**
 * The screens outside the app shell in a desktop window (docs/design-system.md, Responsive
 * layout → Screens). Sign-in is Instrument v2's AuthScreen (v2/04a): from 1024 px one 480 px
 * column, centred in the window, its question 72/76, with no card; every state it shows is opened
 * here and checked in that column. Recovery and the recovery session's new passkey keep
 * AuthScreenLegacy until v2/04b: the brand and the headline on the left and the action panel, as
 * a card, on the right, vertically centred. First-run setup and its recovery codes exist only
 * once, so auth.setup.ts checks them at this size on the same page.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { relyingPartyFor } from '../src/lib/server/auth/relying-party';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	DESKTOP_WIDTHS,
	expectCardBeside,
	expectNoSideScroll
} from './desktop';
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
import { ownerPasskey, withoutPasskeyAutofill } from './webauthn';

test.use({ ...DESKTOP, storageState: signedOut });

const headlineOf = (page: Page) => page.getByRole('heading', { level: 1 });
/** AuthScreen's action card: its body (notices) and its panel (the controls), inside <main>. */
const cardOf = (page: Page) => page.locator('main#main > :is(.body, .panel)');
const panelOf = (page: Page) => page.locator('main#main > .panel');

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	expect(box, `${locator} is on the page`).not.toBeNull();
	return box!;
}

/** A length token (e.g. `--content-wide: 72rem`) in CSS pixels. */
const tokenPx = (page: Page, token: string) =>
	page.evaluate((name) => {
		const probe = document.createElement('div');
		probe.style.width = `var(${name})`;
		document.body.append(probe);
		const width = probe.getBoundingClientRect().width;
		probe.remove();
		return width;
	}, token);

/** The width the page lays out in (less the scrollbar gutter base.css keeps). */
const layoutWidth = (page: Page) =>
	page.evaluate(() => document.documentElement.getBoundingClientRect().width);

/**
 * The two-column frame: the brand above the headline at the left, the card beside it (each of
 * `contains` inside it), the footer under the headline and left of the card, and the frame no
 * wider than --content-wide, centred.
 */
async function expectDesktopFrame(page: Page, contains: Locator[] = []) {
	await page.evaluate(() => document.fonts.ready);
	const headline = headlineOf(page);
	await expectCardBeside(page, { card: cardOf(page), beside: headline, contains });
	const title = await boxOf(headline);
	const brand = await boxOf(page.locator('.brand'));
	expect(Math.abs(brand.x - title.x), 'the brand row is above the headline').toBeLessThanOrEqual(1);
	expect(brand.y + brand.height).toBeLessThanOrEqual(title.y);
	const footer = page.locator('footer');
	if (await footer.count()) {
		const box = await boxOf(footer);
		const card = await boxOf(panelOf(page));
		expect(Math.abs(box.x - title.x), 'the footer starts under the headline').toBeLessThanOrEqual(
			1
		);
		expect(box.x + box.width, 'the footer ends left of the card').toBeLessThanOrEqual(card.x);
	}
	const frame = await boxOf(page.locator('main#main').locator('..'));
	const wide = await tokenPx(page, '--content-wide');
	expect(frame.width, 'the frame is at most --content-wide').toBeLessThanOrEqual(wide + 1);
	const width = await layoutWidth(page);
	expect(
		Math.abs(frame.x - (width - frame.x - frame.width)),
		'the frame is centred'
	).toBeLessThanOrEqual(1);
	await expectNoSideScroll(page);
}

/**
 * Sign-in's column (AuthScreen): <main> is one 480 px column centred in the window, its middle
 * within 10% of the window's height of the window's middle, its question 72 px, every control in
 * it inside the unscrolled window, each of `contains` (a line, a control) inside it, and nothing
 * scrolls sideways.
 */
async function expectSignInColumn(page: Page, contains: Locator[] = []) {
	await page.evaluate(() => document.fonts.ready);
	const main = page.locator('main#main');
	const column = await boxOf(main);
	const problems: string[] = [];
	if (Math.abs(column.width - 480) > 1) problems.push(`the column is ${column.width}px wide`);
	const width = await layoutWidth(page);
	const off = column.x - (width - column.x - column.width);
	if (Math.abs(off) > 1) problems.push(`the column is ${off.toFixed(1)}px off the window's centre`);
	const { scrollY, height } = await page.evaluate(() => ({
		scrollY: window.scrollY,
		height: window.innerHeight
	}));
	const middle = column.y + scrollY + column.height / 2;
	if (Math.abs(middle - height / 2) > height * 0.1) {
		problems.push(`the column's middle is at ${middle.toFixed(1)}px in a ${height}px window`);
	}
	for (const control of await main.locator('a[href], button').all()) {
		if (!(await control.isVisible())) continue;
		const box = await boxOf(control);
		if (box.y + scrollY < 0 || box.y + box.height + scrollY > height + 1) {
			problems.push(`${control} is outside the unscrolled window`);
		}
	}
	for (const inner of contains) {
		const box = await boxOf(inner);
		const within =
			box.x >= column.x - 1 &&
			box.x + box.width <= column.x + column.width + 1 &&
			box.y >= column.y - 1 &&
			box.y + box.height <= column.y + column.height + 1;
		if (!within) problems.push(`${inner} is outside the column`);
	}
	expect(problems).toEqual([]);
	const titleSize = await headlineOf(page).evaluate((el) => getComputedStyle(el).fontSize);
	expect(titleSize, 'the question is 72/76 at a desk').toBe('72px');
	await expectNoSideScroll(page);
}

/** No WCAG A/AA violations in the dark theme, then in the light one. */
async function auditBothThemes(page: Page, label: string) {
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

/** What has focus: the skip link, `main`, or the focused control's test id. */
const focused = (page: Page) =>
	page.evaluate(() => {
		const el = document.activeElement as HTMLElement;
		if (el.matches('.skip-link')) return 'skip';
		if (el.matches('main#main')) return 'main';
		return el.dataset.testid ?? el.outerHTML.slice(0, 60);
	});

/**
 * The skip link moves focus to <main>, and the next Tab stops go through the panel's controls (on
 * sign-in, the column's) in the order they read.
 */
async function expectSkipIntoPanel(page: Page, controls: string[], panel = panelOf(page)) {
	await page.getByRole('link', { name: 'Skip to content' }).focus();
	await page.keyboard.press('Enter');
	await expect(page.locator('main#main')).toBeFocused();
	const stops: string[] = [];
	for (let i = 0; i < controls.length; i++) {
		await page.keyboard.press('Tab');
		stops.push(await focused(page));
	}
	expect(stops, 'Tab from <main> goes through the panel').toEqual(controls);
	const tops: number[] = [];
	for (const id of controls) tops.push((await boxOf(page.getByTestId(id))).y);
	expect(tops, 'the controls read top to bottom in focus order').toEqual(
		[...tops].sort((a, b) => a - b)
	);
	for (const id of controls) await expect(panel.getByTestId(id)).toBeVisible();
}

test.describe('sign-in and recovery at 1440 × 900', () => {
	test('sign-in: one 480 px column in the middle of the window, every way in above the fold', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await gotoHydrated(page, '/');
		await expect(headlineOf(page)).toHaveText('Is this you?');
		await expectSignInColumn(page);
		await expect(page.getByTestId('passkey-signin')).toBeInViewport();
		await expect(page.getByTestId('use-recovery-code')).toBeInViewport();
		await captureScreen(page, testInfo, 'landing-desktop');
		await auditBothThemes(page, 'sign-in');

		// Tab from the top of the page: the skip link, then the column's controls as they read.
		await page.keyboard.press('Tab');
		const stops = [await focused(page)];
		for (let i = 0; i < 2; i++) {
			await page.keyboard.press('Tab');
			stops.push(await focused(page));
		}
		expect(stops).toEqual(['skip', 'passkey-signin', 'use-recovery-code']);
		await expectSkipIntoPanel(
			page,
			['passkey-signin', 'use-recovery-code'],
			page.locator('main#main')
		);
		expect(errors).toEqual([]);
	});

	test('recovery: the code form in the card, beside the headline', async ({ page }, testInfo) => {
		await gotoHydrated(page, '/recover');
		await expect(headlineOf(page)).toHaveText('Lost your passkey?');
		await expectDesktopFrame(page);
		await captureScreen(page, testInfo, 'recover-desktop');
		await auditBothThemes(page, 'recover');
		await expectSkipIntoPanel(page, ['recovery-code-input', 'recovery-submit']);
	});

	test('no sideways scroll from 1024 to 1920 px, and one column again at 1023 px', async ({
		page
	}) => {
		// Sign-in: its 480 px column, centred, at every desktop width.
		await page.setViewportSize(DESKTOP.viewport);
		await gotoHydrated(page, '/');
		for (const width of DESKTOP_WIDTHS) {
			await page.setViewportSize({ width, height: 900 });
			await expectSignInColumn(page);
		}
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await expectNoSideScroll(page);
		{
			const title = await boxOf(headlineOf(page));
			const button = await boxOf(page.getByTestId('passkey-signin'));
			expect(button.y, '/ at 1023px: the button is under the question').toBeGreaterThanOrEqual(
				title.y + title.height
			);
			expect(Math.abs(button.x - title.x), '/ at 1023px: one column').toBeLessThanOrEqual(1);
			// The phone's column at the readable width, centred.
			const frame = await boxOf(page.locator('main#main').locator('..'));
			const readable = await tokenPx(page, '--content-readable');
			expect(Math.abs(frame.width - readable), `/ at 1023px: ${frame.width}px`).toBeLessThanOrEqual(
				1
			);
			const width = await layoutWidth(page);
			expect(Math.abs(frame.x - (width - frame.x - frame.width))).toBeLessThanOrEqual(1);
		}

		// Recovery: still the legacy card beside the headline (until v2/04b).
		const path = '/recover';
		await page.setViewportSize(DESKTOP.viewport);
		await page.goto(path);
		await page.evaluate(() => document.fonts.ready);
		for (const width of DESKTOP_WIDTHS) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
			const title = await boxOf(headlineOf(page));
			const panel = await boxOf(panelOf(page));
			expect(panel.x, `${path} at ${width}px: the card is beside the headline`).toBeGreaterThan(
				title.x + title.width
			);
		}

		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await expectNoSideScroll(page);
		const title = await boxOf(headlineOf(page));
		const panel = await boxOf(panelOf(page));
		expect(panel.y, `${path} at 1023px: the panel is under the headline`).toBeGreaterThanOrEqual(
			title.y + title.height
		);
		expect(Math.abs(panel.x - title.x), `${path} at 1023px: one column`).toBeLessThanOrEqual(1);
		// The single column takes the readable width on a tablet, centred.
		const frame = await boxOf(page.locator('main#main').locator('..'));
		const readable = await tokenPx(page, '--content-readable');
		expect(
			Math.abs(frame.width - readable),
			`${path} at 1023px: ${frame.width}px`
		).toBeLessThanOrEqual(1);
		const width = await layoutWidth(page);
		expect(Math.abs(frame.x - (width - frame.x - frame.width))).toBeLessThanOrEqual(1);
	});
});

test.describe('every state of sign-in in its column, and of recovery in the card', () => {
	test('signed out: the line sits in the column above the way back in', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/?signedOut=1');
		const notice = page.getByTestId('signed-out-notice');
		await expect(notice).toBeVisible();
		// A desk's words: this computer, not this phone.
		await expect(notice).toHaveText(
			'Signed out · Nothing of yours is left on this computer. Your passkey opens it again.',
			{ useInnerText: true }
		);
		await expectSignInColumn(page, [notice, page.getByTestId('passkey-signin')]);
		await captureScreen(page, testInfo, 'signed-out-desktop');
		await auditBothThemes(page, 'signed out');
	});

	test('a refused passkey: the error in the column, and Sign in works again', async ({
		page
	}, testInfo) => {
		// Every spec signs in from the same address: start from a fresh sign-in budget.
		await query(`delete from auth_rate_limits where key like 'signin.%'`);
		const authenticator = await ownerPasskey(page, testInfo);
		await withoutPasskeyAutofill(page);
		await authenticator.setUserVerified(false); // Face ID fails: user verification is required
		await gotoHydrated(page, '/');
		await page.getByTestId('passkey-signin').click();
		const error = page.getByTestId('signin-error');
		await expect(error).toBeVisible();
		await expect(error).toHaveAttribute('role', 'alert');
		await expect(page.getByTestId('passkey-signin')).toHaveText('Try again');
		await expectSignInColumn(page, [error]);
		await captureScreen(page, testInfo, 'sign-in-error-desktop');
		await auditBothThemes(page, 'sign-in error');

		await authenticator.setUserVerified(true);
		await page.getByTestId('passkey-signin').click();
		await expect(page).toHaveURL(/\/today$/);
	});

	test('a browser without passkeys: no Sign in, recovery and the Safari link offered, in the column', async ({
		page,
		context
	}, testInfo) => {
		await page.addInitScript(() => {
			delete (window as { PublicKeyCredential?: unknown }).PublicKeyCredential;
		});
		await gotoHydrated(page, '/');
		await expect(headlineOf(page)).toHaveText('Not in this browser');
		await expect(page.getByTestId('signin-screen').locator('p')).toHaveText(
			'It can’t use passkeys. Open the coach in Safari on your iPhone.'
		);
		await expect(page.getByTestId('passkey-signin')).toHaveCount(0);
		const recovery = page.getByTestId('use-recovery-code');
		await expect(recovery).toBeEnabled();
		await expect(recovery).toHaveText('Use a recovery code');
		await expect(recovery).toHaveAttribute('href', '/recover');
		const copy = page.getByTestId('copy-safari-link');
		await expect(copy).toBeVisible();
		await expectSignInColumn(page, [recovery, copy]);
		await captureScreen(page, testInfo, 'no-passkeys-desktop');
		await auditBothThemes(page, 'no passkeys');

		// The link to open in Safari: this page's address, copied, and said so.
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await copy.click();
		await expect(toastWith(page, 'Link copied')).toBeVisible();
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
	});

	test.describe('with the sign-in page’s data in the test’s hands', () => {
		// page.route never sees a request from a page the service worker controls on WebKit, and
		// the worker takes control during gotoHydrated (clients.claim): the rewritten __data.json
		// would reach the server instead. Chromium routes that request either way.
		test.use({ serviceWorkers: 'block' });

		/**
		 * Open sign-in by a client-side navigation from /recover, its data rewritten to say the
		 * address is refused for `reason`, with `signInUrl` as the address passkeys work at.
		 */
		async function openRefused(page: Page, reason: string, signInUrl: string | null) {
			await page.route(
				(url) => url.pathname === '/__data.json',
				async (route) => {
					const response = await route.fetch();
					// SvelteKit's data: per node, devalue's flat form (values by index, objects of indexes).
					const body = (await response.json()) as { nodes: ({ data?: unknown[] } | null)[] };
					for (const node of body.nodes) {
						const values = node?.data;
						const data = values?.[0];
						if (!values || typeof data !== 'object' || !data || !('unavailable' in data)) continue;
						const refusal = {
							reason: values.push(reason) - 1,
							signInUrl: values.push(signInUrl) - 1
						};
						Object.assign(data, { unavailable: values.push(refusal) - 1 });
					}
					await route.fulfill({ response, json: body });
				}
			);
			await gotoHydrated(page, '/recover');
			await page.getByRole('link', { name: 'Back to sign in' }).click();
			await expect(page).toHaveURL(/\/$/);
			await expect(headlineOf(page)).toHaveText('Wrong address');
		}

		test('an address passkeys cannot use: the reason names localhost, in the column', async ({
			page
		}, testInfo) => {
			// What the test relying party says of the app opened on 127.0.0.1. The e2e server pins its
			// origin (ORIGIN, adapter-node), so it calls every address localhost: the refusal reaches
			// the sign-in page as that route's own data, on a client-side navigation to it.
			const verdict = relyingPartyFor(
				{ appEnv: 'test' },
				new URL(ORIGIN.replace('//localhost', '//127.0.0.1'))
			);
			expect(verdict.ok).toBe(false);
			const { reason, signInUrl } = verdict as { reason: string; signInUrl?: string };
			expect(reason).toContain('http://localhost');
			expect(signInUrl, 'locally, no address to send the owner to').toBeUndefined();
			await openRefused(page, reason, null);
			const lede = page.getByTestId('signin-screen').locator('p');
			await expect(lede).toHaveText(reason);
			await expect(page.getByTestId('passkey-signin')).toHaveCount(0);
			await expect(page.getByTestId('use-recovery-code')).toHaveCount(0);
			await expect(page.getByTestId('open-signin-url')).toHaveCount(0);
			await expectSignInColumn(page, [lede]);
			await captureScreen(page, testInfo, 'unavailable-desktop');
			await auditBothThemes(page, 'unavailable address');
		});

		test('an address passkeys cannot use, with the one they can: one button opens it', async ({
			page
		}, testInfo) => {
			const signInUrl = 'https://coach.example.test';
			await openRefused(page, `Passkeys work only on ${signInUrl}.`, signInUrl);
			await expect(page.getByTestId('signin-screen').locator('p')).toHaveText(
				'Your passkey only works at coach.example.test.'
			);
			const open = page.getByRole('link', { name: 'Open coach.example.test' });
			await expect(open).toHaveAttribute('href', signInUrl);
			await expect(open).toHaveAttribute('data-testid', 'open-signin-url');
			await expect(page.getByTestId('passkey-signin')).toHaveCount(0);
			await expect(page.getByTestId('use-recovery-code')).toHaveCount(0);
			await expectSignInColumn(page, [open]);
			await captureScreen(page, testInfo, 'unavailable-sign-in-url-desktop');
			await auditBothThemes(page, 'unavailable address with its sign-in address');
		});
	});

	test('a wrong recovery code: the error under the field, in the card', async ({
		page
	}, testInfo) => {
		try {
			await gotoHydrated(page, '/recover');
			await page.getByTestId('recovery-code-input').fill('AAAA-BBBB-CCCC-DDDD');
			await page.getByTestId('recovery-submit').click();
			const error = page.getByRole('alert').filter({ hasText: "That code didn't work" });
			await expect(error).toBeVisible();
			await expectDesktopFrame(page, [error]);
			await captureScreen(page, testInfo, 'recover-error-desktop');
			await auditBothThemes(page, 'recover error');
		} finally {
			// Wrong codes count against one per-client limit every spec shares (policy.ts).
			await query(`delete from auth_rate_limits where key like 'recovery:ip:%'`);
		}
	});

	test('after a recovery code: a new passkey, its controls first after the skip link', async ({
		page,
		context
	}, testInfo) => {
		// A recovery session without burning a code: a test session given the columns
		// redeemRecoveryCode sets (kind and method recovery, 15 minutes to live).
		const minted = await context.request.post('/api/test-support/session', {
			headers: SAME_ORIGIN
		});
		expect(minted.status()).toBe(200);
		const { sessionId } = (await minted.json()) as { sessionId: string };
		try {
			await query(
				`update auth_sessions
				 set kind = 'recovery', method = 'recovery',
				     expires_at = created_at + interval '15 minutes',
				     absolute_expires_at = created_at + interval '15 minutes'
				 where id = $1`,
				[sessionId]
			);
			await gotoHydrated(page, '/recover/passkey');
			await expect(page.getByTestId('recover-passkey-screen')).toBeVisible();
			const codesLeft = page.getByTestId('codes-left');
			await expect(codesLeft).toContainText(/recovery codes? left/);
			await expectDesktopFrame(page, [codesLeft]);
			await captureScreen(page, testInfo, 'recover-passkey-desktop');
			await auditBothThemes(page, 'recover passkey');
			await expectSkipIntoPanel(page, ['create-recovery-passkey', 'recover-cancel']);
		} finally {
			await query(
				`update auth_sessions set revoked_at = now(), revoked_reason = 'signout' where id = $1`,
				[sessionId]
			);
		}
	});
});
