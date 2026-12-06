/**
 * The season (e2e/season-story.ts) in a 1440 × 900 desktop window: the rail for the tab bar, the
 * panels and split views for the sheets. Scheduled and manual CI runs only (on Chromium; no desktop
 * WebKit), as its iPhone twin, e2e/season.serial.e2e.ts, says.
 *
 * Serial: the owner's profile, program, log and coach are the one owner's.
 */
import { test } from '@playwright/test';
import { DESKTOP } from './desktop';
import { resetReviews } from './review-support';
import { season, SEASON_TIMEOUT, SEASON_USE, STORY } from './season-story';

test.use({ ...SEASON_USE, ...DESKTOP });
test.describe.configure({ timeout: SEASON_TIMEOUT });

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test(STORY, async ({ page, request }, testInfo) => {
	await resetReviews(request);
	await season(page, testInfo);
});
