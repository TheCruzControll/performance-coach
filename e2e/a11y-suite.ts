/**
 * Automated accessibility audit (axe-core, WCAG 2.1 A/AA) of every screen in BOTH themes.
 * Lighthouse only audits the default (dark) theme, so light mode needs its own run: this is it.
 * Includes interactive states that only exist after a tap (the plate-calculator sheet, the
 * /design component tabs).
 *
 * Not a spec: a11y-dark.e2e.ts and a11y-light.e2e.ts each run `a11ySuite` for one theme, so
 * the two halves can run in parallel; both run the same tests (scripts/playwright-projects.test.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { contrast } from '../src/lib/ui/charts/palette-check';
import { COACH_A11Y } from './coach-a11y';
import {
	answerHistory,
	openSheet,
	openWorkoutPanel,
	pick,
	SET_SHEETS,
	settled
} from './design-workout';
import { isDesktopPage } from './desktop';
import { openMore } from './program-support';
import { gotoHydrated, pick as pickFromSheet, SCREENS as APP_ROOTS, signedOut } from './support';

export const SCREENS = [
	...APP_ROOTS.map((t) => t.path),
	'/profile/security',
	'/profile/security/codes',
	'/profile/security/devices',
	'/profile/security/activity',
	'/profile/appearance',
	'/profile/coach',
	'/profile/about',
	'/profile/about/speed',
	'/profile/goals',
	'/profile/goals/past',
	'/profile/equipment',
	'/profile/strength',
	'/profile/experience',
	'/profile/basics',
	'/profile/specifics',
	'/profile/body',
	'/profile/injuries',
	'/profile/exercises',
	'/profile/schedule',
	// Every onboarding step an empty profile has (specifics is audited in onboarding.serial).
	'/onboarding',
	...['goals', 'experience', 'strength', 'equipment', 'injuries'].map((s) => `/onboarding/${s}`),
	...['exercises', 'schedule', 'body', 'review'].map((s) => `/onboarding/${s}`),
	'/offline',
	'/design'
];
/** Screens a signed-out browser sees (setup and recovery-session screens are audited in
 * auth.setup.ts and auth.e2e.ts, the only places they exist). */
export const SIGNED_OUT_SCREENS = ['/', '/recover', '/recover?no-codes'];

export async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

/** A computed `rgb(r, g, b)` or `rgba(r, g, b, a)` as channels (0-255) and alpha (0-1). */
function channels(colour: string): number[] {
	const match = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(colour);
	if (!match) throw new Error(`not a computed rgb() colour: ${colour}`);
	return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] ?? 1)];
}

/** `top` painted over an opaque `bottom`. */
const paint = (top: number[], bottom: number[]) =>
	[0, 1, 2].map((i) => top[i]! * top[3]! + bottom[i]! * (1 - top[3]!)).concat(1);

const hex = (rgb: number[]) =>
	'#' +
	rgb
		.slice(0, 3)
		.map((c) => Math.round(c).toString(16).padStart(2, '0'))
		.join('');

/**
 * Whether a ring reaches WCAG's 3:1 (1.4.11, 2.4.13) against what is behind it: the ancestors'
 * backgrounds, nearest first, painted from the first opaque one up, then the ring over them.
 */
function focusRingContrast(ring: string, backgrounds: string[]): string {
	const layers = backgrounds.map(channels);
	const base = layers.findIndex((layer) => layer[3] === 1);
	if (base < 0) throw new Error('no opaque background behind the ring');
	const behind = layers
		.slice(0, base)
		.reduceRight((under, layer) => paint(layer, under), layers[base]!);
	const ratio = contrast(hex(paint(channels(ring), behind)), hex(behind));
	return ratio >= 3 ? '≥ 3:1' : `${ratio.toFixed(2)}:1`;
}

/** Every axe test, for one theme: the body of each theme's spec file. */
export function a11ySuite(theme: 'dark' | 'light'): void {
	test.describe(`accessibility (axe, ${theme} theme)`, () => {
		test.beforeEach(async ({ page }) => {
			// The stored preference is applied before first paint by the inline theme script.
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
		});

		test.describe('signed out', () => {
			test.use({ storageState: signedOut });
			for (const path of SIGNED_OUT_SCREENS) {
				test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
					await page.goto(path);
					await page.waitForLoadState('networkidle');
					const html = page.locator('html');
					if (theme === 'light') await expect(html).toHaveAttribute('data-theme', 'light');
					await page.evaluate(() => document.fonts.ready);
					await page.waitForTimeout(400);
					expect(await audit(page)).toEqual([]);
				});
			}
		});

		for (const path of SCREENS) {
			test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
				// An error page in its place would pass the audit: the screen itself must load.
				expect((await page.goto(path))?.status(), path).toBe(200);
				await page.waitForLoadState('networkidle');
				// Profile's About row once its checks have answered, and About open beside the
				// list from 1024 px; About's and Speed's streamed rows.
				if (path === '/profile') {
					await expect(page.getByTestId('about-link')).toContainText(
						/All working|Data unavailable|Check backups/
					);
					if (isDesktopPage(page)) await expect(page.getByTestId('db-status')).toBeVisible();
				}
				if (path === '/profile/about') await expect(page.getByTestId('db-status')).toBeVisible();
				if (path === '/profile/about/speed')
					await expect(page.getByTestId('speed-note')).toBeVisible();
				// Today on a blank profile: its setup card.
				if (path === '/today') await expect(page.getByTestId('today-setup')).toBeVisible();
				// A Profile section's editor loads after the screen, under its title.
				const editor = page.getByTestId('section-editor');
				if (await editor.count()) await expect(editor).toHaveAttribute('aria-busy', 'false');
				const html = page.locator('html');
				if (theme === 'light') await expect(html).toHaveAttribute('data-theme', 'light');
				else await expect(html).not.toHaveAttribute('data-theme', /.*/);
				// Let entrance transitions settle so contrast is measured on final colours.
				await page.evaluate(() => document.fonts.ready);
				await page.waitForTimeout(400);
				expect(await audit(page)).toEqual([]);
			});
		}

		test('Train’s More, open, and the plate calculator sheet have no violations', async ({
			page
		}) => {
			await page.goto('/train');
			// Hydrated first: a tap on the server-rendered row before then does nothing.
			await page.waitForLoadState('networkidle');
			await openMore(page);
			await page.waitForTimeout(300);
			expect(await audit(page), 'More, open').toEqual([]);
			await page.getByTestId('open-plates').click();
			await expect(page.getByTestId('plates-result')).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page)).toEqual([]);
			// Bar and plates, its own sheet over the calculator's.
			await page.getByTestId('plates-inventory-toggle').click();
			await expect(page.getByTestId('plates-inventory')).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page), 'Bar and plates').toEqual([]);
		});

		test('the keyboard focus ring reaches 3:1 against the page behind it', async ({ page }) => {
			await gotoHydrated(page, '/design');
			if (theme === 'light')
				await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
			// Arrow keys move the tablist's focus, so the ring shows as it does from the keyboard.
			const buttons = page.getByRole('tab', { name: 'Buttons' });
			await buttons.focus();
			await page.keyboard.press('ArrowRight');
			await page.keyboard.press('ArrowLeft');
			await expect(buttons).toBeFocused();
			const { outline, style, layers } = await buttons.evaluate((el) => {
				const css = getComputedStyle(el);
				// The ring is drawn outside the tab, over its ancestors' backgrounds.
				const backgrounds: string[] = [];
				for (let node = el.parentElement; node; node = node.parentElement) {
					backgrounds.push(getComputedStyle(node).backgroundColor);
				}
				return { outline: css.outlineColor, style: css.outlineStyle, layers: backgrounds };
			});
			expect(style).toBe('solid');
			expect(focusRingContrast(outline, layers), `${outline} on ${layers.join(' / ')}`).toBe(
				'≥ 3:1'
			);
		});

		test('a Profile section asking to discard its changes has no violations', async ({ page }) => {
			await gotoHydrated(page, '/profile/equipment');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// A change that is never saved: nothing reaches the database.
			await pickFromSheet(page, page, 'Where you train most', /^Strength club/);
			// Leaving: Back on a phone; from 1024 px, where Back is hidden, another section.
			const leave = isDesktopPage(page)
				? page.getByRole('navigation', { name: 'Profile' }).getByTestId('section-goals')
				: page.getByTestId('back-to-profile');
			await leave.click();
			await expect(page.getByTestId('discard-sheet')).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page)).toEqual([]);
		});

		test('Body’s Nutrition phase sheet, open, has no violations', async ({ page }) => {
			await gotoHydrated(page, '/profile/body');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// Opened and left as it was: nothing is picked, so nothing reaches the database.
			await page.getByTestId('nutrition-phase').click();
			const sheet = page.getByRole('dialog', { name: 'Nutrition phase' });
			await expect(sheet.getByRole('radio')).toHaveCount(5);
			await page.waitForTimeout(500);
			expect(await audit(page)).toEqual([]);
		});

		test('Strength’s week-one explainer, both kinds of lift, an error and a lift’s sheet have no violations', async ({
			page
		}) => {
			await gotoHydrated(page, '/profile/strength');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// Changes that are never saved: the browser refuses the invalid one before posting.
			await page.getByTestId('baselines-unknown').click();
			await expect(page.getByTestId('baselines-explainer')).toBeVisible();
			await page.waitForTimeout(300);
			expect(await audit(page), 'explainer').toEqual([]);

			await page.getByTestId('baselines-known').click();
			/** Add a lift from its sheet, and its own sheet opens: fill it, then close it. */
			const addLift = async (name: string, fill: (sheet: Locator) => Promise<void>) => {
				await page.getByTestId('add-lift').click();
				const adding = page.getByRole('dialog', { name: 'Add a lift' });
				await adding.getByRole('radio', { name, exact: true }).click();
				await expect(adding).toBeHidden();
				const sheet = page.getByRole('dialog', { name, exact: true });
				await fill(sheet);
				await page.keyboard.press('Escape');
				await expect(sheet).toBeHidden();
			};
			await addLift('Back squat', async (squat) => {
				await squat.getByRole('radio', { name: 'Tested max' }).check();
				await squat.getByRole('textbox', { name: '1RM' }).fill('600');
			});
			await addLift('Bench press', async (bench) => {
				await bench.getByRole('radio', { name: 'From a recent set' }).check();
				await bench.getByRole('textbox', { name: 'Weight' }).fill('100');
				await bench.getByRole('textbox', { name: 'Reps' }).fill('5');
			});
			await page.getByTestId('save-section').click();
			const lift = (name: string) => page.getByTestId('baseline-lift').filter({ hasText: name });
			await expect(lift('Back squat')).toHaveAttribute('aria-invalid', 'true');
			await page.waitForTimeout(300);
			expect(await audit(page), 'lifts').toEqual([]);

			// Each lift's sheet open: the max with its error, then the set with its estimate.
			await lift('Back squat').click();
			const squat = page.getByRole('dialog', { name: 'Back squat', exact: true });
			await expect(squat.getByRole('alert')).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page), 'a max’s sheet').toEqual([]);
			await page.keyboard.press('Escape');
			await expect(squat).toBeHidden();
			await lift('Bench press').click();
			const bench = page.getByRole('dialog', { name: 'Bench press', exact: true });
			await expect(bench.getByTestId('baseline-estimate')).toContainText(
				'I estimate your best single'
			);
			await page.waitForTimeout(500);
			expect(await audit(page), 'a set’s sheet').toEqual([]);
		});

		test('the goal sheet, blank and showing its errors, has no violations', async ({ page }) => {
			await page.goto('/profile/goals');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// The browser refuses the blank goal before posting: nothing reaches the database.
			await page.getByTestId('goal-path-event').or(page.getByTestId('add-goal')).click();
			const sheet = page.getByTestId('goal-sheet');
			await expect(sheet.getByRole('heading', { name: 'New goal' })).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page), 'blank').toEqual([]);
			await sheet.getByRole('button', { name: 'Save goal' }).click();
			await expect(sheet.getByRole('alert').first()).toBeVisible();
			await page.waitForTimeout(300);
			expect(await audit(page), 'errors').toEqual([]);
		});

		test('Injuries’ Better now and an injury’s screen with an error have no violations', async ({
			page
		}) => {
			await gotoHydrated(page, '/profile/injuries');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// Changes that are never saved: the browser refuses the injury before posting it.
			await page.getByTestId('add-injury').click();
			await expect(page.getByRole('heading', { level: 1, name: 'New injury' })).toBeVisible();
			await page.getByTestId('injury-better').click();
			const better = page.getByRole('region', { name: 'Better now' });
			await expect(better.getByTestId('injury').last()).toHaveAccessibleName('New injury');
			await page.getByTestId('save-section').click();
			const row = better.getByTestId('injury').last();
			await expect(row).toHaveAttribute('aria-invalid', 'true');
			await page.waitForTimeout(300);
			expect(await audit(page), 'list').toEqual([]);
			await row.click();
			const where = page.getByTestId('injury-where');
			await expect(where).toHaveAttribute('aria-invalid', 'true');
			await expect(page.getByText('Where is it?')).toBeVisible();
			await page.waitForTimeout(300);
			expect(await audit(page), 'injury').toEqual([]);
		});

		test('Schedule’s fields and class errors have no violations', async ({ page }) => {
			await gotoHydrated(page, '/profile/schedule');
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
			// Never saved: the browser refuses both errors before posting. A class with no name and
			// no days, and 0 days a week.
			await page.getByTestId('commitments').click();
			await page.getByTestId('add-commitment').click();
			await expect(page.getByRole('heading', { level: 1, name: 'New class' })).toBeVisible();
			await page.waitForTimeout(300);
			expect(await audit(page), 'a class').toEqual([]);
			await page.getByTestId('sub-back').click();
			await page.getByTestId('sub-back').click();
			const days = page.getByRole('textbox', { name: /^How many days a week/ });
			await days.fill('0');
			await page.getByTestId('save-section').click();
			await expect(days).toHaveAttribute('aria-invalid', 'true');
			const classes = page.getByTestId('commitments');
			await expect(classes).toHaveAttribute('aria-invalid', 'true');
			await expect(classes).toHaveAccessibleName(
				/^Classes already in your week\s*Needs an answer$/
			);
			await page.waitForTimeout(300);
			expect(await audit(page), 'schedule').toEqual([]);
			// On Classes, the class says it needs an answer; on its screen, each row says why.
			await classes.click();
			const row = page.getByTestId('commitment');
			await expect(row).toHaveAttribute('aria-invalid', 'true');
			await page.waitForTimeout(300);
			expect(await audit(page), 'classes').toEqual([]);
			await row.click();
			await expect(page.getByTestId('commitment-days')).toHaveAttribute('aria-invalid', 'true');
			await page.waitForTimeout(300);
			expect(await audit(page), 'class errors').toEqual([]);
			// Days and times, as a tick list and a pick-several row.
			await page.getByTestId('sub-back').click();
			await page.getByTestId('sub-back').click();
			await page.getByTestId('when-row').click();
			await expect(page.getByRole('heading', { level: 1, name: 'Days and times' })).toBeVisible();
			await page.waitForTimeout(300);
			expect(await audit(page), 'days and times').toEqual([]);
		});

		test('every /design component group has no violations', async ({ page }) => {
			// The tabs only switch once the page has hydrated: a tap before then changes nothing.
			await gotoHydrated(page, '/design');
			const loaded = {
				Inputs: page.getByRole('spinbutton', { name: 'Reps' }),
				Data: page.getByRole('heading', { name: 'List row' }),
				Feedback: page.getByRole('button', { name: 'Bottom sheet' }),
				Plan: page.getByRole('heading', { name: 'Session card' })
			};
			for (const [tab, ready] of Object.entries(loaded)) {
				await page.getByRole('tab', { name: tab }).click();
				await expect(ready).toBeVisible();
				await page.waitForTimeout(300);
				expect(await audit(page), tab).toEqual([]);
			}
		});

		test.describe('/design → Workout', () => {
			// The history sheet's answer comes from page.route, which WebKit's service worker hides.
			test.use({ serviceWorkers: 'block' });

			// One test per state, each on a fresh panel: on WebKit a tap on /design takes about 1.5 s
			// and an audit over 3 s, so every state in one test ran past its 30 s, and no state's
			// audit depends on the taps before it.
			// The set screen (v2/10d), one kind of set at a time.
			const states: [string, string][] = [
				['Barbell', 'as it opens'],
				['First set', 'a first set'],
				['Timed', 'a timed set'],
				['Assisted', 'an assisted set'],
				['No weight', 'a weight to find'],
				['Extra set', 'an extra set'],
				['Not saved', 'a set not saved']
			];
			for (const [kind, name] of states) {
				test(`the workout panel, ${name}, has no violations`, async ({ page }) => {
					const panel = await openWorkoutPanel(page);
					await pick(panel, 'set-kind', kind);
					await page.waitForTimeout(300);
					expect(await audit(page), name).toEqual([]);
				});
			}

			test('the workout panel, a timed set held, has no violations', async ({ page }) => {
				const panel = await openWorkoutPanel(page);
				// Its Start holds it on its screen (v2/10f): the hold's clock, Stop and the link.
				await pick(panel, 'set-kind', 'Timed');
				const screen = panel.getByTestId('set-screen-specimen').getByTestId('set-logger');
				await screen.getByTestId('complete-set').click();
				await expect(screen.getByTestId('hold')).toBeVisible();
				await page.waitForTimeout(300);
				expect(await audit(page), 'a timed set held').toEqual([]);
			});

			// The set's sheets (v2/10c), one per test for WebKit's time: N2 is audited over What
			// happened?, as the workout opens it.
			const sheets: [string, keyof typeof SET_SHEETS, string | null][] = [
				['the set’s numbers', 'open-numbers', null],
				['a hold’s numbers', 'open-hold', null],
				['fewer reps over what happened', 'open-happened', 'happened-fewer'],
				['sets so far', 'open-sets', null],
				['every set done', 'open-sets-done', null],
				// The sync sheet (v2/12c): each kind, and the question about Discard in place.
				['the sync sheet', 'open-sync-attention', null],
				['the sync sheet asking to discard', 'open-sync-attention', 'discard-change'],
				['fixing a set over the sync sheet', 'open-sync-fix', null],
				['the sync sheet, kept', 'open-sync-kept', null],
				['the sync sheet, signed out', 'open-sync-signed-out', null],
				['the sync sheet, a passkey', 'open-sync-passkey', null]
			];
			for (const [name, opener, over] of sheets) {
				test(`the workout panel's sheet, ${name}, has no violations`, async ({ page }) => {
					const panel = await openWorkoutPanel(page);
					await openSheet(panel, opener);
					if (over) {
						await page.getByTestId(over).click();
						// The sync sheet asks in place: the same dialog, under its new name.
						const top = page.getByRole('dialog', {
							name: over === 'discard-change' ? 'Discard this change?' : SET_SHEETS['open-fewer']
						});
						await expect(top).toHaveClass(/(^|\s)visible(\s|$)/);
						await settled(top);
					}
					expect(await audit(page), name).toEqual([]);
				});
			}

			test('the workout panel’s All exercises screen has no violations', async ({ page }) => {
				const panel = await openWorkoutPanel(page);
				await panel.getByTestId('open-exercises').click();
				await expect(panel.getByTestId('exercises-specimen')).toBeVisible();
				await page.waitForTimeout(300);
				expect(await audit(page), 'all exercises').toEqual([]);
			});

			test('the history sheet over the set screen has no violations', async ({ page }) => {
				await answerHistory(page);
				const panel = await openWorkoutPanel(page);
				// Opened from the set's hint, which reads last time (v2/10d).
				await pick(panel, 'set-kind', 'Barbell');
				await panel.getByTestId('set-screen-specimen').getByTestId('set-hint').click();
				await expect(page.getByTestId('exercise-history-sheet')).toHaveAccessibleDescription(
					/^Best estimated max /
				);
				await page.waitForTimeout(300);
				expect(await audit(page), 'the history sheet over the set screen').toEqual([]);
			});
		});

		for (const coach of COACH_A11Y) {
			test(`${coach.name} has no violations`, async ({ page }) => {
				await coach.open(page);
				await page.waitForTimeout(300);
				expect(await audit(page)).toEqual([]);
			});
		}
	});
}
