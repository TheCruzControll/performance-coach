/**
 * /workout's current set, painted before the app starts (src/lib/client/workout/prepaint.ts):
 * helpers for workout-prepaint.e2e.ts and its desktop spec. Every JavaScript request is held, so
 * what the page shows is the server's HTML, its stylesheets and the inline script alone. A held
 * request is a page.route: on WebKit, use these with `serviceWorkers: 'block'`.
 */
import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { PREPAINT_KEY } from '../src/lib/client/workout/prepaint';
import { boxOf, layoutShiftDuring } from './desktop';
import { gotoWorkout, seedWorkout, workoutDay } from './workout-support';

/** Holds every script of the app until the returned function lets them through. */
export async function holdScripts(page: Page): Promise<() => Promise<void>> {
	const held: Route[] = [];
	let holding = true;
	await page.route('**/_app/immutable/**/*.js', (route) =>
		holding ? void held.push(route) : route.fallback()
	);
	return async () => {
		holding = false;
		for (const route of held.splice(0)) await route.fallback();
	};
}

/** What this device keeps for the next load, or null. */
export const keptCard = (page: Page) =>
	page.evaluate((key) => localStorage.getItem(key), PREPAINT_KEY);

/** Reloads with every script held: the page as it stands before the app starts. */
export async function reloadBeforeTheApp(page: Page): Promise<() => Promise<void>> {
	const release = await holdScripts(page);
	await page.reload({ waitUntil: 'commit' });
	await expect(page.getByTestId('workout-restoring')).toBeAttached();
	// Fonts are not held; WebKit settles document.fonts.ready only after the load event.
	await page.waitForFunction(() => document.fonts.status === 'loaded');
	return release;
}

/**
 * The prepainted set screen's parts, and the hydrated set screen's same parts (v2/10d, spec 15.4):
 * the block, the label line, the dashes, the XL and M rows, the hint and Done.
 */
function parts(page: Page) {
	const prepaint = page.locator('.prepaint');
	const screen = page.getByTestId('set-logger');
	return {
		prepaint: {
			set: prepaint.locator('.set'),
			label: prepaint.locator('.label'),
			dashes: prepaint.locator('.dashes'),
			xl: prepaint.locator('.xl'),
			m: prepaint.locator('.m'),
			hint: prepaint.locator('.hint'),
			done: prepaint.locator('.done')
		},
		hydrated: {
			set: screen,
			label: screen.getByTestId('exercise-line'),
			dashes: screen.getByTestId('set-dashes'),
			xl: screen.getByTestId('set-xl'),
			m: screen.getByTestId('set-m'),
			hint: screen.getByTestId('set-hint'),
			done: screen.getByTestId('complete-set')
		}
	};
}

type Part = keyof ReturnType<typeof parts>['prepaint'];
const PARTS: Part[] = ['set', 'label', 'dashes', 'xl', 'm', 'hint', 'done'];

async function boxesOf(locators: Locator[]) {
	const boxes = [];
	for (const locator of locators) boxes.push(await boxOf(locator));
	return boxes;
}

/**
 * A strength workout seeded and opened once (so the view keeps its card), then reloaded with
 * every script held: the set screen is painted from what the device kept, with no script of the
 * app, in the skeleton's place. Let through, the app starts and its set screen replaces the
 * painted one where it stands: every part's box within 1 px, and nothing on the page moves.
 */
export async function expectCardBeforeTheApp(page: Page): Promise<void> {
	const kits = await workoutDay();
	await seedWorkout(page, kits.strength);
	await gotoWorkout(page);
	await expect(page.getByTestId('set-logger')).toBeVisible();
	await expect.poll(() => keptCard(page)).not.toBeNull();

	const release = await reloadBeforeTheApp(page);
	const { prepaint, hydrated } = parts(page);
	await expect(prepaint.set).toBeVisible();
	// The exercise's first set: its name drawn, and the exercise's place in the label line.
	await expect(page.locator('.prepaint h2')).toHaveText('Back squat');
	await expect(prepaint.label).toHaveText(/^\s*Exercise 1 of \d+ · set 1 of \d+\s*$/);
	await expect(prepaint.dashes.locator('> span').first()).toHaveAttribute('data-state', 'now');
	await expect(prepaint.done).toHaveText('Done');
	// No script of the app has run: the page is still the server's, restoring.
	await expect(page.locator('main#main')).not.toHaveAttribute('data-ready');
	await expect(hydrated.set).toHaveCount(0);
	await expect(page.getByTestId('workout-restoring').locator('.skeleton')).toHaveCount(3);
	await expect(page.getByTestId('workout-restoring').locator('.skeleton').first()).toBeHidden();

	const header = page.getByTestId('workout-header');
	const before = await boxesOf([header, ...PARTS.map((p) => prepaint[p])]);
	const start = async () => {
		await release();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(hydrated.set).toBeVisible();
	};
	// Chromium reports layout shifts (WebKit does not: there the boxes below decide). Not
	// expectNoShift: it waits for the network to go idle, and the sync stays held here.
	if (page.context().browser()?.browserType().name() === 'chromium') {
		const shift = await layoutShiftDuring(page, start);
		expect(shift, 'layout shift as the app starts').toBeLessThanOrEqual(0.01);
	} else {
		await start();
	}
	await expect(page.locator('.prepaint')).toHaveCount(0);
	const after = await boxesOf([header, ...PARTS.map((p) => hydrated[p])]);
	const names = ['header', ...PARTS];
	const moved = names.flatMap((name, i) =>
		(['x', 'y', 'width', 'height'] as const)
			.filter((key) => Math.abs(after[i]![key] - before[i]![key]) > 1)
			.map((key) => `${name}: ${key} ${before[i]![key]} → ${after[i]![key]}`)
	);
	expect(moved, 'the hydrated set screen replaces the painted one where it stands').toEqual([]);
}
