/**
 * The screen gallery (.github/workflows/screen-gallery.yml; E2E_GALLERY=1 only, never a PR leg):
 * full-page PNGs of every main screen and important state, for design reviews, on the device the
 * project names (an iPhone 15 in WebKit, a 1440 × 900 desktop in Chromium) in both themes.
 *
 * Each group seeds the one owner with the existing test-support seeds (fixture programs, the
 * analytics and review histories, the coach fixtures, a workout started from the server's kit),
 * then shoots its screens. Every group runs once per theme in a fresh signed-in context, so it
 * seeds again: the seeds each start from a reset. The theme is the app's own saved preference
 * (localStorage, read before first paint by src/app.html) and the matching colour scheme.
 *
 * A shot that fails is recorded as failed, with why, and the group goes on: this spec captures,
 * it does not judge. Each shot appends a record to test-results/gallery/results-<device>.jsonl,
 * from which scripts/gallery-index.ts writes the contact sheet. A screen that is not on main yet
 * (its route, or the link to it, is missing) throws NotOnMainYet, saying what is missing, and shows
 * up there as 'not on main yet' rather than failed until it lands.
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
	expect,
	test,
	type APIRequestContext,
	type BrowserContext,
	type Page,
	type TestInfo
} from '@playwright/test';
import {
	GALLERY_DEVICES,
	GALLERY_THEMES,
	NotOnMainYet,
	recordOf,
	shotFileName,
	type GalleryDevice,
	type GalleryTheme,
	type ShotRecord
} from '../scripts/gallery-index';
import { addDays } from '../src/lib/domain/calendar';
import { ANALYTICS_TZ, seedAnalytics } from './analytics-support';
import { COACH_TZ, openThread, postTurn, resetCoach, seedCoach } from './coach-support';
import { isDesktopPage } from './desktop';
import { PROGRAM_TZ, seedProgram } from './program-support';
import { resetReviews, seedReview } from './review-support';
import { gotoHydrated, profileAction, query, resetTrainingProfile, signedOut } from './support';
import { startFromKit } from './workout-start-support';
import { enterNumbers, finishFromLeaving } from './workout-support';

const DIR = 'test-results/gallery';
/** The app's saved display preferences (src/lib/client/preferences.svelte.ts PREFERENCES_KEY). */
const PREFERENCES_KEY = 'pc:prefs:v1';
/** What the coach fixture 'split-squat-week' answers with a proposal (coach-proposals spec). */
const REPLACE = 'I hate Bulgarian split squats, so replace them';

interface Fixtures {
	page: Page;
	context: BrowserContext;
	request: APIRequestContext;
	browserName: string;
}

interface Shooter {
	/**
	 * Run `open`, then capture the whole page as <screen>--<state>--<device>--<theme>.png. A
	 * failure is recorded, never thrown (NotOnMainYet as absent); with `skip`, nothing runs and the
	 * reason is recorded.
	 */
	shot(
		screen: string,
		state: string,
		open: () => Promise<unknown>,
		options?: { skip?: string }
	): Promise<boolean>;
	/** Record a failure outside any shot (a group's seed), so the sheet shows it. */
	fail(screen: string, state: string, err: unknown): void;
}

interface Group {
	name: string;
	timezoneId: string;
	signedOut?: boolean;
	/** The test's timeout, per theme. */
	minutes: number;
	run(shooter: Shooter, fixtures: Fixtures): Promise<void>;
}

/** The page settles: fonts loaded, no view transition and no finite animation running. */
async function settle(page: Page): Promise<void> {
	await expect(page.locator('body')).toBeVisible();
	await expect
		.poll(
			() =>
				page.evaluate(
					() =>
						document.fonts.status === 'loaded' &&
						!document.activeViewTransition &&
						document
							.getAnimations()
							.every(
								(a) =>
									a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
							)
				),
			{ timeout: 10_000 }
		)
		.toBe(true)
		.catch(() => {}); // a screen that never settles is still worth a look
}

function shooter(page: Page, testInfo: TestInfo, theme: GalleryTheme): Shooter {
	const device = testInfo.project.metadata.galleryDevice as GalleryDevice;
	if (!GALLERY_DEVICES.includes(device)) {
		throw new Error(`project ${testInfo.project.name} names no gallery device`);
	}
	mkdirSync(DIR, { recursive: true });
	const record = (entry: ShotRecord) =>
		appendFileSync(path.join(DIR, `results-${device}.jsonl`), `${JSON.stringify(entry)}\n`);
	return {
		async shot(screen, state, open, { skip } = {}) {
			const file = shotFileName({ screen, state, device, theme });
			const key = { screen, state, device, theme };
			if (skip) {
				record({ ...key, status: 'skipped', reason: skip });
				return false;
			}
			try {
				await open();
				await settle(page);
				await page.screenshot({
					path: path.join(DIR, file),
					fullPage: true,
					animations: 'disabled'
				});
				record({ ...key, status: 'captured', file });
				return true;
			} catch (err) {
				record(recordOf(key, err));
				return false;
			}
		},
		fail(screen, state, err) {
			record(recordOf({ screen, state, device, theme }, err));
		}
	};
}

/** Open `path` once the network settles, and check its level-1 heading when given. */
async function visit(page: Page, to: string, heading?: string | RegExp) {
	await gotoHydrated(page, to);
	if (heading) await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

/** Onboarding done, as the Today specs mark it: Today then shows the program, not the setup card. */
const onboarded = () => query('update athlete_profiles set onboarding_completed_at = now()');

/** Follow the first link on the page whose href starts with `prefix`. */
async function follow(page: Page, prefix: string) {
	await page.locator(`main a[href^="${prefix}"]`).first().click();
	await page.waitForURL((url) => url.pathname.startsWith(prefix));
	await page.waitForLoadState('networkidle');
}

const GROUPS: Group[] = [
	{
		name: 'today',
		timezoneId: PROGRAM_TZ,
		minutes: 4,
		async run({ shot }, { page, request }) {
			await shot('today', 'sessions', async () => {
				await seedProgram(request, { fixture: 'today', start: 'this_week' });
				await onboarded();
				await visit(page, '/today', 'Today');
			});
			await shot('today', 'rest-day', async () => {
				await seedProgram(request, { fixture: 'today-rest', start: 'this_week' });
				await onboarded();
				await visit(page, '/today', 'Today');
			});
			await shot('today', 'setup-card', async () => {
				await resetTrainingProfile();
				await visit(page, '/today', 'Today');
				await expect(page.getByTestId('today-setup')).toBeVisible();
			});
			for (const [state, to] of [
				['welcome', '/onboarding'],
				['goals', '/onboarding/goals'],
				['experience', '/onboarding/experience']
			] as const) {
				await shot('onboarding', state, () => visit(page, to));
			}
			// A read that fails while Today loads (as today.serial.e2e.ts makes one): the designed
			// error inside the shell. The table is back before the screenshot.
			await shot('error', 'load-failed', async () => {
				await query('alter table athlete_profiles rename to athlete_profiles_away');
				try {
					await page.goto('/today');
					await expect(page.getByTestId('today-setup-error')).toBeVisible();
				} finally {
					await query('alter table athlete_profiles_away rename to athlete_profiles');
				}
			});
			await shot('error', 'not-found', async () => {
				await page.goto(`/train/session/${crypto.randomUUID()}`);
				await expect(page.getByTestId('error-view')).toBeVisible();
			});
		}
	},
	{
		// Twelve weeks of hybrid training: the program, its history, a workout in progress.
		name: 'history',
		timezoneId: ANALYTICS_TZ,
		minutes: 8,
		async run({ shot }, { page, context, request, browserName }) {
			const seeded = await seedAnalytics(request, 'twelve-weeks');
			await onboarded();
			await shot('today', 'history', () => visit(page, '/today', 'Today'));
			await shot('train', 'week', () => visit(page, '/train', 'Train'));
			await shot('train', 'session', async () => {
				await visit(page, '/train', 'Train');
				await follow(page, '/train/session/');
			});
			await shot('train', 'program-history', () => visit(page, '/train/history'));
			for (const [state, to] of [
				['overview', '/progress'],
				['strength', '/progress?view=strength'],
				['running', '/progress?view=running'],
				['muay-thai', '/progress?view=muay-thai'],
				['load', '/progress?view=load'],
				['consistency', '/progress?view=consistency'],
				['recovery', '/progress?view=recovery']
			] as const) {
				await shot('progress', state, () => visit(page, to, 'Progress'));
			}
			// Body weight: twenty weigh-ins, every other day, drifting down (v2/18c).
			await shot('progress', 'weight', async () => {
				for (let i = 0; i < 20; i++)
					await profileAction(request, '/progress?/logWeight', {
						value: Math.round((82 - i * 0.1) * 10) / 10,
						unit: 'kg',
						measuredOn: addDays(seeded.today, (i - 19) * 2)
					});
				await visit(page, '/progress?view=weight', 'Progress');
			});
			await shot('progress', 'exercise', async () => {
				const squat = seeded.exercises.back_squat;
				if (!squat) throw new Error('twelve-weeks logged no back squat');
				await visit(page, `/progress/exercises/${squat}`);
			});
			await shot('progress', 'workout-history', () => visit(page, '/progress/workouts'));
			await shot('progress', 'workout-detail', async () => {
				await visit(page, '/progress/workouts');
				await follow(page, '/progress/workouts/');
			});
			await shot('progress', 'reviews', () => visit(page, '/progress/reviews'));
			for (const [state, to] of [
				['main', '/profile'],
				['security', '/profile/security'],
				['security-codes', '/profile/security/codes'],
				['security-devices', '/profile/security/devices'],
				['security-activity', '/profile/security/activity'],
				['equipment', '/profile/equipment'],
				['schedule', '/profile/schedule']
			] as const) {
				await shot('profile', state, () => visit(page, to));
			}
			await shot('offline', 'page', () => visit(page, '/offline'));
			// Offline emulation reaches service-worker traffic in Chromium only (offline.e2e.ts).
			await shot(
				'offline',
				'today',
				async () => {
					await page.goto('/train');
					await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
						timeout: 15_000
					});
					await context.setOffline(true);
					await page
						.getByRole('navigation', { name: 'Primary' })
						.getByRole('link', { name: 'Today' })
						.click();
					await expect(page.getByTestId('offline-state')).toBeVisible();
				},
				browserName === 'chromium' ? {} : { skip: 'offline emulation is Chromium-only' }
			);
			await context.setOffline(false);
		}
	},
	{
		name: 'reviews',
		timezoneId: ANALYTICS_TZ,
		minutes: 4,
		async run({ shot }, { page, request }) {
			const week = await seedReview(request, 'week-complete');
			const monday = week.review.kind === 'weekly' ? week.review.weekStartsOn : '';
			// Reviews write themselves: the list that loads holds the week's review, ready to read.
			await shot('progress', 'weekly-review-ready', () => visit(page, '/progress/reviews'));
			await shot('progress', 'weekly-review', async () => {
				await visit(page, '/progress/reviews');
				// The second load of the list: on a Sunday the first wrote this week's review and the
				// block's and this one writes last week's, so last week's is a review row on any day.
				await page.locator(`[data-key="w-${monday}"]`).getByTestId('review-row').click();
				await page.waitForURL(new RegExp(`/progress/reviews/w-${monday}$`));
				await expect(page.getByTestId('weekly-review')).toBeVisible();
			});
			// The week in detail, a page of the same review.
			await shot('progress', 'weekly-review-detail', async () => {
				await visit(page, `/progress/reviews/w-${monday}?part=detail`);
				await expect(page.getByTestId('detail-line').first()).toBeVisible();
			});
			await seedReview(request, 'block-end');
			// The finished block's review, Progress's whole screen once (v2/17h): the home writes it on
			// this first visit, before the list shows it.
			await shot('progress', 'review-ready', () => visit(page, '/progress'));
			await shot('progress', 'cycle-review-ready', () => visit(page, '/progress/reviews'));
			// What changes next block: the block's review, with its next block still to decide.
			await shot('progress', 'cycle-review-next', async () => {
				await page.locator('[data-key^="c-"]').getByTestId('review-row').first().click();
				await page.waitForURL(/\/progress\/reviews\/c-[0-9a-f-]{36}$/);
				await page.getByTestId('next-cycle-preview-row').click();
				// The row is a link to ?part=next: wait for that page to load (iPhone dark's first, cold
				// load took over the 7.5 s an expectation waits) before looking for what it draws.
				await page.waitForURL(/\?part=next$/);
				await expect(page.getByTestId('next-cycle-preview')).toBeVisible();
			});
			let cycle = '';
			await shot('progress', 'cycle-review', async () => {
				await resetReviews(request);
				const seeded = await seedAnalytics(request, 'block-reviewed');
				const { cycleReviewId } = seeded as typeof seeded & { cycleReviewId: string };
				// Every c- key is the 404 page until the cycle review screen lands (load.ts).
				const url = `/progress/reviews/c-${cycleReviewId}`;
				if ((await page.request.get(url)).status() === 404) {
					throw new NotOnMainYet('A stored cycle review has no screen to open it yet.');
				}
				await visit(page, url);
				await page.waitForLoadState('networkidle');
				cycle = url;
			});
			// The block in detail, and the exercises to keep or swap, pages of the same review.
			for (const [state, part] of [
				['cycle-review-detail', 'detail'],
				['cycle-review-exercises', 'effectiveness']
			] as const)
				await shot('progress', state, async () => {
					if (!cycle) throw new NotOnMainYet('A stored cycle review has no screen to open it yet.');
					await visit(page, `${cycle}?part=${part}`);
					await page.waitForLoadState('networkidle');
				});
		}
	},
	{
		// The strength session from the server's kit, logged as the owner would.
		name: 'workout',
		timezoneId: PROGRAM_TZ,
		minutes: 4,
		async run({ shot }, { page, request }) {
			await shot('workout', 'strength', async () => {
				await startFromKit(page, request);
				await expect(page.getByTestId('set-logger')).toBeVisible();
			});
			await shot('workout', 'rest-timer', async () => {
				// The kit invents no weight for the top set (a dash), and Done without one asks for it:
				// set 100 kg (its numbers, N1), as the strength journey does, so its rest starts.
				await enterNumbers(page, { load: '100' });
				await page.getByTestId('set-logger').getByTestId('complete-set').click();
				await expect(page.getByTestId('rest-timer')).toHaveAttribute('data-phase', 'running');
			});
			await shot('workout', 'this-hurts', async () => {
				// The resting screen is the screen until its Start next set (v2/10b); the set's
				// "Something went differently" opens What happened?, whose Something hurts opens the
				// pain sheet (the exercise sheet no longer has it, v2/11f).
				await page.getByTestId('start-next').click();
				await page.getByTestId('set-logger').getByTestId('set-more').click();
				await page.getByTestId('what-happened').getByTestId('happened-pain').click();
				await expect(page.getByTestId('pain-sheet')).toBeVisible();
			});
			await shot('workout', 'finish', async () => {
				// This hurts opens over What happened?: close both, or its scrim takes the tap.
				await page.keyboard.press('Escape');
				await expect(page.getByTestId('pain-sheet')).toBeHidden();
				const happened = page.getByTestId('what-happened');
				await expect(happened).toBeVisible();
				await page.keyboard.press('Escape');
				await expect(happened).toBeHidden();
				await finishFromLeaving(page);
				await expect(page.getByTestId('finish-sheet')).toBeVisible();
			});
		}
	},
	{
		// Today's interval run from the same kit, in a context of its own (one workout a device).
		name: 'workout-run',
		timezoneId: PROGRAM_TZ,
		minutes: 3,
		async run({ shot }, { page, request }) {
			await shot('workout', 'run', async () => {
				await startFromKit(page, request, {
					pick: (p) => p.sessions.find((s) => s.date === p.today && /run|interval/i.test(s.title))
				});
				await expect(page.getByTestId('run-entry')).toBeVisible();
			});
			// One segment to a screen (v2/13d): what actually happened, the recovery, Segments, Done.
			const sheet = page.getByTestId('run-entry-sheet');
			await shot('workout', 'run-entry-sheet', async () => {
				await page.getByTestId('run-xl').click();
				await expect(sheet).toBeVisible();
			});
			await shot('workout', 'run-recovery', async () => {
				// The warm-up as planned, then the first interval: its recovery is the resting screen.
				await sheet.getByTestId('use-segment').click();
				await expect(sheet).toBeHidden();
				await page.getByTestId('run-xl').click();
				await expect(sheet).toBeVisible();
				await sheet.getByTestId('use-segment').click();
				await expect(sheet).toBeHidden();
				await expect(page.getByTestId('rest-timer')).toBeVisible();
			});
			await shot('workout', 'run-segments', async () => {
				await page.getByTestId('start-next').click();
				await page.getByTestId('run-label').click();
				await expect(page.getByTestId('run-segments')).toBeVisible();
			});
			await shot('workout', 'run-done', async () => {
				await page.getByTestId('keep-going').click();
				await expect(page.getByTestId('run-segments')).toBeHidden();
				await finishFromLeaving(page);
				await expect(page.getByTestId('finish-sheet')).toBeVisible();
			});
		}
	},
	{
		name: 'coach',
		timezoneId: COACH_TZ,
		minutes: 4,
		async run({ shot }, { page, request }) {
			await shot('coach', 'empty', async () => {
				await resetCoach(request);
				await visit(page, '/coach', 'Coach');
			});
			await shot('coach', 'proposal', async () => {
				await seedCoach(request, 'split-squat-week');
				const turn = await postTurn(request, REPLACE);
				const started = turn.events.find((event) => event.type === 'run_started');
				if (started?.type !== 'run_started') throw new Error(`the turn answered ${turn.status}`);
				await openThread(page, started.threadId);
				// From 1024 px the proposal is a row that opens it beside the conversation (v2/19g).
				if (isDesktopPage(page)) await page.getByTestId('proposal-row').click();
				await expect(page.getByTestId('proposal-card').filter({ visible: true })).toBeVisible();
			});
			// History holds the proposal waiting for the owner and, in Conversations, its conversation.
			await shot('coach', 'history', async () => {
				await visit(page, '/coach/history', 'History');
				await expect(page.getByTestId('inbox-waiting')).toBeVisible();
			});
			await shot('coach', 'memory', async () => {
				await visit(page, '/profile/coach', 'What the coach knows');
			});
			await shot('coach', 'usage', async () => {
				await visit(page, '/coach/usage', 'Usage');
			});
			await shot('coach', 'archived', async () => {
				await visit(page, '/coach/history/archived', 'Archived');
			});
		}
	},
	{
		name: 'signed-out',
		timezoneId: PROGRAM_TZ,
		signedOut: true,
		minutes: 2,
		async run({ shot }, { page }) {
			await shot('sign-in', 'main', async () => {
				await visit(page, '/');
				// Sign in, or recovery on a browser without passkeys: a way in either way.
				await expect(page.getByTestId('use-recovery-code')).toBeVisible();
			});
			await shot('sign-in', 'recover', () => visit(page, '/recover'));
		}
	}
];

// The load-failed shot renames athlete_profiles; put it back even when a timeout skips its finally.
test.afterEach(async () => {
	await query('alter table if exists athlete_profiles_away rename to athlete_profiles');
});

for (const group of GROUPS) {
	test.describe(group.name, () => {
		test.use({ timezoneId: group.timezoneId });
		if (group.signedOut) test.use({ storageState: signedOut });

		for (const theme of GALLERY_THEMES) {
			test.describe(theme, () => {
				test.use({ colorScheme: theme });

				test(`${group.name} screens in the ${theme} theme`, async ({
					page,
					context,
					request,
					browserName
				}, testInfo) => {
					test.setTimeout(group.minutes * 60_000);
					await context.addInitScript(
						([key, value]) => {
							try {
								localStorage.setItem(key!, JSON.stringify({ theme: value }));
							} catch {
								// about:blank has no storage: nothing to apply there.
							}
						},
						[PREFERENCES_KEY, theme]
					);
					const shots = shooter(page, testInfo, theme);
					try {
						await group.run(shots, { page, context, request, browserName });
					} catch (err) {
						shots.fail(group.name, 'seed', err);
					}
				});
			});
		}
	});
}
