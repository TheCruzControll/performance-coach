import { expect, test, type Page } from '@playwright/test';
import { isDesktopPage } from './desktop';
import { moreSheet, openMore } from './program-support';
import {
	captureScreen,
	gotoHydrated,
	openProfile,
	profileEntry,
	SCREENS,
	signedOut,
	TABS,
	trackConsoleErrors
} from './support';

/**
 * Share of the primary nav's colour channels that two full-viewport screenshots of a screen
 * paint more than an eighth of the range apart: 0 when the nav looks the same in both. Both shots
 * are cropped to the nav's bounding box, so this compares the tab bar on a phone and the rail in a
 * desktop window, never the page beside it.
 */
async function navDifference(page: Page, a: Buffer, b: Buffer): Promise<number> {
	const nav = await page.getByRole('navigation', { name: 'Primary' }).boundingBox();
	expect(nav, 'the primary nav is on the page').not.toBeNull();
	return page.evaluate(
		async ({ first, second, box }) => {
			const pixels = async (base64: string) => {
				const png = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
				const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
				const scale = image.width / innerWidth;
				const canvas = Object.assign(document.createElement('canvas'), {
					width: Math.max(1, Math.round(box.width * scale)),
					height: Math.max(1, Math.round(box.height * scale))
				});
				const context = canvas.getContext('2d')!;
				context.drawImage(image, -Math.round(box.x * scale), -Math.round(box.y * scale));
				return context.getImageData(0, 0, canvas.width, canvas.height).data;
			};
			const [x, y] = await Promise.all([pixels(first), pixels(second)]);
			const differing = x.filter((value, i) => i % 4 < 3 && Math.abs(value - y[i]!) > 32);
			return differing.length / ((x.length * 3) / 4);
		},
		{ first: a.toString('base64'), second: b.toString('base64'), box: nav! }
	);
}

test.describe('app shell on an iPhone viewport', () => {
	test('the sign-in screen is the landing page; signed in, / goes to Today', async ({
		page,
		browser,
		browserName
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await page.goto('/');
		await expect(page).toHaveURL(/\/today$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		expect(errors).toEqual([]);

		const context = await browser.newContext({ storageState: signedOut });
		const signIn = await context.newPage();
		const signInErrors = trackConsoleErrors(signIn);
		await signIn.goto('/');
		// The frame is there in every state; which question it asks depends on WebAuthn (below).
		await expect(signIn.getByTestId('signin-screen')).toBeVisible();
		// A button only: no passkey field for the browser's autofill (the owner's decision, v2/04).
		await expect(signIn.getByRole('textbox')).toHaveCount(0);

		// Passkey sign-in is offered exactly when the browser has WebAuthn: once hydrated, the
		// screen asks passkeySupport() and otherwise says so and points to recovery. Some of CI's
		// Linux WebKit builds have none, so ask this page the app's own question
		// (@simplewebauthn/browser's browserSupportsWebAuthn), after the network settles: by then
		// the screen has hydrated and loaded the library that answers it.
		await signIn.waitForLoadState('networkidle');
		const webauthn = await signIn.evaluate(
			() => typeof globalThis.PublicKeyCredential === 'function'
		);
		if (browserName === 'chromium') expect(webauthn, 'Chromium always has WebAuthn').toBe(true);
		const passkeySignIn = signIn.getByTestId('passkey-signin');
		const recovery = signIn.getByTestId('use-recovery-code');
		await expect(recovery).toBeVisible();
		await expect(recovery).toHaveAttribute('href', '/recover');
		if (webauthn) {
			await expect(passkeySignIn).toBeEnabled();
			await expect(passkeySignIn).toHaveText('Sign in with passkey');
			await expect(signIn.getByRole('heading', { level: 1, name: 'Is this you?' })).toBeVisible();
			await expect(signIn.getByRole('heading', { name: 'Not in this browser' })).toHaveCount(0);
			await expect(recovery).toHaveText('Lost your passkey?');
			await expect(signIn.getByRole('link', { name: 'Lost your passkey?' })).toHaveAttribute(
				'href',
				'/recover'
			);
		} else {
			// No dead button: the way in left is the recovery code, as the screen's title says.
			await expect(
				signIn.getByRole('heading', { level: 1, name: 'Not in this browser' })
			).toBeVisible();
			await expect(passkeySignIn).toHaveCount(0);
			await expect(recovery).toHaveText('Use a recovery code');
		}
		await captureScreen(signIn, testInfo, 'landing');

		if (!webauthn) {
			// The way in that is left: the recovery link opens recovery.
			await recovery.click();
			await expect(signIn).toHaveURL(/\/recover$/);
			await expect(
				signIn.getByRole('heading', { level: 1, name: 'Enter a recovery code' })
			).toBeVisible();
		}
		expect(signInErrors).toEqual([]);
		await context.close();
	});

	test('signed in, Today and Train name the training profile as the next step', async ({
		page
	}) => {
		// The functional suites run on a blank training profile: Today starts its setup.
		await page.goto('/today');
		const setup = page.getByTestId('today-setup');
		await expect(setup).toContainText('Set up your training profile');
		await expect(setup.getByRole('link', { name: 'Start setup' })).toHaveAttribute(
			'href',
			'/onboarding'
		);
		// The owner is already signed in with a passkey: never point them back at it.
		await expect(setup).not.toContainText(/passkey|sign.in/i);

		// With no program and the profile not yet complete, Train sends the owner to it.
		await page.goto('/train');
		const empty = page.getByTestId('train-empty');
		await expect(empty).toContainText('Finish setting up your profile, then I can plan week 1.');
		await expect(page.getByTestId('train-next')).toHaveText('Finish setup');
		await expect(page.getByTestId('train-next')).toHaveAttribute('href', '/profile');
		await expect(empty).not.toContainText(/passkey|sign.in/i);
	});

	test('shell renders with the bottom navigation inside the safe viewport', async ({
		page
	}, testInfo) => {
		test.skip(
			isDesktopPage(page),
			'the bar is a phone layout: shell.desktop.e2e.ts checks the rail at desktop width'
		);
		await page.goto('/today');
		const viewport = page.viewportSize();
		expect(viewport?.width).toBeLessThanOrEqual(430);

		const nav = page.getByRole('navigation', { name: 'Primary' });
		await expect(nav).toBeVisible();
		await expect(nav.getByRole('link')).toHaveCount(TABS.length);
		await expect(nav.getByRole('link')).toHaveText(['Today', 'Train', 'Progress', 'Coach']);
		await expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
		// The current tab is text colour and 600, the others tertiary and 400: no pill, no accent.
		const light = (await page.locator('html').getAttribute('data-theme')) === 'light';
		const current = nav.getByRole('link', { name: 'Today' });
		await expect(current).toHaveCSS('color', light ? 'rgb(17, 17, 19)' : 'rgb(242, 242, 238)');
		await expect(current).toHaveCSS('font-weight', '600');
		const other = nav.getByRole('link', { name: 'Train' });
		await expect(other).toHaveCSS('color', light ? 'rgb(102, 102, 110)' : 'rgb(134, 134, 142)');
		await expect(other).toHaveCSS('font-weight', '400');
		for (const background of await nav
			.locator('*')
			.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor))) {
			expect(background, 'no accent fill in the tab bar').not.toBe('rgb(255, 176, 46)');
		}

		// Pinned to the bottom edge, full width, every tab 64 px wide and at least 44px tall.
		const box = await nav.boundingBox();
		expect(box).not.toBeNull();
		expect(Math.round(box!.y + box!.height)).toBe(viewport!.height);
		expect(Math.round(box!.width)).toBe(viewport!.width);
		for (const link of await nav.getByRole('link').all()) {
			const b = await link.boundingBox();
			expect(Math.round(b!.width)).toBe(64);
			expect(b!.height).toBeGreaterThanOrEqual(44);
		}

		// The bar is a solid canvas, not glass: the content scrolls under it.
		await expect(nav).toHaveCSS(
			'background-color',
			light ? 'rgb(244, 244, 240)' : 'rgb(10, 10, 11)'
		);
		await expect(nav).toHaveCSS('backdrop-filter', 'none');
		// The page gutter is 28 px everywhere but a run's and a class's workout (20 px until v2/13).
		await expect(page.locator('#main')).toHaveCSS('padding-left', '28px');
		await captureScreen(page, testInfo, 'today');
	});

	test('Profile opens from the avatar on Today, and its back link returns there', async ({
		page
	}) => {
		test.skip(
			isDesktopPage(page),
			'the avatar is hidden from 1024 px: the rail foot opens Profile there'
		);
		await page.goto('/today');
		const avatar = page.getByTestId('today-avatar');
		await expect(avatar).toHaveAccessibleName('Profile');
		const box = await avatar.boundingBox();
		expect(box).toMatchObject({ width: 32, height: 32 });
		expect(
			parseFloat(await avatar.evaluate((el) => getComputedStyle(el).borderRadius))
		).toBeGreaterThanOrEqual(16);

		await avatar.click();
		await expect(page).toHaveURL(/\/profile$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();

		const back = page.getByTestId('back-to-today');
		await expect(back).toBeVisible();
		await expect(back).toHaveCSS('font-size', '15px');
		await back.click();
		await expect(page).toHaveURL(/\/today$/);
	});

	test('each Security screen’s back link is as wide as its words', async ({ page }) => {
		test.skip(
			isDesktopPage(page),
			'from 1024 px the back link is hidden: Profile’s list is the way'
		);
		for (const [path, testId] of [
			['/profile/security', 'back-to-profile'],
			['/profile/security/codes', 'back-to-security'],
			['/profile/security/devices', 'back-to-security'],
			['/profile/security/activity', 'back-to-security']
		] as const) {
			await page.goto(path);
			const back = page.getByTestId(testId);
			await expect(back).toBeVisible();
			// The link against its chevron and words: in a flex column it would stretch to the column.
			const { link, words } = await back.evaluate((el) => {
				const range = document.createRange();
				range.selectNodeContents(el);
				return {
					link: el.getBoundingClientRect().width,
					words: range.getBoundingClientRect().width
				};
			});
			expect(
				link - words,
				`${path}: ${link}px of link for ${words}px of words`
			).toBeLessThanOrEqual(1);
		}
	});

	test('Profile is one list, each row with its answer, then About this app with Backups first', async ({
		page
	}) => {
		// Today makes the profile row, so the list's read-only load finds it.
		await gotoHydrated(page, '/today');
		await openProfile(page);
		const list = page.getByTestId('profile-list');
		// From 1024 px the headings are kept for assistive tech only.
		await expect(list.getByRole('heading', { level: 2 })).toHaveText([
			'You',
			'Training',
			'App',
			'Security'
		]);
		const goals = page.getByTestId('section-goals');
		await expect(goals).toHaveAccessibleName(/^Goals/);
		await expect(goals).toHaveAttribute('href', '/profile/goals');
		await expect(page.getByTestId('appearance-link')).toHaveAttribute(
			'href',
			'/profile/appearance'
		);
		// What the coach knows is a row of the App group, between Appearance and About this app.
		await expect(page.getByTestId('coach-knows-link')).toHaveAttribute('href', '/profile/coach');
		await expect(page.getByTestId('coach-knows-link')).toHaveAccessibleName(
			/^What the coach knows/
		);

		// A blank profile's units, at the row's end, 15 px: secondary in a 60 px row on a phone;
		// from 1024 px tertiary in a 44 px row (Paper, 14 · "Profile, goals").
		const desktop = isDesktopPage(page);
		const basics = page.getByTestId('section-basics');
		await expect(basics).toContainText('kg, km');
		const value = basics.locator('.value');
		await expect(value).toHaveCSS('color', desktop ? 'rgb(134, 134, 142)' : 'rgb(163, 163, 168)');
		await expect(value).toHaveCSS('font-size', '15px');
		const height = desktop ? 44 : 60;
		const row = await basics.boundingBox();
		expect(Math.abs(row!.height - height), `the row is ${height} px tall`).toBeLessThanOrEqual(1);

		// Setup is unfinished on a blank profile: "Finish setting up" tops the list, its title 600
		// and no hairline under it, and on a phone 16 px under the owner's name (Paper, 9 ·
		// "Finish setting up"). The welcome is not a step, so the row says nowhere it stopped.
		const setup = page.getByTestId('continue-setup');
		await expect(setup).toHaveAccessibleName(/^Finish setting up/);
		await expect(setup).toHaveAttribute('href', '/onboarding');
		await expect(setup.locator('.value')).toHaveCount(0);
		await expect(setup.locator('.title')).toHaveCSS('font-weight', '600');
		await expect(setup).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
		if (!desktop) {
			const name = await page.getByTestId('owner-name').boundingBox();
			const top = (await setup.boundingBox())!.y;
			const gap = top - (name!.y + name!.height);
			expect(Math.abs(gap - 16), `the row is ${gap} px under the name`).toBeLessThanOrEqual(1);
		}

		// About this app is a row in the App group, after Appearance, saying "All working" or
		// what needs a look once its checks have answered. From 1024 px it is the open side too.
		const aboutRow = page.getByTestId('about-link');
		await expect(aboutRow).toHaveAttribute('href', '/profile/about');
		await expect(aboutRow).toHaveAccessibleName(
			/^About this app\s*(All working|Data unavailable|Check backups)$/
		);
		await expect(aboutRow).not.toHaveAttribute('aria-current');
		await expect(page.getByTestId('db-status')).toBeVisible({ visible: desktop });

		// About this app's own screen: its status rows, Backups first, then Your data, Speed on
		// your devices, the version and the design system.
		await aboutRow.click();
		await expect(page).toHaveURL(/\/profile\/about$/);
		await expect(page.getByRole('heading', { level: 1, name: 'About this app' })).toBeVisible();
		const about = page.getByTestId('system-card');
		await expect(about.getByTestId('db-status')).toContainText('Connected');
		await expect(about.getByTestId('backup-status')).toBeVisible();
		await expect(about.locator('.row .title')).toHaveText([
			'Backups',
			'Your data',
			'Speed on your devices',
			'Version',
			'Design system'
		]);
		await expect(about.getByTestId('speed-row')).toHaveAttribute('href', '/profile/about/speed');
		await expect(about.getByTestId('design-link')).toHaveAttribute('href', '/design');
		// Environment is cut, and nothing on the screen is boxed.
		await expect(about).not.toContainText('Environment');
		await expect(page.locator('main .surface')).toHaveCount(0);
	});

	test('bottom navigation moves between all tabs', async ({ page }, testInfo) => {
		const errors = trackConsoleErrors(page);
		await page.goto('/today');
		const nav = page.getByRole('navigation', { name: 'Primary' });

		for (const tab of [...TABS.slice(1), TABS[0]]) {
			await nav.getByRole('link', { name: tab.label }).click();
			await expect(page).toHaveURL(new RegExp(`${tab.path}$`));
			await expect(page.getByRole('heading', { level: 1, name: tab.heading })).toBeVisible();
			await expect(nav.getByRole('link', { name: tab.label })).toHaveAttribute(
				'aria-current',
				'page'
			);
			await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
			if (tab.path === '/today') continue;
			const shot = await captureScreen(page, testInfo, tab.path.slice(1));

			// The shot shows the tab bar as a fresh load of the tab paints it (CI's WebKit once saved
			// tab-change shots without the bar, or with the page showing through it).
			await page.reload();
			await expect(page.getByRole('heading', { level: 1, name: tab.heading })).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			const fresh = await page.screenshot({ animations: 'disabled' });
			expect(await navDifference(page, shot, fresh), `${tab.label}: tab bar differs`).toBeLessThan(
				0.01
			);
		}
		expect(errors).toEqual([]);
	});

	test('key-screen screenshots wait for the tab change to finish', async ({ page }, testInfo) => {
		// A shot taken during the tab cross-fade can lose the tab bar on WebKit. Slow the fade so
		// it is certainly still running when the next tab's heading shows. Hydrated first: `load`
		// comes before SvelteKit has fetched its root error page and started the router, and a tap
		// before then is a full page load, which has no cross-fade.
		await gotoHydrated(page, '/today');
		await page.addStyleTag({
			content:
				'::view-transition-old(root), ::view-transition-new(root) { animation-duration: 2s !important; }'
		});
		// Checked with the pseudo-class, independently of captureScreen's activeViewTransition test.
		const transitioning = () =>
			page.evaluate(() => document.documentElement.matches(':active-view-transition'));
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Train' })
			.click();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
		expect(await transitioning(), 'the tab change is still running').toBe(true);

		// Note, instead of saving a picture, whether the tab change was over when it was taken.
		const midTransition: boolean[] = [];
		page.screenshot = async () => {
			midTransition.push(await transitioning());
			return Buffer.alloc(0);
		};
		await captureScreen(page, testInfo, 'train-settled');
		expect(midTransition, 'one shot, taken after the tab change ended').toEqual([false]);
	});

	// A navigation that starts before the last cross-fade is ready (Back then Forward, or a second
	// tap) skips it, and the browser rejects that cross-fade's `ready`: expected, so never an
	// unhandled rejection. Each cross-fade is held for two seconds, before or after its update, so
	// the second tap certainly lands in that window. The tap is dispatched, not clicked: a click
	// waits for animation frames, which the browser pauses while a cross-fade's update runs.
	for (const when of ['before', 'after'] as const) {
		test(`a tab change made while the last cross-fade is held ${when} its update reports no error`, async ({
			page
		}) => {
			await page.addInitScript((when) => {
				const start = document.startViewTransition?.bind(document);
				const held = { active: 0, overtaken: 0 };
				Object.assign(window, { __held: held });
				if (!start) return;
				const hold = async () => {
					held.active += 1;
					await new Promise((resolve) => setTimeout(resolve, 2000));
					held.active -= 1;
				};
				document.startViewTransition = ((update: () => unknown) => {
					if (held.active) held.overtaken += 1;
					return start(async () => {
						if (when === 'before') await hold();
						await update();
						if (when === 'after') await hold();
					});
				}) as typeof document.startViewTransition;
			}, when);
			const errors = trackConsoleErrors(page);
			const held = () =>
				page.evaluate(
					() => (window as unknown as { __held: { active: number; overtaken: number } }).__held
				);
			await gotoHydrated(page, '/today');
			const nav = page.getByRole('navigation', { name: 'Primary' });
			await nav.getByRole('link', { name: 'Train' }).click();
			if (when === 'after') {
				await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
			}
			await expect.poll(async () => (await held()).active, 'Train’s cross-fade is held').toBe(1);
			await nav.getByRole('link', { name: 'Progress' }).dispatchEvent('click');
			await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
			await expect.poll(() => page.evaluate(() => !document.activeViewTransition)).toBe(true);
			expect((await held()).overtaken, 'Progress’s cross-fade started during the hold').toBe(1);
			expect(errors).toEqual([]);
		});
	}

	test('no console errors on any screen, including interactive ones', async ({ page }) => {
		const errors = trackConsoleErrors(page);
		for (const path of [
			...SCREENS.map((t) => t.path),
			'/profile/security',
			'/profile/security/codes',
			'/profile/security/devices',
			'/profile/security/activity',
			'/design',
			'/offline'
		]) {
			await page.goto(path);
			await page.waitForLoadState('networkidle');
		}
		await gotoHydrated(page, '/train');
		await openMore(page);
		await page.getByTestId('open-plates').click();
		await expect(page.getByTestId('plates-sheet')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('plates-sheet')).toBeHidden();
		expect(errors).toEqual([]);
	});

	test('plate calculator sheet: stepper, unit switch, focus return', async ({ page }, testInfo) => {
		await gotoHydrated(page, '/train');
		// More from the keyboard, so its row holds the focus to come back to on every engine.
		const more = page.getByTestId('open-more');
		await more.focus();
		await page.keyboard.press('Enter');
		await expect(moreSheet(page)).toBeVisible();
		const opener = page.getByTestId('open-plates');
		await opener.click();

		const sheet = page.getByRole('dialog', { name: 'Plates per side' });
		await expect(sheet).toBeVisible();
		const result = sheet.getByTestId('plates-result');
		await expect(result).toHaveText('25 · 15');
		await expect(sheet.getByTestId('plates-caption')).toHaveText('kg on each side, heaviest first');

		await sheet.getByRole('button', { name: 'Increase Target weight' }).click();
		await expect(sheet.getByRole('spinbutton', { name: 'Target weight' })).toHaveAttribute(
			'aria-valuenow',
			'102.5'
		);
		await expect(result).toHaveText('25 · 15 · 1.25');
		await captureScreen(page, testInfo, 'plate-calculator');

		// Escape while typing cancels the edit only: the sheet (a modal <dialog>) stays open.
		const target = sheet.getByRole('spinbutton', { name: 'Target weight' });
		await target.click();
		await target.fill('140');
		await page.keyboard.press('Escape');
		// A closing sheet stays visible while it animates out, so check its open state too.
		await expect(page.getByTestId('plates-sheet')).toHaveClass(/\bvisible\b/);
		await expect(sheet).toBeVisible();
		await expect(target).toHaveAttribute('aria-valuenow', '102.5');
		await expect(target).not.toBeFocused();

		// The bar is a row that opens a pick-one sheet over the calculator's: a pick closes it, the
		// focus back on the row, which says the bar picked.
		const barRow = sheet.getByTestId('plates-bar-row');
		const bars = page.getByRole('dialog', { name: 'Bar', exact: true });
		await expect(barRow).toContainText('20 kg');
		// From the keyboard, so every engine has the row focused (WebKit focuses no button on a click).
		await barRow.focus();
		await page.keyboard.press('Enter');
		await bars.getByRole('radio', { name: '10 kg bar' }).click();
		await expect(bars).toBeHidden();
		await expect(barRow).toBeFocused();
		await expect(barRow).toContainText('10 kg');

		// A target lighter than the bar is explained, and the stepper cannot go below the bar.
		await target.focus();
		await page.keyboard.press('Home');
		await expect(target).toHaveAttribute('aria-valuenow', '10');
		await barRow.click();
		await bars.getByRole('radio', { name: '20 kg bar' }).click();
		await expect(bars).toBeHidden();
		await expect(sheet.getByTestId('plates-warning')).toContainText('Below the 20 kg bar');
		await expect(target).toHaveAttribute('aria-valuemin', '20');
		await captureScreen(page, testInfo, 'plate-calculator-below-bar');
		await target.fill('100');
		await page.keyboard.press('Enter');
		await expect(sheet.getByTestId('plates-warning')).toHaveCount(0);

		// Units are a pick-one row too.
		const unitsRow = sheet.getByTestId('plates-units-row');
		const unitsSheet = page.getByRole('dialog', { name: 'Units', exact: true });
		await unitsRow.click();
		await unitsSheet.getByRole('radio', { name: 'Pounds' }).click();
		await expect(unitsSheet).toBeHidden();
		await expect(unitsRow).toContainText('Pounds');
		await expect(target).toHaveAttribute('aria-valuenow', '220');
		await expect(result).toHaveText('45 · 35 · 5 · 2.5');
		await expect(sheet.getByTestId('plates-caption')).toHaveText('lb on each side, heaviest first');

		await sheet.getByRole('button', { name: 'Close' }).click();
		await expect(sheet).toBeHidden();
		await expect(opener).toBeFocused();
		// The calculator opened over More, which stayed open: Escape closes it, back to its row.
		await expect(moreSheet(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(moreSheet(page)).toBeHidden();
		await expect(more).toBeFocused();

		// The calculator's unit switch is local: the app-wide preference is still kg.
		await page.goto('/profile/appearance');
		const units = page.getByRole('group', { name: 'Weights on this device' });
		await expect(units.getByRole('radio', { name: 'Kilograms' })).toBeChecked();
	});

	test('a late animation frame never pulls focus back into a stepper the user left', async ({
		page
	}) => {
		// Slow devices (and busy CI) can run a frame scheduled on focus after the user already
		// pressed Escape or Enter. Make every frame late to turn that race into a certainty.
		await page.addInitScript(() => {
			const raf = window.requestAnimationFrame.bind(window);
			window.requestAnimationFrame = (cb) => {
				setTimeout(() => raf(cb), 400);
				return 0;
			};
		});
		// Hydrated first: a tap on the server-rendered row before then does nothing.
		await gotoHydrated(page, '/train');
		await openMore(page);
		await page.getByTestId('open-plates').click();
		const sheet = page.getByRole('dialog', { name: 'Plates per side' });
		await expect(page.getByTestId('plates-sheet')).toHaveClass(/\bvisible\b/);
		const target = sheet.getByRole('spinbutton', { name: 'Target weight' });

		for (const key of ['Escape', 'Enter']) {
			await target.focus();
			await page.keyboard.type('7');
			await page.keyboard.press(key);
			await page.waitForTimeout(800); // let the late frames run
			await expect(target, `after ${key}`).not.toBeFocused();
		}
		await expect(page.getByTestId('plates-sheet')).toHaveClass(/\bvisible\b/);
	});

	test('leaving a screen while a sheet is open releases the page scroll lock', async ({ page }) => {
		const overflow = () => page.evaluate(() => document.documentElement.style.overflow);

		// Arrive client-side with the sheet opening by itself (?tool=plates, over More), then go
		// Back. Today no longer links the calculator, so the test adds the link for the router to
		// follow.
		await gotoHydrated(page, '/today');
		await page.evaluate(() => {
			const link = Object.assign(document.createElement('a'), {
				href: '/train?tool=plates',
				textContent: 'Plate calculator'
			});
			document.querySelector('main')!.prepend(link);
		});
		await page.getByRole('link', { name: 'Plate calculator', exact: true }).click();
		const sheet = page.getByRole('dialog', { name: 'Plates per side' });
		await expect(sheet).toBeVisible();
		await expect(moreSheet(page)).toBeVisible();
		expect(await overflow()).toBe('hidden');
		await page.goBack();
		await expect(page).toHaveURL(/\/today$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		expect(await overflow()).toBe('');

		// Same with the sheet opened by hand after a client-side tab change.
		await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Train' })
			.click();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
		await openMore(page);
		await page.getByTestId('open-plates').click();
		await expect(sheet).toBeVisible();
		expect(await overflow()).toBe('hidden');
		await page.goBack();
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		expect(await overflow()).toBe('');
		// Still the same document: these were client-side navigations, not reloads.
		expect(await page.evaluate(() => '__sameDocument' in window)).toBe(true);
	});

	test('the theme preference applies before first paint and persists', async ({ page }) => {
		const errors = trackConsoleErrors(page);
		await page.goto('/profile/appearance');
		const canvas = () =>
			page.evaluate(() => getComputedStyle(document.body).backgroundColor.replace(/\s/g, ''));
		expect(await canvas()).toBe('rgb(10,10,11)'); // dark by default

		await page.getByTestId('theme-control').getByRole('radio', { name: 'Light' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

		// After a reload the inline script (allowed by its CSP hash) applies it before paint.
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
		expect(await canvas()).toBe('rgb(244,244,240)');
		await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f4f4f0');
		await expect(
			page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
		).toHaveAttribute('content', 'default');

		await page.getByTestId('theme-control').getByRole('radio', { name: 'Dark' }).click();
		await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
		await expect(
			page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')
		).toHaveAttribute('content', 'black-translucent');

		// Match my phone follows the OS while the app is open, browser chrome included.
		const themeColor = page.locator('meta[name="theme-color"]');
		await page.emulateMedia({ colorScheme: 'dark' });
		await page.getByTestId('theme-control').getByRole('radio', { name: 'Match my phone' }).click();
		await expect(themeColor).toHaveAttribute('content', '#0a0a0b');
		await page.emulateMedia({ colorScheme: 'light' });
		await expect(themeColor).toHaveAttribute('content', '#f4f4f0');
		expect(await canvas()).toBe('rgb(244,244,240)');
		await page.emulateMedia({ colorScheme: 'dark' });
		await expect(themeColor).toHaveAttribute('content', '#0a0a0b');
		// Leaving Match my phone stops following the OS.
		await page.getByTestId('theme-control').getByRole('radio', { name: 'Dark' }).click();
		await page.emulateMedia({ colorScheme: 'light' });
		await expect(themeColor).toHaveAttribute('content', '#0a0a0b');
		expect(errors).toEqual([]);
	});

	test('an open sheet is surface-1 in both themes, and the radii are the v2 scale', async ({
		page
	}) => {
		const sheetBackground = async (theme: 'Light' | 'Dark') => {
			await gotoHydrated(page, '/profile/appearance');
			await page.getByTestId('theme-control').getByRole('radio', { name: theme }).click();
			await gotoHydrated(page, '/train');
			await openMore(page);
			await page.getByTestId('open-plates').click();
			const sheet = page.getByRole('dialog', { name: 'Plates per side' });
			await expect(sheet).toBeVisible();
			// The dialog is transparent; the panel inside it carries --color-surface-1. Its own, the
			// first: the Bar and Units rows' sheets (PickRow) nest inside its body.
			return sheet
				.locator('.sheet')
				.first()
				.evaluate((el) => getComputedStyle(el).backgroundColor);
		};
		expect(await sheetBackground('Dark')).toBe('rgb(21, 21, 23)');
		expect(await sheetBackground('Light')).toBe('rgb(255, 255, 255)');
		expect(
			await page.evaluate(() =>
				getComputedStyle(document.documentElement).getPropertyValue('--radius-md').trim()
			)
		).toBe('16px');
	});

	test('a phone sheet has the v2 handle and a 26 px Hubot title, in both themes', async ({
		page
	}) => {
		test.skip(
			isDesktopPage(page),
			'the handle is hidden from 1024 px: the desktop dialog has none'
		);
		const sheetIn = async (theme: 'Light' | 'Dark') => {
			await gotoHydrated(page, '/profile/appearance');
			await page.getByTestId('theme-control').getByRole('radio', { name: theme }).click();
			await gotoHydrated(page, '/train');
			await openMore(page);
			await page.getByTestId('open-plates').click();
			const sheet = page.getByRole('dialog', { name: 'Plates per side' });
			await expect(sheet).toBeVisible();
			return sheet;
		};

		// The sheet's own handle and title, the first: the Bar and Units rows' sheets (PickRow) nest
		// inside its body.
		const dark = await sheetIn('Dark');
		const handle = await dark.locator('.handle').first().boundingBox();
		expect(handle!.width).toBeCloseTo(36, 0);
		expect(handle!.height).toBeCloseTo(4, 0);
		await expect(dark.locator('.handle').first()).toHaveCSS('background-color', 'rgb(58, 58, 63)');
		const title = dark.locator('.title').first();
		await expect(title).toHaveCSS('font-size', '26px');
		expect(await title.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"Hubot Sans"/);

		const light = await sheetIn('Light');
		await expect(light.locator('.handle').first()).toHaveCSS(
			'background-color',
			'rgb(201, 201, 195)'
		);
	});

	test('no screen scrolls sideways', async ({ page }) => {
		for (const path of [
			...SCREENS.map((t) => t.path),
			'/profile/security',
			'/profile/security/codes',
			'/profile/security/devices',
			'/profile/security/activity',
			'/design',
			'/offline'
		]) {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			const { scrollWidth, innerWidth } = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth
			}));
			expect(scrollWidth, `${path} is ${scrollWidth}px wide`).toBeLessThanOrEqual(innerWidth);
			expect(innerWidth, `${path} widened the layout viewport`).toBe(page.viewportSize()!.width);
		}
	});

	test('signed-out screens do not scroll sideways either', async ({ browser }) => {
		const context = await browser.newContext({ storageState: signedOut });
		const page = await context.newPage();
		for (const path of ['/', '/recover']) {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			const { scrollWidth, innerWidth } = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth
			}));
			expect(scrollWidth, `${path} is ${scrollWidth}px wide`).toBeLessThanOrEqual(innerWidth);
		}
		await context.close();
	});

	test('nothing sits under fixed chrome at rest', async ({ page, browser }) => {
		const viewport = page.viewportSize()!;

		// Sign-in: both ways in are above the fold.
		const context = await browser.newContext({ storageState: signedOut });
		const signIn = await context.newPage();
		await signIn.goto('/');
		for (const cta of [
			signIn.getByRole('button', { name: /sign in with passkey/i }),
			signIn.getByTestId('use-recovery-code')
		]) {
			const box = await cta.boundingBox();
			expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
		}
		await context.close();

		// Coach: the docked composer does not cover the suggested questions.
		await page.goto('/coach');
		await page.evaluate(() => document.fonts.ready);
		const composer = await page.getByRole('form', { name: 'Message your coach' }).boundingBox();
		for (const prompt of await page.locator('.prompt').all()) {
			const box = await prompt.boundingBox();
			expect(box!.y + box!.height).toBeLessThanOrEqual(composer!.y);
		}
	});

	test('compact segmented controls keep a 44px hit area', async ({ page }) => {
		// The /design Inputs "Range" demo is the compact variant's one use (size="sm"): no screen
		// keeps one since the plate calculator's Bar became a row (v2/09a).
		await gotoHydrated(page, '/design');
		await page.getByRole('tab', { name: 'Inputs' }).click();
		const bar = page.getByRole('radiogroup', { name: 'Range' });
		const options = bar.getByRole('radio');
		await expect(options).toHaveCount(3);
		// Measure in the middle of the screen, clear of the fixed tab bar.
		await bar.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		for (const option of await options.all()) {
			const box = (await option.boundingBox())!;
			const x = box.x + box.width / 2;
			const mid = box.y + box.height / 2;
			for (const y of [mid - 21, mid + 21]) {
				const hit = await page.evaluate(
					([px, py]) => document.elementFromPoint(px!, py!)?.closest('[role="radio"]')?.textContent,
					[x, y]
				);
				expect(hit?.trim()).toBe((await option.textContent())?.trim());
			}
		}
	});
});

/**
 * A tab answers the touch, not the server: the pressed tab is current at once, and until its data
 * arrives the content shows that screen's skeleton, or the last time it showed in this page
 * ((app)/HeldScreen.svelte). Today loads again when the app comes back to the foreground after
 * its TTL or on another day (today/freshness.ts).
 */
test.describe('tabs answer before the server does', () => {
	// Every request reaches page.route: none is answered by the service worker.
	test.use({ serviceWorkers: 'block' });

	/** Holds `path`'s data requests until `release()`; `seen` resolves once one has been held. */
	async function holdData(page: Page, path: string) {
		let release!: () => void;
		const released = new Promise<void>((resolve) => (release = resolve));
		let seen!: () => void;
		const held = new Promise<void>((resolve) => (seen = resolve));
		await page.route(
			(url) => url.pathname === `${path}/__data.json`,
			async (route) => {
				seen();
				await released;
				await route.continue().catch(() => {});
			}
		);
		return { held, release };
	}

	test("a pressed tab is current at once, and its skeleton shows until the tab's data arrives", async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await gotoHydrated(page, '/today');
		const data = await holdData(page, '/train');
		const nav = page.getByRole('navigation', { name: 'Primary' });
		const train = nav.getByRole('link', { name: 'Train' });
		// Pointerdown to the tab marked current, on the page's own clock.
		await page.evaluate(() => {
			const link = document.querySelector('.app-nav a[href="/train"]')!;
			const marks: Record<string, number> = {};
			(window as unknown as { marks: Record<string, number> }).marks = marks;
			addEventListener('pointerdown', () => (marks.down = performance.now()), { capture: true });
			new MutationObserver(() => {
				if (link.getAttribute('aria-current') === 'page') marks.current ??= performance.now();
			}).observe(link, { attributes: true, attributeFilter: ['aria-current'] });
		});
		const box = (await train.boundingBox())!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await expect(train).toHaveAttribute('aria-current', 'page');
		await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
		const marked = await page.evaluate(() => {
			const { marks } = window as unknown as { marks: Record<string, number> };
			return marks.current! - marks.down!;
		});
		testInfo.annotations.push({
			type: 'pointerdown to tab marked current',
			description: `${marked.toFixed(1)} ms`
		});
		expect(marked, 'the tab is marked within a few frames of the touch').toBeLessThan(50);

		await page.mouse.up();
		await data.held;
		const held = page.getByTestId('held-screen');
		await expect(held).toHaveAttribute('data-held', 'skeleton');
		await expect(held).toHaveAttribute('aria-busy', 'true');
		await expect(page.getByRole('status').filter({ hasText: 'Loading Train' })).toBeAttached();
		// Past the press's own hold on the tab (AppNav.svelte): the navigation keeps it current.
		await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
		await expect(train).toHaveAttribute('aria-current', 'page');
		await expect(held).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toHaveCount(0);

		data.release();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
		await expect(held).toHaveCount(0);
		await expect(train).toHaveAttribute('aria-current', 'page');
		expect(errors).toEqual([]);
	});

	test('a tab shown before shows its last screen at once, while its data loads', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await gotoHydrated(page, '/today');
		const nav = page.getByRole('navigation', { name: 'Primary' });
		await nav.getByRole('link', { name: 'Train' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();

		const data = await holdData(page, '/today');
		await nav.getByRole('link', { name: 'Today' }).click();
		await data.held;
		const held = page.getByTestId('held-screen');
		await expect(held).toHaveAttribute('data-held', 'last');
		await expect(held).toContainText('Today');
		// A copy, inert and hidden from assistive technology, that nothing can find by id.
		await expect(held.locator(':scope > [inert][aria-hidden="true"]')).toHaveCount(1);
		await expect(held.locator('[id], [data-testid]')).toHaveCount(0);
		// Dimmed while the new one loads (Paper, 10 · States, "While a tab waits").
		await expect(held.locator(':scope > .last')).toHaveCSS('opacity', '0.4');
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toHaveCount(0);
		await expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');

		data.release();
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		await expect(held).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test('Today loads again when the app returns after its TTL, with the new date', async ({
		page
	}) => {
		await page.clock.install();
		await gotoHydrated(page, '/today');
		const loads: string[] = [];
		page.on('request', (request) => {
			if (new URL(request.url()).pathname === '/today/__data.json') loads.push(request.url());
		});
		const foreground = () =>
			page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

		// Back at once: nothing to load.
		await foreground();

		// A day later (past the 30-minute TTL), just after midnight.
		const expected = await page.evaluate(() => {
			const next = new Date();
			next.setDate(next.getDate() + 1);
			next.setHours(0, 5, 0, 0);
			// As today-date renders it: 'Weekday D Month'.
			const weekday = next.toLocaleDateString('en-GB', { weekday: 'long' });
			const month = next.toLocaleDateString('en-GB', { month: 'long' });
			return { time: next.getTime(), date: `${weekday} ${next.getDate()} ${month}` };
		});
		await page.clock.setSystemTime(expected.time);
		const reload = page.waitForRequest(
			(request) => new URL(request.url()).pathname === '/today/__data.json'
		);
		await foreground();
		await reload;
		await expect(page.getByTestId('today-date')).toHaveText(expected.date);
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		expect(loads, 'one load: the return right after loading asked for none').toHaveLength(1);
	});
});

/**
 * The root error page is imported before every page hydrates, so its content loads on demand
 * (src/routes/error-page.ts): with the page on the server and on a server-rendered error, as
 * soon as the app has hydrated, or when an error needs it.
 */
test.describe('the root error page, loaded on demand', () => {
	// Every request reaches page.route: none is answered from the service worker's precache.
	test.use({ serviceWorkers: 'block' });

	/** The error page's own chunk: the only code that hides the shell's offline notice. */
	const ERROR_PAGE_CHUNK = /hideOfflineNotice:!0/;

	/**
	 * Hands the error page's chunk to `handle` (every other script passes) and resolves `served`
	 * once it has been answered.
	 */
	async function onErrorPageChunk(
		page: Page,
		handle: (pass: () => Promise<void>, abort: () => Promise<void>) => Promise<void>
	) {
		let served = false;
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			const response = await route.fetch();
			const body = await response.text();
			const pass = () => route.fulfill({ response, body });
			if (!ERROR_PAGE_CHUNK.test(body)) return pass();
			await handle(
				async () => {
					await pass();
					served = true;
				},
				() => route.abort('connectionrefused')
			);
		});
		return { served: () => served };
	}

	/**
	 * Profile's data request fails as a dropped connection: SvelteKit renders the root error page.
	 * Called on Today, so the avatar (the rail's on desktop) is the way in (openProfile would wait
	 * for Profile's heading, which the error page does not show).
	 */
	async function failProfileData(page: Page) {
		await page.route(
			(url) => url.pathname === '/profile/__data.json',
			(route) => route.abort('connectionrefused')
		);
		await profileEntry(page).click();
	}

	test('a server-rendered error page hydrates the markup the server sent', async ({ page }) => {
		await page.addInitScript(() => {
			const removed: string[] = [];
			new MutationObserver((records) => {
				for (const record of records)
					for (const node of record.removedNodes)
						if (
							node instanceof Element &&
							(node.matches('[data-testid="error-view"]') ||
								node.querySelector('[data-testid="error-view"]'))
						)
							removed.push(node.outerHTML.slice(0, 80));
			}).observe(document, { childList: true, subtree: true });
			Object.assign(window, { removed });
		});
		// Chromium logs a document that answers 404 as a failed resource: only that line is expected.
		const errors = trackConsoleErrors(
			page,
			(msg) =>
				msg.text().includes('status of 404') &&
				new URL(msg.location().url).pathname === '/nothing-here'
		);
		const response = await page.goto('/nothing-here');
		expect(response?.status()).toBe(404);
		expect(await response?.text()).toContain('data-root-error');
		await page.waitForLoadState('networkidle');
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
		expect(await page.evaluate(() => (window as unknown as { removed: string[] }).removed)).toEqual(
			[]
		);

		// Hydrated: its link is a client-side navigation, not a page load.
		await page.getByRole('link', { name: 'Back to Today' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
		expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
		expect(errors).toEqual([]);
	});

	test('once the app has hydrated, an offline error renders without the network', async ({
		page,
		context
	}) => {
		const chunk = await onErrorPageChunk(page, (pass) => pass());
		await gotoHydrated(page, '/today');
		// No idle wait (WebKit has none): the page loaded with the requests that follow hydration.
		expect(chunk.served(), 'the page loaded after hydration').toBe(true);

		await context.setOffline(true);
		await openProfile(page);
		await expect(page.getByTestId('offline-state')).toBeVisible();
	});

	test('an error before the page has loaded shows once it arrives', async ({ page }) => {
		let requested = false;
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		const chunk = await onErrorPageChunk(page, async (pass) => {
			requested = true;
			await held;
			await pass();
		});
		// Not gotoHydrated: the held request keeps the network busy. The page is asked for once the
		// app has hydrated, so the request also says the app has started.
		await page.goto('/today');
		await expect.poll(() => requested, { message: 'hydration asked for the page' }).toBe(true);
		await failProfileData(page);
		// The error page has replaced Today, its content still on its way.
		await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toHaveCount(0);
		await expect(page.getByTestId('error-view')).toHaveCount(0);

		release();
		await expect(page.getByTestId('error-view')).toBeVisible();
		await expect(page.getByTestId('offline-state')).toBeVisible();
		await expect(page).toHaveURL(/\/profile$/);
		expect(chunk.served()).toBe(true);
	});

	test('when the page cannot be fetched, the error still says so, with a way to try again', async ({
		page
	}) => {
		await onErrorPageChunk(page, (_pass, abort) => abort());
		await gotoHydrated(page, '/today');
		await failProfileData(page);
		await expect(page.getByRole('heading', { level: 1, name: 'You’re offline' })).toBeVisible();
		const retry = page.getByRole('link', { name: 'Try again' });
		await expect(retry).toHaveAttribute('href', '/profile');
		expect((await retry.boundingBox())?.height).toBeGreaterThanOrEqual(44);
	});
});
