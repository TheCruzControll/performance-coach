/**
 * The run's kept time, and its recovery, on Playwright's clock (v2/13d; the screens are
 * workout-run.serial.e2e.ts's): the app keeps each segment's time as the run's stopwatch less what
 * is logged, so Done logs the seconds it shows; a timed recovery is the resting screen again,
 * counting down from its target, adding 30 seconds when tapped, counting up once over; Start logs
 * the recovery with the time it kept; a reload shows the same recovery where it was; Segments
 * reads each time as logged. From the shared kit fixture seeded in IndexedDB, the Intervals run
 * starting where its first segment is; sync is held ('hold'), so nothing here writes Postgres.
 *
 * Time is Playwright's clock, paused once the store is open, 2:00 into the run; each step moves it
 * on by hand, so every reading is exact. No sheet opens here: a sheet draws on the page's frames.
 */
import { expect, test, type Page } from '@playwright/test';
import type { RunKit } from '../src/lib/domain/workout';
import { gotoWorkout, readOutbox, readWorkout, seedWorkout, workoutDay } from './workout-support';

test.use({ serviceWorkers: 'block' });

let kit: RunKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).run;
});

const entry = (page: Page) => page.getByTestId('run-entry');
const heading = (page: Page) => entry(page).getByRole('heading', { level: 2 });
const recovery = (page: Page) => page.getByTestId('rest-timer');
const startNext = (page: Page) => page.getByTestId('start-next');
const time = (page: Page) => recovery(page).getByTestId('rest-time');
const hint = (page: Page) => recovery(page).locator('.hint');
const dashes = (page: Page) =>
	entry(page)
		.getByTestId('run-dashes')
		.locator('.dash')
		.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')));

/** The run segments the outbox holds, in the order sent. */
async function logged(page: Page) {
	const outbox = await readOutbox(page);
	return outbox.map((e) => e.envelope).filter((m) => m.type === 'run.segment');
}

/** The colour the app's one amber button is painted. */
const accent = (page: Page) =>
	page.evaluate(() => {
		const probe = document.createElement('div');
		probe.style.background = 'var(--color-accent)';
		document.body.append(probe);
		const colour = getComputedStyle(probe).backgroundColor;
		probe.remove();
		return colour;
	});
const painted = (page: Page) =>
	startNext(page).evaluate((el) => getComputedStyle(el).backgroundColor);

test.describe('the run’s kept time and its recovery (IndexedDB only)', () => {
	test('the app keeps the time: Done logs the kept seconds, a recovery is the resting screen, Start logs it', async ({
		page
	}) => {
		await page.clock.install();
		// Started now: its stopwatch's first second is the page's, so 2:00 is two minutes on from it.
		const workoutId = await seedWorkout(page, kit, { startedMinutesAgo: 0 });
		const record = (await readWorkout(page, workoutId)) as {
			device: { stopwatch: { startedAt: number } };
		};
		const startedAt = record.device.stopwatch.startedAt;
		await gotoWorkout(page, 'run');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await page.clock.pauseAt(startedAt + 120_000);

		// 1. The warm-up, 2:00 in: its 10:00 is asked, the app has kept 2:00.
		await expect(heading(page)).toHaveText('Warm-up');
		await expect(page.getByTestId('run-xl')).toHaveText('10:00');
		await expect(page.getByTestId('run-m')).toHaveCount(0);
		await expect(page.getByTestId('run-dashes')).toHaveCount(0);
		await expect(page.getByTestId('run-hint')).toHaveText('Zone 2 · 2:00 so far');

		// 2. Done at 10:00 kept: the warm-up is 600 s, the first interval starts from 0:00.
		await page.clock.fastForward(480_000);
		await entry(page).getByTestId('log-segment').click();
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		expect((await logged(page)).at(-1)!.payload).toMatchObject({
			position: 1,
			kind: 'warm_up',
			distanceMetres: null,
			durationSeconds: 600
		});
		expect(await dashes(page)).toEqual(['current', ...Array(5).fill('todo')]);
		await expect(page.getByTestId('run-hint')).toHaveText('0:00 so far');

		// 3. The interval at 1:30: 400 m in 90 s, and the recovery is the resting screen. Done is
		// double-tapped: the second click lands on the recovery's Start, and the half second after a
		// tap holds it, so it logs the interval once and the recovery not at all.
		await page.clock.fastForward(90_000);
		const before = (await logged(page)).length;
		await entry(page).getByTestId('log-segment').dblclick();
		await expect(recovery(page)).toBeVisible();
		await expect.poll(async () => (await logged(page)).length).toBe(before + 1);
		expect((await logged(page)).at(-1)!.payload).toMatchObject({
			position: 2,
			distanceMetres: 400,
			durationSeconds: 90
		});
		await expect(recovery(page).getByRole('heading', { level: 2 })).toHaveText(
			'Recovery, walk or jog'
		);
		await expect(time(page)).toHaveText('1:30');
		await expect(recovery(page).getByTestId('recovery-last').locator('.row-value')).toHaveText(
			'400 m in 1:30'
		);
		const next = recovery(page).getByTestId('rest-next').locator('.row').nth(1);
		await expect(next.locator('.row-value')).toHaveText('400 m');
		await expect(next.locator('.trailing')).toHaveText('Interval 2 of 6');
		await expect(startNext(page)).toHaveText('Start interval 2');
		await expect(startNext(page)).toHaveAttribute('data-variant', 'secondary');
		await expect(hint(page)).toHaveText('Tap the time to add 30 seconds');

		// 4. A minute on, 30 seconds added.
		await page.clock.fastForward(60_000);
		await time(page).click();
		await expect(time(page)).toHaveText('1:00');

		// 5. Past its end: over, counting up, and Start is the one amber button.
		await page.clock.fastForward(65_000);
		await expect(recovery(page).getByRole('heading', { level: 2 })).toHaveText('Recovery over');
		await expect(time(page)).toHaveText('0:05');
		await expect(hint(page)).toHaveText('Time since it ended. Tap it to add 30 seconds');
		await expect(startNext(page)).toHaveAttribute('data-variant', 'primary');
		// Its colour eases to the primary: read once it has (CSS transitions run on the document's
		// timeline, which the page's clock leaves alone).
		const primary = await accent(page);
		await expect.poll(() => painted(page)).toBe(primary);

		// 6. Start: the recovery is logged with the 125 s it took, and the next interval shows, the
		// focus on its Done.
		await startNext(page).click();
		await expect(heading(page)).toHaveText('Interval 2 of 6');
		await expect(entry(page).getByTestId('log-segment')).toBeFocused();
		expect((await logged(page)).at(-1)!.payload).toMatchObject({
			position: 3,
			kind: 'recovery',
			distanceMetres: null,
			durationSeconds: 125
		});
		expect(await dashes(page)).toEqual(['done', 'current', ...Array(4).fill('todo')]);

		// 7. Interval 2 done at 1:30; twenty seconds into its recovery.
		await page.clock.fastForward(90_000);
		await entry(page).getByTestId('log-segment').click();
		await expect(recovery(page)).toBeVisible();
		await page.clock.fastForward(20_000);
		await expect(time(page)).toHaveText('1:10');

		// 8. A reload: the same recovery, its time where it was, two seconds on.
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await page.clock.runFor(2_000);
		await expect(recovery(page)).toBeVisible();
		await expect(time(page)).toHaveText('1:08');
		await expect(page.locator('main#main[data-store]')).toBeAttached();

		// 9. Out at 1:30 exactly: Start logs the second recovery with its 90 s.
		await page.clock.fastForward(68_000);
		await startNext(page).click();
		await expect(heading(page)).toHaveText('Interval 3 of 6');
		expect((await logged(page)).at(-1)!.payload).toMatchObject({
			position: 5,
			durationSeconds: 90
		});

		// 10. Segments: every segment as logged, the run's time on its line.
		await entry(page).getByTestId('run-label').click();
		await expect(page).toHaveTitle('Segments · Run · Performance Coach');
		await expect(page.getByTestId('keep-going')).toHaveText(/^\s*Interval 3\s*$/);
		await expect(page.getByTestId('workout-header').getByTestId('stopwatch')).toHaveCount(0);
		const list = page.getByTestId('run-segments');
		await expect(list.getByRole('heading', { level: 2 })).toHaveText('Intervals');
		await expect(list.locator('.head p')).toHaveText('2 of 6 done · 16:35');
		const rows = list.getByTestId('run-segment');
		const expected = [
			['Warm-up', '10:00', 'done'],
			['Interval 1', '1:30', 'done'],
			['Recovery 1', '2:05', 'done'],
			['Interval 2', '1:30', 'done'],
			['Recovery 2', '1:30', 'done'],
			['Interval 3', 'Now', 'current'],
			['Intervals 4 to 6', '400 m each', 'todo'],
			['Cool-down', '10 min', 'todo']
		];
		await expect(rows).toHaveCount(expected.length);
		for (const [i, [name, trailing, state]] of expected.entries()) {
			await expect(rows.nth(i).locator('.words')).toHaveText(name!);
			await expect(rows.nth(i).locator('.trailing')).toHaveText(trailing!);
			await expect(rows.nth(i)).toHaveAttribute('data-state', state!);
		}
		await expect(list.getByTestId('add-segment')).toHaveText('Add a segment');

		// 11. Escape: the interval again, its kept time 0:00.
		await page.keyboard.press('Escape');
		await expect(heading(page)).toHaveText('Interval 3 of 6');
		await expect(page.getByTestId('run-hint')).toHaveText('0:00 so far');
	});
});
