/**
 * The workout screen's shell (/workout): restored from IndexedDB alone, prerendered and data-free,
 * with its designed states. Sync is held ('hold'), so nothing here writes Postgres. The desktop
 * layout is workout-shell.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, expectNoShift, expectNoSideScroll } from './desktop';
import { captureScreen, signedOut } from './support';
import {
	closeSheet,
	forceSafeArea,
	gotoWorkout,
	openClock,
	openSets,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

type Kits = Awaited<ReturnType<typeof workoutDay>>;
let kits: Kits;
test.beforeAll(async () => {
	kits = await workoutDay();
});

const EXERCISES = ['Back squat', 'Leg press', 'Romanian deadlift', 'Pull-up', 'Plank'];

const ready = (page: Page) => page.locator('main#main[data-ready]');

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

/** Every link and button on the screen is at least 44 × 44 px. */
async function expectTargets(page: Page) {
	const small = await page.locator('main a:visible, main button:visible').evaluateAll((elements) =>
		elements
			.map((el) => ({ el, box: el.getBoundingClientRect() }))
			.filter(({ box }) => box.width < 44 || box.height < 44)
			.map(({ el, box }) => `${el.textContent?.trim()}: ${box.width}×${box.height}`)
	);
	expect(small).toEqual([]);
}

/**
 * A state the set screen does not draw keeps the page's gutter and the home indicator's inset
 * (spec 3.1): `text` starts at the gutter and `control` ends inside it, measured against the
 * viewport (iPhone emulation widens innerWidth to content that overflows, so expectNoSideScroll
 * cannot see a gutter lost), and the foot clears a 34 px indicator.
 */
async function expectGutter(page: Page, text: Locator, control: Locator) {
	const width = page.viewportSize()!.width;
	const start = await boxOf(text);
	expect(start.x, 'the text starts at the gutter').toBeGreaterThanOrEqual(27);
	const end = await boxOf(control);
	expect(width - (end.x + end.width), 'the control ends inside the gutter').toBeGreaterThanOrEqual(
		27
	);
	const foot = page.getByTestId('workout-foot');
	const inset = () => foot.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
	await forceSafeArea(page, { bottom: 34 });
	expect(await inset(), 'the foot clears the home indicator').toBe(34);
	await forceSafeArea(page, { bottom: 0 });
}

/** 'pc-offline' opened by a newer app (version 2), from another page of this browser. */
async function upgradeFromAnotherPage(page: Page) {
	const other = await page.context().newPage();
	await other.goto('/robots.txt');
	await other.evaluate(
		() =>
			new Promise<void>((resolve, reject) => {
				const request = indexedDB.open('pc-offline', 2);
				request.onsuccess = () => {
					request.result.close();
					resolve();
				};
				request.onerror = () => reject(request.error);
			})
	);
	await other.close();
}

/** Makes indexedDB.open throw, as a browser that refuses storage does. */
const refuseStorage = (page: Page) =>
	page.addInitScript(() => {
		IDBFactory.prototype.open = () => {
			throw new DOMException('The operation is insecure.', 'SecurityError');
		};
	});

test.describe('the workout screen (IndexedDB only)', () => {
	// page.route on WebKit sees no request from a page the service worker controls.
	test.use({ serviceWorkers: 'block' });

	test('restores the strength workout with every /api request aborted; a reload is identical', async ({
		page
	}) => {
		const api: string[] = [];
		await page.route('**/api/**', (route) => {
			api.push(`${route.request().method()} ${route.request().url()}`);
			return route.abort();
		});
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);

		// The workout's title is the page's h1, there for assistive tech only (the top line, v2/10d).
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
		// The set at hand (the strength view's details: workout-strength.e2e.ts).
		await expect(page.getByRole('heading', { level: 2 })).toHaveText('Back squat');
		const main = page.getByTestId('workout-main');
		const logger = main.getByTestId('set-logger');
		await expect(logger.getByTestId('set-hint')).toHaveText(/^\s*Effort 7\b/);
		await openSets(page);
		await expect(setRows(page)).toHaveText([
			/^Set\s1\s*5 reps · RPE 7\s*Now\s*$/,
			/^Set\s2\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/,
			/^Set\s3\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/,
			/^Set\s4\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/
		]);
		await closeSheet(page, 'sets-sheet');
		// The stopwatch runs from the start, 12 minutes ago.
		await expect(page.getByRole('timer', { name: 'Workout time' })).toHaveText(/^\s*12:\d\d\s*$/);
		// The set screen is in the view's first render: compare the view with the store open
		// (data-store) on each side of the reload.
		const open = page.locator('main#main[data-store]');
		await expect(open).toBeAttached();
		await expect(logger).toBeVisible();
		const restored = await main.innerText();

		await page.reload();
		await expect(ready(page)).toBeAttached();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
		await expect(open).toBeAttached();
		await expect(logger).toBeVisible();
		expect(await main.innerText()).toBe(restored);
		// Nothing is read from the server; the sync engine's POSTs are workout-sync-wiring's.
		expect(api.filter((r) => r.includes('/api/workouts') && !r.startsWith('POST '))).toEqual([]);
	});

	test('a workout of another kind is sent to its own route before any view renders', async ({
		page
	}) => {
		await seedWorkout(page, kits.run);
		// Any query but ?start and ?new, which start a workout (workout-start.serial.e2e.ts).
		await page.goto('/workout?from=x');
		await expect(page).toHaveURL(/\/workout\/run\?from=x$/);
		await expect(page.getByTestId('workout-main')).toHaveCount(0);
	});

	test('with no workout, the page asks what you did, then what kind', async ({
		page
	}, testInfo) => {
		await gotoWorkout(page);
		const empty = page.getByTestId('workout-empty');
		await expect(empty.getByRole('heading', { level: 1 })).toHaveText('What did you do');
		await expect(empty.getByTestId('adhoc-strength')).toHaveAttribute(
			'href',
			'/workout?new=strength'
		);
		await expect(empty.getByTestId('adhoc-strength')).toContainText('Strength');
		await expect(empty.getByTestId('adhoc-run')).toHaveAttribute('href', '/workout?new=run');
		// Opened directly, the × goes to Today; there is no workout header, so no Minimise.
		await expect(empty.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/today');
		await expect(page.getByTestId('workout-header')).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Minimise' })).toHaveCount(0);
		await expect(page.getByRole('timer')).toHaveCount(0);
		await expectNoSideScroll(page);
		await expectTargets(page);
		await expectGutter(
			page,
			empty.getByRole('heading', { level: 1 }),
			empty.getByTestId('adhoc-strength')
		);
		await captureScreen(page, testInfo, 'workout-empty');

		// Muay Thai or something else asks what kind, a step of the same page: Back returns.
		await empty.getByRole('button', { name: 'Muay Thai or something else' }).click();
		await expect(empty.getByRole('heading', { level: 1 })).toHaveText('What kind');
		await expect(page).toHaveURL(/\/workout$/);
		await expect(empty.getByTestId('adhoc-kind-pad_work')).toHaveAttribute(
			'href',
			'/workout?new=other&kind=pad_work'
		);
		await expect(empty.getByRole('link', { name: 'Something else' })).toHaveAttribute(
			'href',
			'/workout?new=other&kind=custom'
		);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-empty-kind');
		await page.goBack();
		await expect(empty.getByRole('heading', { level: 1 })).toHaveText('What did you do');
		await empty.getByTestId('adhoc-other').click();
		await empty.getByRole('button', { name: 'Back' }).click();
		await expect(empty.getByRole('heading', { level: 1 })).toHaveText('What did you do');

		// By keyboard, the focus moves with the step: to its heading, then back to the row.
		await empty.getByTestId('adhoc-other').focus();
		await page.keyboard.press('Enter');
		await expect(empty.getByRole('heading', { level: 1, name: 'What kind' })).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(empty.getByRole('button', { name: 'Back' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(empty.getByTestId('adhoc-other')).toBeFocused();
	});

	test('the prerendered HTML is the same signed in and signed out, and holds no workout', async ({
		page,
		playwright,
		baseURL
	}) => {
		const signedIn = await page.request.get('/workout');
		expect(signedIn.status()).toBe(200);
		const anonymous = await playwright.request.newContext({ baseURL, storageState: signedOut });
		const outside = await anonymous.get('/workout');
		expect(outside.status()).toBe(200);
		const html = await signedIn.text();
		expect(await outside.text()).toBe(html);
		await anonymous.dispose();

		expect(html).toContain('id="main"');
		expect(html).toContain('Workout · Performance Coach');
		for (const name of [...EXERCISES, kits.strength.title]) expect(html).not.toContain(name);
	});

	test('nothing moves as the workout replaces the skeleton', async ({ page }) => {
		await seedWorkout(page, kits.strength);
		// Hold the restore: a readwrite transaction on the workouts store, until released.
		await page.addInitScript(() => {
			if (!location.pathname.startsWith('/workout')) return;
			let held = true;
			Object.assign(window, { __releaseRestore: () => (held = false) });
			const request = indexedDB.open('pc-offline');
			request.onsuccess = () => {
				const db = request.result;
				db.onversionchange = () => db.close();
				const store = db.transaction('workouts', 'readwrite').objectStore('workouts');
				const spin = () => {
					if (held) store.count().onsuccess = spin;
					else db.close();
				};
				spin();
			};
		});
		await page.goto('/workout');
		await expect(page.getByTestId('workout-restoring')).toBeVisible();
		await page.waitForFunction(() => document.fonts.status === 'loaded');
		// The top line (v2/10d): its × and clock come with the store, in places kept for them.
		const header = page.getByTestId('workout-header');
		await expectNoShift(page, {
			boxes: [header],
			action: async () => {
				await page.evaluate(() =>
					(window as unknown as { __releaseRestore: () => void }).__releaseRestore()
				);
				await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
			}
		});
	});

	test('applies the safe areas itself: no shell does here', async ({ page }) => {
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);
		await forceSafeArea(page, { top: 47, bottom: 34 });
		const padding = (testId: string, side: 'top' | 'bottom') =>
			page
				.getByTestId(testId)
				.evaluate(
					(el, s) => parseFloat(getComputedStyle(el).getPropertyValue(`padding-${s}`)),
					side
				);
		// The top line clears the top; the set screen's action block clears the home indicator
		// itself (v2/10d), so the strength route's foot adds nothing.
		const action = page.getByTestId('complete-set').locator('xpath=..');
		const actionBottom = () =>
			action.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
		expect(await padding('workout-header', 'top')).toBeGreaterThanOrEqual(47);
		expect(await actionBottom()).toBeGreaterThanOrEqual(34);
		expect(await padding('workout-foot', 'bottom')).toBe(0);
		await forceSafeArea(page, { top: 0, bottom: 0 });
		expect(await padding('workout-header', 'top')).toBeLessThan(47);
		expect(await padding('workout-foot', 'bottom')).toBe(0);
	});

	test('a browser that cannot keep a workout says so, and what to do', async ({
		page
	}, testInfo) => {
		await refuseStorage(page);
		await gotoWorkout(page);
		const state = page.getByTestId('workout-no-storage');
		await expect(
			state.getByRole('heading', { name: "This browser can't keep a workout" })
		).toBeVisible();
		await expect(state).toContainText('Private browsing is the usual cause');
		await expect(state.getByRole('button', { name: 'Try again' })).toBeVisible();
		// Its words run the column's width: the description ends inside the gutter too.
		await expectGutter(page, state.getByRole('heading'), state.locator('.description'));
		await captureScreen(page, testInfo, 'workout-no-storage');
	});

	test('a newer app upgrading the database under the page asks for a reload', async ({
		page
	}, testInfo) => {
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');

		await upgradeFromAnotherPage(page);
		const state = page.getByTestId('workout-app-updated');
		await expect(
			state.getByRole('heading', { name: 'App updated — reload to continue' })
		).toBeVisible();
		await expect(state.getByRole('button', { name: 'Reload' })).toBeVisible();
		await expect(page.getByTestId('workout-main')).toHaveCount(0);
		await expectGutter(page, state.getByRole('heading'), state.locator('.description'));
		await captureScreen(page, testInfo, 'workout-app-updated');
	});

	test('no sideways scroll at 393 px or at 150 % text; every target is 44 px', async ({
		page
	}, testInfo) => {
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);
		await expectNoSideScroll(page);
		await expectTargets(page);
		// The strength route's focus mode (v2/10d): the body has no gutter of its own, and the set's
		// block takes the app's 28 px.
		await expect(page.locator('.workout > .body')).toHaveCSS('padding-left', '0px');
		await expect(page.getByTestId('set-logger').locator('.block')).toHaveCSS(
			'padding-left',
			'28px'
		);
		await captureScreen(page, testInfo, 'workout-active');

		await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		await expectNoSideScroll(page);
		await expectTargets(page);
	});

	test('pausing the stopwatch moves nothing in the header at 393 px and 150 % text', async ({
		page
	}) => {
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);
		await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		await page.waitForFunction(() => document.fonts.status === 'loaded');
		// The sync status loads on idle after the store: the top line is measured once it is there,
		// so only the pause can move it.
		await expect(page.getByTestId('sync-status')).toBeVisible();
		const header = page.getByTestId('workout-header');
		const title = page.getByRole('heading', { level: 1 });
		const boxes = async () => [await header.boundingBox(), await title.boundingBox()];
		const running = await boxes();
		const sheet = await openClock(page);
		await sheet.getByTestId('clock-pause').click();
		await expect(sheet).toBeHidden();
		await expect(page.getByTestId('workout-clock')).toHaveAccessibleName('Workout clock, paused');
		expect(await boxes()).toEqual(running);
		await expectNoSideScroll(page);
		await expectTargets(page);
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`every state has no WCAG A/AA violations (${theme} theme)`, async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await gotoWorkout(page);
			await expect(page.getByTestId('workout-empty')).toBeVisible();
			expect(await audit(page), 'empty').toEqual([]);
			await page.getByTestId('adhoc-other').click();
			await expect(page.getByTestId('adhoc-kind-class')).toBeVisible();
			expect(await audit(page), 'empty, what kind').toEqual([]);

			await seedWorkout(page, kits.strength);
			await gotoWorkout(page);
			await expect(page.getByTestId('workout-main')).toBeVisible();
			expect(await audit(page), 'active').toEqual([]);

			await upgradeFromAnotherPage(page);
			await expect(page.getByTestId('workout-app-updated')).toBeVisible();
			expect(await audit(page), 'app updated').toEqual([]);

			await refuseStorage(page);
			await page.reload();
			await expect(page.getByTestId('workout-no-storage')).toBeVisible();
			expect(await audit(page), 'no storage').toEqual([]);
		});
	}
});

test.describe('the workout screen offline (service worker)', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('reloads offline from the precache, whatever the query, and restores the workout', async ({
		page,
		context
	}) => {
		await page.goto('/workout');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		await seedWorkout(page, kits.strength);

		await context.setOffline(true);
		// The start link of the workout in progress resumes it (StartFlow.svelte).
		const link = `/workout?start=${kits.strength.plannedLineage}`;
		for (const path of ['/workout', link]) {
			await page.goto(path);
			await expect(ready(page)).toBeAttached();
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
			await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		}
		await context.setOffline(false);
	});

	test('Cache Storage holds the prerendered /workout, and no dynamic page, data or API answer', async ({
		page
	}) => {
		await page.goto('/today');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		for (const path of ['/profile', '/workout', '/workout?start=x']) await page.goto(path);
		await expect(ready(page)).toBeAttached();

		const stored = await page.evaluate(async () => {
			const found: string[] = [];
			for (const key of await caches.keys()) {
				const cache = await caches.open(key);
				for (const request of await cache.keys()) {
					const url = new URL(request.url);
					found.push(url.pathname + url.search);
				}
			}
			return found;
		});
		expect(stored).toContain('/workout');
		expect(stored).not.toContain('/workout?start=x');
		for (const path of ['/today', '/profile', '/']) expect(stored).not.toContain(path);
		expect(stored.filter((path) => path.includes('__data.json'))).toEqual([]);
		expect(stored.filter((path) => path.startsWith('/api/'))).toEqual([]);
	});
});
