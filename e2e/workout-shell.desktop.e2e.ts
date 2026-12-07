/**
 * The workout screen in a desktop window (1440 × 900), the strength route's focus mode (v2/10d):
 * the top line spans the page at the window's corners, over the set alone in the 390 px column
 * centred both ways (v2/10e, spec 3.1; no side list: All exercises is the clock sheet's), from 1024 to
 * 1920 px and at 150 % text, with nothing scrolling sideways. The set's sheets open as 480 px
 * dialogs centred in the window; the × and the clock have hover and focus states; Tab follows the
 * strength screens' focus order (3.3); the set and the resting screen pass axe in both themes.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP_WIDTHS,
	expectNoSideScroll,
	layoutWidth
} from './desktop';
import { captureScreen } from './support';
import {
	closeSheet,
	enterNumbers,
	expectFocusColumn,
	gotoWorkout,
	openAllExercises,
	openClock,
	seedWorkout,
	workoutDay
} from './workout-support';

async function openWorkout(page: Page) {
	const kits = await workoutDay();
	await seedWorkout(page, kits.strength);
	await gotoWorkout(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
}

const setScreen = (page: Page) => page.getByTestId('set-logger');
const close = (page: Page) => page.getByTestId('workout-menu-button');

/** A ghost's hover paints its fill or its text: what changes is one of them. */
const paint = (locator: Locator) =>
	locator.evaluate((el) => {
		const s = getComputedStyle(el);
		return `${s.backgroundColor} ${s.color}`;
	});

/** Desk windows, each with a height of its own, so the column is centred down more than one room. */
const WINDOWS = [
	{ width: DESKTOP_WIDTHS[0], height: 768 },
	{ width: DESKTOP_WIDTHS[1], height: 800 },
	{ width: DESKTOP_WIDTHS[2], height: 900 },
	{ width: DESKTOP_WIDTHS[3], height: 1080 }
];

/**
 * The top line at the window's corners (Paper 11 "Workout" › Top): the ×'s 16 px glyph 48 px in
 * and its 44 px target 40 px down; the clock's time ends 48 px from the window's right edge, on
 * the ×'s line. Each within 1 px.
 */
async function expectTopLineAtCorners(page: Page) {
	const target = await boxOf(close(page));
	const glyph = await boxOf(close(page).locator('svg'));
	const time = await boxOf(page.getByTestId('workout-header').getByTestId('stopwatch'));
	const right = (await layoutWidth(page)) - (time.x + time.width);
	const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
	const problems: string[] = [];
	if (Math.abs(glyph.x - 48) > 1) problems.push(`the ×'s glyph is ${glyph.x}px in`);
	if (Math.abs(target.y - 40) > 1) problems.push(`the × is ${target.y}px down`);
	if (Math.abs(right - 48) > 1) problems.push(`the clock ends ${right}px from the right edge`);
	if (Math.abs(middle(time) - middle(target)) > 1) problems.push('the clock is off the ×’s line');
	expect(problems).toEqual([]);
}

/** A sheet's panel at a desk: a 480 px dialog centred across the window, clear of its foot. */
async function expectCentredDialog(page: Page, dialog: Locator) {
	const panel = dialog.locator('.sheet').first();
	// Once it has risen: the sheet before it may still be closing under it.
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const box = await boxOf(panel);
	const width = await layoutWidth(page);
	expect(Math.abs(box.width - 480), `${dialog} is ${box.width}px wide`).toBeLessThanOrEqual(1);
	expect(Math.abs(box.x + box.width / 2 - width / 2), 'centred across').toBeLessThanOrEqual(2);
	expect(box.y + box.height, 'clear of the foot').toBeLessThan(page.viewportSize()!.height - 8);
}

/** axe, WCAG 2.1 A and AA, in `theme`, once the colour transitions the switch starts have ended. */
async function audit(page: Page, theme: 'dark' | 'light'): Promise<string[]> {
	await page.evaluate(async (t) => {
		if (t === 'light') document.documentElement.dataset.theme = t;
		else delete document.documentElement.dataset.theme;
		await new Promise((resolve) => requestAnimationFrame(resolve));
		// Transitions only: the resting screen's bar is an animation that runs for the rest.
		await Promise.all(
			document
				.getAnimations()
				.filter((animation) => animation instanceof CSSTransition)
				.map((animation) => animation.finished.catch(() => null))
		);
	}, theme);
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
}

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
		const set = await boxOf(setScreen(page));
		expect(Math.abs(set.y - main.y), 'the set first in the column').toBeLessThanOrEqual(1);
		await expectFocusColumn(page, setScreen(page));

		// The top line spans the page, its × at the start and the clock at the end.
		const header = await boxOf(page.getByTestId('workout-header'));
		expect(header.width).toBeGreaterThanOrEqual((await layoutWidth(page)) - 1);
		const closeBox = await boxOf(close(page));
		const clock = await boxOf(page.getByTestId('workout-clock'));
		expect(closeBox.x).toBeLessThan(clock.x);
		await captureScreen(page, testInfo, 'workout-active');

		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
	});

	test('at 1024, 1280, 1440 and 1920 px the set is the 390 px column centred both ways, its blocks 28 px in, under a top line at the window’s corners', async ({
		page
	}) => {
		await openWorkout(page);
		await expect(close(page)).toBeVisible();
		const done = setScreen(page).getByTestId('complete-set');
		for (const size of WINDOWS) {
			await page.setViewportSize(size);
			await expectNoSideScroll(page);
			await expectFocusColumn(page, setScreen(page));
			await expectTopLineAtCorners(page);
			// Each block pads itself by the gutter, as on the phone: Done spans the block.
			const [column, button] = [await boxOf(setScreen(page)), await boxOf(done)];
			expect(Math.abs(button.x - column.x - 28), `Done at ${size.width}px`).toBeLessThanOrEqual(1);
			expect(Math.abs(button.width - (column.width - 56))).toBeLessThanOrEqual(1);
		}
		// One pixel under a desk, the phone's layout: still nothing sideways.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await expectNoSideScroll(page);
	});

	test('at 150 % text the column grows with the text, centred across, never above the top line, and nothing scrolls sideways', async ({
		page
	}) => {
		await openWorkout(page);
		await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		for (const width of [DESKTOP_WIDTHS[0], DESKTOP_WIDTHS[2]]) {
			// Taller than the room at 768 px: it starts under the top line and the page scrolls.
			await page.setViewportSize({ width, height: 768 });
			await expectNoSideScroll(page);
			await expectFocusColumn(page, setScreen(page), { down: false });
			const column = await boxOf(setScreen(page));
			for (const id of ['exercise-line', 'set-xl', 'complete-set', 'set-more']) {
				const box = await boxOf(setScreen(page).getByTestId(id));
				expect(
					box.x >= column.x - 1 && box.x + box.width <= column.x + column.width + 1,
					`${id} inside the column at ${width}px`
				).toBe(true);
			}
		}
		await page.evaluate(() => (document.documentElement.style.fontSize = ''));
	});

	test('the numbers, What happened?, Sets so far and the clock’s sheet open as 480 px dialogs centred in the window', async ({
		page
	}) => {
		await openWorkout(page);
		await expect(close(page)).toBeVisible();
		for (const [opener, sheet] of [
			['set-xl', 'stepper-sheet'],
			['set-more', 'what-happened'],
			['set-dashes', 'sets-sheet']
		] as const) {
			const control = setScreen(page).getByTestId(opener);
			await control.click();
			await expect(page.getByTestId(sheet)).toBeVisible();
			await expectCentredDialog(page, page.getByTestId(sheet));
			await expectNoSideScroll(page);
			await closeSheet(page, sheet);
			await expect(control, `the focus back on ${opener}`).toBeFocused();
		}
		// The clock's sheet (v2/11a): 480 wide, centred across and down the window, the focus back on
		// the clock.
		const clock = page.getByTestId('workout-clock');
		const clockSheet = await openClock(page);
		await expectCentredDialog(page, clockSheet);
		const panel = await boxOf(clockSheet.locator('.sheet').first());
		expect(
			Math.abs(panel.y + panel.height / 2 - page.viewportSize()!.height / 2),
			'centred down the window'
		).toBeLessThanOrEqual(2);
		await expectNoSideScroll(page);
		await closeSheet(page, 'clock-sheet');
		await expect(clock, 'the focus back on the clock').toBeFocused();
	});

	test('All exercises is a screen: the 390 px column from the top, its heading 40 under the top line, the way back at the corner and no clock, at every desk width', async ({
		page
	}, testInfo) => {
		await openWorkout(page);
		await expect(close(page)).toBeVisible();
		await openAllExercises(page);
		const side = page.getByTestId('workout-side');
		const title = side.getByRole('heading', { level: 1 });
		await expect(title).toHaveText('Lower body & pull');
		await expect(title).toBeFocused();
		// A screen, not a dialog: no sheet is open, and the line has the way back, no × and no clock.
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		await expect(page.getByTestId('exercises-back')).toHaveText(/Back squat/);
		await expect(page.getByTestId('workout-menu-button')).toHaveCount(0);
		await expect(page.getByTestId('workout-clock')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-exercises-desktop');
		for (const size of WINDOWS) {
			await page.setViewportSize(size);
			await expectNoSideScroll(page);
			const [line, heading, column, back] = await Promise.all([
				boxOf(page.getByTestId('workout-header')),
				boxOf(title),
				boxOf(page.getByTestId('workout-main')),
				boxOf(page.getByTestId('exercises-back'))
			]);
			expect(
				Math.abs(heading.y - (line.y + line.height) - 40),
				`the heading 40 under the top line at ${size.width}px`
			).toBeLessThanOrEqual(1);
			expect(
				Math.abs(column.width - 390),
				`the 390 px column at ${size.width}px`
			).toBeLessThanOrEqual(1);
			expect(
				Math.abs(column.x + column.width / 2 - (await layoutWidth(page)) / 2),
				`centred across at ${size.width}px`
			).toBeLessThanOrEqual(2);
			expect(Math.abs(back.x - 48), `the way back 48 px in at ${size.width}px`).toBeLessThanOrEqual(
				1
			);
		}
		for (const theme of ['dark', 'light'] as const) {
			expect(await audit(page, theme), `All exercises, ${theme}`).toEqual([]);
		}
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await expectNoSideScroll(page);
	});

	test('the set and the resting screen at a desk have no WCAG A/AA violations, dark and light', async ({
		page
	}) => {
		await openWorkout(page);
		await expect(close(page)).toBeVisible();
		for (const theme of ['dark', 'light'] as const) {
			expect(await audit(page, theme), `the set, ${theme}`).toEqual([]);
		}
		// The first set works up to a weight with none suggested: it logs once one is in.
		await enterNumbers(page, { load: '100' });
		await setScreen(page).getByTestId('complete-set').click();
		const resting = page.getByTestId('rest-timer');
		await expect(resting).toBeVisible();
		await expectFocusColumn(page, resting);
		await page.mouse.move(0, 0);
		for (const theme of ['dark', 'light'] as const) {
			expect(await audit(page, theme), `resting, ${theme}`).toEqual([]);
		}
		await page.evaluate(() => delete document.documentElement.dataset.theme);
	});

	test('the × and the clock have hover and focus-visible states', async ({ page }) => {
		await openWorkout(page);
		await expect(close(page)).toBeVisible();
		await page.mouse.move(0, 0);
		const targets = [close(page), page.getByTestId('workout-clock')];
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
		await expect(close(page)).toBeVisible();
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
			'workout-clock',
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
