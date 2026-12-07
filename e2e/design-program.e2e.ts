/**
 * The program display components on /design → Plan, on one fixture week (Wednesday 4
 * November 2026 is today). WeekStrip: seven named days Monday first, the server's today, dots
 * hidden behind each day's name, selection by tap and by arrow keys. SessionCard: every state in
 * words (baseline, pending, done, skipped, moved, read-only), and a week finding's note under a
 * card whose why opens from its line (m7/04), then 'Why Saturday?' (m7/14). PrescriptionLines:
 * describe.ts's words, with no load it cannot compute. The Move sheet's body, a `beside` choice
 * list of every weekday, and Adjust's body: one stepper and rows (v2/08b2). Every target is
 * ≥ 44 px and nothing scrolls sideways at 393 px; at 1440 × 900 the panel keeps a readable width,
 * with hover and focus states.
 * Runs on Chromium and WebKit; axe for the same panel lives in a11y-suite.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf } from './desktop';
import { captureScreen, trackConsoleErrors } from './support';

async function openProgram(page: Page) {
	await page.goto('/design');
	// The tabs only switch once the page has hydrated; network idle stands in for that.
	await page.waitForLoadState('networkidle');
	await page.getByRole('tab', { name: 'Plan' }).click();
	await expect(page.getByRole('heading', { name: 'Session card' })).toBeVisible();
	return page.getByRole('radiogroup', { name: 'Week 1' });
}

/**
 * Every animation has finished (a tab's entrance, a colour's transition), so contrast and boxes are
 * read as they end. Endless ones (a spinner) never finish, and are left out.
 */
async function settled(page: Page) {
	await expect
		.poll(() =>
			page.evaluate(() =>
				document
					.getAnimations()
					.every(
						(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
					)
			)
		)
		.toBe(true);
}

/** The week finding's note right after a session card (Train's markup, m7/04). */
const noteAfter = (card: Locator) => card.locator('xpath=following-sibling::*[1][self::details]');

/** A colour token as the browser computes it, to compare with a computed background. */
function tokenColor(page: Page, token: string) {
	return page.evaluate((t) => {
		const probe = document.createElement('span');
		probe.style.color = `var(${t})`;
		document.body.append(probe);
		const color = getComputedStyle(probe).color;
		probe.remove();
		return color;
	}, token);
}

const DAYS = [
	'Monday 2 November, 1 session, 1 done',
	'Tuesday 3 November, 2 sessions, 1 done, 1 skipped',
	'Wednesday 4 November, today, 2 sessions',
	'Thursday 5 November, 2 sessions',
	'Friday 6 November, no sessions',
	'Saturday 7 November, 1 session',
	'Sunday 8 November, no sessions'
];

test.describe('/design → Plan', () => {
	test("the week strip names seven days Monday first, rings the server's today and hides its dots", async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		const strip = await openProgram(page);
		const days = strip.getByRole('radio');
		await expect(days).toHaveCount(7);
		for (const [i, name] of DAYS.entries()) await expect(days.nth(i)).toHaveAccessibleName(name);

		// Today (the fixture's server date) is marked, starts selected and is the one tab stop.
		const wednesday = days.nth(2);
		await expect(wednesday).toHaveAttribute('aria-current', 'date');
		await expect(strip.locator('[aria-current]')).toHaveCount(1);
		await expect(wednesday).toBeChecked();
		await expect(strip.getByRole('radio', { checked: true })).toHaveCount(1);
		await expect(strip.locator('[tabindex="0"]')).toHaveCount(1);
		await expect(wednesday).toHaveAttribute('tabindex', '0');

		// A dot per session in its discipline's colour, a skipped one as a ring; none on a rest day.
		await expect(strip.locator('.dots[aria-hidden="true"]')).toHaveCount(7);
		const tuesday = days.nth(1).locator('.dot');
		await expect(tuesday).toHaveCount(2);
		await expect(tuesday.nth(0)).toHaveClass(/\bring\b/);
		await expect(tuesday.nth(1)).not.toHaveClass(/\bring\b/);
		const background = (dot: typeof tuesday) =>
			dot.evaluate((el) => getComputedStyle(el).backgroundColor);
		expect(await background(tuesday.nth(1))).toBe(await tokenColor(page, '--color-combat'));
		expect(await background(days.nth(0).locator('.dot'))).toBe(
			await tokenColor(page, '--color-strength')
		);
		await expect(days.nth(4).locator('.dot')).toHaveCount(0);

		await strip.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-program-week');
		expect(errors).toEqual([]);
	});

	test('the week strip selects one day at a time, by tap and by arrow keys, Home and End', async ({
		page
	}, testInfo) => {
		const strip = await openProgram(page);
		const days = strip.getByRole('radio');
		const value = page.getByTestId('week-value');
		await expect(value).toHaveText('selected: 2026-11-04');

		// A tap on the phone; a click where there is no touch screen.
		if (testInfo.project.use.hasTouch) await days.nth(4).tap();
		else await days.nth(4).click();
		await expect(days.nth(4)).toBeChecked();
		await expect(days.nth(2)).not.toBeChecked();
		await expect(value).toHaveText('selected: 2026-11-06');
		// Today keeps its mark, and the tab stop follows the selection.
		await expect(days.nth(2)).toHaveAttribute('aria-current', 'date');
		await expect(days.nth(4)).toHaveAttribute('tabindex', '0');
		await expect(strip.locator('[tabindex="0"]')).toHaveCount(1);

		await days.nth(4).focus();
		await page.keyboard.press('ArrowRight');
		await expect(days.nth(5)).toBeFocused();
		await expect(days.nth(5)).toBeChecked();
		await expect(value).toHaveText('selected: 2026-11-07');
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await expect(days.nth(3)).toBeFocused();
		await expect(value).toHaveText('selected: 2026-11-05');
		await page.keyboard.press('Home');
		await expect(days.nth(0)).toBeChecked();
		// The ends wrap, as in every radio group.
		await page.keyboard.press('ArrowLeft');
		await expect(days.nth(6)).toBeFocused();
		await expect(days.nth(6)).toBeChecked();
		await page.keyboard.press('ArrowRight');
		await expect(days.nth(0)).toBeChecked();
		await page.keyboard.press('End');
		await expect(days.nth(6)).toBeFocused();
		await expect(value).toHaveText('selected: 2026-11-08');
		await expect(strip.getByRole('radio', { checked: true })).toHaveCount(1);
	});

	test('session cards say every state in words, the pending one busy', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openProgram(page);
		const panel = page.getByRole('tabpanel');
		/** A card link: named by everything it shows, title first (label in name). */
		const card = (title: string) => panel.getByRole('link', { name: new RegExp(`^\\s*${title} `) });

		const cards = [
			'Upper body strength Strength · 55 min · Moderate · Morning Baseline',
			'Easy run Easy run · 30 min · Easy · Morning',
			'Lower body strength Strength · 60 min · Hard · Morning Done',
			'Intervals Intervals · 45 min · Hard · Morning Skipped',
			'Mobility Mobility · 20 min · Easy Moved from Mon',
			// The noted card's link is the card alone: its note sits outside it.
			'Muay Thai class Muay Thai · 90 min · Hard · Evening'
		];
		// Card links only: Week lines and the season timeline are links too, and come first.
		await expect(panel.locator('a.card')).toHaveCount(cards.length);
		for (const [i, name] of cards.entries()) {
			await expect(panel.locator('a.card').nth(i)).toHaveAccessibleName(name);
		}

		// Pending: busy while its link navigates, with the progress line; no other card is.
		await expect(card('Easy run')).toHaveAttribute('aria-busy', 'true');
		await expect(card('Easy run').locator('.progress')).toBeVisible();
		await expect(panel.locator('[aria-busy="true"]')).toHaveCount(1);
		await expect(panel.locator('.progress')).toHaveCount(1);

		// Status words, with the discipline dot a ring once skipped.
		await expect(card('Intervals').locator('.dot')).toHaveClass(/\bring\b/);
		await expect(card('Lower body strength').locator('.dot')).not.toHaveClass(/\bring\b/);
		await expect(card('Upper body strength').getByText('Baseline')).toBeVisible();
		await expect(card('Mobility').getByText('Moved from Mon')).toBeVisible();

		// Read-only (an older version): the same card without a link, a chevron or a badge.
		const readOnly = page.getByTestId('card-read-only');
		await expect(readOnly).toHaveText(
			/^\s*Muay Thai class\s*Muay Thai · 90 min · Hard · Evening\s*$/
		);
		await expect(readOnly.getByRole('link')).toHaveCount(0);
		await expect(readOnly.locator('svg')).toHaveCount(0);

		await card('Upper body strength').evaluate((el) => el.scrollIntoView({ block: 'start' }));
		await captureScreen(page, testInfo, 'design-program-cards');
		expect(errors).toEqual([]);
	});

	test('a week finding is one line under its card, words first, its why behind a native disclosure', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openProgram(page);
		const noted = page.getByTestId('card-note');
		const note = noteAfter(noted);
		await expect(note.locator('summary')).toHaveText(
			'Heads-up · Heavy lower body the day before hard Muay Thai · After Lower body strength the day before'
		);
		await expect(note).toHaveAttribute('data-tone', 'caution');
		// Outside the card's link, so the disclosure is its own control.
		await expect(noted.locator('details')).toHaveCount(0);
		const why = note.getByText(/You moved Lower body strength here from Friday\.$/);
		await expect(why).toBeHidden();
		await note.locator('summary').click();
		await expect(why).toBeVisible();
		await note.locator('summary').press('Enter');
		await expect(why).toBeHidden();

		const kept = noteAfter(page.getByTestId('card-note-tradeoff'));
		await expect(kept).toHaveAttribute('data-tone', 'neutral');
		await expect(kept.locator('summary')).toHaveText(/^\s*Trade-off, explained · /);
		// Words carry the meaning: never the danger colour.
		const danger = await tokenColor(page, '--color-danger');
		for (const n of [note, kept]) {
			const glyph = await n
				.locator('summary')
				.evaluate((el) => getComputedStyle(el, '::before').backgroundColor);
			expect(glyph).not.toBe(danger);
		}
		// Why this day (m7/14): its own disclosure after the note, closed, one line a decision.
		const reasons = page.getByTestId('card-why');
		await expect(reasons.locator('summary')).toHaveText('Why Saturday?');
		await expect(reasons).not.toHaveAttribute('open');
		await reasons.locator('summary').click();
		await expect(reasons.locator('li')).toHaveText([
			/^Priority trade-off \(Programming rules, version 1\): /,
			/^Session placed \(Programming rules, version 1\): /
		]);
		await note.locator('summary').click();
		await noted.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-program-note');

		for (const theme of ['dark', 'light'] as const) {
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openProgram(page);
			await page.waitForTimeout(400); // the tab's entrance settles: contrast on final colours
			await page.locator('details.note').first().locator('summary').click();
			const { violations } = await new AxeBuilder({ page })
				.include('details.note')
				.include('[data-testid="card-note"]')
				.include('[data-testid="card-note-tradeoff"]')
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
				.analyze();
			expect(
				violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
				`axe, ${theme}`
			).toEqual([]);
		}
		expect(errors).toEqual([]);
	});

	test("prescription lines read describe.ts's words and show no load they cannot compute", async ({
		page
	}, testInfo) => {
		await openProgram(page);
		const items = (name: string) => page.getByRole('list', { name }).locator(':scope > li');

		const squat = items('Back squat');
		await expect(squat).toHaveCount(2);
		await expect(squat.nth(0)).toHaveText(
			/^\s*Work up to a set of 5 @ RPE 7\s*Record the weight, reps and RPE you reach, so your 1RM can be estimated\.\s*Rest 3:00\s*$/
		);
		// Back-off sets from an estimate the baseline has not given yet: a fraction, no number.
		await expect(squat.nth(1)).toHaveText(
			/^\s*3 × 5\s*75 % of your week-1 estimate · Rest 2:00\s*$/
		);
		await expect(page.getByRole('list', { name: 'Back squat' })).not.toContainText('kg');

		const bench = items('Bench press');
		await expect(bench.nth(0)).toHaveText(
			/^\s*3 × 5 @ RPE 7\s*70 kg\s*70 % of your measured 1RM · Rest 2:00\s*$/
		);
		await expect(bench.nth(1)).toHaveText(/^\s*3 × 8–12 @ RPE 8\s*Rest 1:30 · Tempo 3010\s*$/);

		const run = items('Intervals');
		await expect(run).toHaveCount(3);
		await expect(run.nth(0)).toHaveText(/^\s*Warm-up 10:00\s*HR zone 2\s*$/);
		await expect(run.nth(1).locator('p')).toHaveText('6 × (Interval 400 m + Recovery 1:30)');
		await expect(run.nth(1).getByRole('listitem')).toHaveText([
			'Interval 400 m · 3:45–4:00 /km · RPE 8',
			'Recovery 1:30 · RPE 3'
		]);
		await expect(run.nth(2)).toHaveText(/^\s*Cool-down 10:00\s*HR zone 1\s*$/);

		await page.getByRole('list', { name: 'Bench press' }).scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-program-lines');
	});

	test('the Move sheet offers the days left with what is planned, and with none left offers Skip', async ({
		page
	}, testInfo) => {
		await openProgram(page);
		const days = page.getByTestId('move-days-fixture');
		await expect(days.getByRole('heading', { name: 'Move the session to' })).toBeVisible();
		await expect(days.getByRole('group', { name: 'Move it to' })).toBeVisible();
		// Each day its weekday, with what is on it beside it (v2/08b1).
		const options = days.getByRole('radio');
		await expect(options).toHaveCount(4);
		await expect(options.nth(0)).toHaveAccessibleName(
			/^Thursday\s+with Easy run and Muay Thai class$/
		);
		await expect(options.nth(1)).toHaveAccessibleName(/^Friday\s+a rest day$/);
		await expect(options.nth(2)).toHaveAccessibleName(/^Saturday\s+with Long run$/);
		await expect(options.nth(3)).toHaveAccessibleName(/^Sunday\s+a rest day$/);
		await expect(days.getByRole('radio', { checked: true })).toHaveCount(0);

		// Beside: the hint starts 108 px after the label's start (a 100 px column that 'Wednesday'
		// fits in 600, and its 8 px gap), on the label's line; under it in a list narrower than
		// 18.5 rem, as this one is in a 320 px window.
		const row = days.locator('.text').first();
		const beside = async () => {
			const label = await boxOf(row.locator('.label'));
			const hint = await boxOf(row.locator('.sub'));
			return { x: hint.x - label.x, y: hint.y - label.y };
		};
		const wide = await beside();
		expect(wide.x, 'the hint after a 100 px label column').toBeCloseTo(108, 0);
		expect(Math.abs(wide.y), 'on the label’s line').toBeLessThan(8);
		// Every weekday's hint starts at the same place, Wednesday's too, picked: the widest label in
		// 600 fits its column, so it pushes nothing.
		const week = page.getByTestId('beside-fixture');
		await expect(week.getByRole('radio', { name: /^Wednesday\b/ })).toBeChecked();
		await settled(page);
		const lines = await week.locator('.text').evaluateAll((texts) =>
			texts.map((text) => {
				const label = text.querySelector('.label')!;
				const words = document.createRange();
				words.selectNodeContents(label);
				const box = label.getBoundingClientRect();
				return {
					day: label.textContent,
					hint: text.querySelector('.sub')!.getBoundingClientRect().x - box.x,
					spare: box.width - words.getBoundingClientRect().width,
					weight: getComputedStyle(label).fontWeight
				};
			})
		);
		expect(lines.map((line) => line.day)).toEqual([
			'Monday',
			'Tuesday',
			'Wednesday',
			'Thursday',
			'Friday',
			'Saturday',
			'Sunday'
		]);
		expect(lines[2]!.weight, 'Wednesday, picked, in 600').toBe('600');
		for (const line of lines) {
			expect(line.hint, `${line.day}'s hint`).toBeCloseTo(wide.x, 0);
			expect(line.spare, `${line.day} fits its column`).toBeGreaterThanOrEqual(0);
		}
		const window = page.viewportSize()!;
		await page.setViewportSize({ width: 320, height: window.height });
		const narrow = await beside();
		expect(narrow.x, 'under the label at 320 px').toBeCloseTo(0, 0);
		expect(narrow.y, 'under the label at 320 px').toBeGreaterThan(10);
		await page.setViewportSize(window);

		const empty = page.getByTestId('move-empty-fixture');
		await expect(empty.getByRole('heading', { name: 'No day left this week' })).toBeVisible();
		await expect(empty.getByTestId('move-empty')).toHaveText(
			'The other days have passed or are full. If you can’t train on Thursday, skip it instead.'
		);
		await expect(empty.getByRole('radio')).toHaveCount(0);
		// Skip is the way out: a row with a chevron that opens Skip, never 'Soon'.
		const skip = empty.getByTestId('move-skip');
		await expect(skip).toHaveRole('button');
		await expect(skip).toHaveAccessibleName('Skip it this week');
		await expect(skip).not.toContainText('Soon');
		await expect(skip).not.toHaveAttribute('aria-disabled');
		await empty.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-program-move');
		await expect(page.getByTestId('beside-fixture').getByRole('radio')).toHaveCount(7);

		for (const theme of ['dark', 'light'] as const) {
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openProgram(page);
			await page.waitForTimeout(400); // the tab's entrance settles: contrast on final colours
			const { violations } = await new AxeBuilder({ page })
				.include('[data-testid="move-days-fixture"]')
				.include('[data-testid="move-empty-fixture"]')
				.include('[data-testid="beside-fixture"]')
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
				.analyze();
			expect(
				violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
				`axe, ${theme}`
			).toEqual([]);
		}
	});

	test('Adjust’s body is one stepper and rows, a tapped row becomes the stepper, with no violations', async ({
		page
	}, testInfo) => {
		await openProgram(page);
		const adjust = page.getByTestId('adjust-fixture');
		const stepper = (name: string) => adjust.getByRole('spinbutton', { name, exact: true });
		const rows = adjust.getByRole('list').getByRole('button');
		// A long run opens on its distance, asked as a question, 'Planned 8 km' under it; its paces
		// and effort are rows with their values (Paper, 4 · Train "Shorter or easier").
		await expect(adjust.getByRole('heading', { name: 'How far instead' })).toBeVisible();
		await expect(adjust.getByRole('spinbutton')).toHaveCount(1);
		await expect(stepper('Distance')).toHaveAttribute('aria-valuenow', '8000');
		await expect(adjust.getByText('Planned 8 km', { exact: true })).toBeVisible();
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(0)).toHaveAccessibleName(/^Fastest pace\s+5:50 per km$/);
		await expect(rows.nth(1)).toHaveAccessibleName(/^Slowest pace\s+6:10 per km$/);
		await expect(rows.nth(2)).toHaveAccessibleName(/^Effort\s+RPE 3$/);
		for (const row of await rows.all()) {
			expect((await boxOf(row)).height, 'a 60 px row').toBeGreaterThanOrEqual(60);
		}
		await adjust.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-program-adjust');

		for (const theme of ['dark', 'light'] as const) {
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openProgram(page);
			// Tapped, Effort is the stepper, its input focused, and the title its question; the
			// distance is a row with its value, in the rows' order.
			await rows.nth(2).click();
			await expect(stepper('Target RPE')).toBeFocused();
			await expect(adjust.getByRole('heading', { name: 'How hard instead' })).toBeVisible();
			await expect(adjust.getByText('Planned RPE 3', { exact: true })).toBeVisible();
			await expect(rows.nth(0)).toHaveAccessibleName(/^Distance\s+8 km$/);
			await settled(page);
			const { violations } = await new AxeBuilder({ page })
				.include('[data-testid="adjust-fixture"]')
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
				.analyze();
			expect(
				violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
				`axe, ${theme}`
			).toEqual([]);
		}
	});

	test('the Change menu opens over the panel, its three steps in dark and light, with no violations', async ({
		page
	}, testInfo) => {
		const menu = page.getByTestId('change-sheet');
		await openProgram(page);
		for (const theme of ['dark', 'light'] as const) {
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openProgram(page);
			await page.getByTestId('change-fixture').click();
			await expect(menu.getByTestId('move-session')).toBeVisible();
			await expect(menu.getByTestId('adjust-session')).toHaveCount(0);
			await expect(menu.getByTestId('skip-session')).toBeVisible();
			await captureScreen(page, testInfo, `design-program-change-${theme}`);
			await audit(page, `change menu, ${theme}`);

			await menu.getByTestId('pick-exercise').click();
			await expect(menu.getByTestId('pick-row')).toHaveCount(2);
			await audit(page, `pick an exercise, ${theme}`);

			await menu.getByTestId('pick-row').first().click();
			await expect(menu.getByTestId('adjust-exercise')).toBeVisible();
			await expect(menu.getByTestId('swap-exercise')).toBeVisible();
			await audit(page, `one exercise, ${theme}`);
		}

		// Closed, focus is back on its button; opened again, it starts at its first step; an edit's
		// row opens nothing here, where there is no edit action to post to.
		const actions: string[] = [];
		page.on(
			'request',
			(r) => r.method() === 'POST' && r.url().includes('?/') && actions.push(r.url())
		);
		const opener = page.getByTestId('change-fixture');
		await page.keyboard.press('Escape');
		await expect(menu).toBeHidden();
		await expect(opener).toBeFocused();
		await opener.click();
		await expect(menu.getByTestId('move-session')).toBeVisible();
		await menu.getByTestId('move-session').click();
		await menu.getByTestId('skip-session').click();
		await expect(page.getByTestId('edit-sheet')).toBeHidden();
		await expect(menu).toBeVisible();
		expect(actions).toEqual([]);

		/** axe on the open menu, once its rise has settled: contrast on the final colours. */
		async function audit(page: Page, label: string) {
			await page.waitForTimeout(400);
			const { violations } = await new AxeBuilder({ page })
				.include('[data-testid="change-sheet"]')
				.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
				.analyze();
			expect(
				violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
				`axe, ${label}`
			).toEqual([]);
		}
	});

	test('every target is at least 44 × 44 px', async ({ page }) => {
		await openProgram(page);
		// The ones on screen: a closed sheet (the Change menu's, and the edit host's in it) is hidden.
		const targets = page.getByRole('tabpanel').locator('a, button').filter({ visible: true });
		// Seven days, six card links, six week lines, the timeline's four planned weeks, the Move
		// sheet's Skip it this week (v2/08b1), Adjust's stepper (two) and its three rows (v2/08b2),
		// and the Change menu's opener.
		await expect(targets).toHaveCount(30);
		const summaries = page.getByRole('tabpanel').locator('summary');
		await expect(summaries).toHaveCount(3);
		for (const summary of await summaries.all()) {
			const box = (await summary.boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
		}
		for (const target of await targets.all()) {
			const box = (await target.boundingBox())!;
			const name = await target.getAttribute('aria-label');
			expect(box.width, name ?? undefined).toBeGreaterThanOrEqual(44);
			expect(box.height, name ?? undefined).toBeGreaterThanOrEqual(44);
		}
	});

	test('nothing scrolls sideways at 393 px', async ({ page }) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await openProgram(page);
		await page.evaluate(() => document.fonts.ready);
		// At rest: the tab indicator's spring overshoots the last tab for a few frames.
		await expect
			.poll(() =>
				page.evaluate(() =>
					document
						.getAnimations()
						.every(
							(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
						)
				)
			)
			.toBe(true);
		const { scrollWidth, innerWidth } = await page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth
		}));
		expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
		expect(innerWidth, 'the layout viewport was not widened').toBe(393);
		// The strip, every card and every list stay inside the panel, within the page's gutters.
		const panel = (await page.getByRole('tabpanel').boundingBox())!;
		const parts = page.getByRole('tabpanel').locator('[role="radiogroup"], .card, ol');
		// The two season timelines (plan and pending) each hold one list plus one per block (4).
		await expect(parts).toHaveCount(1 + 8 + 3 + 2 * (1 + 4));
		for (const part of await parts.all()) {
			const box = (await part.boundingBox())!;
			expect(box.x).toBeGreaterThanOrEqual(panel.x - 0.5);
			expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width + 0.5);
		}
	});
});

test.describe('/design → Plan at 1440 × 900', () => {
	test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

	test('the panel keeps its readable width, names days in three letters and shows hover and focus', async ({
		page
	}, testInfo) => {
		const strip = await openProgram(page);
		// The reference page's column, not a phone layout stretched to the window: from 1024 px
		// the gallery pairs its groups (main-screens.desktop.e2e.ts), Components on the left.
		const panel = (await page.getByRole('tabpanel').boundingBox())!;
		const gallery = (await page.locator('main#main').boundingBox())!;
		expect(panel.width).toBeLessThanOrEqual(34 * 16);
		expect(panel.x).toBeGreaterThanOrEqual(gallery.x);
		expect(panel.x + panel.width).toBeLessThan(gallery.x + gallery.width / 2);
		await expect(strip.getByText('Wed', { exact: true })).toBeVisible();
		await expect(strip.getByText('W', { exact: true })).toBeHidden();

		const card = page.getByRole('link', { name: /^\s*Upper body strength / });
		const border = () => card.evaluate((el) => getComputedStyle(el).borderTopColor);
		const resting = await border();
		await card.hover();
		await expect.poll(border).not.toBe(resting);

		// Keyboard focus: the day's face takes the ring, and so does a card.
		await strip.getByRole('radio', { checked: true }).focus();
		await page.keyboard.press('ArrowRight');
		const thursday = strip.getByRole('radio', { name: /^Thursday/ });
		await expect(thursday).toBeFocused();
		expect(await thursday.evaluate((el) => getComputedStyle(el, '::before').outlineStyle)).toBe(
			'solid'
		);
		await card.focus();
		expect(await card.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		expect(await card.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
		// A note's summary: brighter under the pointer, ringed under the keyboard.
		const summary = page.locator('details.note').first().locator('summary');
		const colour = () => summary.evaluate((el) => getComputedStyle(el).color);
		const quiet = await colour();
		await summary.hover();
		await expect.poll(colour).not.toBe(quiet);
		await summary.focus();
		expect(await summary.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

		await captureScreen(page, testInfo, 'design-program-desktop');
	});
});
