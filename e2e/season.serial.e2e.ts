/**
 * The season (e2e/season-story.ts) on an iPhone. Scheduled and manual CI runs only (on Chromium, and
 * on WebKit for this iPhone file): the story walks a different path each weekday, and a run
 * crossing midnight in London moves its today (the story's header says how). Its desktop twin is
 * e2e/season-desktop.serial.e2e.ts, a file of its own so a serial leg's two workers run both.
 *
 * Serial: the owner's profile, program, log and coach are the one owner's.
 */
import { test } from '@playwright/test';
import { resetReviews } from './review-support';
import { season, SEASON_TIMEOUT, SEASON_USE, STORY } from './season-story';

test.use(SEASON_USE);
test.describe.configure({ timeout: SEASON_TIMEOUT });

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test(STORY, async ({ page, request }, testInfo) => {
	await resetReviews(request);
	await page.setViewportSize({ width: 393, height: 659 });
	await season(page, testInfo);
});
