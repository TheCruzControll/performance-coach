/**
 * The coach's answer components on /design → Coach in a desktop window (1440 × 900): the panel
 * keeps the Components column, about a phone column wide and never wider than the readable
 * column, so no answer stretches; Tab walks its sources and disclosures in reading order with a
 * visible ring; Enter works the exercise button and the method; sources and the method take a
 * hover tint for the mouse. The composer, the step line's Thinking, loading rows and every notice
 * keep the same column; the keyboard sends with Enter, adds a line with Shift+Enter and shows a
 * ring on the composer's pill, 14 px round from 1024 px; Stop takes Send's place in the tab order;
 * the amber Send, Stop and Retry answer the mouse. Screenshots in both themes.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openCoachPanel } from './coach-a11y';
import { boxOf, DESKTOP, expectNoSideScroll, tokenPx } from './desktop';
import { captureScreen, trackConsoleErrors } from './support';

test.use(DESKTOP);

const answer = (page: Page) => page.getByTestId('answer-full');

/** The focused element's accessible name, as the sources and the summary carry it. */
const focusedName = (page: Page) =>
	page.evaluate(() => {
		const el = document.activeElement as HTMLElement | null;
		return el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? '';
	});

const background = (target: Locator) =>
	target.evaluate((el) => getComputedStyle(el).backgroundColor);

test.describe('/design → Coach on a desktop', () => {
	for (const theme of ['dark', 'light'] as const) {
		test(`the panel keeps a readable column beside the gallery (${theme})`, async ({
			page
		}, testInfo) => {
			const errors = trackConsoleErrors(page);
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openCoachPanel(page);
			if (theme === 'light')
				await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
			const panel = await boxOf(page.getByRole('tabpanel'));
			const tabs = await boxOf(page.getByRole('tablist', { name: 'Component group' }));
			expect(Math.abs(panel.x - tabs.x), 'under its tabs').toBeLessThanOrEqual(1);
			expect(panel.width, 'about a phone column').toBeGreaterThanOrEqual(
				(await tokenPx(page, '--content-max')) - 2 * (await tokenPx(page, '--gutter'))
			);
			expect(panel.width, 'never wider than the readable column').toBeLessThanOrEqual(
				await tokenPx(page, '--content-readable')
			);
			// The legacy cards column sits beside it, so the page is not one stretched column.
			const cards = await boxOf(page.getByRole('heading', { name: 'Legacy: cards (v2 has none)' }));
			expect(cards.x, 'the next group is beside the panel').toBeGreaterThan(panel.x + panel.width);
			for (const block of await answer(page).getByTestId('answer-block').all()) {
				const box = await boxOf(block);
				expect(box.width).toBeLessThanOrEqual(panel.width + 1);
			}
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, `design-coach-${theme}-desktop`);
			expect(errors).toEqual([]);
		});
	}

	test('Tab walks the sources and the method in reading order, each with a visible ring', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		await page.getByRole('tab', { name: 'Coach' }).focus();
		await page.keyboard.press('Tab'); // the tab panel itself
		// The answer's one row, 'Where this comes from', opens its sheet; focus starts on the sheet.
		await page.keyboard.press('Tab');
		expect(await focusedName(page)).toBe('Where this comes from');
		await page.keyboard.press('Enter');
		const sheet = page.getByTestId('sources-sheet');
		await expect(sheet).toBeVisible();
		// Its rows come in the order the answer's blocks cite them; the close button may come first.
		const expected = [
			'Lower body strength, Workout, Mon 2 Nov 2026',
			'Back squat top set, Set, Mon 2 Nov 2026',
			'Set, Mon 26 Oct 2026',
			'Back squat, Exercise',
			'Lower body strength, Planned session, Fri 6 Nov 2026',
			'Left knee, 2 out of 10, Pain report, Wed 28 Oct 2026'
		];
		for (let i = 0; i < 3 && (await focusedName(page)) !== expected[0]; i++)
			await page.keyboard.press('Tab');
		for (const [i, name] of expected.entries()) {
			if (i > 0) await page.keyboard.press('Tab');
			expect(await focusedName(page)).toBe(name);
			const ring = await page.evaluate(() => {
				const style = getComputedStyle(document.activeElement!);
				return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
			});
			expect(ring.style, `${name} shows a ring`).not.toBe('none');
			expect(ring.width, `${name}'s ring`).toBeGreaterThanOrEqual(2);
			if (name === 'Back squat, Exercise')
				await captureScreen(page, testInfo, 'design-coach-focus-desktop');
		}

		// Enter works the exercise row, and Escape returns focus to 'Where this comes from'.
		await page.getByRole('button', { name: 'Back squat, Exercise', exact: true }).focus();
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('open-exercise')).toHaveText('open-exercise: back_squat');
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		expect(await focusedName(page)).toBe('Where this comes from');
	});

	test('every answer state, scrolled into view, at 1440 × 900', async ({ page }, testInfo) => {
		await openCoachPanel(page);
		const shoot = async (target: Locator, name: string) => {
			await target.scrollIntoViewIfNeeded();
			await captureScreen(page, testInfo, `design-coach-${name}-desktop`);
		};
		await answer(page).getByTestId('answer-sources').click();
		await shoot(page.getByTestId('sources-sheet'), 'method');
		await page.keyboard.press('Escape');
		await shoot(page.getByTestId('answer-unchecked'), 'unchecked');
		const long = page.getByTestId('answer-long');
		await shoot(long.getByRole('button', { name: 'Show all 15 parts' }), 'long');
		await long.getByRole('button', { name: 'Show all 15 parts' }).click();
		await expect(long.getByTestId('answer-block')).toHaveCount(15);
		await shoot(long.getByTestId('answer-block').nth(14), 'long-all');
		await shoot(page.getByTestId('answer-hostile'), 'untrusted');
		await shoot(page.getByTestId('activity-states'), 'activity');
		const next = page.getByTestId('stream-next');
		while ((await next.textContent())?.trim() !== 'Start again') await next.click();
		const streamed = page.getByTestId('answer-streaming');
		await expect(streamed.getByTestId('answer-block')).toHaveCount(6);
		await shoot(streamed, 'streamed');
		await expectNoSideScroll(page);
	});

	test('a proposal at a desk is one 60 px row that opens it, and the panel’s body keeps Accept and Not now in 260 px', async ({
		page
	}) => {
		await openCoachPanel(page);
		const rows = page.getByTestId('proposal-rows').getByTestId('proposal-row');
		const titled = (word: string) =>
			new RegExp(`^Replace Bulgarian split squats with reverse lunges\\s+${word}$`);
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(0)).toHaveAccessibleName(titled('Proposal'));
		await expect(rows.nth(1)).toHaveAccessibleName(titled('Accepted'));
		await expect(rows.nth(2)).toHaveAccessibleName(titled('Didn’t save'));
		for (const row of await rows.all()) {
			await expect(row).toBeVisible();
			await expect(row).toHaveAttribute('aria-haspopup', 'dialog');
			expect((await boxOf(row)).height).toBeGreaterThanOrEqual(60);
		}
		// 'Didn’t save' in the red of the card's line, which the row stands for.
		const word = (at: number) =>
			rows
				.nth(at)
				.locator('.row-word')
				.evaluate((el) => getComputedStyle(el).color);
		expect(await word(2)).not.toBe(await word(0));
		// The cards are not drawn where the rows are; the failed one is said once, by its row.
		await expect(page.getByTestId('proposal-row-open')).toBeHidden();
		await expect(page.getByTestId('proposal-row-failed')).toBeHidden();
		const alert = page.getByTestId('proposal-rows').getByRole('alert');
		await expect(alert).toHaveCount(1);
		await expect(alert).toContainText(
			'Replace Bulgarian split squats with reverse lunges: That didn’t save'
		);

		// A row is a button: Enter opens its proposal (here, says which).
		await rows.nth(0).focus();
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('row-readout')).toHaveText('open: p-row');

		// What the row opens: the panel's body, Accept and Not now 260 px wide at its left.
		const body = page.getByTestId('proposal-panel-body');
		await expect(body.getByText('Nothing changes until you accept.')).toBeVisible();
		const accept = body.getByRole('button', { name: 'Accept' });
		await expect(accept).toHaveAccessibleDescription('Nothing changes until you accept.');
		const [column, button] = [await boxOf(body), await boxOf(accept)];
		expect(Math.abs(button.width - 260), `${button.width}px wide`).toBeLessThanOrEqual(1);
		expect(Math.abs(button.x - column.x)).toBeLessThanOrEqual(1);
		await expectNoSideScroll(page);
	});

	test('sources and the method take a hover tint for the mouse', async ({ page }) => {
		await openCoachPanel(page);
		const colour = (target: Locator) => target.evaluate((el) => getComputedStyle(el).color);
		const background = (target: Locator) =>
			target.evaluate((el) => getComputedStyle(el).backgroundColor);
		// 'Where this comes from' takes the text colour on hover, with a pointer.
		const row = answer(page).getByTestId('answer-sources');
		const before = await colour(row);
		await row.hover();
		await expect.poll(() => colour(row)).not.toBe(before);
		expect(await row.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
		await row.click();
		const sheet = page.getByTestId('sources-sheet');
		// A source the app can open takes the tint; one with no screen of its own takes none.
		const linked = sheet.getByRole('link').first();
		const opens = sheet.getByRole('button', { name: 'Back squat, Exercise' });
		for (const target of [linked, opens]) {
			const tinted = await background(target);
			await target.hover();
			await expect.poll(() => background(target)).not.toBe(tinted);
			expect(await target.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
		}
		const plain = sheet.locator('.row.static').first();
		const still = await background(plain);
		await plain.hover();
		await page.waitForTimeout(250);
		expect(await background(plain)).toBe(still);
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`the composer, Thinking and every notice stay in the panel's column (${theme})`, async ({
			page
		}, testInfo) => {
			const errors = trackConsoleErrors(page);
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openCoachPanel(page);
			const panel = await boxOf(page.getByRole('tabpanel'));
			const parts = [
				...(await page.getByRole('form', { name: 'Message your coach' }).all()),
				page.getByTestId('thinking'),
				page.getByTestId('loading-rows'),
				...(await page
					.locator('[data-testid^="notice-"]:not([data-testid="notice-readout"])')
					.all())
			];
			expect(parts.length).toBe(4 + 2 + 20);
			for (const part of parts) {
				const box = await boxOf(part);
				expect(box.x, `${part} starts in the panel`).toBeGreaterThanOrEqual(panel.x - 1);
				expect(box.x + box.width, `${part} ends in the panel`).toBeLessThanOrEqual(
					panel.x + panel.width + 1
				);
			}
			await expectNoSideScroll(page);
			for (const area of ['composer-running', 'thinking', 'notice-unavailable', 'notice-empty']) {
				await page.getByTestId(area).scrollIntoViewIfNeeded();
				await captureScreen(page, testInfo, `design-coach-${area}-${theme}-desktop`);
			}
			expect(errors).toEqual([]);
		});
	}

	test('the keyboard sends with Enter, adds a line with Shift+Enter, and rings the composer', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		const ready = page.getByTestId('composer-ready');
		const input = ready.getByRole('textbox', { name: 'Message' });
		// The ring is on the pill, which is 14 px round and 18 px in from 1024 px (board 14).
		const pill = ready.locator('.pill');
		await expect(pill).toHaveCSS('border-top-left-radius', '14px');
		await expect(pill).toHaveCSS('padding-left', '18px');
		const shadow = () => pill.evaluate((el) => getComputedStyle(el).boxShadow);
		const resting = await shadow();
		await input.focus();
		await expect.poll(shadow, { message: 'the pill takes the focus ring' }).not.toBe(resting);
		await page.keyboard.type('Bench');
		await page.keyboard.press('Shift+Enter');
		await page.keyboard.type('and squat');
		await expect(input).toHaveValue('Bench\nand squat');
		await captureScreen(page, testInfo, 'design-coach-composer-focus-desktop');
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('composer-readout')).toContainText('composer: sent: Bench');
		await expect(input).toHaveValue('');

		// Tab leaves the message for Send, then the running composer's message and Stop, which
		// takes Send's place after its field: each rings.
		await page.keyboard.type('Next');
		await page.keyboard.press('Tab');
		await expect(ready.getByRole('button', { name: 'Send' })).toBeFocused();
		const running = page.getByTestId('composer-running');
		const stop = running.getByRole('button', { name: 'Stop' });
		await page.keyboard.press('Tab');
		await expect(running.getByRole('textbox')).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(stop).toBeFocused();
		const ring = await stop.evaluate((el) => getComputedStyle(el).outlineStyle);
		expect(ring).not.toBe('none');
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('composer-readout')).toHaveText('composer: stopped');
		// Stop is about to be a Send the empty field disables: focus goes to the field.
		await expect(running.getByRole('textbox')).toBeFocused();
	});

	test('the composer, Stop and Retry answer the mouse', async ({ page }) => {
		await openCoachPanel(page);
		// The amber Send (something to send) and Stop take a tint; Retry its own.
		const targets = [
			page.getByTestId('composer-long').getByRole('button', { name: 'Send' }),
			page.getByTestId('composer-running').getByRole('button', { name: 'Stop' }),
			page.getByTestId('notice-provider').getByRole('button', { name: 'Try again' })
		];
		for (const target of targets) {
			await target.scrollIntoViewIfNeeded();
			const tint = await background(target);
			await target.hover();
			await expect.poll(() => background(target)).not.toBe(tint);
			expect(await target.evaluate((el) => getComputedStyle(el).cursor)).toBe('pointer');
		}
		// A disabled Send takes none: nothing there can be sent.
		const disabled = page.getByTestId('composer-disabled').getByRole('button', { name: 'Send' });
		const still = await background(disabled);
		await disabled.hover({ force: true });
		await page.waitForTimeout(250);
		expect(await background(disabled)).toBe(still);
	});
});
