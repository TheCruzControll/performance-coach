/**
 * The input primitives on /design → Inputs. NumberField, TextArea and the date TextField: phone
 * keypads, sanitising, blank-stays-blank, labels, descriptions and errors. NumberStepper: its
 * error, and a value off its step kept through a focus that types nothing; its xl size, the
 * numeral between the ± at its edges with its unit under it, three digits fitting at 320 px.
 * StepperRow: its stepper's suggestion stored only by Use, I don't know. ChoiceGroup and
 * DayPicker: keyboard, value order, selection marks, errors and hit areas. Toggle: a switch
 * the whole row flips. SwitchRow: a switch row with On or Off at its end. TagInput: adding, refusing, removing, suggestions, limits and what it
 * announces.
 * Runs on Chromium and WebKit; axe for the same panel lives in a11y-suite.ts.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { captureScreen, trackConsoleErrors } from './support';

async function openInputs(page: Page) {
	await page.goto('/design');
	// The tabs only switch once the page has hydrated; network idle stands in for that.
	await page.waitForLoadState('networkidle');
	await page.getByRole('tab', { name: 'Inputs' }).click();
	await expect(page.getByRole('heading', { name: 'Number field' })).toBeVisible();
}

/** Ids that the control's aria-describedby names but the document does not contain. */
function missingDescribedBy(control: Locator) {
	return control.evaluate((el) =>
		(el.getAttribute('aria-describedby') ?? '')
			.split(/\s+/)
			.filter((id) => id && !document.getElementById(id))
	);
}

test.describe('/design → Inputs: text and numbers', () => {
	test('NumberField opens the right keypad, keeps a clean number and stays blank when cleared', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const oneRm = page.getByRole('textbox', { name: /^Back squat 1RM/ });
		const rounds = page.getByRole('textbox', { name: 'Rounds', exact: true });
		const target = page.getByRole('textbox', { name: 'Target weight', exact: true });

		await expect(oneRm).toHaveAttribute('inputmode', 'decimal');
		await expect(oneRm).toHaveAttribute('enterkeyhint', 'next');
		await expect(rounds).toHaveAttribute('inputmode', 'numeric');
		await expect(rounds).toHaveAttribute('enterkeyhint', 'done');

		// Blank to start with, showing the placeholder rather than a made-up 0.
		await expect(oneRm).toHaveValue('');
		await expect(oneRm).toHaveAttribute('placeholder', '—');

		// Typed key by key: letters never land, a comma is a decimal point, and "82." survives
		// on the way to 82.5.
		await oneRm.pressSequentially('8a2,5');
		await expect(oneRm).toHaveValue('82.5');
		await oneRm.fill('');
		await oneRm.pressSequentially('1.2.5');
		await expect(oneRm).toHaveValue('1.25');

		// Whole numbers only: the decimal point is dropped.
		await rounds.fill('');
		await rounds.pressSequentially('8.5');
		await expect(rounds).toHaveValue('85');

		// Cleared means no number (null), not 0: 0 would be out of range and show the error.
		await target.fill('');
		await expect(target).toHaveValue('');
		await expect(target).not.toHaveAttribute('aria-invalid');
		await expect(page.getByText('Between 25 and 350 kg')).toHaveCount(0);

		await oneRm.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-inputs-numbers');
		expect(errors).toEqual([]);
	});

	test('NumberField is named by its label, describes its unit and announces its error', async ({
		page
	}) => {
		await openInputs(page);
		const body = page.getByRole('textbox', { name: 'Body weight', exact: true });
		await expect(body).toHaveAccessibleName('Body weight');
		await expect(body).toHaveAccessibleDescription('kg');
		await expect(body).toHaveValue('81.4');

		const oneRm = page.getByRole('textbox', { name: /^Back squat 1RM/ });
		await expect(oneRm).toHaveAccessibleName(/^Back squat 1RM\s+Optional$/);
		await expect(oneRm).toHaveAccessibleDescription('kg Blank is fine: week one finds it.');

		// The error replaces the hint, and the description follows what is on screen.
		const target = page.getByRole('textbox', { name: 'Target weight', exact: true });
		await expect(target).toHaveValue('400');
		await expect(target).toHaveAttribute('aria-invalid', 'true');
		await expect(
			page.getByRole('alert').filter({ hasText: 'Between 25 and 350 kg' })
		).toBeVisible();
		await expect(page.getByText('Where you want to be.')).toHaveCount(0);
		await expect(target).toHaveAccessibleDescription('kg Between 25 and 350 kg');
		expect(await missingDescribedBy(target)).toEqual([]);

		await target.fill('80');
		await expect(target).not.toHaveAttribute('aria-invalid');
		await expect(page.getByRole('alert').filter({ hasText: 'Between 25 and 350 kg' })).toHaveCount(
			0
		);
		await expect(target).toHaveAccessibleDescription('kg Where you want to be.');
		expect(await missingDescribedBy(target)).toEqual([]);
	});

	test('TextArea has a label, an Optional marker, a character limit and an announced error', async ({
		page,
		browserName
	}, testInfo) => {
		await openInputs(page);
		const notes = page.getByRole('textbox', { name: /^Notes for the coach/ });
		await expect(notes).toHaveAccessibleName(/^Notes for the coach\s+Optional$/);
		await expect(notes).toHaveAccessibleDescription('Up to 300 characters.');
		await expect(notes).toHaveValue('');

		// Typing stops at the limit.
		await notes.fill('x'.repeat(298));
		await notes.pressSequentially('abcd');
		await expect(notes).toHaveValue(`${'x'.repeat(298)}ab`);

		if (browserName === 'chromium') {
			// `field-sizing: content` (Chromium; WebKit keeps `rows` and a resize handle).
			await notes.fill('');
			const empty = (await notes.boundingBox())!.height;
			await notes.fill('One\nTwo\nThree\nFour\nFive\nSix');
			expect((await notes.boundingBox())!.height).toBeGreaterThan(empty);
		}

		const limits = page.getByRole('textbox', { name: 'Limitations', exact: true });
		await expect(limits).toHaveValue(/^Left shoulder/);
		await expect(limits).not.toHaveAttribute('aria-describedby');

		const injury = page.getByRole('textbox', { name: 'Injury', exact: true });
		await expect(injury).toHaveAttribute('aria-invalid', 'true');
		await expect(
			page.getByRole('alert').filter({ hasText: 'Say what hurts so the plan can work around it' })
		).toBeVisible();
		expect(await missingDescribedBy(injury)).toEqual([]);
		await injury.fill('Left knee, sore on deep squats since March');
		await expect(injury).not.toHaveAttribute('aria-invalid');
		await expect(injury).toHaveAccessibleDescription('What hurts, and since when.');
		expect(await missingDescribedBy(injury)).toEqual([]);

		await injury.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-inputs-text');
	});

	test('the date TextField takes an ISO date, keeps the field height and announces its error', async ({
		page
	}, testInfo) => {
		await openInputs(page);
		const raceDay = page.getByLabel(/^Race day/);
		await expect(raceDay).toHaveAttribute('type', 'date');
		await expect(raceDay).toHaveAccessibleName(/^Race day\s+Optional$/);
		await expect(raceDay).toHaveValue('');

		// Blank and filled date inputs are as tall as every other field (56 px).
		expect(Math.round((await raceDay.boundingBox())!.height)).toBe(56);
		await raceDay.fill('2027-03-14');
		await expect(raceDay).toHaveValue('2027-03-14');
		expect(Math.round((await raceDay.boundingBox())!.height)).toBe(56);

		const eventDate = page.getByLabel('Event date', { exact: true });
		await expect(eventDate).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByRole('alert').filter({ hasText: 'Pick the event date' })).toBeVisible();
		expect(await missingDescribedBy(eventDate)).toEqual([]);
		await eventDate.fill('2027-03-14');
		await expect(eventDate).toHaveValue('2027-03-14');
		await expect(eventDate).not.toHaveAttribute('aria-invalid');
		await expect(eventDate).toHaveAccessibleDescription('The plan counts down to it.');
		expect(await missingDescribedBy(eventDate)).toEqual([]);

		await raceDay.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-inputs-dates');
	});

	test('NumberStepper marks its value invalid and announces its error until it is fixed', async ({
		page
	}, testInfo) => {
		await openInputs(page);
		const days = page.getByRole('spinbutton', { name: 'Training days', exact: true });
		const message = 'Only 3 days are free: 5 won’t fit';
		await expect(days).toHaveAttribute('aria-valuenow', '5');
		await expect(days).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
		// The error replaces the hint, and the description follows what is on screen.
		await expect(page.getByText('Tue, Thu and Sat are free.')).toHaveCount(0);
		await expect(days).toHaveAccessibleDescription(message);
		expect(await missingDescribedBy(days)).toEqual([]);
		await days.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-inputs-stepper-error');

		// Still too many: the new count is announced.
		await page.getByRole('button', { name: 'Decrease Training days' }).click();
		await expect(
			page.getByRole('alert').filter({ hasText: 'Only 3 days are free: 4 won’t fit' })
		).toBeVisible();
		await page.getByRole('button', { name: 'Decrease Training days' }).click();
		await expect(days).toHaveAttribute('aria-valuenow', '3');
		await expect(days).not.toHaveAttribute('aria-invalid');
		await expect(page.getByRole('alert').filter({ hasText: 'Only 3 days are free' })).toHaveCount(
			0
		);
		await expect(days).toHaveAccessibleDescription('Tue, Thu and Sat are free.');
		expect(await missingDescribedBy(days)).toEqual([]);

		// A stepper with no hint and no error is described by nothing.
		await expect(page.getByRole('spinbutton', { name: 'Reps' })).not.toHaveAttribute(
			'aria-describedby'
		);
	});

	test('a number as a row opens its stepper at the answer or a suggestion; only Use stores it, and I don’t know clears it', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const readout = page.getByTestId('stepper-row-value');
		await expect(readout).toHaveText('value: {"weekDistance":24,"easyPace":null}');
		const pace = page.getByTestId('stepper-row-pace');
		await expect(pace).toHaveAccessibleName('Easy pace Add');
		await expect(pace).toHaveAttribute('aria-haspopup', 'dialog');

		// Untold: the stepper starts at a suggestion, which Escape leaves untold.
		await pace.click();
		const sheet = page.getByRole('dialog', { name: 'Your easy pace?' });
		const stepper = sheet.getByRole('spinbutton', { name: 'Easy pace' });
		await expect(stepper).toHaveValue('6:00');
		await expect(sheet.getByRole('button', { name: 'Use 6:00 a km', exact: true })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(pace).toHaveAccessibleName('Easy pace Add');
		await expect(readout).toHaveText('value: {"weekDistance":24,"easyPace":null}');

		// Typed as the stepper shows it: Use says it before the field lets go, and stores it.
		await pace.click();
		await stepper.fill('5.45');
		await sheet.getByRole('button', { name: 'Use 5:45 a km', exact: true }).click();
		await expect(sheet).toBeHidden();
		await expect(pace).toHaveAccessibleName('Easy pace 5:45 a km');
		await expect(readout).toHaveText('value: {"weekDistance":24,"easyPace":345}');

		// An answer opens at itself; I don't know clears it.
		const distance = page.getByTestId('stepper-row-distance');
		await expect(distance).toHaveAccessibleName('In a week 24 km');
		await distance.click();
		const distanceSheet = page.getByRole('dialog', { name: 'How far in a week?' });
		await expect(distanceSheet.getByRole('spinbutton')).toHaveValue('24');
		await distanceSheet.getByRole('button', { name: 'I don’t know' }).click();
		await expect(distanceSheet).toBeHidden();
		await expect(distance).toHaveAccessibleName('In a week Add');
		await expect(readout).toHaveText('value: {"weekDistance":null,"easyPace":345}');
		expect(errors).toEqual([]);
	});

	test('NumberStepper keeps a value off its step through a focus that types nothing, and steps and stores a typed one as before', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const longRun = page.getByRole('spinbutton', { name: 'Long run', exact: true });
		const stored = page.getByTestId('long-run-value');
		// 24.5 km on a whole-km step: shown on the step, as 25, and held as it is.
		await expect(longRun).toHaveValue('25');
		await expect(longRun).toHaveAttribute('aria-valuenow', '24.5');
		await expect(longRun).toHaveAttribute('aria-valuetext', '25 km');
		await expect(stored).toHaveText('value: 24.5');

		// Focus passes through the field with nothing typed: nothing is stored.
		await longRun.focus();
		await expect(longRun).toBeFocused();
		await longRun.blur();
		await expect(longRun).not.toBeFocused();
		await expect(longRun).toHaveValue('25');
		await expect(longRun).toHaveAttribute('aria-valuenow', '24.5');
		await expect(stored).toHaveText('value: 24.5');

		// + from 24.5 is 25.5, on the step 26.
		await page.getByRole('button', { name: 'Increase Long run', exact: true }).click();
		await expect(longRun).toHaveValue('26');
		await expect(stored).toHaveText('value: 26');

		// A number typed is stored on the step.
		await longRun.focus();
		await longRun.fill('21.3');
		await longRun.blur();
		await expect(longRun).toHaveValue('21');
		await expect(longRun).toHaveAttribute('aria-valuenow', '21');
		await expect(stored).toHaveText('value: 21');
		expect(errors).toEqual([]);
	});

	test('NumberStepper stores the digits typed back over a value off its step, one key at a time', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const longRun = page.getByRole('spinbutton', { name: 'Long run', exact: true });
		const stored = page.getByTestId('long-run-value');
		await expect(stored).toHaveText('value: 24.5');

		// Focus selects the 25 on show a frame later; wait for it, so no key lands before it.
		await longRun.focus();
		await page.evaluate(
			() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		);
		await expect(longRun).toHaveJSProperty('selectionStart', 0);
		await expect(longRun).toHaveJSProperty('selectionEnd', 2);
		// 2 then 5 over it: typed, so leaving stores 25, as before.
		await page.keyboard.press('2');
		await expect(longRun).toHaveValue('2');
		await page.keyboard.press('5');
		await expect(longRun).toHaveValue('25');
		await longRun.blur();
		await expect(longRun).toHaveValue('25');
		await expect(longRun).toHaveAttribute('aria-valuenow', '25');
		await expect(stored).toHaveText('value: 25');
		expect(errors).toEqual([]);
	});

	test('the xl stepper steps by its step and big step, and fits three digits between its ± on a 320 px phone', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await openInputs(page);
		const stepper = page.getByTestId('stepper-xl');
		const minutes = stepper.getByRole('spinbutton', { name: 'Session length', exact: true });
		const stored = page.getByTestId('session-length-value');
		await expect(minutes).toHaveValue('60');
		await expect(minutes).toHaveAttribute('aria-valuetext', '60 minutes');

		// − and + by 5 minutes; from the keyboard, End and PageDown (15).
		await stepper.getByRole('button', { name: 'Increase Session length', exact: true }).click();
		await expect(stored).toHaveText('value: 65');
		await stepper.getByRole('button', { name: 'Decrease Session length', exact: true }).click();
		await expect(stored).toHaveText('value: 60');
		await minutes.focus();
		await page.keyboard.press('End');
		await expect(minutes).toHaveValue('300');
		await page.keyboard.press('PageDown');
		await expect(minutes).toHaveValue('285');
		await expect(stored).toHaveText('value: 285');
		await minutes.blur();

		// Three digits at 320 px: the numeral is smaller than 112 px and its text is whole, between
		// the ± and clear of them.
		const box = (await stepper.boundingBox())!;
		const size = parseFloat(await minutes.evaluate((el) => getComputedStyle(el).fontSize));
		expect(size).toBeLessThan(112);
		expect(size).toBeCloseTo(Math.min(112, (box.width - 120) / 1.9), 0);
		expect(await minutes.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		const field = (await minutes.boundingBox())!;
		const minus = (await stepper
			.getByRole('button', { name: 'Decrease Session length', exact: true })
			.boundingBox())!;
		const plus = (await stepper
			.getByRole('button', { name: 'Increase Session length', exact: true })
			.boundingBox())!;
		expect(field.x).toBeGreaterThanOrEqual(minus.x + minus.width - 0.5);
		expect(field.x + field.width).toBeLessThanOrEqual(plus.x + 0.5);
		expect(errors).toEqual([]);
	});
});

const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The drawn part (`.tick`, `.mark`) of the option whose input is `control`. */
function optionPart(control: Locator, part: '.tick' | '.mark' | '.label') {
	return control.locator(`xpath=following-sibling::*[1]`).locator(part);
}

/** A colour token as the browser computes it, to compare with a computed border. */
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

test.describe('/design → Inputs: choices and days', () => {
	test('a single ChoiceGroup is named by its legend, is one tab stop and moves with arrow keys', async ({
		page,
		browserName
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const level = page.getByRole('group', { name: 'Level', exact: true });
		await expect(level.getByRole('radio')).toHaveCount(3);
		const novice = level.getByRole('radio', { name: 'Novice' });
		const intermediate = level.getByRole('radio', { name: 'Intermediate' });
		const advanced = level.getByRole('radio', { name: 'Advanced' });
		await expect(intermediate).toBeChecked();

		// Selected is a tick as well as a colour.
		await expect(optionPart(intermediate, '.tick')).toBeVisible();
		await expect(optionPart(novice, '.tick')).toBeHidden();

		await intermediate.focus();
		if (browserName === 'chromium') {
			// Tab leaves the group and comes back to the selected option, not the first one.
			// (macOS WebKit tabs only between text fields unless Full Keyboard Access is on.)
			await page.keyboard.press('Shift+Tab');
			await expect(level.getByRole('radio').and(page.locator(':focus'))).toHaveCount(0);
			await page.keyboard.press('Tab');
			await expect(intermediate).toBeFocused();
		}

		await page.keyboard.press('ArrowRight');
		await expect(advanced).toBeFocused();
		await expect(advanced).toBeChecked();
		await page.keyboard.press('ArrowLeft');
		await page.keyboard.press('ArrowLeft');
		await expect(novice).toBeChecked();
		await expect(level.getByRole('radio', { checked: true })).toHaveCount(1);
		await expect(optionPart(novice, '.tick')).toBeVisible();
		await expect(optionPart(intermediate, '.tick')).toBeHidden();

		// An optional single choice is an explicit "Any" that the caller stores as null.
		const time = page.getByRole('group', { name: 'Best time to train' });
		await expect(time).toHaveAccessibleDescription('Any leaves it to the coach.');
		await expect(time.getByRole('radio', { name: 'Any' })).toBeChecked();
		await expect(page.getByTestId('time-value')).toHaveText('value: null');
		await time.getByRole('radio', { name: 'Morning' }).check();
		await expect(page.getByTestId('time-value')).toHaveText('value: "morning"');
		await time.getByRole('radio', { name: 'Any' }).check();
		await expect(page.getByTestId('time-value')).toHaveText('value: null');
		expect(errors).toEqual([]);
	});

	test("a multiple ChoiceGroup keeps the options' order whatever order they are tapped in", async ({
		page,
		browserName
	}) => {
		await openInputs(page);
		const group = page.getByRole('group', { name: 'Disciplines' });
		await expect(group).toHaveAccessibleDescription('Pick any that apply.');
		const value = page.getByTestId('disciplines-value');
		await expect(value).toHaveText('value: ["strength"]');
		const strength = group.getByRole('checkbox', { name: 'Strength' });
		const running = group.getByRole('checkbox', { name: 'Running' });

		await group.getByRole('checkbox', { name: 'Hypertrophy' }).click();
		await running.click();
		await expect(value).toHaveText('value: ["strength","running","hypertrophy"]');
		await expect(optionPart(running, '.tick')).toBeVisible();
		await expect(
			optionPart(group.getByRole('checkbox', { name: 'Muay Thai' }), '.tick')
		).toBeHidden();

		// Every option is its own tab stop (asserted on Chromium, as above), and Space toggles it.
		await strength.focus();
		await page.keyboard.press('Space');
		await expect(strength).not.toBeChecked();
		if (browserName === 'chromium') {
			await page.keyboard.press('Tab');
			await expect(running).toBeFocused();
		} else {
			await running.focus();
		}
		await page.keyboard.press('Space');
		await expect(value).toHaveText('value: ["hypertrophy"]');
	});

	test('a selected card shows a check, and card errors are announced until one is picked', async ({
		page
	}, testInfo) => {
		await openInputs(page);
		// The picked card shows a check in its slot, and only it: the others keep the empty slot.
		// The row's label is 600 when picked.
		const check = (card: Locator) => optionPart(card, '.mark').locator('svg');
		const weight = (card: Locator) =>
			optionPart(card, '.label').evaluate((el) => getComputedStyle(el).fontWeight);
		const gym = page.getByRole('group', { name: 'Where do you train most?' });
		const commercial = gym.getByRole('radio', { name: /^Commercial gym/ });
		const home = gym.getByRole('radio', { name: /^Home or garage gym/ });
		await expect(commercial).toBeChecked();
		await expect(check(commercial)).toBeVisible();
		await expect(check(home)).toHaveCount(0);
		expect(await weight(commercial)).toBe('600');
		expect(await weight(home)).toBe('400');
		await home.click();
		await expect(home).toBeChecked();
		await expect(check(home)).toBeVisible();
		await expect(check(commercial)).toHaveCount(0);
		await expect.poll(() => weight(home)).toBe('600');
		await expect.poll(() => weight(commercial)).toBe('400');

		const equipment = page.getByRole('group', { name: 'Equipment at home' });
		const cards = equipment.getByRole('checkbox');
		await expect(cards).toHaveCount(2);
		const message = 'Pick at least one so the plan uses only what you have';
		const alert = page.getByRole('alert').filter({ hasText: message });
		await expect(alert).toBeVisible();
		await expect(equipment).toHaveAccessibleDescription(message);
		for (const card of await cards.all())
			await expect(card).toHaveAttribute('aria-invalid', 'true');
		expect(await missingDescribedBy(equipment)).toEqual([]);

		await equipment.scrollIntoViewIfNeeded();
		await captureScreen(page, testInfo, 'design-inputs-choices');

		const dumbbells = equipment.getByRole('checkbox', { name: /^Dumbbells/ });
		await dumbbells.click();
		await expect(dumbbells).toBeChecked();
		await expect(alert).toHaveCount(0);
		for (const card of await cards.all()) await expect(card).not.toHaveAttribute('aria-invalid');
		await expect(equipment).not.toHaveAttribute('aria-describedby');
		await expect(optionPart(dumbbells, '.mark').locator('svg')).toBeVisible();
	});

	test('every choice option is at least 44 px tall', async ({ page }) => {
		await openInputs(page);
		const options = page.getByRole('region', { name: 'Choice group' }).locator('input');
		await expect(options).toHaveCount(15);
		for (const option of await options.all()) {
			const box = (await option.boundingBox())!;
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.width).toBeGreaterThanOrEqual(44);
		}
	});

	test('DayPicker names seven days Monday first and keeps its value in week order', async ({
		page
	}) => {
		await openInputs(page);
		const picker = page.getByRole('group', { name: 'Days you can train' });
		const days = picker.getByRole('checkbox');
		await expect(days).toHaveCount(7);
		for (const [i, day] of WEEK.entries()) await expect(days.nth(i)).toHaveAccessibleName(day);
		await expect(picker).toHaveAccessibleDescription('Tap every day that works.');
		const value = page.getByTestId('days-value');
		await expect(value).toHaveText('value: ["tue","thu","sat"]');
		// A picked day shows a tick as well as the fill.
		const monday = picker.getByRole('checkbox', { name: 'Monday' });
		const thursday = picker.getByRole('checkbox', { name: 'Thursday' });
		await expect(optionPart(thursday, '.tick')).toBeVisible();
		await expect(optionPart(monday, '.tick')).toBeHidden();

		await picker.getByRole('checkbox', { name: 'Sunday' }).click();
		await monday.click();
		await expect(value).toHaveText('value: ["mon","tue","thu","sat","sun"]');
		await expect(optionPart(monday, '.tick')).toBeVisible();

		await thursday.focus();
		await page.keyboard.press('Space');
		await expect(thursday).not.toBeChecked();
		await expect(value).toHaveText('value: ["mon","tue","sat","sun"]');
		await expect(optionPart(thursday, '.tick')).toBeHidden();
	});

	test('DayPicker hit areas stay 44 × 44 px inside a padded card at 393 px and never overlap', async ({
		page
	}, testInfo) => {
		await openInputs(page);
		expect(page.viewportSize()?.width).toBe(393);
		const picker = page.getByRole('group', { name: 'Days you can train' });
		await picker.evaluate((el) => el.scrollIntoView({ block: 'center' }));

		// The premise: the row sits inside a default card's padding (16 px, as ScheduleEditor's does),
		// which with the hairline and the 28 px gutter leaves it 303 px wide.
		const inset = await picker.evaluate((el) => {
			const card = el.closest('.surface')!.getBoundingClientRect();
			const own = el.getBoundingClientRect();
			return Math.min(own.left - card.left, card.right - own.right);
		});
		expect(inset).toBeGreaterThanOrEqual(16);

		const boxes = await Promise.all(
			(await picker.getByRole('checkbox').all()).map(async (day) => (await day.boundingBox())!)
		);
		for (const [i, box] of boxes.entries()) {
			expect(box.width, WEEK[i]).toBeGreaterThanOrEqual(44);
			expect(box.height, WEEK[i]).toBeGreaterThanOrEqual(44);
			if (i > 0) {
				const before = boxes[i - 1]!;
				expect(box.x, WEEK[i]).toBeGreaterThanOrEqual(before.x + before.width - 0.05);
			}
			// Each edge of the hit area belongs to that day: nothing covers it, no neighbour reaches in.
			const midX = box.x + box.width / 2;
			const midY = box.y + box.height / 2;
			const edges = [
				[box.x + 1, midY],
				[box.x + box.width - 1, midY],
				[midX, box.y + 1],
				[midX, box.y + box.height - 1]
			];
			for (const [x, y] of edges) {
				const hit = await page.evaluate(
					([px, py]) => document.elementFromPoint(px!, py!)?.getAttribute('aria-label'),
					[x, y]
				);
				expect(hit, `${WEEK[i]} at ${x}, ${y}`).toBe(WEEK[i]);
			}
		}
		await captureScreen(page, testInfo, 'design-inputs-days');
	});

	test('DayPicker marks every day invalid and announces its error until it is fixed', async ({
		page
	}) => {
		await openInputs(page);
		const picker = page.getByRole('group', { name: 'Strength days' });
		const days = picker.getByRole('checkbox');
		const alert = page
			.getByRole('alert')
			.filter({ hasText: 'Pick at least two days for strength' });
		await expect(alert).toBeVisible();
		await expect(picker).toHaveAccessibleDescription('Pick at least two days for strength');
		await expect(picker.getByText('Two or more.')).toHaveCount(0);
		for (const day of await days.all()) await expect(day).toHaveAttribute('aria-invalid', 'true');
		expect(await missingDescribedBy(picker)).toEqual([]);

		// Not only words: the days still open take the danger border.
		const danger = await tokenColor(page, '--color-danger');
		const border = (day: Locator) =>
			day.evaluate((el) => getComputedStyle(el.nextElementSibling!).borderTopColor);
		const friday = picker.getByRole('checkbox', { name: 'Friday' });
		await expect.poll(() => border(friday)).toBe(danger);

		await friday.click();
		await expect(alert).toHaveCount(0);
		await expect(picker).toHaveAccessibleDescription('Two or more.');
		for (const day of await days.all()) await expect(day).not.toHaveAttribute('aria-invalid');
		await expect
			.poll(() => border(picker.getByRole('checkbox', { name: 'Monday' })))
			.not.toBe(danger);
		expect(await missingDescribedBy(picker)).toEqual([]);
	});
});

/** The centre of an element's box, in viewport coordinates. */
async function centre(target: Locator) {
	const box = (await target.boundingBox())!;
	return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

/** Whether `element` is what a tap at each point lands on. */
function ownsPoints(element: Locator, points: (readonly [number, number])[]) {
	return element.evaluate(
		(el, pts) => pts.map(([x, y]) => document.elementFromPoint(x, y) === el),
		points
	);
}

test.describe('/design → Inputs: toggle and tags', () => {
	test('a Toggle is a named switch that the whole row, a tap or Space flips', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const toggle = page.getByRole('switch', { name: 'I don’t know my 1RMs' });
		const value = page.getByTestId('toggle-value');
		await toggle.scrollIntoViewIfNeeded();

		// The title is the name and the description its aria-describedby, not part of the name.
		await expect(toggle).toHaveAccessibleName('I don’t know my 1RMs');
		await expect(toggle).toHaveAccessibleDescription(
			'Week one finds them from how hard the sets feel.'
		);
		expect(await missingDescribedBy(toggle)).toEqual([]);
		await expect(toggle).toBeChecked();
		await expect(value).toHaveText('value: true');

		// The checkbox covers the row: at least 44 px tall, and the title, the description and
		// the track are all its hit area.
		const row = (await toggle.boundingBox())!;
		expect(row.height).toBeGreaterThanOrEqual(44);
		const title = page.getByText('I don’t know my 1RMs', { exact: true });
		const description = page.getByText('Week one finds them from how hard the sets feel.');
		const track = [row.x + row.width - 26, row.y + row.height / 2] as const;
		expect(
			await ownsPoints(toggle, [await centre(title), await centre(description), track])
		).toEqual([true, true, true]);

		await captureScreen(page, testInfo, 'design-inputs-toggle');

		// Tapping the title text flips it, and so does Space.
		const [x, y] = await centre(title);
		await page.touchscreen.tap(x, y);
		await expect(
			page.getByRole('switch', { name: 'I don’t know my 1RMs', checked: false })
		).toBeVisible();
		await expect(value).toHaveText('value: false');
		await toggle.focus();
		await page.keyboard.press('Space');
		await expect(
			page.getByRole('switch', { name: 'I don’t know my 1RMs', checked: true })
		).toBeVisible();
		await expect(value).toHaveText('value: true');

		// Without a description there is nothing to describe it.
		const home = page.getByRole('switch', { name: 'I also train at home' });
		await expect(home).not.toBeChecked();
		await expect(home).not.toHaveAttribute('aria-describedby');
		expect((await home.boundingBox())!.height).toBeGreaterThanOrEqual(44);
		await home.focus();
		await page.keyboard.press('Space');
		await expect(home).toBeChecked();
		expect(errors).toEqual([]);
	});

	test('a SwitchRow is a named switch row with On or Off at its end, one tap or Space flips', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const sound = page.getByRole('switch', { name: 'Sound when rest ends' });
		const vibration = page.getByRole('switch', { name: 'Vibration' });
		const value = page.getByTestId('switch-row-value');
		await sound.scrollIntoViewIfNeeded();

		// One on, one off; the drawn On or Off is not part of the name, aria-checked says it.
		await expect(sound).toBeChecked();
		await expect(sound).toHaveText(/^\s*Sound when rest ends\s*On\s*$/);
		await expect(sound).toHaveAccessibleName('Sound when rest ends');
		await expect(vibration).not.toBeChecked();
		await expect(vibration).toHaveText(/^\s*Vibration\s*Off\s*$/);
		await expect(value).toHaveText('value: {"soundOn":true,"vibrationOn":false}');
		expect((await sound.boundingBox())!.height).toBeGreaterThanOrEqual(60);

		await vibration.click();
		await expect(vibration).toBeChecked();
		await expect(vibration).toHaveText(/On\s*$/);
		await sound.focus();
		await page.keyboard.press('Space');
		await expect(sound).not.toBeChecked();
		await expect(value).toHaveText('value: {"soundOn":false,"vibrationOn":true}');
		expect(errors).toEqual([]);
	});

	test('TagInput adds a trimmed item with Return or Add and clears the field; Add waits for text', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const add = tags.getByRole('button', { name: 'Add to movements to avoid' });
		const status = tags.getByRole('status');
		const value = page.getByTestId('tags-value');
		await expect(value).toHaveText('value: ["Overhead press"]');
		await expect(field).toHaveAccessibleDescription('Up to three here, 60 characters each.');

		// Blank, or only spaces, is nothing to add.
		await expect(add).toBeDisabled();
		await field.fill('   ');
		await expect(add).toBeDisabled();
		await field.press('Enter');
		await expect(value).toHaveText('value: ["Overhead press"]');

		await field.fill('  Lateral raise ');
		await expect(add).toBeEnabled();
		await field.press('Enter');
		await expect(value).toHaveText('value: ["Overhead press","Lateral raise"]');
		await expect(field).toHaveValue('');
		await expect(field).toBeFocused();
		await expect(status).toHaveText('Added Lateral raise');
		await expect(tags.getByRole('listitem')).toHaveText(['Overhead press', 'Lateral raise']);

		// Add does the same, then hands the field back for the next one.
		const likes = page.getByTestId('tags-likes');
		const likesField = likes.getByRole('textbox', { name: 'Exercises you enjoy' });
		await likesField.fill(' Romanian deadlift  ');
		await likes.getByRole('button', { name: 'Add to exercises you enjoy' }).click();
		await expect(likes.getByRole('listitem')).toHaveText(['Front squat', 'Romanian deadlift']);
		await expect(likesField).toHaveValue('');
		await expect(likesField).toBeFocused();
		await expect(likes.getByRole('status')).toHaveText('Added Romanian deadlift');
		await expect(likes.getByRole('button', { name: 'Add to exercises you enjoy' })).toBeDisabled();
		expect(errors).toEqual([]);
	});

	test('TagInput refuses a repeat in any case, keeps the text and says so every time', async ({
		page
	}) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const add = tags.getByRole('button', { name: 'Add to movements to avoid' });
		const status = tags.getByRole('status');
		// Every text the live region shows, in order: a live region only speaks when it changes.
		await status.evaluate((el) => {
			const seen: string[] = [];
			Object.assign(window, { seen });
			new MutationObserver(() => seen.push(el.textContent ?? '')).observe(el, {
				childList: true,
				characterData: true,
				subtree: true
			});
		});

		const message = 'Overhead press is already on the list';
		await field.fill('overhead PRESS');
		await field.press('Enter');
		await expect(status).toHaveText(message);
		await expect(field).toHaveValue('overhead PRESS');
		await add.click();
		// The same words a second time: cleared first, so they are read again.
		await expect
			.poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen.join('|')))
			.toMatch(new RegExp(`${message}\\|+${message}$`));
		await expect(tags.getByRole('listitem')).toHaveText(['Overhead press']);
		await expect(page.getByTestId('tags-value')).toHaveText('value: ["Overhead press"]');
	});

	test('TagInput remove buttons are named, have a 44 px hit area, keep focus and are announced', async ({
		page
	}, testInfo) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const status = tags.getByRole('status');
		const value = page.getByTestId('tags-value');
		await field.fill('Dips');
		await field.press('Enter');
		await expect(value).toHaveText('value: ["Overhead press","Dips"]');

		const removes = tags.getByRole('list', { name: 'Movements to avoid' }).getByRole('button');
		await expect(removes).toHaveCount(2);
		await expect(removes.nth(0)).toHaveAccessibleName('Remove Overhead press');
		await expect(removes.nth(1)).toHaveAccessibleName('Remove Dips');
		await tags.scrollIntoViewIfNeeded();
		for (const remove of await removes.all()) {
			const [cx, cy] = await centre(remove);
			// The corners of a 43.5 px square around the centre: the hit area is 44 × 44.
			const d = 21.75;
			const corners = [
				[cx - d, cy - d],
				[cx + d, cy - d],
				[cx - d, cy + d],
				[cx + d, cy + d]
			] as const;
			expect(await ownsPoints(remove, [...corners])).toEqual([true, true, true, true]);
			const pill = (await remove.locator('xpath=..').boundingBox())!;
			expect(pill.height).toBeGreaterThanOrEqual(44);
		}
		await captureScreen(page, testInfo, 'design-inputs-tags');

		// From the keyboard, focus moves to the next item, then back to the field once the
		// list is empty.
		await removes.nth(0).focus();
		await page.keyboard.press('Enter');
		await expect(value).toHaveText('value: ["Dips"]');
		await expect(status).toHaveText('Removed Overhead press');
		await expect(tags.getByRole('button', { name: 'Remove Dips' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(value).toHaveText('value: []');
		await expect(status).toHaveText('Removed Dips');
		await expect(tags.getByRole('list', { name: 'Movements to avoid' })).toHaveCount(0);
		await expect(field).toBeFocused();
	});

	test('a TagInput suggestion adds in one tap and is no longer offered', async ({ page }) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const offered = tags.getByRole('group', { name: 'Suggestions for Movements to avoid' });
		const value = page.getByTestId('tags-value');
		await tags.getByRole('button', { name: 'Remove Overhead press' }).click();
		await expect(value).toHaveText('value: []');
		await expect(offered.getByRole('button')).toHaveText([
			'Dips',
			'Behind-the-neck press',
			'Upright row'
		]);

		await offered.getByRole('button', { name: 'Add Dips' }).tap();
		await expect(value).toHaveText('value: ["Dips"]');
		await expect(tags.getByRole('status')).toHaveText('Added Dips');
		await expect(offered.getByRole('button')).toHaveText(['Behind-the-neck press', 'Upright row']);

		// Typed in another case, a suggestion counts as added.
		await field.fill('upright ROW');
		await field.press('Enter');
		await expect(value).toHaveText('value: ["Dips","upright ROW"]');
		await expect(offered.getByRole('button')).toHaveText(['Behind-the-neck press']);

		// From the keyboard: the last suggestion fills the list, the suggestions go, and focus
		// returns to the field instead of being lost.
		await offered.getByRole('button', { name: 'Add Behind-the-neck press' }).focus();
		await page.keyboard.press('Enter');
		await expect(value).toHaveText('value: ["Dips","upright ROW","Behind-the-neck press"]');
		await expect(offered).toHaveCount(0);
		await expect(field).toBeFocused();
	});

	test('TagInput holds maxlength and says why typing stopped', async ({ page }) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const status = tags.getByRole('status');

		// 60 characters: typing stops there, and the field says why.
		await expect(field).toHaveAttribute('maxlength', '60');
		await field.fill('x'.repeat(58));
		await field.pressSequentially('abcd');
		await expect(field).toHaveValue(`${'x'.repeat(58)}ab`);
		await expect(status).toHaveText('Up to 60 characters');
		await expect(field).toHaveAccessibleDescription('Up to 60 characters.');
		await field.fill('');
		await expect(field).toHaveAccessibleDescription('Up to three here, 60 characters each.');
	});

	test('TagInput holds max and says so when the list fills and when it refuses', async ({
		page
	}) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-avoid');
		const field = tags.getByRole('textbox', { name: 'Movements to avoid' });
		const status = tags.getByRole('status');
		const value = page.getByTestId('tags-value');
		const offered = tags.getByRole('group', { name: 'Suggestions for Movements to avoid' });

		// Three items: the one that fills the list says so, and the suggestions step aside.
		await offered.getByRole('button', { name: 'Add Dips' }).click();
		await offered.getByRole('button', { name: 'Add Upright row' }).click();
		await expect(value).toHaveText('value: ["Overhead press","Dips","Upright row"]');
		await expect(status).toHaveText('Added Upright row. That’s the limit of 3.');
		await expect(offered).toHaveCount(0);
		const limit = 'That’s the limit of 3. Remove one to add another.';
		await expect(field).toHaveAccessibleDescription(limit);

		// A fourth is refused out loud, not silently, and what was typed stays.
		await field.fill('Lunges');
		await field.press('Enter');
		await expect(status).toHaveText(limit);
		await expect(field).toHaveValue('Lunges');
		await expect(value).toHaveText('value: ["Overhead press","Dips","Upright row"]');

		await tags.getByRole('button', { name: 'Remove Dips' }).click();
		await field.press('Enter');
		await expect(value).toHaveText('value: ["Overhead press","Upright row","Lunges"]');
	});

	test('a TagInput error is announced, replaces the hint and clears once fixed', async ({
		page
	}) => {
		await openInputs(page);
		const tags = page.getByTestId('tags-skip');
		const field = tags.getByRole('textbox', { name: 'Exercises you’d rather skip' });
		const message = 'Each exercise once: it can’t be liked and skipped';
		const alert = page.getByRole('alert').filter({ hasText: message });
		await expect(alert).toBeVisible();
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		await expect(field).toHaveAccessibleDescription(message);
		await expect(tags.getByText('Swapped for an equivalent.')).toHaveCount(0);
		expect(await missingDescribedBy(field)).toEqual([]);

		await tags.getByRole('button', { name: 'Remove front squat' }).click();
		await expect(alert).toHaveCount(0);
		await expect(field).not.toHaveAttribute('aria-invalid');
		await expect(field).toHaveAccessibleDescription('Swapped for an equivalent.');
		expect(await missingDescribedBy(field)).toEqual([]);
	});
});

type Theme = 'dark' | 'light';

/** The Instrument v2 input colours each theme resolves to, as getComputedStyle reports them. */
const INPUT_COLOUR: Record<
	Theme,
	{
		surface2: string;
		inverse: string;
		onInverse: string;
		secondary: string;
		danger: string;
		tertiary: string;
	}
> = {
	dark: {
		surface2: 'rgb(25, 25, 28)',
		inverse: 'rgb(242, 242, 238)',
		onInverse: 'rgb(17, 17, 19)',
		secondary: 'rgb(163, 163, 168)',
		tertiary: 'rgb(134, 134, 142)',
		danger: 'rgb(255, 90, 82)'
	},
	light: {
		surface2: 'rgb(236, 236, 231)',
		inverse: 'rgb(17, 17, 19)',
		onInverse: 'rgb(242, 242, 238)',
		secondary: 'rgb(85, 85, 92)',
		tertiary: 'rgb(102, 102, 110)',
		danger: 'rgb(187, 44, 40)'
	}
};

const AMBER_FILL = 'rgb(255, 176, 46)';
const NO_COLOUR = 'rgba(0, 0, 0, 0)';

/** One computed style of a control, by its CSS property name. */
function styleOf(control: Locator, property: string) {
	return control.evaluate(
		(el, p) => (getComputedStyle(el) as unknown as Record<string, string>)[p],
		property
	);
}

/** The drawn face of a native input (the next element after it). */
const faceOf = (control: Locator) => control.locator('xpath=following-sibling::*[1]');

async function openInputsIn(page: Page, theme: Theme) {
	await page.addInitScript(
		(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
		theme
	);
	await openInputs(page);
	if (theme === 'light') await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
}

for (const theme of ['dark', 'light'] as const) {
	const c = INPUT_COLOUR[theme];

	test.describe(`/design → Inputs, Instrument v2 (${theme})`, () => {
		test('a text field is a 56 px surface-2 field with 14 px corners and no border, and its error is one red line', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const filled = page.getByRole('textbox', { name: 'Name, filled' });
			expect(Math.round((await filled.boundingBox())!.height)).toBe(56);
			expect(await styleOf(filled, 'backgroundColor')).toBe(c.surface2);
			expect(await styleOf(filled, 'borderRadius')).toBe('14px');
			expect(await styleOf(filled, 'borderTopColor')).toBe(NO_COLOUR);
			expect(await styleOf(filled, 'fontSize')).toBe('17px');
			expect(await styleOf(page.getByText('Name, filled', { exact: true }), 'color')).toBe(
				c.secondary
			);

			const failing = page.getByRole('textbox', { name: 'Name, with an error' });
			await expect(failing).toHaveAttribute('aria-invalid', 'true');
			expect(await styleOf(failing, 'borderTopColor')).toBe(NO_COLOUR);
			const error = page.getByRole('alert').filter({ hasText: 'Give the exercise a name' });
			expect(await styleOf(error, 'color')).toBe(c.danger);
		});

		test('a search field keeps the 56 px field and draws its 18 px icon 18 px in, its text starting 48 px in', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const search = page.getByRole('searchbox', { name: 'Search, with an icon' });
			const field = (await search.boundingBox())!;
			expect(Math.round(field.height)).toBe(56);
			expect(await styleOf(search, 'backgroundColor')).toBe(c.surface2);
			expect(await styleOf(search, 'paddingLeft')).toBe('48px');
			// The icon sits inside the field, 18 px from its start and centred, in tertiary.
			const icon = faceOf(search).locator('svg');
			const glyph = (await icon.boundingBox())!;
			expect(Math.round(glyph.width)).toBe(18);
			expect(Math.round(glyph.height)).toBe(18);
			expect(Math.abs(glyph.x - (field.x + 18))).toBeLessThanOrEqual(1);
			const [centre, middle] = [glyph.y + glyph.height / 2, field.y + field.height / 2];
			expect(Math.abs(centre - middle)).toBeLessThanOrEqual(1);
			expect(await styleOf(icon, 'color')).toBe(c.tertiary);
			// A decoration: the label names the field, not the icon.
			await expect(icon).toHaveAttribute('aria-hidden', 'true');
		});

		test('the stepper shows a 64 px tabular value between two round 60 px controls', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const weight = page.getByRole('spinbutton', { name: 'Weight' });
			await expect(weight).toHaveValue('102.5');
			expect(await styleOf(weight, 'fontSize')).toBe('64px');
			expect(await styleOf(weight, 'fontVariantNumeric')).toContain('tabular-nums');
			for (const name of ['Decrease Weight', 'Increase Weight']) {
				const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
				expect(Math.round(box.width)).toBe(60);
				expect(Math.round(box.height)).toBe(60);
			}
		});

		test('the xl stepper puts its 600 numeral between 60 px ± at its edges, its unit in secondary under it', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const stepper = page.getByTestId('stepper-xl');
			await expect(stepper).toHaveAttribute('data-size', 'xl');
			const minutes = stepper.getByRole('spinbutton', { name: 'Session length', exact: true });
			await expect(minutes).toHaveValue('60');
			const box = (await stepper.boundingBox())!;
			// 112 px where three digits fit between the ±, else the room there is (no token).
			const size = parseFloat((await styleOf(minutes, 'fontSize')) ?? '');
			expect(size).toBeCloseTo(Math.min(112, (box.width - 120) / 1.9), 0);
			expect(await styleOf(minutes, 'fontWeight')).toBe('600');
			expect(await styleOf(minutes, 'fontVariantNumeric')).toContain('tabular-nums');
			const minus = (await stepper
				.getByRole('button', { name: 'Decrease Session length', exact: true })
				.boundingBox())!;
			const plus = (await stepper
				.getByRole('button', { name: 'Increase Session length', exact: true })
				.boundingBox())!;
			for (const control of [minus, plus]) {
				expect(Math.round(control.width)).toBe(60);
				expect(Math.round(control.height)).toBe(60);
			}
			expect(await styleOf(stepper.locator('.icon-btn svg').first(), 'strokeWidth')).toBe('1.75px');
			// The ± at the stepper's edges; the numeral, then its unit under it, centred between them.
			expect(Math.abs(minus.x - box.x)).toBeLessThanOrEqual(1);
			expect(Math.abs(plus.x + plus.width - (box.x + box.width))).toBeLessThanOrEqual(1);
			const unit = stepper.locator('.unit');
			await expect(unit).toHaveText('minutes');
			const [field, under] = [(await minutes.boundingBox())!, (await unit.boundingBox())!];
			const centre = box.x + box.width / 2;
			expect(Math.abs(field.x + field.width / 2 - centre)).toBeLessThanOrEqual(1);
			expect(Math.abs(under.x + under.width / 2 - centre)).toBeLessThanOrEqual(1);
			expect(under.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
			expect(await styleOf(unit, 'fontSize')).toBe('17px');
			expect(await styleOf(unit, 'color')).toBe(c.secondary);
		});

		test('a card choice list has rows of at least 60 px on hairlines, no line under the last, and a check on the picked row', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const list = page.getByRole('group', { name: 'How long have you been lifting?' });
			const faces = list.locator('.face');
			await expect(faces).toHaveCount(4);
			const hairline = await tokenColor(page, '--color-hairline');
			for (let i = 0; i < 4; i += 1) {
				const face = faces.nth(i);
				expect((await face.boundingBox())!.height).toBeGreaterThanOrEqual(60);
				expect(await styleOf(face, 'borderBottomColor')).toBe(i === 3 ? NO_COLOUR : hairline);
			}

			const picked = list.getByRole('radio', { name: /^One to three years/ });
			await expect(picked).toBeChecked();
			await expect(faceOf(picked).locator('.mark svg')).toBeVisible();
			expect(await styleOf(faceOf(picked).locator('.label'), 'fontWeight')).toBe('600');
			await expect(list.locator('.mark svg')).toHaveCount(1);
		});

		test('a short hint sits at the end of its row', async ({ page }) => {
			await openInputsIn(page, theme);
			const short = page.getByRole('group', { name: 'Years running, with short hints' });
			await expect(short.locator('.sub.end')).toHaveCount(4);
			expect(await styleOf(short.locator('.sub.end').first(), 'textAlign')).toBe('end');
		});

		test('a picked pill, a picked day and a switch that is on are the inverse fill, never amber', async ({
			page
		}) => {
			await openInputsIn(page, theme);
			const level = page.getByRole('group', { name: 'Level', exact: true });
			const intermediate = level.getByRole('radio', { name: 'Intermediate', exact: true });
			await expect(intermediate).toBeChecked();
			expect(await styleOf(faceOf(intermediate), 'backgroundColor')).toBe(c.inverse);
			expect(await styleOf(faceOf(intermediate), 'color')).toBe(c.onInverse);

			const days = page.getByRole('group', { name: 'Days you can train' });
			const tuesday = days.getByRole('checkbox', { name: 'Tuesday' });
			await expect(tuesday).toBeChecked();
			expect(await styleOf(faceOf(tuesday), 'backgroundColor')).toBe(c.inverse);

			// Toggled from the keyboard, then polled: the track's colour transitions after the state flips.
			const home = page.getByRole('switch', { name: 'I also train at home' });
			await home.focus();
			await page.keyboard.press('Space');
			await expect(home).toBeChecked();
			await expect.poll(() => styleOf(faceOf(home), 'backgroundColor')).toBe(c.inverse);

			for (const control of [intermediate, tuesday, home])
				expect(await styleOf(faceOf(control), 'backgroundColor')).not.toBe(AMBER_FILL);
		});
	});
}
