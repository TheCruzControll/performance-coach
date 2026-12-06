/**
 * /workout's current set before the app starts, in a desktop window (1440 × 900): the set screen
 * this device kept is painted in the view's 390 px column, centred both ways (v2/10e), and the
 * app's set screen replaces it there, with no layout shift, at every desk width from 1024 to 1920
 * px (workout-prepaint.e2e.ts has the rest).
 */
import { test } from '@playwright/test';
import { DESKTOP_WIDTHS } from './desktop';
import { expectCardBeforeTheApp } from './workout-prepaint-support';
import { expectFocusColumn } from './workout-support';

test.describe('the current exercise before the app starts, on a desktop', () => {
	// Scripts and the sync are held with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('a reload paints the card in the main column before any script, and the app replaces it in place', async ({
		page
	}) => {
		await expectCardBeforeTheApp(page);
		// Where the painted set stood, within 1 px of each part: the focus column.
		await expectFocusColumn(page, page.getByTestId('set-logger'));
	});

	// The other desk widths, each window a height of its own.
	for (const [width, height] of [
		[DESKTOP_WIDTHS[0], 768],
		[DESKTOP_WIDTHS[1], 800],
		[DESKTOP_WIDTHS[3], 1080]
	] as const) {
		test(`at ${width} × ${height} the painted set is the centred 390 px column, and the app replaces it there`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			await expectCardBeforeTheApp(page);
			await expectFocusColumn(page, page.getByTestId('set-logger'));
		});
	}
});
