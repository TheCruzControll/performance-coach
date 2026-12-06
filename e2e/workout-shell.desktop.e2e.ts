/**
 * The workout screen in a desktop window (1440 × 900), the strength route's focus mode (v2/10d):
 * the top line spans the page over the set alone in the main column (no side list: All exercises
 * is the × menu's), with hover and focus states, in the strength screens' focus order (3.3).
 * v2/10e centres the column at 390 px.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP_WIDTHS,
	expectNoSideScroll,
	layoutWidth
} from './desktop';
import { captureScreen } from './support';
import { gotoWorkout, seedWorkout, workoutDay } from './workout-support';

async function openWorkout(page: Page) {
	const kits = await workoutDay();
	await seedWorkout(page, kits.strength);
	await gotoWorkout(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
}

/** A ghost's hover paints its fill or its text: what changes is one of them. */
const paint = (locator: Locator) =>
	locator.evaluate((el) => {
		const s = getComputedStyle(el);
		return `${s.backgroundColor} ${s.color}`;
	});

test.describe('the workout screen on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the main column has the set alone, under a top line that spans the page, with no sideways scroll', async ({
		page
	}, testInfo) => {
		await openWorkout(page);
		// No side list beside it (v2/10d): the main column holds the set screen alone.
		await expect(page.getByTestId('workout-side')).toHaveCount(0);
		const main = await boxOf(page.getByTestId('workout-main'));
		const set = await boxOf(page.getByTestId('set-logger'));
		expect(Math.abs(set.y - main.y), 'the set first in the column').toBeLessThanOrEqual(1);

		// The top line spans the page, its × at the start and the clock at the end.
		const header = await boxOf(page.getByTestId('workout-header'));
		expect(header.width).toBeGreaterThanOrEqual((await layoutWidth(page)) - 1);
		const close = await boxOf(page.getByTestId('workout-menu-button'));
		const clock = await boxOf(page.getByRole('button', { name: 'Pause workout time' }));
		expect(close.x).toBeLessThan(clock.x);
		await captureScreen(page, testInfo, 'workout-active');

		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
	});

	test('the × and the clock have hover and focus-visible states', async ({ page }) => {
		await openWorkout(page);
		await expect(page.getByTestId('workout-menu-button')).toBeVisible();
		await page.mouse.move(0, 0);
		const targets = [
			page.getByTestId('workout-menu-button'),
			page.getByRole('button', { name: 'Pause workout time' })
		];
		for (const target of targets) {
			const rest = await paint(target);
			await target.hover();
			await expect.poll(() => paint(target), `${target} on hover`).not.toBe(rest);
			await page.mouse.move(0, 0);
			await expect.poll(() => paint(target)).toBe(rest);
		}
		// The ring is drawn on :focus-visible: the keys bring the focus there.
		await page.locator('body').focus();
		for (let i = 0; i < 10; i++) {
			await page.keyboard.press('Tab');
			if (await targets[0]!.evaluate((el) => el === document.activeElement)) break;
		}
		await expect(targets[0]!).toBeFocused();
		await expect(targets[0]!).toHaveCSS('outline-style', 'solid');
	});

	test('Tab reaches every control in reading order', async ({ page }) => {
		await openWorkout(page);
		// The × loads on idle, with the store.
		await expect(page.getByTestId('workout-menu-button')).toBeVisible();
		await page.locator('body').focus();
		const order: string[] = [];
		for (let i = 0; i < 11; i++) {
			await page.keyboard.press('Tab');
			const stop = await page.evaluate(() => {
				const el = document.activeElement;
				const id = el?.getAttribute('data-testid');
				if (id) return id;
				const text = (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
				return text || (el?.getAttribute('aria-label') ?? '');
			});
			order.push(stop);
		}
		// 3.3: Skip to content, the ×, the sync status while it shows, the clock, then the set top
		// to bottom (the label line, the dashes, the numerals, the hint when it reads last time),
		// its filled button and its link.
		expect(order[0]).toBe('Skip to content');
		const rest = order.slice(1).filter((stop) => stop !== 'sync-pill');
		expect(rest.slice(0, 9)).toEqual([
			'workout-menu-button',
			'Pause workout time',
			'exercise-line',
			'set-dashes',
			'set-xl',
			'set-m',
			'set-hint',
			'complete-set',
			'set-more'
		]);
	});
});
