/**
 * The screens on main that M2 and M3 are not rewriting, in a desktop window
 * (docs/design-system.md, Responsive layout → Screens): Progress is its list beside the lead with
 * history, one readable column before it (whose own layout e2e/progress.serial.e2e.ts checks); Coach keeps the readable column, Coach's suggestions in one
 * column under the greeting; Security, its Devices and Recent activity, and You're back in open in Profile's columns, beside its list;
 * the design gallery widens with its groups side by side; error and offline states stay
 * centred, inside the shell and outside it.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	DESKTOP_WIDTHS,
	expectCentredOver,
	expectMainCentred,
	expectNoSideScroll,
	layoutWidth,
	tokenPx
} from './desktop';
import { captureScreen, gotoHydrated } from './support';

test.use(DESKTOP);

const THEMES = ['dark', 'light'] as const;

/** Every screen this spec lays out, with the name its screenshots are filed under. */
const SCREENS = [
	{ path: '/progress', name: 'progress' },
	{ path: '/coach', name: 'coach' },
	{ path: '/profile/security', name: 'security' },
	{ path: '/design', name: 'design' },
	{ path: '/today/unknown', name: 'not-found-in-shell' },
	{ path: '/nothing-here', name: 'not-found' },
	{ path: '/offline', name: 'offline' }
] as const;

/** Anything Tab stops at, unless disabled or taken out of the order. */
const TABBABLE =
	'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
	'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const mainOf = (page: Page) => page.locator('main#main');

async function boxOf(locator: Locator) {
	const box = await locator.boundingBox();
	expect(box, `${locator} is on the page`).not.toBeNull();
	return box!;
}

const centreX = (box: { x: number; width: number }) => box.x + box.width / 2;

/** Open a screen in a theme: the stored preference applies before first paint. */
async function openInTheme(page: Page, path: string, theme: (typeof THEMES)[number]) {
	await page.addInitScript(
		(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
		theme
	);
	await page.goto(path);
	await page.waitForLoadState('networkidle');
	if (theme === 'light') await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
	await page.evaluate(() => document.fonts.ready);
}

/** A section of /design, by its heading. */
const gallerySection = (page: Page, title: string) =>
	page.locator('main#main > section').filter({
		has: page.getByRole('heading', { level: 2, name: title, exact: true })
	});

test.describe('Progress', () => {
	test('is wide: the view nav and the period picker share one row over the view', async ({
		page
	}) => {
		// The title is kept for the traceability matrix (spec v2/14 Q14). With history the list is
		// the column at Profile's measure and the lead the one beside it, behind a hairline, the
		// period line over the list's title (v2/14g); nothing yet or a first week, which is what this
		// project's owner may have, is one readable column, the period line over the statement.
		await gotoHydrated(page, '/progress');
		const period = await boxOf(page.getByTestId('progress-period'));
		if ((await page.getByTestId('progress-screen').getAttribute('data-layout')) === 'split') {
			await expectMainCentred(page, await tokenPx(page, '--content-profile'));
			const list = await boxOf(page.getByTestId('progress-list'));
			const lead = page.getByTestId('progress-lead');
			expect((await boxOf(lead)).x, 'the lead sits right of the list').toBeGreaterThanOrEqual(
				list.x + list.width
			);
			await expect(lead).toHaveCSS('border-left-style', 'solid');
			const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Progress' }));
			expect(period.y + period.height, 'the period line sits over the title').toBeLessThanOrEqual(
				title.y
			);
		} else {
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			const statement = await boxOf(page.getByTestId('progress-statement'));
			expect(
				period.y + period.height,
				'the period line sits over the statement'
			).toBeLessThanOrEqual(statement.y);
		}
		await expectNoSideScroll(page);
	});
});

test.describe('Coach', () => {
	test('its suggestions sit in two columns, under a composer centred over the column', async ({
		page
	}) => {
		await gotoHydrated(page, '/coach');
		await page.evaluate(() => document.fonts.ready);
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		// One column of three questions, under the greeting, which sits over them all.
		const prompts = await page.locator('.prompt').all();
		expect(prompts).toHaveLength(3);
		const boxes = [];
		for (const prompt of prompts) boxes.push(await boxOf(prompt));
		for (const [i, box] of boxes.entries()) {
			expect(
				Math.abs(box.x - boxes[0]!.x),
				`question ${i + 1} starts the one column`
			).toBeLessThanOrEqual(1);
			if (i > 0) expect(box.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height);
		}
		const greeting = await boxOf(
			page.getByRole('heading', { level: 2, name: 'Ask me about your training' })
		);
		expect(
			greeting.y + greeting.height,
			'the greeting sits above the questions'
		).toBeLessThanOrEqual(boxes[0]!.y);

		const composer = page.getByRole('form', { name: 'Message your coach' });
		await expectCentredOver(page, composer, mainOf(page));
		const bar = await boxOf(composer);
		for (const box of boxes) expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
	});

	test('just below 1024 px the suggestions are one column again', async ({ page }) => {
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await gotoHydrated(page, '/coach');
		const boxes = [];
		for (const prompt of await page.locator('.prompt').all()) boxes.push(await boxOf(prompt));
		expect(boxes).toHaveLength(3);
		for (const [i, box] of boxes.entries()) {
			expect(
				Math.abs(box.x - boxes[0]!.x),
				`prompt ${i + 1} starts the one column`
			).toBeLessThanOrEqual(1);
			if (i > 0) expect(box.y).toBeGreaterThanOrEqual(boxes[i - 1]!.y + boxes[i - 1]!.height);
		}
	});
});

test.describe('Security', () => {
	/** The open screen beside Profile's list (whose own groups have h2s too). */
	const columnOf = (page: Page) => mainOf(page).locator('.split > .column');

	test("keeps Profile's columns, two groups and Sign out in order", async ({ page }) => {
		await gotoHydrated(page, '/profile/security');
		await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
		await expectMainCentred(page, await tokenPx(page, '--content-profile'));
		await expect(
			page.getByRole('navigation', { name: 'Profile' }).getByTestId('security-link')
		).toHaveAttribute('aria-current', 'page');

		const groups = ['Passkeys', 'Recovery and devices'];
		await expect(columnOf(page).getByRole('heading', { level: 2 })).toHaveText(groups);
		let bottom = 0;
		for (const title of groups) {
			const box = await boxOf(columnOf(page).getByRole('region', { name: title }));
			expect(box.y, `${title} starts below what comes before it`).toBeGreaterThanOrEqual(bottom);
			bottom = box.y + box.height;
		}
		// Sign out last, in flow 32 px under the last row (Paper, 14), not at the window's foot.
		const signOut = await boxOf(page.getByTestId('sign-out'));
		expect(Math.abs(signOut.y - bottom - 32), 'Sign out sits 32 px under the rows').toBeLessThan(1);
	});

	test("Tab runs through Profile's list, then passkeys, then recovery and devices, then Sign out", async ({
		page
	}) => {
		await gotoHydrated(page, '/profile/security');
		// Where each control is: its group (Profile's own, then Security's), or Sign out.
		const where = (selector: string) =>
			page.evaluate(
				(sel) =>
					[...document.querySelectorAll<HTMLElement>(`main#main :is(${sel})`)]
						.filter((el) => el.checkVisibility())
						.map((el) =>
							el.dataset.testid === 'sign-out'
								? 'Sign out'
								: (el.closest('section')?.querySelector('h2')?.textContent?.trim() ?? 'header')
						),
				selector
			);
		const dedupe = (list: string[]) => list.filter((item, i) => item !== list[i - 1]);
		const expected = dedupe((await where(TABBABLE)).filter((item) => item !== 'header'));
		expect(expected).toEqual([
			'You',
			'Training',
			'App',
			'Security',
			'Passkeys',
			'Recovery and devices',
			'Sign out'
		]);

		await mainOf(page).focus();
		const stops: string[] = [];
		for (let i = 0; i < 60 && stops.at(-1) !== 'Sign out'; i++) {
			await page.keyboard.press('Tab');
			stops.push(
				await page.evaluate(() => {
					const el = document.activeElement as HTMLElement;
					if (el.dataset.testid === 'sign-out') return 'Sign out';
					return el.closest('section')?.querySelector('h2')?.textContent?.trim() ?? 'header';
				})
			);
		}
		expect(dedupe(stops.filter((stop) => stop !== 'header'))).toEqual(expected);
	});

	test('You’re back in opens in Profile’s columns, in flow, and its button leads to the list', async ({
		page
	}, testInfo) => {
		// What a recovery lands on, once. Any signed-in session may ask for it: it is words and a
		// way to the list, nothing else.
		await gotoHydrated(page, '/profile/security?recovered=1');
		const backIn = columnOf(page);
		await expect(backIn).toHaveAttribute('data-testid', 'recovered-notice');
		await expect(page.getByRole('heading', { level: 1, name: 'You’re back in' })).toHaveCSS(
			'font-size',
			'32px'
		);
		await expectMainCentred(page, await tokenPx(page, '--content-profile'));
		await expect(
			page.getByRole('navigation', { name: 'Profile' }).getByTestId('security-link')
		).toHaveAttribute('aria-current', 'page');
		// No foot at a desk: the one button 260 px wide, 40 px under the sentence.
		const sentence = await boxOf(backIn.locator('p'));
		const button = await boxOf(page.getByTestId('recovered-continue'));
		expect(Math.abs(button.width - 260), `the button is ${button.width}px`).toBeLessThanOrEqual(1);
		expect(Math.abs(button.y - (sentence.y + sentence.height) - 40)).toBeLessThan(1);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'security-recovered-desktop');

		await page.getByTestId('recovered-continue').click();
		await expect(page).toHaveURL(/\/profile\/security$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Security' })).toBeVisible();
		await expect(page.getByTestId('recovered-notice')).toHaveCount(0);
	});

	for (const screen of [
		{ path: '/profile/security/codes', heading: /^\d+ codes? left$/, title: 'Recovery codes' },
		{ path: '/profile/security/devices', heading: 'Devices', title: 'Devices' },
		{ path: '/profile/security/activity', heading: 'Recent activity', title: 'Recent activity' }
	]) {
		test(`${screen.title} opens in Profile’s columns, Security open beside it`, async ({
			page
		}) => {
			await gotoHydrated(page, screen.path);
			await expect(page.getByRole('heading', { level: 1, name: screen.heading })).toBeVisible();
			await expectMainCentred(page, await tokenPx(page, '--content-profile'));
			await expect(
				page.getByRole('navigation', { name: 'Profile' }).getByTestId('security-link')
			).toHaveAttribute('aria-current', 'page');
			// The list says where you are: no back link at a desk.
			await expect(page.getByTestId('back-to-security')).toBeHidden();
			await expectNoSideScroll(page);
		});
	}
});

test.describe('the design gallery', () => {
	test('widens, with Color and Type side by side', async ({ page }) => {
		await gotoHydrated(page, '/design');
		const main = await boxOf(mainOf(page));
		expect(main.width, 'up to --content-wide').toBeLessThanOrEqual(
			(await tokenPx(page, '--content-wide')) + 1
		);
		expect(main.width, 'wider than the phone column').toBeGreaterThan(
			await tokenPx(page, '--content-readable')
		);
		expect(Math.abs(centreX(main) - (await layoutWidth(page)) / 2)).toBeLessThanOrEqual(1);

		const color = await boxOf(gallerySection(page, 'Color'));
		const type = await boxOf(gallerySection(page, 'Type'));
		expect(Math.abs(color.y - type.y), 'Color and Type start level').toBeLessThanOrEqual(1);
		expect(type.x, 'Type sits right of Color').toBeGreaterThanOrEqual(color.x + color.width);

		// The icon grid takes the full width: more icons to a row than the phone column holds.
		const icons = await boxOf(gallerySection(page, 'Icons'));
		expect(Math.abs(icons.x - color.x)).toBeLessThanOrEqual(1);
		expect(Math.abs(icons.x + icons.width - (type.x + type.width))).toBeLessThanOrEqual(1);
	});

	test('is one column just below 1024 px', async ({ page }) => {
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await gotoHydrated(page, '/design');
		const color = await boxOf(gallerySection(page, 'Color'));
		const type = await boxOf(gallerySection(page, 'Type'));
		expect(Math.abs(color.x - type.x)).toBeLessThanOrEqual(1);
		expect(type.y, 'Type comes under Color').toBeGreaterThanOrEqual(color.y + color.height);
	});
});

test.describe('error and offline states', () => {
	test('a 404 inside the shell is centred in the readable column', async ({ page }) => {
		await page.goto('/today/unknown');
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		const view = await boxOf(page.getByTestId('error-view'));
		expect(Math.abs(centreX(view) - centreX(await boxOf(mainOf(page))))).toBeLessThanOrEqual(1);
	});

	test('a 404 outside the shell is centred in the window at the readable width', async ({
		page
	}) => {
		await page.goto('/nothing-here');
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
		await expect(page.getByRole('navigation', { name: 'Primary' })).toHaveCount(0);
		const view = await boxOf(page.getByTestId('error-view'));
		expect(view.width, 'no wider than the readable column').toBeLessThanOrEqual(
			(await tokenPx(page, '--content-readable')) + 1
		);
		expect(Math.abs(centreX(view) - (await layoutWidth(page)) / 2)).toBeLessThanOrEqual(1);
		const middle = view.y + view.height / 2;
		expect(Math.abs(middle - page.viewportSize()!.height / 2)).toBeLessThanOrEqual(1);
	});

	test('/offline is centred in the readable column', async ({ page }) => {
		await page.goto('/offline');
		const state = page.getByTestId('offline-state');
		await expect(state).toBeVisible();
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		expect(
			Math.abs(centreX(await boxOf(state)) - centreX(await boxOf(mainOf(page))))
		).toBeLessThanOrEqual(1);
	});
});

test.describe('every screen', () => {
	test('scrolls nothing sideways from 1024 to 1920 px', async ({ page }) => {
		for (const { path } of SCREENS) {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			await page.setViewportSize(DESKTOP.viewport);
		}
	});

	for (const theme of THEMES) {
		test(`has no WCAG A/AA violations in the ${theme} theme`, async ({ page }, testInfo) => {
			for (const { path, name } of SCREENS) {
				await openInTheme(page, path, theme);
				await page.waitForTimeout(400);
				const { violations } = await new AxeBuilder({ page })
					.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
					.analyze();
				expect(
					violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
					path
				).toEqual([]);
				await captureScreen(page, testInfo, `desktop-${name}${theme === 'light' ? '-light' : ''}`);
			}
		});
	}
});
