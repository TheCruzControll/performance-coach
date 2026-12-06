/**
 * The coach's answer components on /design → Coach, at the iPhone size (393 × 659): every block
 * kind labelled in words, sources with dated accessible names, a metric in tabular figures with
 * its method in the sources sheet, the 'Not checked' line, 'Show all' over 12 blocks, untrusted
 * text that stays literal, an exercise source that is a button for the page, the step line
 * saying a step running and done and a failed step that stays, and the live region reading each
 * block and 'Answer complete' while the next block arrives in place. Then the composer's pill and
 * its round control (Enter on a mouse, Return on a finger, Send quiet and amber, Stop, the count
 * near its limit and the disabled state), the step line's 'Thinking…', still at every motion
 * setting, loading rows, and every notice in its shape (a red line, a reply, a quiet line) with
 * its words and its action. Runs on Chromium and WebKit; axe for both themes lives in
 * a11y-suite.ts (e2e/coach-a11y.ts), the desktop window in design-coach.desktop.e2e.ts.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { COACH_NOTICES, type CoachNoticeKind } from '../src/lib/ui/coach/coach-notices';
import { openCoachPanel } from './coach-a11y';
import { boxOf, expectNoSideScroll } from './desktop';

/** A colour token as the browser computes it, to compare with a computed background. */
function tokenColor(page: Page, token: string) {
	return page.evaluate((t) => {
		const probe = document.createElement('span');
		probe.style.backgroundColor = `var(${t})`;
		document.body.append(probe);
		const color = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return color;
	}, token);
}

const fill = (target: Locator) => target.evaluate((el) => getComputedStyle(el).backgroundColor);
import { captureScreen, trackConsoleErrors } from './support';

const answer = (page: Page) => page.getByTestId('answer-full');
const blocksOf = (area: Locator) => area.getByTestId('answer-block');
/** The answer's sources sheet, opened from its 'Where this comes from' row (v2/19b, section 4.4). */
async function openSources(page: Page, area: Locator) {
	await area.getByTestId('answer-sources').click();
	return page.getByTestId('sources-sheet');
}

/** Every box at least 44 × 44 px (an inline link inside a sentence is exempt, as in WCAG). */
async function expectTargets(targets: Locator) {
	for (const target of await targets.all()) {
		const box = await boxOf(target);
		const name = (await target.getAttribute('aria-label')) ?? (await target.textContent());
		expect(box.height, `${name} is tall enough`).toBeGreaterThanOrEqual(44);
		expect(box.width, `${name} is wide enough`).toBeGreaterThanOrEqual(44);
	}
}

/**
 * Every control's hit area at least 44 × 44 px: how far around its middle a tap still lands on it,
 * so a compact button's ::after extension counts (as in primitives.desktop.e2e.ts).
 */
async function expectHitAreas(targets: Locator) {
	for (const target of await targets.all()) {
		const name = await target.textContent();
		const area = await target.evaluate((el) => {
			el.scrollIntoView({ block: 'center', inline: 'center' });
			const r = el.getBoundingClientRect();
			const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
			const on = (x: number, y: number) => {
				const hit = document.elementFromPoint(x, y);
				return Boolean(hit) && (hit === el || el.contains(hit));
			};
			const reach = (dx: number, dy: number) => {
				let n = 0;
				while (n < 40 && on(cx + dx * (n + 1), cy + dy * (n + 1))) n++;
				return n;
			};
			return on(cx, cy)
				? { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 }
				: { width: 0, height: 0 };
		});
		expect(area.height, `${name} is tall enough to tap`).toBeGreaterThanOrEqual(44);
		expect(area.width, `${name} is wide enough to tap`).toBeGreaterThanOrEqual(44);
	}
}

test.describe('/design → Coach', () => {
	test('labels every block kind in words, with a mark, never by colour alone', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openCoachPanel(page);
		const blocks = blocksOf(answer(page));
		await expect(blocks).toHaveCount(6);
		// Each block that is not a note opens with its kind word, in the text; a note has none.
		const labels = ['', 'Fact', 'Calculated', 'Recommendation', 'Safety', ''];
		for (const [i, label] of labels.entries()) {
			const kind = blocks.nth(i).locator('.kind');
			if (label === '') {
				await expect(kind).toHaveCount(0);
				continue;
			}
			// The words themselves are the label: the text starts with them, with no mark beside.
			await expect(kind).toHaveText(label);
			await expect(kind.locator('svg')).toHaveCount(0);
			await expect(blocks.nth(i)).toHaveText(new RegExp(`^\\s*${label}\\s`));
		}

		await expect(blocks.nth(1)).toContainText('You squatted 140 kg × 5 at RPE 8 on Monday.');
		await expect(blocks.nth(1).locator('strong')).toHaveText('140 kg × 5');
		await expect(blocks.nth(3).locator('.body').getByRole('listitem')).toHaveText([
			'Keep the top set at RPE 8.',
			'Add one back-off set at 120 kg × 5.'
		]);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'design-coach-answer');
		expect(errors).toEqual([]);
	});

	test('a metric reads in tabular figures, with how it was calculated behind a disclosure', async ({
		page
	}) => {
		await openCoachPanel(page);
		const metric = blocksOf(answer(page)).nth(2);
		const numerals = (target: Locator) =>
			target.evaluate((el) => getComputedStyle(el).fontVariantNumeric);
		expect(await numerals(metric.locator('.body p'))).toContain('tabular-nums');
		// Only a metric: a fact's numbers stay proportional.
		expect(await numerals(blocksOf(answer(page)).nth(1).locator('.body p'))).not.toContain(
			'tabular-nums'
		);

		// The reply has no disclosure: the method is in the answer's sheet, one tap away.
		await expect(metric.locator('details')).toHaveCount(0);
		const method = page
			.getByTestId('sources-sheet')
			.getByText('Epley: weight × (1 + reps ÷ 30), from your best set each week.');
		await expect(method).toBeHidden();
		await expectTargets(answer(page).getByTestId('answer-sources'));
		await openSources(page, answer(page));
		await expect(method).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(method).toBeHidden();
	});

	test('sources are dated rows: links to their screens, the exercise a button for the page', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		// Every record the answer cites is one row in its sheet, once each, in the order they are cited.
		const sheet = await openSources(page, answer(page));
		const rows = sheet.getByRole('list', { name: 'Sources' });
		await expect(rows.getByRole('listitem')).toHaveCount(8);
		await expect(rows.getByRole('link')).toHaveCount(5);

		const workout = rows.getByRole('link', {
			name: 'Lower body strength, Workout, Mon 2 Nov 2026',
			exact: true
		});
		await expect(workout).toHaveAttribute('href', '/progress/workouts/w-lower-1');
		await expect(workout.locator('time')).toHaveAttribute('datetime', '2026-11-02');
		await expect(workout).toContainText('Mon 2 Nov 2026');
		// A set opens the workout it was logged in; an unlabelled one is named by its kind.
		await expect(
			rows.getByRole('link', { name: 'Back squat top set, Set, Mon 2 Nov 2026', exact: true })
		).toHaveAttribute('href', '/progress/workouts/w-lower-1');
		await expect(
			rows.getByRole('link', { name: 'Set, Mon 26 Oct 2026', exact: true })
		).toHaveAttribute('href', '/progress/workouts/w-lower-0');
		await expect(
			rows.getByRole('link', { name: 'Left knee, 2 out of 10, Pain report, Wed 28 Oct 2026' })
		).toHaveAttribute('href', '/progress/workouts/w-lower-0');
		await expect(
			rows.getByRole('link', { name: 'Lower body strength, Planned session, Fri 6 Nov 2026' })
		).toHaveAttribute('href', '/train/session/lower-a');

		// The exercise is a button, named by its words, and the page decides what it opens.
		const squat = rows.getByRole('button', { name: 'Back squat, Exercise', exact: true });
		await expect(squat).toBeVisible();
		await expect(page.getByTestId('open-exercise')).toHaveText('open-exercise: none');
		await squat.click();
		await expect(page.getByTestId('open-exercise')).toHaveText('open-exercise: back_squat');
		await expect(page).toHaveURL(/\/design$/);

		// Sources with no screen of their own are words, not controls; a raw id never shows.
		await expect(
			rows.getByRole('listitem').filter({ hasText: 'Easy run after a heavy day' })
		).toHaveCount(1);
		await expect(rows.getByRole('listitem').filter({ hasText: 'Thu 5 Nov 2026' })).toHaveCount(1);
		await expect(sheet.locator('a.row, button.row')).toHaveCount(6);
		await expect(sheet).not.toContainText('d-easy-1');
		await expect(sheet).not.toContainText('s-squat-0');

		await expectTargets(sheet.locator('a.row, button.row'));
		await captureScreen(page, testInfo, 'design-coach-sources');
	});

	test('a block the policy could not check says so in words', async ({ page }, testInfo) => {
		await openCoachPanel(page);
		const unchecked = page.getByTestId('answer-unchecked');
		await expect(unchecked.getByTestId('unchecked')).toHaveText('Not checked against your data');
		await expect(unchecked.getByTestId('unchecked').locator('svg')).toHaveCount(0);
		// Every grounded block goes without it.
		await expect(answer(page).getByTestId('unchecked')).toHaveCount(0);
		await unchecked.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-unchecked');
	});

	test('a long answer shows 12 blocks, then Show all reveals the rest and moves focus there', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		const long = page.getByTestId('answer-long');
		await expect(blocksOf(long)).toHaveCount(12);
		await expect(long).not.toContainText('Week 13');
		const more = long.getByRole('button', { name: 'Show all 15 parts' });
		await more.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-long');
		await expectTargets(more);
		await more.click();
		await expect(blocksOf(long)).toHaveCount(15);
		await expect(more).toHaveCount(0);
		await expect(blocksOf(long).nth(12)).toBeFocused();
		await expect(blocksOf(long).nth(12)).toContainText('Week 13');
		await expect(blocksOf(long).nth(14)).toContainText('Week 15');
	});

	test('untrusted text stays literal: no markup, no formatting and no outside link', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		const hostile = page.getByTestId('answer-hostile');
		await expect(hostile).toContainText(
			'<img src=x onerror="alert(1)"> and &amp; stay as written.'
		);
		await expect(hostile).toContainText(
			'**not bold**, _not italic_ and [a link](https://example.com) too.'
		);
		await expect(hostile.locator('code')).toHaveText('<script>alert(1)</script>');
		await expect(hostile).toContainText('not a link');
		await expect(hostile).toContainText('nor this');
		await expect(hostile).toContainText('<b>Monday</b>');
		await expect(hostile.locator('.body img, .body script, .body b, .body i')).toHaveCount(0);
		await expect(hostile.locator('.body strong, .body em')).toHaveCount(0);
		// No link in the words at all: neither javascript: nor a protocol-relative path.
		await expect(hostile.locator('.body a')).toHaveCount(0);
		// The source's label is words too, and its link is the app's own (in the answer's sheet).
		const sheet = await openSources(page, hostile);
		const source = sheet.getByRole('link', {
			name: '<i>Lower body</i>, Workout, Mon 2 Nov 2026',
			exact: true
		});
		await expect(source).toHaveAttribute('href', '/progress/workouts/w-lower-1');
		await expect(source.locator('i')).toHaveCount(0);
		await hostile.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-untrusted');
	});

	test('activity chips say running, done and failed in words, each with its own mark', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		// v2/19c: one quiet line, its words alone. The title is pinned (rename no test); the marks
		// it names are gone, the words carry each state.
		const area = page.getByTestId('activity-states');
		const steps = area.getByTestId('activity');
		await expect(steps).toHaveCount(2);
		await expect(steps.nth(0)).toHaveAttribute('data-state', 'running');
		await expect(steps.nth(0)).toHaveText(/…$/);
		await expect(steps.nth(1)).toHaveAttribute('data-state', 'done');
		await expect(steps.nth(1)).toContainText('6');
		// A step that failed stays after the turn, as a line of its own.
		const failed = area.getByTestId('activity-failed');
		await expect(failed).toHaveText(/^Couldn’t/);
		await expect(area.locator('svg, .spinner')).toHaveCount(0);
		const lines = [steps.nth(0), steps.nth(1), failed];
		const texts = await Promise.all(lines.map((line) => line.textContent()));
		expect(new Set(texts.map((t) => t?.trim())).size).toBe(3);
		// Mona 15 px in the tertiary tone, with no chip's edge or fill.
		const tertiary = await page.evaluate(() => {
			const probe = document.createElement('span');
			probe.style.color = 'var(--color-text-tertiary)';
			document.body.append(probe);
			const color = getComputedStyle(probe).color;
			probe.remove();
			return color;
		});
		for (const line of lines) {
			const look = await line.evaluate((el) => {
				const style = getComputedStyle(el);
				return [style.fontSize, style.color, style.borderStyle, style.backgroundColor];
			});
			expect(look).toEqual(['15px', tertiary, 'none', 'rgba(0, 0, 0, 0)']);
		}
		await steps.nth(0).scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-activity');
	});

	test('the live region reads each completed block once, then Answer complete', async ({
		page
	}) => {
		await openCoachPanel(page);
		const log = page.getByRole('log', { name: 'Coach answer updates' });
		await expect(log).toHaveAttribute('aria-live', 'polite');
		await expect(log.locator('p')).toHaveCount(0);
		const line = page.getByTestId('activity-live').getByTestId('activity');
		await expect(line).toHaveAttribute('data-state', 'running');
		const streaming = page.getByTestId('answer-streaming');
		await expect(streaming.getByTestId('answer-draft')).toHaveCount(0);

		const next = page.getByTestId('stream-next');
		await next.click();
		// The words are the progress: the step line gives way to them, and the next block arrives
		// in place, after the finished one, as a paragraph opening with its kind word.
		await expect(line).toHaveCount(0);
		const draft = streaming.getByTestId('answer-draft');
		await expect(draft).toHaveCount(1);
		await expect(draft.locator('p .kind')).toHaveText('Fact');
		await expect(log.locator('p')).toHaveText([
			'Note: Your squat is moving well. Here is what the last two weeks show.'
		]);
		await next.click();
		await expect(log.locator('p').nth(1)).toHaveText(
			'Fact: You squatted 140 kg × 5 at RPE 8 on Monday.'
		);
		for (let i = 2; i < 6; i++) await next.click();
		await expect(log.locator('p')).toHaveCount(7);
		await expect(log.locator('p').nth(4)).toHaveText(/^Safety: Stop the set/);
		await expect(log.locator('p').last()).toHaveText('Answer complete');
		await expect(next).toHaveText('Start again');
		// Nothing streamed reads twice, and no partial words are ever in the region.
		const lines = await log.locator('p').allTextContents();
		expect(new Set(lines).size).toBe(lines.length);
		await expect(blocksOf(streaming)).toHaveCount(6);
		await expect(streaming.getByTestId('answer-draft')).toHaveCount(0);
	});

	test('the six group tabs fit the phone: no label runs into its neighbour', async ({ page }) => {
		await openCoachPanel(page);
		const tabs = page.getByRole('tablist', { name: 'Component group' }).getByRole('tab');
		await expect(tabs).toHaveCount(6);
		const words = await tabs.evaluateAll((all) =>
			all.map((tab) => {
				const range = document.createRange();
				range.selectNodeContents(tab);
				const text = range.getBoundingClientRect();
				const box = tab.getBoundingClientRect();
				return { left: text.left, right: text.right, height: box.height, width: box.width };
			})
		);
		for (let i = 1; i < words.length; i++) {
			expect(words[i]!.left - words[i - 1]!.right, `gap before tab ${i + 1}`).toBeGreaterThan(4);
		}
		for (const tab of words) {
			expect(tab.height).toBeGreaterThanOrEqual(44);
			expect(tab.width).toBeGreaterThanOrEqual(44);
		}
		await expectNoSideScroll(page);
	});

	test('every notice says its state in words, with Retry only where trying again can work', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openCoachPanel(page);
		// Each in its shape (v2/19d, section 5.5): a failure is its name on one red line, announced
		// at once, over what to do next; a reply or a quiet line is read politely, in its words.
		for (const kind of Object.keys(COACH_NOTICES) as CoachNoticeKind[]) {
			if (kind === 'empty') continue;
			const copy = COACH_NOTICES[kind];
			const notice = page.getByTestId(`notice-${kind}`);
			await expect(notice, kind).toHaveAttribute('data-shape', copy.shape);
			await expect(notice, kind).toContainText(copy.reply);
			if (copy.shape === 'failed') await expect(notice, kind).toContainText(copy.body);
			await expect(notice, kind).toHaveAttribute(
				'role',
				copy.shape === 'failed' ? 'alert' : 'status'
			);
			// Its action exactly where it can work: Ask again for a stopped answer, else Try again.
			const action = kind === 'cancelled' ? 'Ask again' : 'Try again';
			await expect(notice.getByRole('button', { name: action }), kind).toHaveCount(
				copy.retry ? 1 : 0
			);
		}
		const line = page.getByTestId('notice-provider').locator('.line');
		await expect(line).toHaveText('The coach service had a problem.');
		expect(await line.evaluate((el) => getComputedStyle(el).color)).toBe(
			await tokenColor(page, '--color-danger')
		);
		await expect(page.getByTestId('notice-not_launched')).toContainText(
			'Your coach is getting ready'
		);
		await expect(page.getByTestId('notice-disabled')).toContainText('The coach is off for now');
		await expect(page.getByTestId('notice-budget')).toContainText('I’ve reached today’s limit');
		await expect(page.getByTestId('notice-rate_limited')).toContainText('Give me a moment.');
		// An unavailable coach leads to the rest of the app as two rows. The daily limit adds a third,
		// Usage with the words Limit reached, which says why it is shown (v2/20a, section 4.11).
		const unavailable = page.getByTestId('notice-unavailable').getByRole('link');
		await expect(unavailable).toHaveText([/^Today’s workout\s*$/, /^The week\s*$/]);
		await expect(unavailable.first()).toHaveAttribute('href', '/today');
		await expect(unavailable.last()).toHaveAttribute('href', '/train');
		const budget = page.getByTestId('notice-budget').getByRole('link');
		await expect(budget).toHaveText([
			/^Today’s workout\s*$/,
			/^The week\s*$/,
			/^Usage\s*Limit reached\s*$/
		]);
		await expect(budget.first()).toHaveAttribute('href', '/today');
		await expect(budget.nth(1)).toHaveAttribute('href', '/train');
		await expect(budget.last()).toHaveAttribute('href', '/coach/usage');
		// Each notice says what happened in its words, with no mark. A row's chevron is its own.
		await expect(page.getByTestId('notice-offline').locator('svg:not(button svg)')).toHaveCount(0);
		await expect(page.getByTestId('notice-empty').getByRole('heading')).toHaveText(
			'No conversations yet'
		);

		const readout = page.getByTestId('notice-readout');
		await expect(readout).toHaveText('retry: none');
		for (const kind of ['offline', 'provider', 'chunk_failed', 'load_failed'] as const) {
			await page.getByTestId(`notice-${kind}`).getByRole('button', { name: 'Try again' }).click();
			await expect(readout).toHaveText(`retry: ${kind}`);
		}
		// A Retry under way is busy and takes no second press.
		const busy = page
			.getByTestId('notice-action_failed')
			.getByRole('button', { name: 'Try again' });
		await expect(busy).toHaveAttribute('aria-busy', 'true');
		await expect(busy).toBeDisabled();
		// Every Try again, a row or a quiet link, is at least 44 px to tap.
		await expectHitAreas(page.getByRole('button', { name: 'Try again' }));

		await expect(page.getByTestId('mock-badge')).toContainText('Practice coach');
		await expectNoSideScroll(page);
		for (const area of ['notice-no_key', 'notice-unavailable', 'notice-chunk_failed']) {
			await page.getByTestId(area).scrollIntoViewIfNeeded();
			await captureScreen(page, testInfo, `design-coach-${area}`);
		}
		await page.getByTestId('notice-empty').scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-empty');
		expect(errors).toEqual([]);
	});

	test('the composer: Enter sends on a mouse, Return adds a newline on a finger', async ({
		page
	}) => {
		await openCoachPanel(page);
		await expect(page.getByRole('form', { name: 'Message your coach' })).toHaveCount(4);
		const ready = page.getByTestId('composer-ready');
		const input = ready.getByRole('textbox', { name: 'Message' });
		const send = ready.getByRole('button', { name: 'Send' });
		const readout = page.getByTestId('composer-readout');
		await expect(input).toHaveAttribute('maxlength', '4000');
		await expect(send).toBeDisabled();

		// A mouse: Shift+Enter adds a line, Enter sends, and the composer empties.
		await input.click();
		await input.press('Enter');
		await expect(readout).toHaveText('composer: none');
		await input.fill('First line');
		await input.press('Shift+Enter');
		await input.pressSequentially('second line');
		await expect(input).toHaveValue('First line\nsecond line');
		await expect(send).toBeEnabled();
		await input.press('Enter');
		await expect(readout).toContainText('composer: sent: First line');
		await expect(readout).toContainText('second line');
		await expect(input).toHaveValue('');
		await expect(send).toBeDisabled();

		// A finger: the phone's Return adds a line, and only Send sends.
		await input.tap();
		await input.fill('Tapped');
		await input.press('Enter');
		await expect(input).toHaveValue('Tapped\n');
		await expect(readout).toContainText('First line');
		await send.tap();
		await expect(readout).toHaveText('composer: sent: Tapped');
		await expect(input).toHaveValue('');
	});

	test('the composer keeps 44 px targets, turns Send into Stop, counts near its limit and can be disabled', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		const ready = page.getByTestId('composer-ready');
		// One pill on surface-2, 56 px and 28 px round on a phone, with no glass (section 6).
		const pill = ready.locator('.pill');
		await expect(pill).toHaveCSS('border-top-left-radius', '28px');
		await expect(pill).toHaveCSS('background-color', await tokenColor(page, '--color-surface-2'));
		expect(Math.round((await boxOf(pill)).height)).toBe(56);
		expect(await ready.evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
		// The round control is 40 px; a tap lands on it 44 px wide (its ::after).
		const send = ready.getByRole('button', { name: 'Send' });
		expect(Math.round((await boxOf(send)).width)).toBe(40);
		await expectHitAreas(send);
		expect((await boxOf(ready.getByRole('textbox'))).height).toBeGreaterThanOrEqual(44);
		// Its four states: nothing typed, quiet and disabled; something to send, amber; an answer
		// running, Stop; the composer disabled, quiet.
		const quiet = await tokenColor(page, '--color-surface-3');
		expect(await fill(send)).toBe(quiet);
		await expect(send).toBeDisabled();
		const amber = page.getByTestId('composer-long').getByRole('button', { name: 'Send' });
		expect(await fill(amber)).toBe(await tokenColor(page, '--color-accent'));
		await expect(amber).toBeEnabled();

		const running = page.getByTestId('composer-running');
		await expect(running.getByRole('button', { name: 'Send' })).toHaveCount(0);
		const stop = running.getByRole('button', { name: 'Stop' });
		expect(await fill(stop)).toBe(quiet);
		await expect(stop.locator('.square')).toHaveCount(1);
		await expectHitAreas(stop);
		await stop.click();
		await expect(page.getByTestId('composer-readout')).toHaveText('composer: stopped');
		// Stop is the same button as Send: focus goes to the field, which the empty Send leaves.
		await expect(running.getByRole('textbox')).toBeFocused();

		// Near the limit the count shows, tied to the message; the message scrolls past 8 lines.
		const long = page.getByTestId('composer-long');
		const count = long.getByTestId('composer-count');
		await expect(count).toHaveText(/3,870 \/ 4,000$/);
		const countId = await count.getAttribute('id');
		await expect(long.getByRole('textbox')).toHaveAttribute('aria-describedby', countId!);
		await expect(page.getByTestId('composer-ready').getByTestId('composer-count')).toHaveCount(0);
		const tall = await boxOf(long);
		expect(tall.height, 'eight lines at most').toBeLessThanOrEqual(220);

		const disabled = page.getByTestId('composer-disabled');
		const field = disabled.getByRole('textbox', { name: 'Message' });
		await expect(field).toBeDisabled();
		await expect(field).toHaveAttribute('placeholder', 'Coach is getting ready');
		await expect(disabled.getByRole('button', { name: 'Send' })).toBeDisabled();
		expect(await fill(disabled.getByRole('button', { name: 'Send' }))).toBe(quiet);
		await expectNoSideScroll(page);
		await running.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-composer');
		await disabled.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-composer-disabled');
	});

	test('Thinking pulses beside its words, and holds still under reduced motion', async ({
		page
	}, testInfo) => {
		await openCoachPanel(page);
		// v2/19c: the step line's 'Thinking…' is one quiet line that holds still at every motion
		// setting (seen many times a day). The title is pinned (rename no test); the dots are gone.
		const thinking = page.getByTestId('thinking');
		await expect(thinking).toHaveText('Thinking…');
		await expect(thinking.locator('span, svg')).toHaveCount(0);
		const moving = () => thinking.evaluate((el) => el.getAnimations({ subtree: true }).length);
		expect(await moving()).toBe(0);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		expect(await moving()).toBe(0);
		// It is not a live region; a hidden status says it once.
		await expect(thinking).not.toHaveAttribute('role', /./);
		await expect(page.getByRole('status').filter({ hasText: /^Thinking…$/ })).toHaveCount(1);

		const loading = page.getByTestId('loading-rows');
		await expect(loading).toHaveAttribute('aria-busy', 'true');
		await expect(loading).toHaveAttribute('role', 'status');
		await expect(loading).toContainText('Loading your conversations…');
		await expect(loading.locator('.row')).toHaveCount(3);
		await thinking.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-coach-waiting');
	});

	test('a proposal at a desk is a row, which a phone does not draw: its card shows, and the panel’s body leads with what nothing changes until', async ({
		page
	}) => {
		await openCoachPanel(page);
		const rows = page.getByTestId('proposal-rows');
		// Below 1024 px each stands as its card, switched in CSS: no row is drawn, nor its alert.
		await expect(rows.getByTestId('proposal-row')).toHaveCount(3);
		for (const row of await rows.getByTestId('proposal-row').all()) await expect(row).toBeHidden();
		await expect(rows.getByTestId('proposal-row-failure')).toBeHidden();
		await expect(
			page.getByTestId('proposal-row-open').getByRole('button', { name: 'Accept' })
		).toBeVisible();
		await expect(
			page.getByTestId('proposal-row-applied').getByTestId('proposal-state')
		).toContainText('Done. Applied as version 3.');
		await expect(
			page.getByTestId('proposal-row-failed').getByTestId('proposal-failure')
		).toContainText('That didn’t save');

		// The panel's body: 'Nothing changes until you accept.' drawn first, as Accept's
		// description, and Accept and Not now in a column at most 260 px wide.
		const body = page.getByTestId('proposal-panel-body');
		await expect(body.getByText('Nothing changes until you accept.')).toBeVisible();
		await expect(body.getByRole('button', { name: 'Accept' })).toHaveAccessibleDescription(
			'Nothing changes until you accept.'
		);
		await expect(body.getByRole('button', { name: 'Not now' })).toBeVisible();
		expect((await boxOf(body.getByTestId('proposal-state'))).width).toBeLessThanOrEqual(261);
		await expectNoSideScroll(page);
	});
});
