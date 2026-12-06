/**
 * Swapping an exercise (src/routes/(app)/train/session/[key], EditSheetHost and SwapSheet): each
 * exercise of a session that can still change has Swap, which opens a code-split sheet titled
 * 'Swap back squat for' with the alternatives the screen streamed, each with why it fits, as a
 * plain choice (v2/08b2); its button reads 'Swap for …'. Without 'Never give me … again' the swap
 * is this session only, saves no preference and says so on the exercise; with it, a dislike
 * (source 'swap') is saved, Profile → Exercises lists it, and every later session swaps too. Add a
 * reason takes the reason in a step of its own. With bodyweight only, the power clean has nothing
 * that fits: the sheet is titled 'Nothing fits', says why, offers Update your equipment, and
 * nothing can be saved. Save is busy while it posts; Close and Escape return focus to the menu's
 * Swap row, and then to the exercise's row on the page.
 *
 * The program is seeded next week (PROGRAM_TZ), so every one of its days is ahead on any weekday.
 * Serial: programs and the profile are the one owner's (e2e/program-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DESKTOP, expectNoSideScroll } from './desktop';
import {
	expectDialogOverPanel,
	expectRightPanel,
	PROGRAM_TZ,
	seedProgram,
	type SeededProgram,
	type SeededSession
} from './program-support';
import {
	captureScreen,
	gotoHydrated,
	profileAction,
	query,
	resetTrainingProfile,
	SAME_ORIGIN,
	toastWith,
	trackConsoleErrors
} from './support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

/** Swap's sheet, titled by what it swaps ('Swap back squat for') or 'Nothing fits': the one edit sheet open. */
const sheet = (page: Page) => page.getByTestId('edit-sheet');
const save = (page: Page) => sheet(page).getByTestId('edit-save');
/** An exercise's row opens the session's menu on that exercise; Swap is one of its rows. */
const exercise = (page: Page, name: string) =>
	page.getByTestId('exercise').filter({ has: page.getByText(name, { exact: true }) });
const menu = (page: Page) => page.getByTestId('change-sheet');
const swapRow = (page: Page) => menu(page).getByTestId('swap-exercise');
const alternatives = (page: Page) => sheet(page).getByRole('radio');
const never = (page: Page) => sheet(page).getByRole('switch', { name: /^Never give me/ });

/** Open Swap on `name` (its row, then Swap) and wait for its alternatives. */
async function openSwap(page: Page, name: string) {
	await exercise(page, name).click();
	await swapRow(page).click();
	await expect(alternatives(page).first()).toBeVisible();
}

/** The first alternative's name, as its card is labelled (its name, then why it fits). */
async function firstAlternative(page: Page): Promise<string> {
	const label = await alternatives(page)
		.first()
		.evaluate((el) => {
			const card = el.closest('label');
			return card?.querySelector('.label')?.textContent?.trim() ?? '';
		});
	expect(label).not.toBe('');
	return label;
}

function preferences() {
	return query<{ exercise: string; sentiment: string; source: string; reason: string | null }>(
		'select exercise, sentiment, source, reason from exercise_preferences order by exercise'
	);
}

/** Each version's exercise names in a session, oldest first. */
function exercisesIn(lineage: string) {
	return query<{ number: number; names: string[] }>(
		`select v.number, array_agg(x.name order by pe.position) as names
		   from planned_sessions s
		   join program_version_weeks vw on vw.week_id = s.week_id
		   join program_versions v on v.id = vw.version_id
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		  where s.lineage_id = $1
		  group by v.number
		  order by v.number`,
		[lineage]
	);
}

/**
 * Add a set to the exercise named `name` of the session `lineage` through the screen's own
 * action, as another tab of the app would: version 2, the session still open to change.
 */
async function adjustThroughAction(request: APIRequestContext, lineage: string, name: string) {
	const [found] = await query<{ lineage: string; sets: number }>(
		`select pe.lineage_id::text as lineage, sp.sets
		   from planned_sessions s
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		   join set_prescriptions sp on sp.planned_exercise_id = pe.id and sp.position = 1
		  where s.lineage_id = $1 and x.name = $2
		  limit 1`,
		[lineage, name]
	);
	const response = await request.post(`/train/session/${lineage}?/adjust`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: {
			payload: JSON.stringify({
				sessionLineage: lineage,
				plannedExerciseLineage: found!.lineage,
				position: 1,
				sets: found!.sets + 1,
				version: 1
			})
		}
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

/** axe with the Swap sheet open, in the dark and the light theme. */
async function auditThemes(page: Page, open: () => Promise<void>) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await page.reload();
		await page.waitForLoadState('networkidle');
		await open();
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(500); // the sheet's rise settles
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${theme}`).toEqual([]);
	}
}

test.describe('a program that starts next week', () => {
	let seeded: SeededProgram;
	const fullBody = (week: number): SeededSession =>
		seeded.sessions.filter((s) => s.title === 'Full body')[week]!;
	const open = (session: SeededSession) => `/train/session/${session.lineage}`;

	test.beforeEach(async ({ request }) => {
		seeded = await seedProgram(request, { fixture: 'hybrid', start: 'next_week' });
	});

	test('a swap for this session only changes that session, says so, and saves no preference', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await gotoHydrated(page, open(fullBody(0)));
		await openSwap(page, 'Back squat');
		await expect(sheet(page)).toHaveAccessibleName('Swap back squat for');
		await expect(sheet(page).getByRole('group', { name: 'Swap back squat for' })).toBeVisible();
		await expect(sheet(page)).toContainText('Each does the same job. Best fit first.');
		// Each alternative says why it fits; the best first.
		await expect(alternatives(page).first()).toHaveAccessibleName(
			/Does the same job as back squat/
		);
		// Off, the switch says nothing more: this session only is its default.
		await expect(never(page)).toHaveAccessibleName('Never give me back squat again');
		await expect(never(page)).not.toBeChecked();
		await expect(sheet(page)).not.toContainText('Saved in Profile');
		await expect(save(page)).toHaveText('Swap');

		const chosen = await firstAlternative(page);
		await alternatives(page).first().check();
		await expect(save(page)).toHaveText(`Swap for ${chosen.toLowerCase()}`);
		await captureScreen(page, testInfo, 'session-swap');
		await save(page).click();

		await expect(
			toastWith(page, `Swapped for ${chosen}, this session only · version 2`)
		).toBeVisible();
		await expect(sheet(page)).toBeHidden();
		await expect(exercise(page, chosen).getByTestId('exercise-swapped')).toHaveText(
			'This session only'
		);
		await expect(exercise(page, 'Back squat')).toHaveCount(0);
		expect(await preferences()).toEqual([]);
		// Version 1 keeps the back squat; next week's session was never copied.
		const [v1, v2] = await exercisesIn(fullBody(0).lineage);
		expect(v1!.names).toContain('Back squat');
		expect(v2!.names).toContain(chosen);
		expect((await exercisesIn(fullBody(1).lineage)).at(-1)!.names).toContain('Back squat');

		await gotoHydrated(page, open(fullBody(1)));
		await expect(exercise(page, 'Back squat')).toHaveCount(1);
		// A reload keeps the swap.
		await gotoHydrated(page, open(fullBody(0)));
		await expect(exercise(page, chosen).getByTestId('exercise-swapped')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('never again saves a dislike from the swap and swaps every later session; Profile lists it', async ({
		page
	}) => {
		await gotoHydrated(page, open(fullBody(0)));
		await openSwap(page, 'Back squat');
		const chosen = await firstAlternative(page);
		await alternatives(page).first().check();
		await never(page).check();
		await expect(sheet(page)).toContainText(
			'Saved in Profile → Exercises, and swapped in every session from today.'
		);
		// The reason in a step of its own, the choice and the switch kept under it.
		await sheet(page).getByRole('button', { name: 'Add a reason' }).click();
		await expect(sheet(page)).toHaveAccessibleName('Why');
		await sheet(page)
			.getByLabel(/^Kept with the change/)
			.fill('It never feels right');
		await save(page).click();
		await expect(toastWith(page, `Swapped for ${chosen}, from now on · version 2`)).toBeVisible();

		expect(await preferences()).toEqual([
			{
				exercise: 'Back squat',
				sentiment: 'dislike',
				source: 'swap',
				reason: 'It never feels right'
			}
		]);
		await expect(exercise(page, chosen)).toHaveCount(1);
		await expect(exercise(page, chosen).getByTestId('exercise-swapped')).toHaveCount(0);
		for (const week of [0, 1]) {
			await gotoHydrated(page, open(fullBody(week)));
			await expect(exercise(page, chosen)).toHaveCount(1);
			await expect(exercise(page, 'Back squat')).toHaveCount(0);
		}
		await gotoHydrated(page, '/profile/exercises');
		await expect(page.getByTestId('dislikes')).toContainText('Back squat');
	});

	test('a swap from a page left open is Your plan changed; Load the latest clears the choice and the switch', async ({
		page,
		request
	}) => {
		await gotoHydrated(page, open(fullBody(0)));
		await openSwap(page, 'Back squat');
		await alternatives(page).first().check();
		await never(page).check();
		// Another tab changes the session meanwhile, so the version this page shows is not the plan's.
		await adjustThroughAction(request, fullBody(0).lineage, 'Barbell row');

		await save(page).click();
		await expect(sheet(page)).toHaveAccessibleName('Your plan changed');
		await expect(sheet(page).getByTestId('swap-conflict')).toHaveText(
			'It changed after you opened this session, so nothing was swapped. Load the latest and try again.'
		);
		await expect(save(page)).toHaveText('Load the latest');
		await save(page).click();

		// The latest, its alternatives read again: nothing picked and the switch off, so the next
		// pick swaps this session only, as its words say.
		await expect(sheet(page)).toHaveAccessibleName('Swap back squat for');
		await expect(alternatives(page).first()).toBeVisible();
		await expect(sheet(page).getByRole('radio', { checked: true })).toHaveCount(0);
		await expect(never(page)).not.toBeChecked();
		await expect(save(page)).toHaveText('Swap');
		const chosen = await firstAlternative(page);
		await alternatives(page).first().check();
		await save(page).click();
		await expect(
			toastWith(page, `Swapped for ${chosen}, this session only · version 3`)
		).toBeVisible();
		expect(await preferences()).toEqual([]);
	});

	test('with bodyweight only nothing fits the power clean: why, Profile → Equipment, and no Save', async ({
		page,
		request
	}, testInfo) => {
		await profileAction(request, '/profile/equipment?/save', {
			gymType: 'none',
			equipment: [],
			homeEquipment: [],
			notes: null
		});
		await gotoHydrated(page, open(fullBody(0)));
		await exercise(page, 'Power clean').click();
		await swapRow(page).click();
		// Titled 'Nothing fits'; one sentence, with why; no button and no Add a reason.
		await expect(sheet(page)).toHaveAccessibleName('Nothing fits');
		const empty = sheet(page).getByTestId('swap-empty');
		await expect(empty).toContainText(
			'No other lift does the job of power clean with the equipment you have.'
		);
		await expect(empty.getByTestId('swap-blocked')).toContainText(/Needs a barbell/);
		await expect(save(page)).toHaveCount(0);
		await expect(sheet(page).getByRole('button', { name: 'Add a reason' })).toHaveCount(0);
		await expect(alternatives(page)).toHaveCount(0);
		await captureScreen(page, testInfo, 'session-swap-empty');

		const equipment = sheet(page).getByTestId('swap-equipment');
		await expect(equipment).toHaveAccessibleName(/^Update your equipment\s+Profile$/);
		await equipment.click();
		await expect(page).toHaveURL('/profile/equipment');
		expect(await exercisesIn(fullBody(0).lineage)).toHaveLength(1);
	});

	test('Close and Escape return focus to the exercise’s Swap', async ({ page }) => {
		await gotoHydrated(page, open(fullBody(0)));
		await openSwap(page, 'Bench press');
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();
		// The menu's Swap row, which the menu still shows; Escape closes the menu, to the exercise's row.
		await expect(swapRow(page)).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(exercise(page, 'Bench press')).toBeFocused();

		await openSwap(page, 'Barbell row');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		await expect(swapRow(page)).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(exercise(page, 'Barbell row')).toBeFocused();
		expect(await exercisesIn(fullBody(0).lineage)).toHaveLength(1);
	});

	test('the sheet passes axe in dark and light, its empty state too', async ({ page, request }) => {
		await gotoHydrated(page, open(fullBody(0)));
		await auditThemes(page, async () => {
			await openSwap(page, 'Back squat');
			await alternatives(page).first().check();
			await never(page).check();
		});
		await profileAction(request, '/profile/equipment?/save', {
			gymType: 'none',
			equipment: [],
			homeEquipment: [],
			notes: null
		});
		await auditThemes(page, async () => {
			await exercise(page, 'Power clean').click();
			await swapRow(page).click();
			await expect(sheet(page).getByTestId('swap-empty')).toBeVisible();
		});
	});

	test.describe('with the network in the test’s hands', () => {
		// page.route never sees a request from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test('Save is busy while the swap posts, and a second tap posts nothing', async ({ page }) => {
			await gotoHydrated(page, open(fullBody(0)));
			await openSwap(page, 'Back squat');
			await alternatives(page).first().check();

			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(
				(url) => url.search === '?/swap',
				async (route) => {
					posts += 1;
					await held;
					await route.continue();
				}
			);
			await save(page).click();
			await expect(save(page)).toHaveAttribute('aria-busy', 'true');
			await expect(save(page)).toBeDisabled();
			await save(page).click({ force: true });
			release();
			await expect(toastWith(page, /this session only · version 2/)).toBeVisible();
			await page.unrouteAll({ behavior: 'ignoreErrors' });
			expect(posts).toBe(1);
			expect(await exercisesIn(fullBody(0).lineage)).toHaveLength(2);
		});
	});

	test.describe('on a desktop window', () => {
		test.use(DESKTOP);

		test('Swap has hover and focus states, and its sheet opens with nothing scrolling sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, open(fullBody(0)));
			// The exercise's row: its name dims under the pointer.
			const swap = exercise(page, 'Back squat');
			const name = swap.getByTestId('exercise-name');
			const colour = () => name.evaluate((el) => getComputedStyle(el).color);
			const resting = await colour();
			await swap.hover();
			await expect.poll(colour).not.toBe(resting);
			await page.mouse.move(720, 880);

			await swap.focus();
			await page.keyboard.press('Shift+Tab');
			await page.keyboard.press('Tab');
			await expect(swap).toBeFocused();
			expect(await swap.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
			expect(await swap.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

			// Change opens on the exercise as the right-hand panel (v2/08c); Swap a centred dialog
			// over it.
			await page.keyboard.press('Enter');
			await expectRightPanel(menu(page));
			await swapRow(page).click();
			await expect(alternatives(page).first()).toBeVisible();
			await expectDialogOverPanel(page, sheet(page), menu(page));
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'session-swap-desktop');
		});
	});
});
