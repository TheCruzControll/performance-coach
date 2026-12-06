/**
 * Profile → Schedule (/profile/schedule): training days and session length as two number fields,
 * the days and times the owner can train on Days and times, and the commitments already in the
 * week on Classes, each class a short screen of rows; all saved with Schedule's Save. Serial (one
 * test at a time, after the functional suites): every test starts from a blank training profile,
 * which every browser and worker shares.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
	captureScreen,
	describeClass,
	gotoHydrated,
	pick,
	query,
	resetTrainingProfile,
	scheduleDays,
	sessionMinutes,
	tick,
	toastWith,
	trackConsoleErrors
} from './support';

/** The editor has loaded under the title. */
async function editorReady(page: Page) {
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
}

const days = scheduleDays;
const minutes = sessionMinutes;
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const back = (page: Page) => page.getByTestId('sub-back');
const when = (page: Page) => page.getByTestId('when-row');
const classesRow = (page: Page) => page.getByTestId('commitments');
const classes = (page: Page) => page.getByTestId('commitment');
const available = (page: Page, day: string) =>
	page
		.getByRole('group', { name: 'Days you can train' })
		.getByRole('checkbox', { name: day, exact: true });
const save = (page: Page) => page.getByTestId('save-section');

/** Days and times: tick or untick days, then back to Schedule. */
async function setDays(page: Page, change: Record<string, boolean>) {
	await when(page).click();
	await expect(title(page)).toHaveText('Days and times');
	for (const [day, on] of Object.entries(change)) await available(page, day).setChecked(on);
	await back(page).click();
	await expect(title(page)).toHaveText('Schedule');
}

/** Save and wait for the server's answer (an earlier save's toast may still be showing). */
async function saved(page: Page) {
	const answered = page
		.waitForResponse(
			(r) => r.request().method() === 'POST' && r.url().endsWith('/profile/schedule?/save')
		)
		.then((r) => r.json());
	await save(page).click();
	expect(await answered).toMatchObject({ type: 'success' });
	await expect(toastWith(page, 'Saved').last()).toBeVisible();
}

/** Classes, from Schedule's own screen, then a new class's screen. */
async function addClass(page: Page) {
	await classesRow(page).click();
	await expect(title(page)).toHaveText('Classes');
	await page.getByTestId('add-commitment').click();
	await expect(title(page)).toHaveText('New class');
}

test.beforeEach(async () => {
	await resetTrainingProfile();
});

test('with nothing saved, Schedule suggests 4 days of 60 minutes and says so until changed', async ({
	page
}) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/profile');
	const row = page.getByTestId('section-schedule');
	await expect(row).toHaveAttribute('href', '/profile/schedule');
	await row.click();
	await expect(page).toHaveURL('/profile/schedule');
	await expect(page.getByRole('heading', { level: 1, name: 'Schedule' })).toBeVisible();
	await editorReady(page);

	await expect(days(page)).toHaveValue('4');
	await expect(days(page)).toHaveAccessibleDescription(/^Suggested to start: keep it or change it/);
	await expect(minutes(page)).toHaveValue('60');
	await expect(minutes(page)).toHaveAccessibleDescription(/Suggested to start/);
	// The rows say their answers: any day, and nothing fixed in the week yet.
	await expect(when(page)).toHaveAccessibleName(/^When do you usually train\?\s*Any day$/);
	await expect(classesRow(page)).toHaveAccessibleName(/^Classes already in your week\s*0$/);
	await classesRow(page).click();
	await expect(title(page)).toHaveText('Classes');
	await expect(back(page)).toHaveText('Schedule');
	await expect(page.getByTestId('no-commitments')).toHaveText('Nothing fixed in your week yet.');
	await back(page).click();
	// Back on Schedule, the focus is on the row that opened Classes.
	await expect(classesRow(page)).toBeFocused();

	// The suggestion never asks for more days than are free.
	await setDays(page, { Monday: true, Wednesday: true, Friday: true });
	await expect(when(page)).toBeFocused();
	await expect(when(page)).toHaveAccessibleName(/^When do you usually train\?\s*Mon, Wed, Fri$/);
	await expect(days(page)).toHaveValue('3');
	await setDays(page, { Friday: false });
	await expect(days(page)).toHaveValue('2');
	await setDays(page, { Monday: false, Wednesday: false });
	await expect(days(page)).toHaveValue('4');

	// Changed, the number is the owner's own: no longer labelled a suggestion.
	await days(page).fill('5');
	await expect(days(page)).toHaveValue('5');
	await expect(days(page)).toHaveAccessibleDescription('Lifting, runs and classes all count.');
	await expect(minutes(page)).toHaveAccessibleDescription(/Suggested to start/);
	// Cleared, it shows the suggestion as its placeholder, and says it is one again.
	await days(page).fill('');
	await expect(days(page)).toHaveValue('');
	await expect(days(page)).toHaveAttribute('placeholder', '4');
	await expect(days(page)).toHaveAccessibleDescription(/^Suggested to start/);

	const { scrollWidth, innerWidth } = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth
	}));
	expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
	expect(errors).toEqual([]);
});

test('5 days a week with only Mon, Wed and Fri free: the field’s error is announced and nothing saves', async ({
	page
}) => {
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	await setDays(page, { Monday: true, Wednesday: true, Friday: true });
	await days(page).fill('5');
	await save(page).click();

	const message = 'You picked 3 available days — fewer than 5 sessions';
	await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
	await expect(days(page)).toHaveAttribute('aria-invalid', 'true');
	await expect(days(page)).toHaveAccessibleDescription(message);
	await expect(days(page)).toBeFocused();
	await expect(page.getByTestId('save-error')).toContainText('Check the highlighted fields.');
	await expect(toastWith(page, 'Saved')).toHaveCount(0);
	expect(await query('select days_per_week from schedules')).toEqual([]);

	await days(page).fill('3');
	await saved(page);
	await expect(page.getByRole('alert').filter({ hasText: message })).toHaveCount(0);
	await expect(days(page)).not.toHaveAttribute('aria-invalid');
	expect(await query('select days_per_week, available_days from schedules')).toEqual([
		{ days_per_week: 3, available_days: ['mon', 'wed', 'fri'] }
	]);
});

test('4 days on Tue, Thu, Sat and Sun, evenings, 75 minutes: stored, and still there after a reload', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	await when(page).click();
	await expect(title(page)).toHaveText('Days and times');
	await expect(back(page)).toHaveText('Schedule');
	for (const day of ['Tuesday', 'Thursday', 'Saturday', 'Sunday']) {
		await available(page, day).check();
	}
	const times = page.getByTestId('preferred-times');
	await expect(times).toHaveAccessibleName(/^Times that usually work\s*Choose$/);
	await tick(page, page, 'Times that usually work', ['Evening']);
	await expect(times).toHaveAccessibleName(/^Times that usually work\s*Evening$/);
	await back(page).click();
	await expect(when(page)).toHaveAccessibleName(
		/^When do you usually train\?\s*Evening, Tue, Thu, Sat, Sun$/
	);
	await minutes(page).fill('75');
	await page
		.getByRole('textbox', { name: /^Anything else about your schedule/ })
		.fill('Night shifts every other week');
	// The days field stays at the suggestion: Save keeps it, as shown.
	await expect(days(page)).toHaveValue('4');
	await saved(page);
	expect(
		await query(
			'select days_per_week, available_days, preferred_times, session_minutes, constraints from schedules'
		)
	).toEqual([
		{
			days_per_week: 4,
			available_days: ['tue', 'thu', 'sat', 'sun'],
			preferred_times: ['evening'],
			session_minutes: 75,
			constraints: 'Night shifts every other week'
		}
	]);

	await page.reload();
	await editorReady(page);
	await expect(days(page)).toHaveValue('4');
	await expect(days(page)).toHaveAccessibleDescription('Lifting, runs and classes all count.');
	await expect(minutes(page)).toHaveValue('75');
	await expect(minutes(page)).toHaveAccessibleDescription(/^minutes\s*Warm-up included\.$/);
	await page.evaluate(() => scrollTo(0, 0));
	await captureScreen(page, testInfo, 'profile-schedule');
	await when(page).click();
	for (const day of ['Tuesday', 'Thursday', 'Saturday', 'Sunday']) {
		await expect(available(page, day)).toBeChecked();
	}
	await expect(available(page, 'Monday')).not.toBeChecked();
	await expect(times).toHaveAccessibleName(/^Times that usually work\s*Evening$/);
});

test('a Muay Thai class on Tue and Thu evenings, 90 minutes, hard: stored, reloaded, removed', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	await addClass(page);
	await expect(back(page)).toHaveText('Classes');
	// Straight to the name of what was added.
	await expect(page.getByRole('textbox', { name: 'What is it?' })).toBeFocused();
	const hard = page.getByTestId('commitment-intensity');
	// "Not sure" until one is picked, and the way back to none (radios cannot be cleared).
	await expect(hard).toHaveAccessibleName(/^How hard\s*Not sure$/);
	await describeClass(page, {
		label: 'Muay Thai class',
		kind: 'Muay Thai',
		days: ['Thursday', 'Tuesday'],
		time: 'Evening',
		length: '90',
		hard: 'Hard'
	});
	// The screen is named for the class once it has a name, and each row says its answer.
	await expect(title(page)).toHaveText('Muay Thai class');
	await expect(page.getByTestId('commitment-kind')).toHaveAccessibleName(
		/^Kind of training\s*Muay Thai$/
	);
	await expect(page.getByTestId('commitment-days')).toHaveAccessibleName(
		/^Days\s*Tuesday, Thursday$/
	);
	await expect(page.getByTestId('commitment-time')).toHaveAccessibleName(/^Time\s*Evening$/);
	await expect(page.getByTestId('commitment-length')).toHaveAccessibleName(
		/^How long\s*90 minutes$/
	);
	await expect(hard).toHaveAccessibleName(/^How hard\s*Hard$/);
	await page.evaluate(() => scrollTo(0, 0));
	await captureScreen(page, testInfo, 'profile-schedule-commitment');

	// Back on Classes, its row sums it up and has the focus.
	await back(page).click();
	await expect(title(page)).toHaveText('Classes');
	await expect(classes(page)).toHaveCount(1);
	await expect(classes(page)).toHaveAccessibleName(/^Muay Thai class\s*Tue, Thu, evening$/);
	await expect(classes(page)).toBeFocused();

	// Saved with Schedule's Save, and Classes stays open.
	await saved(page);
	await expect(title(page)).toHaveText('Classes');
	const stored =
		'select id, discipline, label, days, time_of_day, duration_minutes, intensity from schedule_commitments';
	const [first] = await query<{ id: string }>(stored);
	expect(await query(stored)).toEqual([
		{
			id: first!.id,
			discipline: 'muay_thai',
			label: 'Muay Thai class',
			days: ['tue', 'thu'],
			time_of_day: 'evening',
			duration_minutes: 90,
			intensity: 'hard'
		}
	]);

	await page.reload();
	await editorReady(page);
	await expect(classesRow(page)).toHaveAccessibleName(/^Classes already in your week\s*1$/);
	await classesRow(page).click();
	await classes(page).click();
	await expect(title(page)).toHaveText('Muay Thai class');
	await expect(page.getByRole('textbox', { name: 'What is it?' })).toHaveValue('Muay Thai class');
	await expect(page.getByTestId('commitment-kind')).toHaveAccessibleName(
		/^Kind of training\s*Muay Thai$/
	);
	await expect(page.getByTestId('commitment-days')).toHaveAccessibleName(
		/^Days\s*Tuesday, Thursday$/
	);
	await expect(page.getByTestId('commitment-time')).toHaveAccessibleName(/^Time\s*Evening$/);
	await expect(page.getByTestId('commitment-length')).toHaveAccessibleName(
		/^How long\s*90 minutes$/
	);
	await expect(hard).toHaveAccessibleName(/^How hard\s*Hard$/);

	// Back to "Not sure" stores no intensity; the same row is edited, not a new one. A stored
	// class's screen stays open after Save.
	await pick(page, page, 'How hard', 'Not sure');
	await saved(page);
	await expect(title(page)).toHaveText('Muay Thai class');
	expect(await query('select id, intensity from schedule_commitments')).toEqual([
		{ id: first!.id, intensity: null }
	]);

	// Removed, the screen goes back to Classes, which is empty again.
	await page.getByTestId('commitment-remove').click();
	await expect(title(page)).toHaveText('Classes');
	await expect(classes(page)).toHaveCount(0);
	await expect(page.getByTestId('no-commitments')).toBeVisible();
	await expect(page.getByTestId('add-commitment')).toBeFocused();
	await expect(
		page.getByRole('status').filter({ hasText: 'Removed Muay Thai class' })
	).toBeAttached();
	await saved(page);
	expect(await query('select id from schedule_commitments')).toEqual([]);
});

test('saved twice without a reload, a new class stays the same row and the suggestion is kept', async ({
	page
}) => {
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	await addClass(page);
	await describeClass(page, { label: 'Muay Thai class', days: ['Tuesday'] });
	await saved(page);
	const [first] = await query<{ id: string }>('select id from schedule_commitments');
	// Stored, the new class has its id now, so its screen gives way to Classes, where its row is.
	await expect(title(page)).toHaveText('Classes');
	await expect(classes(page)).toHaveCount(1);
	await back(page).click();
	await expect(title(page)).toHaveText('Schedule');
	// Stored, the suggestion is the owner's answer now.
	await expect(days(page)).toHaveAccessibleDescription('Lifting, runs and classes all count.');

	await classesRow(page).click();
	await classes(page).click();
	await tick(page, page, 'Days', ['Thursday']);
	await saved(page);
	expect(await query('select id, days from schedule_commitments')).toEqual([
		{ id: first!.id, days: ['tue', 'thu'] }
	]);
});

test('removing a class leaves every other class, and its errors, with its own class', async ({
	page
}) => {
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	await addClass(page);
	await describeClass(page, { label: 'Muay Thai class', days: ['Tuesday'] });
	await back(page).click();
	for (const c of [
		{ label: 'Club run', days: [] },
		{ label: 'Yoga', days: ['Saturday'] }
	]) {
		await page.getByTestId('add-commitment').click();
		await describeClass(page, c);
		await back(page).click();
	}
	await expect(classes(page)).toHaveCount(3);

	// The club run has no days: the browser refuses the save, and its row says it needs an
	// answer, marked invalid and focused.
	await save(page).click();
	await expect(classes(page).nth(1)).toHaveAccessibleName(/^Club run\s*Needs an answer$/);
	await expect(classes(page).nth(1)).toHaveAttribute('aria-invalid', 'true');
	await expect(classes(page).nth(1)).toBeFocused();
	for (const i of [0, 2]) await expect(classes(page).nth(i)).not.toHaveAttribute('aria-invalid');
	expect(await query('select id from schedule_commitments')).toEqual([]);
	// Its screen shows the error on the row it is about.
	await classes(page).nth(1).click();
	await expect(page.getByTestId('commitment-days')).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByText('Pick at least one day')).toBeVisible();
	await back(page).click();

	// Removed above it, the Muay Thai class takes none of the club run's error with it.
	await classes(page).nth(0).click();
	await page.getByTestId('commitment-remove').click();
	await expect(classes(page)).toHaveCount(2);
	await expect(classes(page).nth(0)).toHaveAccessibleName(/^Club run\s*Needs an answer$/);
	await expect(classes(page).nth(1)).toHaveAccessibleName(/^Yoga\s*Saturday$/);
	await expect(classes(page).nth(1)).not.toHaveAttribute('aria-invalid');
	await expect(
		page.getByRole('status').filter({ hasText: 'Removed Muay Thai class' })
	).toBeAttached();

	await classes(page).nth(0).click();
	await tick(page, page, 'Days', ['Wednesday']);
	await saved(page);
	expect(await query('select label, days from schedule_commitments order by label')).toEqual([
		{ label: 'Club run', days: ['wed'] },
		{ label: 'Yoga', days: ['sat'] }
	]);
});

test('a section page links none of an editor’s styles: they arrive with the editor', async ({
	page,
	request
}) => {
	const client = path.resolve(import.meta.dirname, '../.svelte-kit/output/client');
	const manifest = JSON.parse(readFileSync(`${client}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ css?: string[] } | undefined
	>;
	const styles = manifest['src/lib/ui/profile/ScheduleEditor.svelte']?.css ?? [];
	expect(styles.length).toBeGreaterThan(0);
	for (const section of ['schedule', 'equipment']) {
		const html = await (await request.get(`/profile/${section}`)).text();
		for (const file of styles) {
			// Neither linked nor inlined, so they never hold up the first paint.
			expect(html, section).not.toContain(path.basename(file));
			const rules = readFileSync(`${client}/${file}`, 'utf8').trim().slice(0, 120);
			expect(html, section).not.toContain(rules);
		}
	}
	// Yet the editor is styled once it has loaded ("When do you usually train?" is its own 56 px
	// box, which an unstyled button is not).
	await gotoHydrated(page, '/profile/schedule');
	await editorReady(page);
	expect(await when(page).evaluate((el) => getComputedStyle(el).minHeight)).toBe('56px');
});
